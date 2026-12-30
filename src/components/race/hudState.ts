import { CoachObjective, LiveRiderSimState } from '../../types/game';
import { FreeRideLive } from '../../engine/career';
import { FreeRideSegmentHud } from '../../engine/freeRideSegments';
import { GapTrendLabel } from '../../engine/gapTrend';
import { PaceState } from '../../engine/pacing';
import { NextAction, Situation } from '../../engine/raceHud';
import { EnergyState, TeammateJob } from '../../engine/teamEnergy';

export interface NearbyRider {
  id: string;
  teamCode: string;
  lastName: string;
  isPlayer: boolean;
  isTeammate: boolean;
  isPulling: boolean;
  isLeadout?: boolean;
  isBreakaway?: boolean;
  isRival?: boolean;
  isStar?: boolean;
  jersey?: 'none' | 'yellow' | 'green' | 'polka' | 'leader';
  relGapSec: number;
  distDeltaM: number;
  groupLabel: LiveRiderSimState['groupLabel'];
  wkg: number;
  position: number;
}

export interface TeammateRow {
  id: string;
  lastName: string;
  energyPct: number;
  /** Long reserve, for a day of work. */
  enginePct: number;
  /** Short reserve, for pulls above threshold and sprints. */
  punchPct: number;
  state: EnergyState;
  job: TeammateJob;
  /** Metres ahead of the player, minus behind. */
  aheadM: number;
}

export interface PaceHud {
  title: string;
  lowW: number;
  highW: number;
  state: PaceState;
  /** Where the current power sits, 0-1 across a scale with the target band in the middle. */
  needle: number;
}

/** Everything the race screen shows, pushed about six times a second from the game loop. */
export interface HudState {
  elapsedSec: number;
  distanceTotalM: number;
  player: LiveRiderSimState;
  /** The ride stands still until power comes in, so there are no numbers for the legs yet. */
  isWaiting: boolean;
  /** Said while the player's signature counts, such as "CLIMBER +3%". */
  signature: string | null;
  power3sW: number;
  rawPowerW: number;
  rawPower3sW: number;
  avgPowerW: number;
  liveNpW: number | null;
  sprintPeakW?: number;
  gear?: { front: number; frontCount: number; rear: number; rearCount: number } | null;
  powerTrace: number[];
  workKj: number;
  riderCount: number;
  markerDots: Array<{ id: string; distanceM: number; isBreakaway: boolean }>;
  objectives: CoachObjective[];
  breakawayCount: number;
  gapToBreakSec: number;
  /** How the gap from the bunch to the break develops; null in its first minute. */
  breakTrend: GapTrendLabel | null;
  /** The same for the player on the way across. */
  bridgeTrend: GapTrendLabel | null;
  playerToBreakM: number | null;
  pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
  nearestAheadM: number | null;
  windArrowDeg: number;
  windMs: number;
  windRelLabel: 'HEAD' | 'TAIL' | 'CROSS';
  crosswind: number;
  isInGutter: boolean;
  nearbyRiders: NearbyRider[];
  teammates: TeammateRow[];
  isBreakEstablished: boolean;
  isPlayerInBreak: boolean;
  chasingTeamCode: string | null;
  nextLineLabel: string | null;
  nextLineType: 'sprint' | 'kom' | 'split' | 'flamme' | null;
  nextLineDistM: number;
  /** Time trial: seconds behind (+) or ahead (-) of the best rival at this point of the road. */
  gapToBestSec: number | null;
  situation: Situation | null;
  action: NextAction | null;
  pace: PaceHud | null;
  woInfo?: {
    label: string;
    cue: string;
    leftSec: number;
    targetWatts: number;
    targetCadence: number;
    idx: number;
    count: number;
    compliancePct: number;
    inZone: boolean;
    progressPct: number;
    mode: 'erg' | 'free';
    biasPct: number;
    ergEnabled: boolean;
    countdown: number | null;
    nextLabel: string | null;
    nextWatts: number | null;
    nextMode: 'erg' | 'free' | null;
    nextSec: number;
    intervals: Array<{
      label: string;
      durationSec: number;
      pct: number;
      pctEnd?: number;
      mode?: 'erg' | 'free';
    }>;
  };
  /** Set on a Free Ride, which has its own card in place of the workout one. */
  freeRide?: FreeRideLive & {
    elapsedSec: number;
    cue: string;
    /** The next optional sprint, or the one going on. */
    sprint: { label: string; sec: number; isNow: boolean } | null;
    segment?: FreeRideSegmentHud | null;
    nextSegment?: { name: string; kind: 'sprint' | 'kom'; distToStartM: number } | null;
    /** On a route ridden before: seconds behind the best ride, below zero ahead, and where that ride was by now. */
    routeGapSec: number | null;
    routeBestDistM: number | null;
  };
  calInfo?: {
    label: string;
    cue: string;
    leftSec: number;
    phaseIdx: number;
    phaseCount: number;
    kind: 'easy' | 'sprint' | 'steady';
    /** 5 to 1 before a hard block that is called `nextLabel`. */
    countdown: number | null;
    nextLabel: string;
    nextSec: number;
    peak6s: number;
    blockAvgW: number;
    blockSec: number;
    targetWatts: number;
    /** What the button to stop now will save; null while it is too early to stop. */
    finishText: string | null;
    canSave: boolean;
  };
  startBox?: {
    leftSec: number;
    totalSec: number;
    stageName: string;
    bullets: string[];
    radioLine: string;
    countdown: number | null;
  };
  chaserSummary?: {
    label: string;
    gapSec: number;
    distM: number;
    count: number;
  };
  rivalWatch?: RivalWatchHud | null;
}

export interface RivalWatchHud {
  id: string;
  name: string;
  teamCode: string;
  position: number;
  gapSec: number;
  distDeltaM: number;
  status: 'ATTACKING' | 'IN BREAK' | 'AHEAD' | 'ALONGSIDE' | 'BEHIND';
}
