import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { RaceDirector } from '../../engine/raceDirector';
import { LiveRiderSimState } from '../../types/game';
import { RaceSession } from './raceSession';

/** What the player did about the break, for the coach's objectives. */
export function createBreakawayLog(session: RaceSession, stepMetrics: PelotonStepMetrics, director: RaceDirector | undefined, startGapSec: number) {
  let minBreakGapAfterFormed = session.breakawayFormed ? startGapSec : 999;
  let playerInBreakSec = 0;
  let chaseWorkSec = 0;
  let prevFrontSec = 0;
  let hasBeenTold = false;

  /** Every physics step of a road race. */
  const tick = (player: LiveRiderSimState, dtSec: number) => {
    const frontSec = player.frontTimeSec ?? 0;
    if (stepMetrics.isBreakEstablished) chaseWorkSec += frontSec - prevFrontSec;
    prevFrontSec = frontSec;
    if (stepMetrics.isPlayerInBreak) playerInBreakSec += dtSec;
    if (stepMetrics.isBreakEstablished && director?.isBreakAnnounced) hasBeenTold = true;
  };
  const readBreakaway = () => {
    const isCaught = session.breakawayFormed && !stepMetrics.isBreakEstablished;
    if (stepMetrics.breakawayCount === 0) {
      return {
        formed: session.breakawayFormed,
        isAnnounced: false,
        currentGapSec: 0,
        minGapAfterFormedSec: session.breakawayFormed ? 0 : 999,
        playerInBreakSec,
        isCaught,
      };
    }
    const gapSec = stepMetrics.breakawayGapSec;
    // Short-lived attacks do not count: only a break the bunch has let go
    if (gapSec >= 11 && stepMetrics.isBreakEstablished) session.breakawayFormed = true;
    if (session.breakawayFormed) {
      minBreakGapAfterFormed = Math.min(minBreakGapAfterFormed, gapSec);
    }
    return {
      formed: session.breakawayFormed,
      isAnnounced: stepMetrics.isBreakEstablished && !!director?.isBreakAnnounced,
      currentGapSec: gapSec,
      minGapAfterFormedSec: minBreakGapAfterFormed,
      playerInBreakSec,
      isCaught,
    };
  };
  const context = (avgPowerPct: number, behindBunchM: number) => ({
    ...readBreakaway(),
    hasBeenTold,
    movesJoined: (director?.attacksFollowed ?? 0) + (director?.attacksLaunched ?? 0),
    chaseWorkSec,
    avgPowerPct,
    behindBunchM,
  });
  return { tick, context };
}
