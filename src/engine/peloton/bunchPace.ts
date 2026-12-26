import { LiveRiderSimState } from '../../types/game';
import { MOVE_NONE, RaceDirector } from '../raceDirector';

/** Room to the next rider that has to be closed, how far he looks for him, and the most he gives for it. */
export const HOLE_AFTER_SEC = 8;
export const HOLE_FROM_M = 2.8;
export const HOLE_REACH_M = 40;
/** Downhill the group that came over the top together also counts further up the road. */
export const HOLE_DESCENT_REACH_M = 40;
export const HOLE_DESCENT_PCT = -1.5;
export const HOLE_MAX_GRADE_PCT = 2.5;
export const HOLE_MAX_PCT = 1.15;
export const DESCENT_WAIT_FROM_M = 8;
export const DESCENT_WAIT_TO_M = 60;
export const DESCENT_WAIT_PCT = 0.45;

/** Somebody of the bunch, as opposed to a man on the attack or a player who has ridden off the front. */
export function isInBunch(r: LiveRiderSimState, director: RaceDirector | undefined, idx: number, pelotonDistM: number): boolean {
  return !r.finished && !r.isBreakawayRider && (!director || director.move[idx] === MOVE_NONE) && r.distanceM < pelotonDistM + (r.isPlayer ? 8 : 35);
}

/** Nobody is pushed along by the riders behind him, so whoever is in the wind has to set the pace himself. */
const FRONT_PULL = 1.17;
const FRONT_PULL_TO_PCT = 1.02;
const FRONT_PULL_LEAST = 1.08;
const FRONT_PULL_TOWED = 1.24;
/** Clear of the others he waits instead. */
const FRONT_WAIT_FROM_M = 16;

/** Pace of a man without a wheel, `aheadM` in front of the middle of the bunch. Hard tempo is left to the teams that want it. */
export function frontPullPct(basePct: number, aheadM: number, isTowed: boolean): number {
  if (isTowed) return basePct * FRONT_PULL_TOWED;
  return aheadM > FRONT_WAIT_FROM_M ? basePct : Math.max(basePct * FRONT_PULL_LEAST, Math.min(FRONT_PULL_TO_PCT, basePct * FRONT_PULL));
}
/** This far behind the bunch a rider is on his own and looks for others to share the wind with. */
export const OFF_BACK_M = 22;
export const OFF_BACK_WHEEL_M = 2.1;
/** What the man in the wind gives while the bunch is still in sight. */
export const OFF_BACK_PULL_PCT = 1.32;
export const OFF_BACK_SIGHT_M = 180;

/** This far behind the middle of the bunch a rider has lost it. */
export const OUT_OF_BUNCH_M = 42;
