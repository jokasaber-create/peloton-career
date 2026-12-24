import { LiveRiderSimState } from '../types/game';
import { RaceDirector, surname } from './raceDirector';

export type CrackNews =
  | { kind: 'dropped'; names: string[]; isRival: boolean; isLeader: boolean }
  | { kind: 'over'; names: string[]; groupSize: number; isBreakAhead: boolean };

const CHECK_SEC = 1;
/** The head of the race is the fifth rider outside the break, as for the attacks on the climbs. */
const HEAD_PLACE = 5;
const WITH_M = 10;
const DROPPED_M = 30;
const MIN_GRADE_PCT = 2;
const PLAYER_WITH_M = 20;
const FINALE_M = 200;
/** Two who go this close together share a line. */
const SHARE_SEC = 5;
const SPACING_SEC = 20;
const MAX_PER_CLIMB = 2;
const MAX_PER_RACE = 4;
const OVER_AFTER_SEC = 5;
/** Older than this it is no news any more. */
const OVER_UNTIL_SEC = 15;
const OVER_MIN_LEFT_M = 3000;
const OVER_MISSING_M = 60;
const OVER_QUIET_SEC = 8;
const MAX_OVER = 2;
const GROUP_GAP_M = 18;

/**
 * Tells which big names lose the front group on a climb. It only looks: the race goes on the same with or without it.
 * Runs with the HUD.
 */
export class CrackWatch {
  private nextSec = 0;
  private climb = -1;
  private lines = 0;
  private climbLines = 0;
  private overLines = 0;
  private lastSec = -Infinity;
  private crestSec: number | null = null;
  /** Been with the head of the race on this climb; a man out of the break has not. */
  private readonly wasWith: Uint8Array;
  private readonly wasInBreak: Uint8Array;
  private readonly isTold: Uint8Array;
  private waiting: number[] = [];
  private waitingSince = 0;

  constructor(private readonly d: RaceDirector, private readonly riders: LiveRiderSimState[], private readonly totalM: number) {
    this.wasWith = new Uint8Array(riders.length);
    this.wasInBreak = new Uint8Array(riders.length);
    this.isTold = new Uint8Array(riders.length);
  }

  update(nowSec: number): CrackNews | null {
    if (nowSec < this.nextSec || this.d.climbs.length === 0) return null;
    this.nextSec = nowSec + CHECK_SEC;
    const player = this.riders[this.d.playerIdx];
    const byPlace = this.riders.filter((r) => !r.isBreakawayRider && !r.finished).sort((a, b) => b.distanceM - a.distanceM);
    const headM = byPlace[Math.min(HEAD_PLACE, byPlace.length) - 1]?.distanceM;
    if (!player || player.finished || headM === undefined) return null;
    const isPlayerThere = !this.d.playerInBreak && player.distanceM > headM - PLAYER_WITH_M;

    const climb = this.d.climbs.findIndex((c) => headM >= c.startM && headM < c.endM);
    if (climb >= 0) {
      if (climb !== this.climb) this.open(climb);
      return this.onClimb(nowSec, headM, player, isPlayerThere);
    }
    if (this.climb < 0) return null;
    this.crestSec ??= nowSec;
    const sinceSec = nowSec - this.crestSec;
    if (sinceSec < OVER_AFTER_SEC || nowSec - this.lastSec < OVER_QUIET_SEC) return null;
    this.climb = -1;
    this.crestSec = null;
    if (sinceSec > OVER_UNTIL_SEC || !isPlayerThere || this.totalM - player.distanceM < OVER_MIN_LEFT_M || this.overLines >= MAX_OVER) return null;
    const missing = this.riders.map((_, i) => i).filter((i) => this.isCaptain(i) && this.isOther(i) && headM - this.riders[i].distanceM > OVER_MISSING_M);
    if (missing.length === 0) return null;
    let groupSize = 0;
    for (let k = 0; k < byPlace.length && (k === 0 || byPlace[k - 1].distanceM - byPlace[k].distanceM <= GROUP_GAP_M); k++) groupSize++;
    if (groupSize < HEAD_PLACE) return null;
    this.overLines++;
    this.lastSec = nowSec;
    return { kind: 'over', names: [this.name(this.byWeight(missing)[0])], groupSize, isBreakAhead: this.d.frontCount > 0 };
  }

  private open(climb: number) {
    this.climb = climb;
    this.crestSec = null;
    this.climbLines = 0;
    this.waiting = [];
    this.wasWith.fill(0);
    this.wasInBreak.fill(0);
  }

  private onClimb(nowSec: number, headM: number, player: LiveRiderSimState, isPlayerThere: boolean): CrackNews | null {
    for (let i = 0; i < this.riders.length; i++) {
      const r = this.riders[i];
      if (r.isBreakawayRider) this.wasInBreak[i] = 1;
      const behindM = headM - r.distanceM;
      if (behindM < WITH_M && !this.wasInBreak[i]) this.wasWith[i] = 1;
      if (!isPlayerThere || !this.wasWith[i] || this.isTold[i] || behindM <= DROPPED_M || r.gradePct <= MIN_GRADE_PCT || !this.isBig(i)) continue;
      this.isTold[i] = 1;
      if (this.waiting.length === 0) this.waitingSince = nowSec;
      this.waiting.push(i);
    }
    if (this.waiting.length === 0 || nowSec - this.waitingSince < SHARE_SEC) return null;
    // Whoever has fought his way back in the meantime is not dropped
    const gone = this.byWeight(this.waiting.filter((i) => !this.riders[i].finished && headM - this.riders[i].distanceM > DROPPED_M)).slice(0, 2);
    this.waiting = [];
    if (gone.length === 0 || !isPlayerThere || this.totalM - player.distanceM < FINALE_M) return null;
    if (this.climbLines >= MAX_PER_CLIMB || this.lines >= MAX_PER_RACE || nowSec - this.lastSec < SPACING_SEC) return null;
    this.climbLines++;
    this.lines++;
    this.lastSec = nowSec;
    return { kind: 'dropped', names: gone.map((i) => this.name(i)), isRival: gone[0] === this.d.rivalIdx, isLeader: gone[0] === this.d.tour?.leader };
  }

  private name(i: number) {
    return surname(this.riders[i].name);
  }

  private isOther(i: number) {
    const r = this.riders[i];
    return !r.isPlayer && !r.isTeammate && !r.finished;
  }

  private isCaptain(i: number) {
    return this.d.plans.some((p) => p.captain === i && p.wish === 'finish');
  }

  private isBig(i: number) {
    return this.isOther(i) && (!!this.riders[i].isStar || i === this.d.rivalIdx || i === this.d.tour?.leader || this.isCaptain(i));
  }

  /** The names that mean most to the player first. */
  private byWeight(list: number[]) {
    const weight = (i: number) => (i === this.d.rivalIdx ? 4 : 0) + (i === this.d.tour?.leader ? 3 : 0) + (this.isCaptain(i) ? 2 : 0) + (this.riders[i].isStar ? 1 : 0);
    return [...list].sort((a, b) => weight(b) - weight(a));
  }
}
