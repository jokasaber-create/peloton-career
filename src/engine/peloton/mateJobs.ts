import { HelperJob, LiveRiderSimState, MateLive, TeamOrder } from '../../types/game';

/**
 * What a taught helper is better at. He is no stronger: at his own job the same work takes less out of him, so he stays
 * longer, and he is the first one asked. His energy still decides when it is over.
 */

/** Share of the cost he saves at his own job, by level. */
const SAVES = [0, 0.15, 0.28, 0.4];
/** Energy points by which he goes before others in the choice for his job. */
const FIRST_CHOICE = 30;
/** He starts and stops helping with this much less energy left, for each level. */
const GIVES_MORE_PCT = 4;
/** A road captain keeps at it for longer and comes from further away, for each level. */
const CAPTAIN_SEC = 15;
const CAPTAIN_REACH_M = 12;
/** Steeper than this it is work for the climber. */
const UPHILL_PCT = 2.5;

export const newMate = (job: HelperJob, level: number): MateLive => ({ job, level, chaseSec: 0, paceSec: 0, broughtBack: 0, upFrom: 0, upTo: 0, trainSec: 0, swungOffAtM: null });

type Rider = Pick<LiveRiderSimState, 'mate'>;

const levelAt = (r: Rider, job: HelperJob): number => (r.mate !== undefined && r.mate.job === job ? r.mate.level : 0);

/** Who paces the player back: a climber uphill, the engine everywhere else. */
export const paceJob = (gradePct: number): HelperJob => (gradePct >= UPHILL_PCT ? 'climbs' : 'flat');

export const firstChoice = (r: Rider, job: HelperJob): number => (levelAt(r, job) > 0 ? FIRST_CHOICE : 0);
export const givesMorePct = (r: Rider, job: HelperJob): number => levelAt(r, job) * GIVES_MORE_PCT;
export const captainExtraSec = (r: Rider): number => levelAt(r, 'captain') * CAPTAIN_SEC;
export const captainExtraReachM = (r: Rider): number => levelAt(r, 'captain') * CAPTAIN_REACH_M;

/** The share of his effort a helper is spared right now, 0 unless he is doing the job he was taught. */
export function savesNow(r: LiveRiderSimState, order: TeamOrder, isEscort: boolean): number {
  if (r.mate === undefined) return 0;
  const work: HelperJob | null = r.isHelpingPlayer ? paceJob(r.gradePct)
    : isEscort ? 'captain'
    : r.isChasePulling ? 'flat'
    : order === 'leadout' && r.leadoutPeelSide === undefined ? 'leadout'
    : null;
  return work === null ? 0 : SAVES[levelAt(r, work)];
}
