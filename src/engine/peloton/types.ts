import { LiveRiderSimState, RiderCalibration, RiderRole, StageDefinition, TeamOrder } from '../../types/game';
import { CourseSpline } from '../CourseSpline';
import { GapClock } from '../gapClock';
import { AbilityMultipliers, computeEquipmentStats } from '../physiology';
import { SignatureState } from '../signature';

export interface PelotonStepMetrics {
  breakawayCount: number;
  /** Seconds since the front of the break passed the point where the bunch is now. */
  breakawayGapSec: number;
  pelotonDist: number;
  pelotonSpeedMs: number;
  maxBreakDist: number;
  pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
  activeAttackerName?: string;
  /** Metres from the player to the nearest breakaway rider ahead; null unless the player is bridging across. */
  playerToBreakM?: number | null;
  /** The same bridge in seconds, to the front of the break. */
  playerToBreakSec?: number | null;
  /** A break has been let go and is still up the road, as opposed to a passing attack. */
  isBreakEstablished?: boolean;
  /** The player is riding in that break. */
  isPlayerInBreak?: boolean;
  /** Team doing the work at the front of the bunch. */
  chasingTeamCode?: string;
  /** Crosswind strength, 0-1, and whether the player is too far back in the line to find shelter from it. */
  crosswind?: number;
  isPlayerInGutter?: boolean;
  /** How far the line is stretched where the player rides, 0-1. */
  playerStretch?: number;
}

export interface PelotonStepContext {
  riders: LiveRiderSimState[];
  spline: CourseSpline;
  stage: StageDefinition;
  calibration: RiderCalibration;
  abilitiesMult: AbilityMultipliers;
  equipmentStats: ReturnType<typeof computeEquipmentStats>;
  fitness?: number;
  elapsedSec: number;
  dtSec: number;
  playerRawWatts: number;
  playerCadenceRpm: number;
  playerHrBpm: number;
  playerLateralSteer: number; // -1..1
  teamOrder?: TeamOrder;
  playerRole?: RiderRole;
  /** How far the rest of the field has come towards a top bike and top skills, 0-1. */
  fieldProgress?: number;
  linesCrossed: Set<string>;
  onLineCrossed?: (lineId: string, label: string, type: string, rider: LiveRiderSimState, rankAtLine: number) => void;
  lineCrossCounts: Record<string, number>;
  outMetrics?: PelotonStepMetrics;
  /** What the player is best at, one per race and owned by the caller. */
  signature?: SignatureState;
  /** Owned by the caller, one per race. Without it gaps fall back to distance over current speed. */
  gapClock?: GapClock;
}
