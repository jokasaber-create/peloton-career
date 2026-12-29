import { PlayerGroups } from '../../engine/groups';
import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { describeClimb, describeDropped, describeFinale, FINALE_GROUPS_M, Situation } from '../../engine/raceHud';
import { LiveRiderSimState } from '../../types/game';

/** How the top bar names the group: the same verdict on a lost bunch as in the pill and the advice. */
export function readGroupLabel(player: LiveRiderSimState, isDropped: boolean): LiveRiderSimState['groupLabel'] {
  if (isDropped) return 'Dropped';
  return player.groupLabel === 'Dropped' ? 'Peloton' : player.groupLabel;
}

/** The pill at the top of a road race: what is going on around the player. Null leaves the place to the break. */
export function readSituation(player: LiveRiderSimState, groups: PlayerGroups, m: PelotonStepMetrics, leftM: number, isPaced: boolean, isDropped: boolean): Situation | null {
  if (leftM < FINALE_GROUPS_M) return describeFinale(groups, leftM);
  if (isPaced && !m.isPlayerInBreak && player.gradePct >= 4) return describeClimb(groups);
  return isDropped ? describeDropped(groups) : null;
}
