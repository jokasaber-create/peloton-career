import { HelperJob, LiveRiderSimState, MateLive, TeamOrder } from '../../types/game';

/**
 * What a taught helper is better at. He is no stronger: at his own job the same work takes less out of him, so he stays
 * longer, and he is the first one asked. His energy still decides when it is over.
 */

/** Share of the cost he saves at his own job, by level. */
export const MATE_SAVES = [0, 0.15, 0.28, 0.4];
/** The order in which they are listed everywhere. */
export const JOB_ORDER: readonly HelperJob[] = ['leadout', 'climbs', 'flat', 'captain'];
/** The lead-out man is kept out of a chase, unless the others have this many energy points less. */
const SPARED = 25;
/** Among those with even legs the engine takes the turn, worth one step of 8 energy points. */
const CHASE_STEP = 10;
/** Energy points by which he goes before others in the choice for his job. */
const FIRST_CHOICE = 30;
/** He starts and stops helping with this much less energy left, for each level. */
const GIVES_MORE_PCT = 4;
/** A road captain keeps at it for longer and comes from further away, for each level. */
const CAPTAIN_SEC = 15;
const CAPTAIN_REACH_M = 12;
/** He knows the way through the bunch, so he gains this much more on it. It is paid from his legs, and the player has to follow. */
const CAPTAIN_GAIN_MS = 0.15;
/** Steeper than this it is work for the climber. */
const UPHILL_PCT = 2.5;

export const newMate = (job: HelperJob, level: number): MateLive => ({ job, level, chaseSec: 0, paceSec: 0, broughtBack: 0, upFrom: 0, upTo: 0, trainSec: 0, swungOffAtM: null });

type Rider = Pick<LiveRiderSimState, 'mate'>;

const levelAt = (r: Rider, job: HelperJob): number => (r.mate !== undefined && r.mate.job === job ? r.mate.level : 0);

/** Who paces the player back: a climber uphill, the engine everywhere else. */
export const paceJob = (gradePct: number): HelperJob => (gradePct >= UPHILL_PCT ? 'climbs' : 'flat');

export const firstChoice = (r: Rider, job: HelperJob): number => (levelAt(r, job) > 0 ? FIRST_CHOICE : 0);
/** Who is sent when the player calls a chase, in energy points. */
export const chaseChoice = (r: Rider): number => firstChoice(r, 'flat') - (levelAt(r, 'leadout') > 0 ? SPARED : 0);
/** The same for the turns on the front, on the scale of `giveDuties`. */
export const chaseTurnChoice = (r: Rider): number => (levelAt(r, 'flat') > 0 ? CHASE_STEP : levelAt(r, 'leadout') > 0 ? -3 * CHASE_STEP : 0);
export const givesMorePct = (r: Rider, job: HelperJob): number => levelAt(r, job) * GIVES_MORE_PCT;
export const captainExtraSec = (r: Rider): number => levelAt(r, 'captain') * CAPTAIN_SEC;
export const captainExtraGainMs = (r: Rider): number => levelAt(r, 'captain') * CAPTAIN_GAIN_MS;
export const captainExtraReachM = (r: Rider): number => levelAt(r, 'captain') * CAPTAIN_REACH_M;

/** The share of his effort a helper is spared right now, 0 unless he is doing the job he was taught. */
export function savesNow(r: LiveRiderSimState, order: TeamOrder, isEscort: boolean): number {
  if (r.mate === undefined) return 0;
  const work: HelperJob | null = r.isHelpingPlayer ? paceJob(r.gradePct)
    : isEscort ? 'captain'
    : r.isChasePulling ? 'flat'
    : order === 'leadout' && r.leadoutPeelSide === undefined ? 'leadout'
    : null;
  return work === null ? 0 : MATE_SAVES[levelAt(r, work)];
}
