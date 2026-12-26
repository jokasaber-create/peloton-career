import { LiveRiderSimState } from '../../types/game';
import { MOVE_NONE } from '../raceDirector';

/** Run-in to a flat finish: how near the line, and how close behind the player, the rival sits. */
export const RIVAL_WHEEL_FROM_M = 2000;
export const RIVAL_WHEEL_GAP_M = 2.4;
const RIVAL_WHEEL_REACH_M = 25;
/** What he can give to answer a jump, and the gap at which he lets the player go. */
export const RIVAL_JUMP_PCT = 2.8;
export const RIVAL_LOST_M = 30;

/** He looks for the wheel in front of him, he does not wait for a player who is behind. */
export function canTakeWheel(rival: LiveRiderSimState, player: LiveRiderSimState, move: number): boolean {
  const behindM = player.distanceM - rival.distanceM;
  return !rival.finished && !rival.isSpent && !rival.isBreakawayRider && move === MOVE_NONE && behindM > -3 && behindM < RIVAL_WHEEL_REACH_M;
}
