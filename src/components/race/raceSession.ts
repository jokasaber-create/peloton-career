import { GapClock } from '../../engine/gapClock';
import { CoachObjective } from '../../types/game';

export interface CrosswindCall {
  label: string;
  startM: number;
  isAnnounced: boolean;
}

/**
 * The parts of a running ride that change and that several modules share. One object for the whole ride: read
 * the fields when they are needed and never keep a copy, because the gap clock and the objectives are replaced on the way.
 */
export interface RaceSession {
  elapsedSec: number;
  /** Wall clock that follows the physics, for the recorded activity. */
  simWallMs: number;
  /** Races only; a new one starts at the flag drop. */
  gapClock: GapClock | undefined;
  objectives: CoachObjective[];
  komBestRank: number | null;
  sprintBestRank: number | null;
  /** A break has been let go at some point. */
  breakawayFormed: boolean;
  crosswinds: CrosswindCall[];
  /** Has lost the bunch for good, as the race screen sees it. */
  isPlayerDropped: boolean;
  wasOnBridge: boolean;
  lastAttackerName: string | undefined;
  lastAttackerId: string | null;
  lastRawWatts: number;
  // Trainer load, also needed while the ride stands still
  lastTargetErgWatts: number;
  lastActiveIvMode: 'erg' | 'free';
  lastSelfPaced: boolean;
  justResumedBle: boolean;
  /** After a pause the load comes back over a few seconds, not all at once on cold legs. */
  ergResumeSec: number;
  // What the coach has said
  hasBriefed: boolean;
  calledThreeKm: boolean;
  startBoxRadioLine: string;
}

export function createRaceSession(objectives: CoachObjective[], gapClock: GapClock | undefined): RaceSession {
  return {
    elapsedSec: 0,
    simWallMs: Date.now(),
    gapClock,
    objectives,
    komBestRank: null,
    sprintBestRank: null,
    breakawayFormed: false,
    crosswinds: [],
    isPlayerDropped: false,
    wasOnBridge: false,
    lastAttackerName: undefined,
    lastAttackerId: null,
    lastRawWatts: 0,
    lastTargetErgWatts: 0,
    lastActiveIvMode: 'erg',
    lastSelfPaced: false,
    justResumedBle: false,
    ergResumeSec: -Infinity,
    hasBriefed: false,
    calledThreeKm: false,
    startBoxRadioLine: '',
  };
}
