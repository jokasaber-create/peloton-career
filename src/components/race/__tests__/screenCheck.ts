import { ScreenFrame } from './raceScreenSim';

/** Two numbers for the same gap may differ by rounding and by how they are read, but not by more than this. */
const GAP_SLACK_SEC = 1.5;
const GAP_SLACK_SHARE = 0.25;
const MIN_PILL_SEC = 4;
/** Shorter than this nobody can have read both. */
const MIN_FAULT_SEC = 0.5;
const WAIT_CUES = /^(HOLD THE WHEEL|FIND A WHEEL|MOVE UP|SIT ON|SIT UP|ON .* WHEEL|TAKE .* WHEEL|WATCH FOR ATTACKS|LET HIM GO|RIDE UP TO YOUR HELPER|PRESS Q)/;
const BUNCH_CUES = /^(HOLD THE WHEEL|FIND A WHEEL|MOVE UP|SIT ON|LET HIM GO|GO WITH IT|CROSSWIND|YOUR TURN)/;

const words = (s: string) => s.replace(/\d+/g, '#');
const secIn = (text: string | undefined, re: RegExp): number | null => {
  const m = text?.match(re);
  return m ? Number(m[1]) : null;
};
const isFar = (a: number, b: number) => Math.abs(a - b) > Math.max(GAP_SLACK_SEC, GAP_SLACK_SHARE * Math.max(a, b));

export interface Fault {
  kind: string;
  sec: number;
  sample: string;
}

/** Reads one race screen after another and writes down where its parts disagree with each other or with the road. */
export class ScreenCheck {
  readonly faults: Fault[] = [];
  private readonly open = new Map<string, { sinceSec: number; sample: string }>();
  private pill: string | null = null;
  private pillSinceSec = -Infinity;
  private action: string | null = null;
  private actionSinceSec = -Infinity;
  private lastAction: string | null = null;
  private nowSec = 0;

  read(f: ScreenFrame) {
    this.nowSec = f.nowSec;
    const seen = new Set<string>();
    const fault = (kind: string, text: string) => {
      seen.add(kind);
      if (!this.open.has(kind)) this.open.set(kind, { sinceSec: f.nowSec, sample: `${Math.round(f.leftM)} m to go: ${text}` });
    };
    const pill = f.situation ? `${f.situation.lead} | ${f.situation.detail}` : '';
    const act = f.action ? `${f.action.text} | ${f.action.detail}` : '';
    const player = f.player;
    const isAnyHome = f.groups.finishedCount > 0;
    let leaderM = -Infinity;
    for (const r of f.riders) if (!r.finished) leaderM = Math.max(leaderM, r.distanceM);
    const toLeaderM = leaderM - player.distanceM;

    // The bunch: pill, advice and the line under the nearby list
    const bunchAct = secIn(f.action?.detail, /bunch (\d+)s back/);
    const behindPill = secIn(f.situation?.detail, /(\d+)s (?:behind|back$)/) ?? secIn(f.situation?.detail, /(\d+)s ahead of/);
    const isListingBunch = f.nearby.some((r) => !r.isPlayer && r.groupLabel === 'Peloton');
    const bunchList = f.chasers && !isListingBunch ? f.chasers.gapSec : null;
    const isFrontPill = !!f.situation && !/you are \d+s back/.test(f.situation.detail);
    if (bunchAct !== null && behindPill !== null && isFrontPill && isFar(bunchAct, behindPill)) fault('gap: pill and advice', `${pill} / ${act}`);
    if (bunchAct !== null && bunchList !== null && isFar(bunchAct, bunchList)) fault('gap: list and advice', `list ${bunchList.toFixed(1)}s / ${act}`);

    // The rows of the list against the pill: the first man behind and the last man ahead across a split
    const at = f.nearby.findIndex((r) => r.isPlayer);
    const headM = f.groups.headM;
    if (at >= 0 && !isAnyHome && f.situation) {
      const behind = f.nearby.slice(at + 1).find((r) => r.distDeltaM > 0 && f.riders.find((x) => x.id === r.id)!.distanceM < headM && isOtherGroup(f, r.id));
      const pillBehind = secIn(f.situation.detail, /(\d+)s (?:behind)/) ?? secIn(f.situation.detail, /next group (\d+)s back/) ?? secIn(f.situation.detail, /(\d+)s ahead of/);
      if (behind && pillBehind !== null && isFar(pillBehind, behind.relGapSec)) fault('gap: pill and list', `${pill} / list ${behind.relGapSec.toFixed(1)}s`);
      const front = secIn(f.situation.detail, /you are (\d+)s back/);
      const leader = f.riders.find((r) => r.position === 1);
      if (front !== null && leader && isFar(front, player.gapToLeaderSec)) fault('gap: pill and place clock', `${pill} / top bar ${player.gapToLeaderSec.toFixed(1)}s`);
      const next = secIn(f.situation.detail, /(\d+)s ahead(?! of)/);
      const ahead = [...f.nearby.slice(0, at)].reverse().find((r) => isOtherGroup(f, r.id));
      if (ahead && next !== null && isFar(next, -ahead.relGapSec)) fault('gap: pill and list', `${pill} / list ${ahead.relGapSec.toFixed(1)}s`);
    }

    // Groups
    if (/YOU ARE IN IT/.test(pill) && toLeaderM > 25) fault('front group, but the front is up the road', `${pill} / leader ${Math.round(toLeaderM)} m ahead / ${act}`);
    if (/You are in the front group/.test(pill) && toLeaderM > 40) fault('front group, but the front is up the road', `${pill} / leader ${Math.round(toLeaderM)} m ahead`);
    if (/^DROPPED/.test(pill) && BUNCH_CUES.test(act)) fault('dropped, but told to ride in the bunch', `${pill} / ${act}`);
    if (f.isDropped && /save your legs|well placed|bunch/.test(act) && !f.spot.kind.startsWith('clear')) fault('dropped, but told to ride in the bunch', act);
    if (!/^DROPPED/.test(pill) && /^(RIDE YOUR PACE|CATCH|PRESS Q)/.test(act) && f.spot.kind === 'dropped' && !f.isDropped) fault('advice for a dropped rider in the bunch', `${pill} / ${act}`);
    if (f.metrics.isPlayerInBreak && f.isDropped) fault('dropped and in the break', pill);
    const bunchDot = f.dots.find((d) => !d.isBreakaway && d.id !== f.riders.find((r) => r.position === 1)?.id);
    if (bunchDot && f.groups.finishedCount === 0 && Math.abs(bunchDot.distanceM - f.metrics.pelotonDist) > 60) fault('bunch dot away from the bunch', `${Math.round(bunchDot.distanceM - f.metrics.pelotonDist)} m`);
    if (f.metrics.breakawayCount > 0 && !f.situation && f.metrics.isBreakEstablished && f.director.isBreakAnnounced) {
      const dots = f.dots.filter((d) => d.isBreakaway).length;
      if (dots === 0 && !f.metrics.isPlayerInBreak) fault('break without a dot', `${f.metrics.breakawayCount} in front`);
    }

    // Advice that comes too late or does harm
    const secLeft = f.leftM / Math.max(3, player.speedMs);
    if (WAIT_CUES.test(act) && f.leftM < 200 && !isAnyHome) fault('told to wait in the last 200 m', `${act} / ${Math.round(secLeft)} s left, leader ${Math.round(toLeaderM)} m ahead`);
    if (/save your legs|SIT UP|SWING OFF/.test(act) && f.leftM < 1000) fault('told to save energy in the last kilometre', act);
    if (/^TAKE .* WHEEL/.test(act) && (secIn(f.action?.detail, /^(\d+) m/) ?? 0) > 25) fault('wheel out of reach', act);
    const toBunchFrontM = f.director.bunchFrontM - player.distanceM;
    if (/^MOVE UP/.test(act) && toBunchFrontM > 80) fault('told to move up to a front that is gone', `${act} / front of the bunch ${Math.round(toBunchFrontM)} m`);
    if (/^(BRIDGE|GO WITH IT|CLOSE THE GAP)/.test(act) && f.leftM < 300) fault('told to chase at the line', act);

    // Words that change before they can be read
    const pillWords = f.situation ? words(f.situation.lead) : null;
    if (pillWords !== this.pill) {
      if (this.pill !== null && f.nowSec - this.pillSinceSec < MIN_PILL_SEC) this.faults.push({ kind: 'pill gone in under 4 s', sec: f.nowSec - this.pillSinceSec, sample: `${Math.round(f.leftM)} m to go: ${this.pill} -> ${pillWords}` });
      this.pill = pillWords;
      this.pillSinceSec = f.nowSec;
    }
    const actWords = f.action ? words(f.action.text) : null;
    if (actWords !== this.action) {
      if (this.action !== null && actWords === this.lastAction && f.nowSec - this.actionSinceSec < MIN_PILL_SEC) this.faults.push({ kind: 'advice there and back in under 4 s', sec: f.nowSec - this.actionSinceSec, sample: `${Math.round(f.leftM)} m to go: ${this.lastAction} -> ${this.action} -> back` });
      this.lastAction = this.action;
      this.action = actWords;
      this.actionSinceSec = f.nowSec;
    }
    for (const kind of [...this.open.keys()]) if (!seen.has(kind)) this.close(kind);
  }

  finish(): Fault[] {
    for (const kind of [...this.open.keys()]) this.close(kind);
    return this.faults;
  }

  private close(kind: string) {
    const o = this.open.get(kind)!;
    this.open.delete(kind);
    if (this.nowSec - o.sinceSec >= MIN_FAULT_SEC) this.faults.push({ kind, sec: this.nowSec - o.sinceSec, sample: o.sample });
  }
}

/** Not in the unbroken line of riders the player is in. */
function isOtherGroup(f: ScreenFrame, id: string): boolean {
  const r = f.riders.find((x) => x.id === id)!;
  const a = Math.min(r.distanceM, f.player.distanceM);
  const b = Math.max(r.distanceM, f.player.distanceM);
  const between = f.riders.filter((x) => !x.finished && x.distanceM >= a && x.distanceM <= b).map((x) => x.distanceM).sort((x, y) => x - y);
  for (let i = 1; i < between.length; i++) if (between[i] - between[i - 1] > 18) return true;
  return false;
}
