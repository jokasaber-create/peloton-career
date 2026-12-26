import { LiveRiderSimState, StageDefinition, TeamOrder } from '../../types/game';
import { CourseSpline } from '../CourseSpline';
import { RaceDirector } from '../raceDirector';
import { ClimbField } from './climbPace';
import { PelotonStepContext, PelotonStepMetrics } from './types';

/** What one tick knows about the race as a whole. Filled in from the top down by `prepareTick`, and read by everything after it. */
export interface Tick {
  ctx: PelotonStepContext;
  riders: LiveRiderSimState[];
  spline: CourseSpline;
  stage: StageDefinition;
  /** Not in a time trial. */
  director: RaceDirector | undefined;
  playerRef: LiveRiderSimState | null;
  elapsedSec: number;
  dtSec: number;
  tickStartSec: number;
  totalDist: number;
  isTT: boolean;
  isHills: boolean;
  playerFtpWkg: number;
  player6sWkg: number;
  fieldProgress: number;
  /** The order the team acts on, which is not always the one that was given. */
  teamOrder: TeamOrder;
  playerIsAway: boolean;
  leaderDist: number;
  /** Place on the road of the rider who stands for the bunch, with his distance and speed. */
  pelotonAnchorIdx: number;
  pelotonDist: number;
  pelotonSpeedMs: number;
  climbGroupDist: number;
  raceProgress: number;
  breakawayCountPre: number;
  pelotonTempoMult: number;
  pelotonPaceLabel: NonNullable<PelotonStepMetrics['pelotonPaceLabel']>;
  upcomingLine: StageDefinition['lines'][number] | undefined;
  isPlayerOrderedChase: boolean;
  isChasing: boolean;
  isFinale: boolean;
  distToFinish: number;
  finaleM: number;
  /** Sectors that decide the race, and all of them. */
  pave: { fromKm: number; toKm: number }[] | null;
  stones: { fromKm: number; toKm: number }[];
  isOnOpenRoad: boolean;
  /** Room between the player and the last man of his train. */
  trainGapM: number;
  climbGroupChasing: boolean;
  climbField: ClimbField;
  /** Top of the last climb of a race that ends flat after it, otherwise 0. */
  lastTopM: number;
  isBunchTowed: boolean;
  /** How much the bunch closes its own small gaps, 0-1. */
  holdTogether: number;
  trains: RaceDirector['rivalTrains'] | null;
  ownTrainLaneM: number | null;
  isRivalOnWheel: boolean;
  isRivalFollowing: boolean;
  breakLead: number;
  breakSlotCount: number;
  chaseCount: number;
  /** Team places of the two mates who pull now. */
  chaseLeadA: number;
  chaseLeadB: number;
  /** From this lead on the break saves its legs; longer races allow bigger gaps. */
  breakEaseM: number;
  rotLead: number;
  rotLeadDist: number;
  /** How fast the train in front of the player still is, 0-1. It counts until its last man swings off. */
  trainLegs: number;
  playerHasJumped: boolean;
}

/** What one rider of the field has decided in this tick, for the steps that turn it into watts and a line on the road. */
export interface AiRide {
  intent: LiveRiderSimState['aiIntent'];
  grade: number;
  targetPct: number;
  baseAiFtp: number;
  myDistToFinish: number;
  /** Metres to the line he is sprinting for, Infinity for none. */
  sprintLineM: number;
  sprintEffort: number;
  /** Metres this teammate is short of (+) or past (-) his place ahead of the player, Infinity outside the train. */
  trainDeltaM: number;
  isBreakActive: boolean;
  isOffBack: boolean;
  isTrainRider: boolean;
  isInSideWind: boolean;
  leewardDir: number;
}

/** One object for every tick, so that a frame allocates nothing. */
export const tick = {} as Tick;
