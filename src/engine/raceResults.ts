import { LiveRiderSimState, RaceResultEntry } from '../types/game';
import { GapClock } from './gapClock';

export interface RaceResultsInput {
  riders: LiveRiderSimState[];
  gapClock: GapClock;
  elapsedSec: number;
  playerNationality: string;
  playerAvgWatts: number;
}

/**
 * Final classification, taken the moment the player finishes. Riders still on the road are placed by
 * projecting their pace relative to the winner over the road that is left, so times always grow down the table.
 */
export function buildRaceResults(input: RaceResultsInput): RaceResultEntry[] {
  const { riders, gapClock, elapsedSec } = input;
  const ranked = [...riders].sort((a, b) => a.position - b.position);
  const winnerSec = ranked[0]?.finished ? ranked[0].finishTimeSec : elapsedSec;
  let prevSec = winnerSec;

  return ranked.map((r) => {
    // Lead's time over the road this rider has done, and how much slower the rider covered it
    const gapNowSec = gapClock.lead.secondsSincePassage(r.distanceM, elapsedSec);
    const leadSec = Math.max(winnerSec * 0.1, elapsedSec - gapNowSec);
    const projectedSec = winnerSec + gapNowSec * (winnerSec / leadSec);
    const timeSec = Math.max(prevSec, r.finished ? r.finishTimeSec : projectedSec);
    prevSec = timeSec;
    return {
      riderId: r.id,
      name: r.name,
      teamId: r.teamId,
      teamCode: r.teamCode,
      nationality: r.isPlayer ? input.playerNationality : 'PRO',
      position: r.position,
      timeSec,
      gapSec: timeSec - winnerSec,
      avgWatts: r.isPlayer ? input.playerAvgWatts : r.powerW,
      sprintPoints: r.sprintPoints,
      komPoints: r.komPoints,
      isPlayer: r.isPlayer,
      isTeammate: r.isTeammate,
    };
  });
}
