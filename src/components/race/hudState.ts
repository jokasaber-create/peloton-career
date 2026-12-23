import { CoachObjective, LiveRiderSimState } from '../../types/game';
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
  relGapSec: number;
  wkg: number;
  position: number;
}

export interface TeammateRow {
  id: string;
  lastName: string;
  energyPct: number;
  state: EnergyState;
  job: TeammateJob;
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
  power3sW: number;
  avgPowerW: number;
  workKj: number;
  riderCount: number;
  markerDots: Array<{ id: string; distanceM: number; isBreakaway: boolean }>;
  objectives: CoachObjective[];
  breakawayCount: number;
  gapToBreakSec: number;
  closingSecPerKm: number | null;
  playerToBreakM: number | null;
  pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
  nearestAheadM: number | null;
  windArrowDeg: number;
  windRelLabel: 'HEAD' | 'TAIL' | 'CROSS';
  nearbyRiders: NearbyRider[];
  teammates: TeammateRow[];
  isBreakEstablished: boolean;
  isPlayerInBreak: boolean;
  chasingTeamCode: string | null;
  nextLineLabel: string | null;
  nextLineType: 'sprint' | 'kom' | 'split' | 'flamme' | null;
  nextLineDistM: number;
  climbAheadPct: number | null;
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
    rewardText: string;
    inZone: boolean;
    progressPct: number;
  };
  calInfo?: {
    label: string;
    cue: string;
    leftSec: number;
    phaseIdx: number;
    phaseCount: number;
    peak6s: number;
    avg20m: number;
    targetWatts: number;
    canFinishEarly: boolean;
  };
}
