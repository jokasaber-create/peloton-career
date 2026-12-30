import { LiveRiderSimState } from '../types/game';
import { overallNote, TourPlay } from './tourPlay';

/**
 * Racing on the climbs. A team with a good climber puts its helpers on the front and makes it hard until they are
 * empty, then the climbers attack each other. Who can follow, follows, for as long as the short reserve lasts.
 */
export interface ClimbPlay {
  seed: number;
  /** Climb being raced now, -1 between climbs. */
  climbIdx: number;
  /** Team that sets the pace, -1 for none. */
  team: string | null;
  captain: number;
  pullers: number[];
  /** Extra pace the helpers force on the group, as a share of FTP. */
  press: number;
  hasTold: boolean;
  attacksLeft: number;
  nextAttackAtM: number;
  attacker: number;
  attackStartSec: number;
  attackEndSec: number;
  /** Second at which each follower reacts, Infinity for those who let it go. */
  reactAtSec: Float64Array;
  /** Riders who blew up have to ease until this second. */
  easeUntilSec: Float64Array;
  attackedTeams: Set<string>;
  /** How keen the climbers' teams are today, 1 = as usual. */
  fire: number;
  /** One team rides the last climb so hard that nobody can attack until its helpers are empty. */
  isPacedToTheTop: boolean;
  /** Overall classification of the tour, null outside one. The leader does not let a climber go. */
  tour: TourPlay | null;
  /** The player's rival, -1 for none. */
  rivalIdx: number;
  /** Totals, for the race report and tests. */
  attacks: number;
  pressSec: number;
}

export interface ClimbInfo {
  startM: number;
  endM: number;
  isToFinish: boolean;
}

const APPROACH_M = 250;
const GROUP_PLACE = 4;
const REACH_M = 28;
const PRESS_LAST = 0.035;
const PRESS_EARLY = 0.03;
/** The day one team has built its plan on this climb, and the men it has for it. */
const PRESS_PLANNED = 0.055;
const PLANNED_MEN = 4;
/** A helper pulls until this little of his short reserve is left. */
const PULLER_EMPTY = 0.14;
const JUMP_SEC = 5;
const JUMP_PCT = 0.75;
const HOLD_PCT = 0.11;
const FOLLOW_SKILL = 4;
const EASE_AFTER_SEC = 35;
/** The men closest to a player who leads the tour attack more than others. */
const THREAT_SCORE = 4;

export const createClimbPlay = (seed: number, count: number): ClimbPlay => ({
  seed, climbIdx: -1, team: null, captain: -1, pullers: [], press: 0, hasTold: false, attacksLeft: 0, nextAttackAtM: Infinity,
  attacker: -1, attackStartSec: 0, attackEndSec: 0, reactAtSec: new Float64Array(count).fill(Infinity), easeUntilSec: new Float64Array(count),
  attackedTeams: new Set(), fire: 1, isPacedToTheTop: false, tour: null, rivalIdx: -1, attacks: 0, pressSec: 0,
});

function random(p: ClimbPlay): number {
  p.seed = (p.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(p.seed ^ (p.seed >>> 15), 1 | p.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const short = (r: LiveRiderSimState) => r.wPrimeJ / Math.max(1, r.wPrimeMaxJ);
const surname = (name: string) => (name.indexOf(' ') < 0 ? name : name.slice(name.indexOf(' ') + 1));

export function climbSkill(r: LiveRiderSimState, isMountain: boolean): number {
  return isMountain ? r.ratings.mountain : (r.ratings.mountain + r.ratings.hills) / 2;
}

export function stepClimbPlay(
  p: ClimbPlay,
  riders: LiveRiderSimState[],
  sorted: LiveRiderSimState[],
  climbs: readonly ClimbInfo[],
  opts: { isHillRace: boolean; isMountain: boolean; nowSec: number; dtSec: number; totalDistM: number; isBusy: boolean },
  say: (text: string) => void
): void {
  if (climbs.length === 0) return;
  const { nowSec, dtSec, isMountain } = opts;
  // The race on a climb is where the best of the bunch are, not where a break is
  let headM = -1;
  for (let k = 0, n = 0; k < sorted.length; k++) {
    if (sorted[k].isBreakawayRider || sorted[k].finished) continue;
    headM = sorted[k].distanceM;
    if (++n > GROUP_PLACE) break;
  }
  if (headM < 0) return;

  if (p.climbIdx >= 0) {
    const c = climbs[p.climbIdx];
    if (headM > c.endM) {
      p.climbIdx = -1;
      p.team = null;
      p.pullers.length = 0;
      p.press = 0;
      p.attacker = -1;
      p.reactAtSec.fill(Infinity);
    }
  }
  if (p.climbIdx < 0) {
    for (let i = 0; i < climbs.length; i++) {
      if (headM > climbs[i].startM - APPROACH_M && headM < climbs[i].startM + 40) {
        openClimb(p, riders, climbs, i, headM, opts);
        break;
      }
    }
    if (p.climbIdx < 0) return;
  }

  const climb = climbs[p.climbIdx];
  const isLast = p.climbIdx === climbs.length - 1;

  // The helpers: on the front until they are empty, then out of the race for the win
  for (let k = p.pullers.length - 1; k >= 0; k--) {
    const r = riders[p.pullers[k]];
    if (short(r) > PULLER_EMPTY && !r.finished && !r.isSpent && Math.abs(r.distanceM - headM) < 70) continue;
    p.easeUntilSec[p.pullers[k]] = nowSec + EASE_AFTER_SEC * 2;
    p.pullers.splice(k, 1);
  }
  const isOn = headM > climb.startM;
  const want = isOn && p.pullers.length > 0 && p.attacker < 0 ? (isLast ? (p.isPacedToTheTop ? PRESS_PLANNED : PRESS_LAST) : PRESS_EARLY) * (isMountain ? 0.6 : 1) : 0;
  p.press += (want - p.press) * Math.min(1, dtSec * 0.25);
  if (want > 0) p.pressSec += dtSec;
  if (isOn && !p.hasTold && p.team !== null && p.pullers.length > 0) {
    p.hasTold = true;
    say(`${riders[p.captain].teamCode} sets a hard pace for ${surname(riders[p.captain].name)} on the climb`);
  }

  if (p.attacker >= 0) {
    const a = riders[p.attacker];
    if (nowSec > p.attackEndSec || a.finished || short(a) < 0.08) {
      if (short(a) < 0.12) p.easeUntilSec[p.attacker] = nowSec + EASE_AFTER_SEC;
      p.attacker = -1;
      p.reactAtSec.fill(Infinity);
      // They look at each other for a moment before the next one goes
      p.nextAttackAtM = headM + 90 + random(p) * 260;
    }
  } else if (isOn && p.attacksLeft > 0 && headM > p.nextAttackAtM && !(isLast && p.isPacedToTheTop && p.pullers.length > 1) && climb.endM - headM > 120 && !opts.isBusy) {
    launch(p, riders, headM, isMountain, nowSec, say);
  }
}

function openClimb(p: ClimbPlay, riders: LiveRiderSimState[], climbs: readonly ClimbInfo[], idx: number, headM: number, opts: { isHillRace: boolean; isMountain: boolean }) {
  const isLast = idx === climbs.length - 1;
  const length = climbs[idx].endM - climbs[idx].startM;
  p.climbIdx = idx;
  p.hasTold = false;
  p.team = null;
  p.captain = -1;
  p.pullers.length = 0;
  p.attackedTeams.clear();
  const isKey = opts.isHillRace && (isLast || length > 1200);
  p.attacksLeft = isKey ? 1 + Math.floor(random(p) * (length > 1500 ? 3 : 2)) : random(p) < (opts.isHillRace ? 0.65 : 0.4) ? 1 : 0;
  if (p.fire > 1.3) p.attacksLeft++;
  else if (p.fire < 0.8 && !isLast) p.attacksLeft = 0;
  p.nextAttackAtM = climbs[idx].startM + length * (0.22 + random(p) * 0.45);
  const isPlanned = isLast && p.isPacedToTheTop;
  if (isPlanned) p.attacksLeft = 1;
  if (!isPlanned && random(p) > (isKey ? 0.85 : opts.isHillRace ? 0.55 : 0.3) * p.fire) return;

  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const cap = riders[i];
    if (cap.isPlayer || cap.isTeammate || cap.finished || cap.isBreakawayRider || Math.abs(cap.distanceM - headM) > 60) continue;
    let helpers = 0;
    for (let j = 0; j < riders.length; j++) if (canPull(riders[j], cap, headM) && j !== i) helpers++;
    if (helpers === 0) continue;
    const score = climbSkill(cap, opts.isMountain) + Math.min(2, helpers) * 1.5 + random(p) * 5;
    if (score <= bestScore) continue;
    bestScore = score;
    p.captain = i;
  }
  if (p.captain < 0) return;
  const cap = riders[p.captain];
  p.team = cap.teamId;
  const crew: number[] = [];
  for (let j = 0; j < riders.length; j++) if (j !== p.captain && canPull(riders[j], cap, headM)) crew.push(j);
  crew.sort((a, b) => climbSkill(riders[b], opts.isMountain) + riders[b].staminaPct * 0.1 - climbSkill(riders[a], opts.isMountain) - riders[a].staminaPct * 0.1);
  p.pullers.push(...crew.slice(0, isPlanned ? PLANNED_MEN : 2));
}

function canPull(r: LiveRiderSimState, captain: LiveRiderSimState, headM: number): boolean {
  return r.teamId === captain.teamId && !r.isStar && !r.finished && !r.isSpent && !r.isBreakawayRider && short(r) > 0.45 && Math.abs(r.distanceM - headM) < 70;
}

function launch(p: ClimbPlay, riders: LiveRiderSimState[], headM: number, isMountain: boolean, nowSec: number, say: (text: string) => void) {
  const isPlayerLeading = p.tour !== null && p.tour.leader >= 0 && p.tour.leader === p.tour.player;
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    // Nobody attacks his own man in the lead
    if (isPlayerLeading && r.isTeammate) continue;
    if (r.isPlayer || r.finished || r.isBreakawayRider || r.isSpent || r.isHelpingPlayer || p.pullers.includes(i)) continue;
    if (Math.abs(r.distanceM - headM) > REACH_M || short(r) < 0.4 || nowSec < p.easeUntilSec[i]) continue;
    const score = climbSkill(r, isMountain) + (i === p.captain ? 4 : 0) + (p.tour?.threats.includes(i) ? THREAT_SCORE : 0) - (p.attackedTeams.has(r.teamId) ? 5 : 0) + short(r) * 4 + random(p) * 5;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  p.attacksLeft--;
  if (best < 0) return;
  const a = riders[best];
  p.attacker = best;
  p.attacks++;
  p.attackedTeams.add(a.teamId);
  p.attackStartSec = nowSec;
  p.attackEndSec = nowSec + 24 + random(p) * 22;
  p.reactAtSec.fill(Infinity);
  let followers = 0;
  const leader = p.tour?.leader ?? -1;
  const skill = climbSkill(a, isMountain);
  for (let i = 0; i < riders.length && followers < 4; i++) {
    const r = riders[i];
    if (i === best || r.isPlayer || r.finished || r.isBreakawayRider || r.teamId === a.teamId || p.pullers.includes(i)) continue;
    if (Math.abs(r.distanceM - a.distanceM) > REACH_M || (i !== leader && climbSkill(r, isMountain) < skill - FOLLOW_SKILL) || short(r) < 0.35) continue;
    if (random(p) > 0.7 && i !== leader) continue;
    p.reactAtSec[i] = nowSec + 1.2 + random(p) * 3;
    followers++;
  }
  say(`${best === p.rivalIdx ? 'Your rival ' : a.isTeammate ? 'Your teammate ' : ''}${surname(a.name)} (${a.teamCode}) attacks on the climb!${overallNote(p.tour, best)}`);
}

/** What the race on this climb does to a rider's own climbing pace, as a share of FTP to add. */
export function climbExtra(p: ClimbPlay, riders: LiveRiderSimState[], i: number, nowSec: number): number {
  if (p.climbIdx < 0) return 0;
  const r = riders[i];
  if (nowSec < p.easeUntilSec[i]) return -0.12;
  if (i === p.attacker) {
    const t = nowSec - p.attackStartSec;
    return t < JUMP_SEC ? JUMP_PCT : HOLD_PCT + (JUMP_PCT - HOLD_PCT) * Math.max(0, 1 - (t - JUMP_SEC) / 6);
  }
  if (p.attacker >= 0 && nowSec >= p.reactAtSec[i]) {
    if (short(r) < 0.1) return 0;
    const behindM = riders[p.attacker].distanceM - r.distanceM;
    return behindM > 40 ? 0.03 : Math.max(0, Math.min(0.5, HOLD_PCT - 0.02 + (behindM - 2) * 0.05));
  }
  if (p.press <= 0.002) return 0;
  const front = p.pullers.length > 0 ? riders[p.pullers[0]].distanceM : r.distanceM;
  const behindM = front - r.distanceM;
  // Those on the wheels are dragged along until the short reserve says no
  return behindM > -8 && behindM < 45 && short(r) > 0.15 ? p.press : 0;
}
