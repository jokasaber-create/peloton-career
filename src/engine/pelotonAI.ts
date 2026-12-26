import * as THREE from 'three';
import { TEAMS_2026 } from '../data/teamsAndRiders';
import { LiveRiderSimState, StageDefinition, TeamOrder, TeamTier } from '../types/game';
import { CourseSample } from './CourseSpline';
import { climbExtra, stepClimbPlay } from './climbPlay';
import { terrainShiftPct } from './pacing';
import { computeFieldDraft, stepRiderPhysics } from './physics';
import { applyEffectivePower, estimateHeartRate, stepStamina, stepWPrime } from './physiology';
import { createPunch, punchAccel, punchShelter, stepPunch } from './playerPunch';
import { directRace, getRaceDirector, MOVE_ATTACK, MOVE_NONE, MOVE_SIT_UP, offBackLimitM, RaceDirector, say, surname } from './raceDirector';
import { hasTrain, isInTrain, isMyWheel, stepRivalTrains, trainLane } from './rivalTrains';
import { lookAround, sidewaysMs, wayRound } from './roadSpace';
import { SignatureMoment, stepSignature } from './signature';
import { sprintGoDistanceM } from './sprintCoach';
import { compareByDistDesc, fieldFtpWkg, ttPacingMult } from './startList';
import { CHASE_DUTY_COST, helperDutyCost, kickLegs, LEADOUT_DUTY_COST, leadoutLegs, riderEnergyPct, settleReserve, workingLegs } from './teamEnergy';
import {
  DESCENT_WAIT_FROM_M, DESCENT_WAIT_PCT, DESCENT_WAIT_TO_M, frontPullPct, HOLE_AFTER_SEC, HOLE_DESCENT_PCT,
  HOLE_DESCENT_REACH_M, HOLE_FROM_M, HOLE_MAX_GRADE_PCT, HOLE_MAX_PCT, HOLE_REACH_M, isInBunch, OFF_BACK_M,
  OFF_BACK_PULL_PCT, OFF_BACK_SIGHT_M, OFF_BACK_WHEEL_M, OUT_OF_BUNCH_M,
} from './peloton/bunchPace';
import {
  CLIMB_FIELD, CLIMB_GIVE_UP_MAX, CLIMB_GIVE_UP_PCT, CLIMB_GROUP_PLACE, CLIMB_GROUP_REACH_M,
  CLIMB_GROUP_UNTIL, CLIMB_LATE_PCT, CLIMB_RAMP_FULL_PCT, CLIMB_STAR_KICK, climbAt,
} from './peloton/climbPace';
import { CHASE_CREW, CHASE_CREW_ALL, isOnDuty } from './peloton/duties';
import {
  ELASTIC_FROM_MS, ELASTIC_FROM_PLACE, ELASTIC_FULL_PLACES, ELASTIC_HOLD_LOSS, ELASTIC_LOSS,
  ELASTIC_MIN_GRADE_PCT, ELASTIC_PRESS_PCT, ELASTIC_SPAN_MS, hasWheelMovingUp, PASS_FROM_MS, PASS_LOSS,
  PASS_SPAN_MS, PLACE_AFTER_SEC, PLACE_MAX_GRADE_PCT, PLACE_UNTIL_M,
} from './peloton/elastic';
import { ESCORT_GAIN_MS, ESCORT_WHEEL_M, escortUntilM, stepEscort } from './peloton/escort';
import { AI_DRAFT_BONUS, fieldPowerGain, linePct, TOP_BIKE, TOP_SKILLS, withProgress } from './peloton/fieldPower';
import { HELPER_BRAKE_MS2, HELPER_EMPTY_PCT, HELPER_FRESH_PCT, HELPER_PUSH_MS2, helperSpeedMs } from './peloton/helper';
import {
  isTrainMan, LEADOUT_CLEAR_M, LEADOUT_EMPTY_SHARE, LEADOUT_FRESH_CLEAR_M, LEADOUT_FRESH_LAUNCH_SEC,
  LEADOUT_FRESH_SHARE, LEADOUT_HOLDS_BUNCH, LEADOUT_LAUNCH_SEC, LEADOUT_PEEL_LEAD_M, LEADOUT_PEEL_STEP_M,
  LEADOUT_RUN_IN_BOOST, LEADOUT_RUN_IN_M, LEADOUT_SERVE_REACH_M, LEADOUT_SHELTER, LEADOUT_SIT_UP_PCT,
  LEADOUT_TIRED_PEEL_M, LEADOUT_TIRED_PUSH, LEADOUT_TRAIN_REACH_M, TRAIN_BUNCH_TEMPO, TRAIN_EMPTY,
  TRAIN_LAST_PCT, TRAIN_PULL_LATE_PCT, TRAIN_PULL_PCT, TRAIN_WIND_COST,
} from './peloton/leadout';
import { canTakeWheel, RIVAL_JUMP_PCT, RIVAL_LOST_M, RIVAL_WHEEL_FROM_M, RIVAL_WHEEL_GAP_M } from './peloton/rivalWheel';
import {
  bunchAnchorIndex, crosswindStrength, ECHELON_GAP_M, ECHELON_SHELTER_LOSS, ECHELON_SIZE, ECHELON_STEP_M,
  ECHELON_TEMPO, ECHELON_WHEEL_LOSS, ECHELON_WIDE, GUTTER_FROM, GUTTER_PCT, isOnPave, PAVE_SHELTER_LOSS,
  PAVE_SKILL_PCT, PAVE_SKILL_REF, PAVE_SPLIT_FROM, PAVE_SPLIT_TEMPO, PAVE_TEMPO, PAVE_TEMPO_LATE,
  paveRaceSectors, paveSectors, SPLIT_TEMPO, windExposure,
} from './peloton/roadConditions';
import { scratch } from './peloton/scratch';
import {
  BOXED_AHEAD_M, BOXED_BRAKE_MS2, BOXED_MIN_AHEAD, BOXED_SQUEEZE_MS, BOXED_TO_GO_M, boxedSpeedMs,
  SPRINT_WINDUP_M, sprintPeakWatts, sprintPowerShare,
} from './peloton/sprint';
import {
  CHASE_TEMPO_BOOST, CHASE_TEMPO_BOOST_LEADER, CHASE_TEMPO_FLOOR, finaleLengthM, FLAT_CHASE_BOOST,
  HILL_CHASE_BOOST, HILL_CHASE_FULL_M, longRaceEase,
} from './peloton/tempo';
import { PelotonStepContext, PelotonStepMetrics } from './peloton/types';

export { hasSmallChaseCrew } from './peloton/duties';
export { escortUntilM, ESCORT_PLACE, findEscort } from './peloton/escort';
export { helperSpeedMs } from './peloton/helper';
export { paveRaceSectors } from './peloton/roadConditions';
export { boxedSpeedMs } from './peloton/sprint';
export { longRaceEase } from './peloton/tempo';
export type { PelotonStepMetrics, PelotonStepContext } from './peloton/types';

const _aiSample: CourseSample = {
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  grade: 0,
  gradePct: 0,
  surface: 'asphalt',
  curvature: 0,
  headingRad: 0,
  distanceM: 0,
};
/** Closer to the line than this a jump gives speed but no shelter. */
const PUNCH_SHELTER_TO_GO_M = 900;
/** How hard a rider brakes for the wheel in front of him, and the pick-up of speed he has to miss behind it before he looks for a way round. */
const WHEEL_BRAKE_MS2 = 1.6;
const HELD_BACK_MS2 = 0.1;
/** He waits behind a wheel that is no slower than this against the bunch. */
const SLOW_WHEEL_MS = 0.3;
const ELBOW_MS = 0.55;
/** Uphill the wheel saves little, so nobody waits behind a man who climbs slower. */
const WAY_ROUND_CLIMB_PCT = 3;
const WAY_ROUND_SEC = 2.5;
/** The lane he found is his for this long, so he does not swing straight back. */
const NEW_LANE_SEC = 14;

/** Points at the finish line of a road stage, by finishing position. */
const FINISH_POINTS = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

const _teamTierMap = new Map<string, TeamTier>();
for (let i = 0; i < TEAMS_2026.length; i++) {
  _teamTierMap.set(TEAMS_2026[i].id, TEAMS_2026[i].tier);
}

function compareByRank(a: LiveRiderSimState, b: LiveRiderSimState): number {
  if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.distanceM - a.distanceM;
}

function laneHash(bib: number): number {
  const x = Math.sin(bib * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
}

/** Room a rider wants around him, and how far he gives way when somebody is right beside him. */
const ROOM_LONG_M = 2;
const ROOM_WIDE_M = 0.9;
const ROOM_PUSH_M = 0.35;
/** So far off his line he does nothing about it. */
const HOLD_LINE_M = 0.25;

/** Metres ahead of the bunch before the player counts as bridging, and metres from the break that count as joined. */
const BRIDGE_CLEAR_M = 25;
const BRIDGE_JOINED_M = 12;

/** "2 Chase": where the front teammate sits ahead of the bunch's midpoint, and spacing down the line. */
const CHASE_FRONT_M = 20;
const CHASE_SLOT_SPACING_M = 2.4;
/** Extra FTP fraction the break finds under an ordered chase, phased in as the bunch gets within 200 m. */
const BREAK_CHASE_RESPONSE = 0.10;

/**
 * On a long flat race small gaps would add up until the bunch has crumbled. Riders without a job close them
 * again, and those who drift off the front without attacking wait. Off on short races, in full from the second.
 */
const HOLD_TOGETHER_FROM_M = 8000;
const HOLD_TOGETHER_FULL_M = 16000;
const HOLD_TOGETHER_BACK_M = 8;
const HOLD_TOGETHER_FRONT_M = 14;
const HOLD_TOGETHER_CLOSE_PCT = 1.04;

/** With the last climb behind them and a flat road to come, whoever is in front works together to stay there. */
const LATE_CLIMB_AHEAD_M = 12;
const LATE_CLIMB_TEMPO = 1.04;

/** On the run-in to a flat finish nobody without a job lets the wheel in front go while there is something left. */
const RUN_IN_HOLD_FROM_M = 4;
const RUN_IN_HOLD_TO_M = 130;
const RUN_IN_HOLD_MAX_PCT = 1.12;
const RUN_IN_HOLD_RESERVE = 0.12;

/**
 * With a break up the road that has been let go, the climbs before the last one are ridden to a plan: the break
 * commits, and the bunch saves its legs until a team has reason to work.
 */
const BREAK_CLIMB_PCT: Record<TeamTier, number> = { continental: 0.1, proteam: 0.09, worldtour: 0.06 };
const BUNCH_CLIMB_EASE = 0.1;
const BUNCH_CLIMB_EASE_CONTROLLED = 0.06;
const BUNCH_CLIMB_EASE_UNTIL = 0.68;
const BUNCH_DESCENT_EASE = 0.25;
const CLIMB_WAIT_FROM_M = 8;
const CLIMB_WAIT_PCT = 0.1;

/** Rival trains: what the front man gives, from the first pull to the last kilometre. */
const RIVAL_TRAIN_PCT = 1.12;
const RIVAL_TRAIN_LATE_PCT = 1.3;
const RIVAL_TRAIN_GAP_M = 2.3;

/** The same for an intermediate sprint, and for everybody the time before the line at which the pace starts to rise. */
const INTERMEDIATE_WINDUP_M = 260;
const SPRINT_WINDUP_SEC = 32;
/** On an uphill finish 450 m takes far too long to sprint, so the kick also waits for this. */
const FINISH_KICK_SEC = 45;
const SPRINT_LAUNCH_MIN_SEC = 7;
const SPRINT_LAUNCH_SPREAD_SEC = 7;
/** Share of a rider's peak spent on holding position once the wind-up is at full pace. */
const SPRINT_WINDUP_SHARE = 0.54;
/** Sprinters who see the player jump early open up to this much sooner themselves. */
const SPRINT_REACT_SEC = 4;
const SPRINTER_MOVE_UP = 0.3;
const TOWED_SPRINT_GAIN = 0.16;
/** Riders do not empty the tank for an intermediate sprint. */
const INTERMEDIATE_EFFORT = 0.85;
/** Continental riders without a sprint roll in behind the ones who have one. */
const NO_SPRINTER_EFFORT = 0.88;
/** Riders without a sprint to ride for roll over the line in the bunch. */
const PASSENGER_EFFORT = 0.82;
const PASSENGER_PCT = 1.2;
const PASSENGER_BELOW: Record<TeamTier, number> = { continental: 69, proteam: 73, worldtour: 75 };
const SPRINT_SIT_UP_MIN_SEC = 26;
const SPRINT_SIT_UP_MAX_SEC = 45;

const _signatureMoment: SignatureMoment = { distanceM: 0, toGoM: 0, watts: 0, ftp: 1, isTimeTrial: false, isInBreak: false, leadM: 0 };

function teamWorkLoss(director: RaceDirector | undefined, teamId: string, elapsedSec: number): number {
  if (!director) return 0;
  const team = director.teamIds.indexOf(teamId);
  if (team < 0) return 0;
  const fullSec = Math.max(1, elapsedSec * WORK_FULL_SHARE);
  return (
    TEAM_WORK_MAX_LOSS * Math.min(1, director.teamWorkSec[team] / fullSec) +
    (director.teamInFront[team] ? 0 : BUNCH_WORK_MAX_LOSS * Math.min(1, director.hardChaseSec / fullSec)) -
    (team === director.playerTeamIdx ? 0 : FREE_RIDE_MAX_GAIN * Math.min(1, director.ownChaseSec / fullSec))
  );
}

/** A team that has chased hard all day has nobody left to help its sprinter, and the bunch behind it suffers too. */
const TEAM_WORK_MAX_LOSS = 0.04;
const BUNCH_WORK_MAX_LOSS = 0.04;
/** And it arrives fresher when the player's team has done the towing. */
const FREE_RIDE_MAX_GAIN = 0.08;
/** Hard chasing, as a share of the race, that costs all of it. */
const WORK_FULL_SHARE = 0.3;

/** Break pace: share of FTP on the front, before the gap, a chase and tired legs change it. */
const BREAK_FRONT_PCT = 0.9;
/**
 * A break without the player works harder on flat roads, or the bunch would ride it down by accident. Not on
 * Continental, where the harder race cost a rider with an ordinary sprint too many places.
 */
const BREAK_AI_PCT: Record<TeamTier, number> = { continental: 0, proteam: 0.085, worldtour: 0.067 };
/** As above on a race of 8 km, up to this much more on a full-length one, where there is more time to be caught. */
const BREAK_AI_LONG_GAIN = 0.55;
/** Just after being let go, and again when it smells the finish. */
const BREAK_START_BOOST = 0.4;
/** Uphill the bunch is slow enough as it is. */
const BREAK_START_BOOST_HILLS = 0.18;
const BREAK_START_SEC = 170;
const BREAK_FINALE_BOOST = 0.19;
/** With the player in the break: how much willing or unwilling company changes its pace. */
const BREAK_COOPERATION_PCT = 0.16;
/** On longer courses a break that works together also commits more, or the bunch would simply ride it down. */
const BREAK_LONG_RACE_PCT = 0.05;

const COHESION_MAX_GRADE_PCT = 2.5;

/** An attack: a real jump out of the saddle, a hard stretch to open the gap, then a pace that hurts but can be held. */
const ATTACK_JUMP_SEC = 5;
const ATTACK_JUMP_PCT = 2.5;
const ATTACK_CLEAR_SEC = 17;
const ATTACK_HOLD_PCT = 1.44;
/** Uphill nobody gets shelter behind, so the same gap costs less and the effort must last to the top. */
const ATTACK_CLIMB_EASE = 0.14;
const ATTACK_FADE_PER_SEC = 0.0062;
const ATTACK_FADE_MAX = 0.3;

/** This far ahead of the first rider in the bunch, the player has got away. */
const CLEAR_OF_BUNCH_M = 14;
/** Up to this far behind him, the player is one of those setting the pace. */
const ON_THE_FRONT_M = 4;
/** With less shelter than this he takes the wind himself. */
const IN_THE_WIND_DRAFT = 0.15;

export function stepPelotonSimulation(ctx: PelotonStepContext): void {
  const {
    riders,
    spline,
    stage,
    calibration,
    abilitiesMult,
    equipmentStats,
    elapsedSec,
    dtSec,
    gapClock,
  } = ctx;
  const tickStartSec = elapsedSec - dtSec;

  const totalDist = spline.totalLengthM;
  const isTT = stage.format === 'tt';
  const playerFtpWkg = fieldFtpWkg(calibration.ftp / calibration.weightKg);
  const player6sWkg = calibration.power6s / calibration.weightKg;
  const givenOrder: TeamOrder = ctx.teamOrder ?? 'sit_in';
  const fieldProgress = ctx.fieldProgress ?? 0;

  // Record previous positions & reuse preallocated ranking scratch array (zero GC!)
  let playerRef: LiveRiderSimState | null = null;
  scratch.sorted.length = riders.length;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    ri.prevDistanceM = ri.distanceM;
    ri.prevLateralOffsetM = ri.lateralOffsetM;
    ri.prevCrankAngleRad = ri.crankAngleRad;
    if (ri.isPlayer) playerRef = ri;
    scratch.sorted[i] = ri;
  }

  scratch.sorted.sort(compareByDistDesc);
  const leaderDist = scratch.sorted[0]?.distanceM ?? 0;
  const pelotonAnchorIdx = bunchAnchorIndex(riders, stage);
  const pelotonDist = scratch.sorted[pelotonAnchorIdx]?.distanceM ?? leaderDist;
  const pelotonSpeedMs = scratch.sorted[pelotonAnchorIdx]?.speedMs ?? 10.0;
  const climbGroupDist = scratch.sorted[Math.min(scratch.sorted.length - 1, CLIMB_GROUP_PLACE)]?.distanceM ?? leaderDist;

  let breakawayCountPre = 0;
  let maxBreakDistPre = 0;
  for (let i = 0; i < scratch.sorted.length; i++) {
    const r = scratch.sorted[i];
    if (isTT) {
      r.groupLabel = 'Solo';
    } else if (r.distanceM > pelotonDist + 55 && i < 8) {
      r.groupLabel = 'Breakaway';
      if (!r.isPlayer) {
        breakawayCountPre++;
        if (r.distanceM > maxBreakDistPre) maxBreakDistPre = r.distanceM;
      }
    } else if (r.distanceM > pelotonDist + 22 && i < 12) {
      r.groupLabel = 'Chase';
    } else if (r.distanceM < pelotonDist - offBackLimitM(OUT_OF_BUNCH_M, r.gradePct, pelotonSpeedMs)) {
      r.groupLabel = 'Dropped';
    } else {
      r.groupLabel = 'Peloton';
    }
  }

  const preRefSpeed = scratch.sorted[pelotonAnchorIdx]?.finished
    ? Math.max(9.5, pelotonSpeedMs)
    : Math.max(5, pelotonSpeedMs);
  const breakawayGapSecPre =
    breakawayCountPre > 0
      ? gapClock
        ? gapClock.rivalLead.secondsSincePassage(pelotonDist, tickStartSec)
        : Math.max(0, (maxBreakDistPre - pelotonDist) / preRefSpeed)
      : 0;
  const raceProgress = Math.min(1, leaderDist / Math.max(1, totalDist));
  const director = isTT ? undefined : getRaceDirector(riders);
  if (director) {
    // The anchor of the bunch is another man from tick to tick, so its speed is smoothed first
    if (director.bunchNowMs < 0) director.bunchNowMs = pelotonSpeedMs;
    director.bunchNowMs += (pelotonSpeedMs - director.bunchNowMs) * Math.min(1, dtSec / 0.5);
    if (director.bunchSlowMs < 0) director.bunchSlowMs = pelotonSpeedMs;
    director.bunchSlowMs += (pelotonSpeedMs - director.bunchSlowMs) * Math.min(1, dtSec / 10);
    // Speed that comes from a road going down, or from the start, is no change of pace
    const isDown = (scratch.sorted[pelotonAnchorIdx]?.gradePct ?? 0) < ELASTIC_MIN_GRADE_PCT;
    const stretch = isDown || elapsedSec < PLACE_AFTER_SEC ? 0 : Math.max(0, Math.min(1, (director.bunchNowMs - director.bunchSlowMs - ELASTIC_FROM_MS) / ELASTIC_SPAN_MS));
    director.elastic += (stretch - director.elastic) * Math.min(1, dtSec / (stretch > director.elastic ? 0.8 : 3));
  }
  const isEscortOrder = director !== undefined && playerRef !== null && givenOrder === 'leadout' && totalDist - playerRef.distanceM > escortUntilM(totalDist);
  // For everybody else in the race a man who brings the player up is no order at all. A job that is still on ends before the train goes
  const raceOrder: TeamOrder = isEscortOrder || (director && director.escort >= 0 && givenOrder === 'leadout') ? 'sit_in' : givenOrder;
  if (director) {
    // With the player up the road the chase is timed on whoever leads, the player included
    const chaseGapSec =
      director.playerInBreak && playerRef
        ? gapClock
          ? gapClock.lead.secondsSincePassage(pelotonDist, tickStartSec)
          : Math.max(0, (Math.max(maxBreakDistPre, playerRef.distanceM) - pelotonDist) / preRefSpeed)
        : breakawayGapSecPre;
    directRace(director, riders, playerRef, elapsedSec, pelotonDist, totalDist, chaseGapSec, raceOrder, calibration.ftp, dtSec, pelotonSpeedMs);
  }
  if (director && playerRef) stepEscort(director, riders, playerRef, isEscortOrder && !director.playerInBreak, givenOrder === 'leadout' && !isEscortOrder, elapsedSec);
  // With the player up the road there is nothing to chase or lead out: the team sits on
  const teamOrder: TeamOrder = director?.playerInBreak ? 'sit_in' : raceOrder;
  const playerIsAway = director !== undefined && (director.playerInBreak || director.playerInMove);

  // Dynamic Peloton Tempo Director (zero-GC scalar math)
  let pelotonTempoMult =
    0.89 +
    Math.sin(elapsedSec * 0.045) * 0.065 +
    0.12 * Math.pow(Math.max(0, Math.sin(elapsedSec * 0.028 - 0.6)), 4);

  if (director && director.tempo !== null) {
    // Keep a hint of the natural rhythm on top of what the race situation asks for
    pelotonTempoMult = director.tempo + (pelotonTempoMult - 0.89) * 0.25;
  }

  let upcomingLine: StageDefinition['lines'][number] | undefined;
  // On a short race the run-in to an intermediate sprint must not swallow the whole middle part
  const lineRampM = Math.min(750, Math.max(300, totalDist * 0.06));
  let distToNextActiveLine = Infinity;
  let justCrossedLine = false;
  for (let lIdx = 0; lIdx < stage.lines.length; lIdx++) {
    const l = stage.lines[lIdx];
    if (l.type !== 'sprint' && l.type !== 'kom') continue;
    const lineDistM = l.distKm * 1000 * spline.scaleFactor;
    if (!upcomingLine && lineDistM > leaderDist - 50 && lineDistM - leaderDist < 420) {
      upcomingLine = l;
    }
    const deltaAhead = lineDistM - pelotonDist;
    if (deltaAhead > 0 && deltaAhead < lineRampM && deltaAhead < distToNextActiveLine) {
      distToNextActiveLine = deltaAhead;
    } else if (deltaAhead <= 0 && deltaAhead >= -180) {
      justCrossedLine = true;
    }
  }
  if (!isTT) {
    if (distToNextActiveLine < lineRampM) {
      const rampT = 1 - distToNextActiveLine / lineRampM;
      pelotonTempoMult = Math.max(pelotonTempoMult, 0.92 + rampT * 0.24);
    } else if (justCrossedLine) {
      pelotonTempoMult = Math.min(pelotonTempoMult, 0.82);
    }
  }

  const isPlayerOrderedChase = !isTT && teamOrder === 'chase' && breakawayCountPre > 0;
  const isChasing = isPlayerOrderedChase || (director !== undefined && director.isChasing);
  if (isPlayerOrderedChase) {
    if (director) director.ownChaseSec += dtSec;
    // The bunch follows the pace our teammates set, so the boost lasts only while they have legs left
    let bestLegs = 0;
    let secondLegs = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent) continue;
      if (r.distanceM < pelotonDist - 42 || (director && director.chaseCrew.length > 0 && !director.chaseCrew.includes(i))) continue;
      const legs = workingLegs(riderEnergyPct(r));
      if (legs > bestLegs) {
        secondLegs = bestLegs;
        bestLegs = legs;
      } else if (legs > secondLegs) {
        secondLegs = legs;
      }
    }
    const strength = (bestLegs + secondLegs) / 2;
    if (strength > 0) {
      const boost = ctx.playerRole === 'leader' ? CHASE_TEMPO_BOOST_LEADER : CHASE_TEMPO_BOOST;
      pelotonTempoMult = Math.max(pelotonTempoMult, CHASE_TEMPO_FLOOR + boost * strength - 0.05 * (1 - strength));
    }
  }

  const distToFinish = totalDist - pelotonDist;
  const finaleM = finaleLengthM(totalDist);
  const isFinale = !isTT && distToFinish < finaleM;
  if (isFinale) {
    const finT = Math.max(0, Math.min(1, 1 - distToFinish / finaleM));
    // With the break still away, a badly organised bunch looks at each other instead of riding flat out
    const hesitation = director && director.phase === 'settled' && !isPlayerOrderedChase ? Math.max(0, -director.chaseWill, director.plot.kind === 'nobody_chases' ? 1.6 : 0) : 0;
    pelotonTempoMult = Math.max(pelotonTempoMult, 1.02 - hesitation * 0.05 + finT * 0.16 * (1 - hesitation * 0.5));
  }

  if (!isTT && !isFinale && !isChasing && !playerIsAway) {
    pelotonTempoMult -= longRaceEase(totalDist, raceProgress, pelotonTempoMult, scratch.sorted[pelotonAnchorIdx]?.gradePct ?? 0);
  }

  // On Continental the hard sectors wore out the sprint trains and made a weak sprint win too often
  const pave = stage.tier === 'continental' ? null : paveRaceSectors(stage);
  const stones = paveSectors(stage);
  const isOnOpenRoad = stage.crosswindSectors !== undefined && windExposure(stage, pelotonDist, spline.scaleFactor) === 1;
  if (isOnOpenRoad) pelotonTempoMult = Math.max(pelotonTempoMult, ECHELON_TEMPO);
  else if (pave !== null) {
    if (isOnPave(pave, pelotonDist, spline.scaleFactor)) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_TEMPO + PAVE_TEMPO_LATE * raceProgress);
    else if (raceProgress > PAVE_SPLIT_FROM) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_SPLIT_TEMPO);
  } else if (stage.crosswindSectors && pelotonDist > stage.crosswindSectors[0].fromKm * 1000 * spline.scaleFactor) {
    pelotonTempoMult = Math.max(pelotonTempoMult, SPLIT_TEMPO);
  }

  if (!isTT && !isFinale && !isChasing && totalDist < 12000 && stage.tier === 'continental') {
    pelotonTempoMult -= 0.04;
  }
  if (
    !isTT &&
    !justCrossedLine &&
    stage.tier === 'continental' &&
    ((!stage.profile && (stage.biome === 'boulevard' || stage.biome === 'coastal')) || stage.id === 'canal-cobbles')
  ) {
    pelotonTempoMult = Math.max(pelotonTempoMult, 0.87);
  }

  if (
    !isTT &&
    playerRef &&
    !playerIsAway &&
    playerRef.distanceM > pelotonDist + 5 &&
    ctx.playerRawWatts >= calibration.ftp * 0.88
  ) {
    pelotonTempoMult += 0.05;
  }

  // The train of the player, front man first. Whoever is furthest up goes to the front, and later comers join at the back
  scratch.train.length = 0;
  let trainGapM = 0;
  if (teamOrder === 'leadout' && playerRef && !isTT && totalDist - playerRef.distanceM >= SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      if (isTrainMan(riders[i], director, i) && Math.abs(riders[i].distanceM - playerRef.distanceM) < LEADOUT_SERVE_REACH_M) scratch.train.push(i);
    }
    scratch.train.sort((a, b) => riders[b].distanceM - riders[a].distanceM);
    if (scratch.train.length > 0 && director) {
      // He keeps the front until he swings off, whoever may be level with him for a moment
      const k = scratch.train.indexOf(director.trainLead);
      if (k > 0 && riders[director.trainLead].distanceM > playerRef.distanceM - 6) scratch.train.unshift(...scratch.train.splice(k, 1));
      director.trainLead = scratch.train[0];
    }
    let nearestM = Infinity;
    for (const i of scratch.train) {
      const aheadM = riders[i].distanceM - playerRef.distanceM;
      if (aheadM > 0.5) nearestM = Math.min(nearestM, aheadM);
    }
    trainGapM = nearestM < Infinity ? nearestM - 2.4 : 0;
    if (scratch.train.length > 0 && trainGapM < 5 && riders[scratch.train[0]].distanceM > pelotonDist - 2) pelotonTempoMult = Math.max(pelotonTempoMult, TRAIN_BUNCH_TEMPO);
  } else if (teamOrder !== 'leadout' && playerRef && totalDist - playerRef.distanceM > LEADOUT_RUN_IN_M) {
    // A man who pulled too early can work again once he has got his breath back
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      if (m.leadoutPeelSide !== undefined && m.wPrimeJ > m.wPrimeMaxJ * 0.6) m.leadoutPeelSide = undefined;
    }
  }

  const climbGroupChasing = playerRef !== null && playerRef.distanceM > climbGroupDist + 20;
  const isHills = stage.biome === 'alpine' || stage.biome === 'hills';
  const climbField = CLIMB_FIELD[stage.tier];
  const lastTopM = stage.profile === 'late_climb' && director && director.climbs.length > 0 ? director.climbs[director.climbs.length - 1].endM : 0;
  // A chase is there to bring the bunch back to the break, so on flat roads the mates tow all of it, in a crosswind as well as they can
  const isBunchTowed = isPlayerOrderedChase && !isHills && pave === null;
  const holdTogether = isBunchTowed
    ? (isOnOpenRoad ? 0.5 : 1)
    : isHills || isTT || stage.crosswindSectors !== undefined || pave !== null ? 0
    : Math.max(0, Math.min(1, (totalDist - HOLD_TOGETHER_FROM_M) / (HOLD_TOGETHER_FULL_M - HOLD_TOGETHER_FROM_M)));
  if (!isTT && playerRef && !playerIsAway && playerRef.distanceM > pelotonDist + 15) {
    // Nobody is simply let go, and on a climb the best stop waiting for each other
    pelotonTempoMult += (isHills ? HILL_CHASE_BOOST : FLAT_CHASE_BOOST[stage.tier]) * Math.min(1, (playerRef.distanceM - pelotonDist - 15) / HILL_CHASE_FULL_M);
  }

  const pelotonPaceLabel: NonNullable<PelotonStepMetrics['pelotonPaceLabel']> = isFinale
    ? 'Finale'
    : isChasing
    ? 'Chasing'
    : pelotonTempoMult >= 0.96
    ? 'Tempo'
    : 'Steady';

  if (scratch.leadoutSlots.length < riders.length) {
    scratch.leadoutSlots = new Int16Array(riders.length);
  }
  if (scratch.breakSlots.length < riders.length) {
    scratch.breakSlots = new Int16Array(riders.length);
    scratch.distM = new Float64Array(riders.length);
    scratch.latM = new Float64Array(riders.length);
    scratch.speedMs = new Float64Array(riders.length);
  }
  for (let i = 0; i < riders.length; i++) {
    scratch.distM[i] = riders[i].distanceM;
    scratch.latM[i] = riders[i].lateralOffsetM;
    scratch.speedMs[i] = riders[i].finished ? -1 : riders[i].speedMs;
  }
  // Place of every rider in his own line, starting over after each hole
  for (let k = 0, place = 0; k < scratch.sorted.length; k++) {
    place = k > 0 && scratch.sorted[k - 1].distanceM - scratch.sorted[k].distanceM > ECHELON_GAP_M ? 1 : place + 1;
    scratch.sorted[k].linePlace = place;
  }
  if (director && !isTT) {
    stepClimbPlay(
      director.climbPlay, riders, scratch.sorted, director.climbs,
      { isHillRace: isHills || stage.profile !== undefined, isMountain: stage.biome === 'alpine', nowSec: elapsedSec, dtSec, totalDistM: totalDist, isBusy: director.moveActive },
      (text) => say(director, elapsedSec, text, true)
    );
    if (!isPlayerOrderedChase) director.chaseCrew.length = 0;
    else if (director.chaseCrew.length === 0) {
      const crew = ((ctx.playerRole && CHASE_CREW[ctx.playerRole]) || CHASE_CREW_ALL) + director.extraChasers;
      const able: number[] = [];
      for (let i = 0; i < riders.length; i++) {
        const m = riders[i];
        if (m.isTeammate && !m.isStar && !m.isBreakawayRider && !m.isSpent && !m.finished) able.push(i);
      }
      able.sort((a, b) => riderEnergyPct(riders[b]) - riderEnergyPct(riders[a]));
      director.chaseCrew.push(...able.slice(0, crew));
    }
  }
  // With the player up the road the last chase is hard enough without them
  const trains = director && director.isFlat && !playerIsAway && stage.profile !== 'late_climb' && stage.crosswindSectors === undefined ? director.rivalTrains : null;
  const ownTrainLaneM = teamOrder === 'leadout' && playerRef ? playerRef.lateralOffsetM : null;
  if (trains && director && distToFinish < finaleM + 300) {
    const news = stepRivalTrains(trains, riders, director.move, totalDist - director.bunchFrontM, director.bunchFrontM, pelotonDist, ownTrainLaneM, director.rng);
    if (news !== null) say(director, elapsedSec, news);
  }
  // The rival picks the player's wheel for the run-in, unless he has a train of his own
  const isRivalOnWheel =
    director !== undefined && director.isFlat && director.rivalWantsWheel && playerRef !== null && !playerIsAway &&
    distToFinish < RIVAL_WHEEL_FROM_M && totalDist - playerRef.distanceM > SPRINT_WINDUP_M &&
    canTakeWheel(riders[director.rivalIdx], playerRef, director.move[director.rivalIdx]) && !(trains && hasTrain(trains, director.rivalIdx));
  // Or he answers an attack, and then he goes as deep as it takes to hold on
  const isRivalFollowing =
    director !== undefined && playerRef !== null && elapsedSec < director.rivalFollowUntilSec &&
    !riders[director.rivalIdx].isBreakawayRider && !riders[director.rivalIdx].finished && playerRef.distanceM - riders[director.rivalIdx].distanceM < RIVAL_LOST_M;
  if (isRivalOnWheel && director && playerRef && !director.isRivalWheelTold) {
    const behindM = playerRef.distanceM - riders[director.rivalIdx].distanceM;
    if (behindM > 1 && behindM < 5) {
      director.isRivalWheelTold = true;
      say(director, elapsedSec, `${surname(riders[director.rivalIdx].name)} is on your wheel`, true);
    }
  }
  const breakLead = director ? director.breakLead : -1;
  let nextLeadoutSlot = 0;
  let breakSlotCount = 0;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    if (
      ri.isTeammate &&
      !ri.isStar &&
      !ri.finished &&
      !ri.isBreakawayRider &&
      !ri.isSpent &&
      !ri.isHelpingPlayer &&
      (!director || director.move[i] === MOVE_NONE) &&
      (!isPlayerOrderedChase || !director || director.chaseCrew.includes(i))
    ) {
      scratch.leadoutSlots[i] = nextLeadoutSlot++;
    } else {
      scratch.leadoutSlots[i] = -1;
    }
    if (ri.isBreakawayRider && !ri.finished && ri.distanceM >= pelotonDist + 20) {
      scratch.breakSlots[i] = breakSlotCount++;
    } else {
      scratch.breakSlots[i] = -1;
    }
  }
  const chaseCount = nextLeadoutSlot;
  // Turns of 10 s in 2 Chase, taken by the two with most left. Even legs rotate in start-list order.
  const chaseTurn = Math.floor(elapsedSec / 10);
  let chaseLeadA = -1;
  let chaseLeadB = -1;
  if (isPlayerOrderedChase && chaseCount > 0) {
    if (director && director.mateTurn === chaseTurn && isOnDuty(director.matePullA) && (chaseCount < 2 || isOnDuty(director.matePullB))) {
      chaseLeadA = scratch.leadoutSlots[director.matePullA];
      chaseLeadB = chaseCount < 2 ? chaseLeadA : scratch.leadoutSlots[director.matePullB];
    } else {
      let idxA = -1;
      let idxB = -1;
      let scoreA = -Infinity;
      let scoreB = -Infinity;
      for (let i = 0; i < riders.length; i++) {
        if (scratch.leadoutSlots[i] < 0) continue;
        const turnsAway = (scratch.leadoutSlots[i] - (chaseTurn % chaseCount) + chaseCount) % chaseCount;
        const isBehind = riders[i].distanceM < pelotonDist - 42;
        const score = Math.round(riderEnergyPct(riders[i]) / 8) * 10 - turnsAway - (isBehind ? 1000 : 0);
        if (score > scoreA) {
          idxB = idxA;
          scoreB = scoreA;
          idxA = i;
          scoreA = score;
        } else if (score > scoreB) {
          idxB = i;
          scoreB = score;
        }
      }
      chaseLeadA = scratch.leadoutSlots[idxA];
      chaseLeadB = idxB >= 0 ? scratch.leadoutSlots[idxB] : chaseLeadA;
      if (director) {
        director.mateTurn = chaseTurn;
        director.matePullA = idxA;
        director.matePullB = idxB;
      }
    }
  }
  for (let i = 0; i < riders.length; i++) {
    const slot = scratch.leadoutSlots[i];
    riders[i].isChasePulling = slot >= 0 && (slot === chaseLeadA || slot === chaseLeadB);
  }
  /** From this lead on the break saves its legs; longer races allow bigger gaps. */
  const breakEaseM = 380 * Math.max(1, Math.min(3, totalDist / 9000));
  const rotLead = breakSlotCount > 0 ? Math.floor(elapsedSec / 12) % breakSlotCount : 0;
  let rotLeadDist = 0;
  if (breakLead >= 0) {
    rotLeadDist = riders[breakLead].distanceM;
  } else if (breakSlotCount > 0) {
    for (let i = 0; i < riders.length; i++) {
      if (scratch.breakSlots[i] === rotLead) {
        rotLeadDist = riders[i].distanceM;
        break;
      }
    }
  }

  // How fast the train in front of the player still is, 0-1. It counts until its last man swings off
  let trainLegs = 0;
  if (teamOrder === 'leadout' && playerRef && totalDist - playerRef.distanceM < SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      const aheadM = m.distanceM - playerRef.distanceM;
      if (scratch.leadoutSlots[i] < 0 || m.leadoutPeelSide !== undefined || aheadM < 0.5 || aheadM > LEADOUT_TRAIN_REACH_M) continue;
      trainLegs = Math.max(trainLegs, m.leadoutLegs ?? 0);
    }
  }

  const playerHasJumped =
    playerRef !== null && ctx.playerRawWatts > calibration.ftp * 2.2 && playerRef.distanceM > pelotonDist - 5;

  let attackerName: string | undefined;
  let attackerDist = -Infinity;

  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.finished) {
      r.speedMs = Math.max(0, r.speedMs - 3.0 * dtSec);
      r.powerW = 0;
      r.cadenceRpm = Math.max(0, r.cadenceRpm - 40 * dtSec);
      continue;
    }

    const sample = spline.sampleAtDistanceInto(r.distanceM, _aiSample);
    r.gradePct = sample.gradePct;
    r.surface = sample.surface;

    const windRad = (stage.windDirectionDeg * Math.PI) / 180;
    const headwindMs = stage.windSpeedMs * Math.cos(sample.headingRad - windRad);
    const signedCross = Math.sin(sample.headingRad - windRad);
    const leewardDir = signedCross >= 0 ? 1 : -1;

    const exposure = stage.crosswindSectors !== undefined ? windExposure(stage, r.distanceM, spline.scaleFactor) : 0;
    const cross =
      exposure > 0 && !isTT
        ? crosswindStrength(stage.windSpeedMs, sample.headingRad - windRad) * exposure
        : 0;
    const crosswindShiftM = !isTT && cross > 0 ? Math.sign(signedCross) * Math.min(0.85, cross * 0.85) : 0;

    const draftBonus = r.isPlayer ? abilitiesMult.draftBonusAdd : AI_DRAFT_BONUS + (TOP_SKILLS.draftBonusAdd - AI_DRAFT_BONUS) * fieldProgress;
    r.draftFactor = isTT ? 0 : computeFieldDraft(i, riders.length, scratch.distM, scratch.latM, draftBonus, crosswindShiftM);
    let inGutter = false;
    let isInSideWind = false;
    if (stage.crosswindSectors !== undefined && !isTT) {
      inGutter = cross > GUTTER_FROM && (r.linePlace ?? 1) > ECHELON_SIZE;
      isInSideWind = cross > GUTTER_FROM;
      r.draftFactor *= 1 - ((r.linePlace ?? 1) > ECHELON_SIZE ? ECHELON_SHELTER_LOSS : ECHELON_WHEEL_LOSS) * cross;
      if (r.isPlayer && ctx.outMetrics) {
        ctx.outMetrics.crosswind = cross;
        ctx.outMetrics.isPlayerInGutter = inGutter;
      }
    }

    const isOnStones = pave !== null && isOnPave(pave, r.distanceM, spline.scaleFactor);
    // A wheel is worth less on any stones, also where they do not decide the race
    if (stones.length > 0 && isOnPave(stones, r.distanceM, spline.scaleFactor)) r.draftFactor *= 1 - PAVE_SHELTER_LOSS;
    let stretched = 0;
    if (director && elapsedSec > PLACE_AFTER_SEC && r.groupLabel === 'Peloton' && distToFinish > PLACE_UNTIL_M && Math.abs(sample.gradePct) < PLACE_MAX_GRADE_PCT) {
      stretched = director.elastic * Math.max(0, Math.min(1, ((r.linePlace ?? 1) - ELASTIC_FROM_PLACE) / ELASTIC_FULL_PLACES));
      r.draftFactor *= 1 - ELASTIC_LOSS * stretched;
      if (r.isPlayer) {
        const passing = Math.min(1, (r.speedMs - director.bunchNowMs - PASS_FROM_MS) / PASS_SPAN_MS);
        if (passing > 0 && !hasWheelMovingUp(riders, i)) r.draftFactor *= 1 - PASS_LOSS * passing;
      }
    }
    if (r.isPlayer && ctx.outMetrics) ctx.outMetrics.playerStretch = stretched;

    let effectivePower = 0;
    let inTuck = false;
    if (!isTT) lookAround(scratch.room, i, riders.length, scratch.distM, scratch.latM, scratch.speedMs);

    if (r.isPlayer) {
      if (elapsedSec < 0.05 || ctx.playerRawWatts < calibration.ftp * 1.15 || ctx.playerLateralSteer !== 0) {
        scratch.passDir = 0;
        scratch.passBlockerId = null;
      }
      if (elapsedSec < 0.05 || ctx.playerLateralSteer !== 0) {
        scratch.draftTargetId = null;
      }
      // Pull out around blockers at >= 1.25x FTP (sprint animation & boost remain aligned at > 1.35x FTP)
      const isSurging = ctx.playerRawWatts >= calibration.ftp * 1.25;
      const inLeadoutZone = teamOrder === 'leadout' && totalDist - r.distanceM < LEADOUT_RUN_IN_M;

      // Manual steering always wins; on high-power sprint surge, pull out around blockers with hysteresis (holding leadout wheel unless >= 1.45x FTP)
      if (!isTT && ctx.playerLateralSteer === 0) {
        if (isSurging) {
          scratch.draftTargetId = null;
          let leadoutMate: LiveRiderSimState | null = null;
          const guide = director && director.escort >= 0 ? riders[director.escort] : null;
          if (guide && ctx.playerRawWatts < calibration.ftp * 1.45 && guide.distanceM - r.distanceM > 0.8 && guide.distanceM - r.distanceM < 8) {
            leadoutMate = guide;
          } else if (inLeadoutZone && ctx.playerRawWatts < calibration.ftp * 1.45) {
            let bestLeadDist = Infinity;
            for (let j = 0; j < riders.length; j++) {
              const o = riders[j];
              if (scratch.leadoutSlots[j] < 0 || o.leadoutPeelSide !== undefined) continue;
              const dx = o.distanceM - r.distanceM;
              const dy = Math.abs(o.lateralOffsetM - r.lateralOffsetM);
              if (dx >= 0.8 && dx <= 6.5 && dy < 1.1 && dx < bestLeadDist) {
                bestLeadDist = dx;
                leadoutMate = o;
              }
            }
          }
          if (leadoutMate) {
            scratch.passDir = 0;
            scratch.passBlockerId = null;
            r.targetLateralM += (leadoutMate.lateralOffsetM - r.targetLateralM) * Math.min(1, dtSec * 2.5);
          } else {
            let blocker: LiveRiderSimState | null = null;
            let blockerDist = Infinity;
            let leftClear = 0;
            let rightClear = 0;
            for (let j = 0; j < riders.length; j++) {
              const o = riders[j];
              if (o.isPlayer) continue;
              const dx = o.distanceM - r.distanceM;
              const dy = o.lateralOffsetM - r.lateralOffsetM;
              if (dx >= 0.5 && dx <= 6.0 && Math.abs(dy) < 0.85 && dx < blockerDist) {
                blockerDist = dx;
                blocker = o;
              }
              if (dx >= -1.0 && dx <= 6.5) {
                if (dy > 0.2 && dy < 2.2) rightClear += 1;
                if (dy < -0.2 && dy > -2.2) leftClear += 1;
              }
            }
            if (blocker) {
              const canGoRight = blocker.lateralOffsetM + 1.35 <= 3.25;
              const canGoLeft = blocker.lateralOffsetM - 1.35 >= -3.25;
              let passDir = 0;
              if (scratch.passBlockerId === blocker.id && scratch.passDir !== 0 && ((scratch.passDir > 0 && canGoRight) || (scratch.passDir < 0 && canGoLeft))) {
                passDir = scratch.passDir;
              } else if (canGoRight && canGoLeft) {
                passDir = rightClear <= leftClear ? 1 : -1;
              } else if (canGoRight) {
                passDir = 1;
              } else if (canGoLeft) {
                passDir = -1;
              }
              scratch.passBlockerId = blocker.id;
              scratch.passDir = passDir;
              if (passDir !== 0) {
                const targetLane = Math.max(-3.25, Math.min(3.25, blocker.lateralOffsetM + passDir * 1.35));
                r.targetLateralM += (targetLane - r.targetLateralM) * Math.min(1, dtSec * 3.0);
              }
            } else {
              scratch.passBlockerId = null;
            }
          }
        } else {
          // Natural wheel-following auto-draft assist with hysteresis to prevent wheel ping-ponging
          let bestTarget: LiveRiderSimState | null = null;
          let bestScore = Infinity;
          for (let j = 0; j < riders.length; j++) {
            const o = riders[j];
            if (o.isPlayer) continue;
            const dx = o.distanceM - r.distanceM;
            if (dx < 1.0 || dx > 12.0) continue; // stay in line behind a wheel that is a little close, too
            const dy = Math.abs(o.lateralOffsetM - r.lateralOffsetM);
            if (director && j === director.escort && dx < 8) {
              bestTarget = o;
              break;
            }
            if (dy > 2.5) continue;
            const stickBonus = o.id === scratch.draftTargetId ? -1.6 : 0;
            const score = dx + dy * 2.5 + Math.max(0, 1.6 - dx) * 4 + stickBonus;
            if (score < bestScore) {
              bestScore = score;
              bestTarget = o;
            }
          }
          scratch.draftTargetId = bestTarget ? bestTarget.id : null;
          if (bestTarget) {
            const followRate = pelotonPaceLabel !== 'Steady' ? 1.65 : 1.25;
            const draftGoalLat = Math.max(-3.15, Math.min(3.15, bestTarget.lateralOffsetM + crosswindShiftM));
            r.targetLateralM += (draftGoalLat - r.targetLateralM) * Math.min(1, dtSec * followRate);
          }
        }
      } else {
        r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM + ctx.playerLateralSteer * 3.2 * dtSec));
      }

      r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM));
      const playerLatDelta =
        ctx.playerLateralSteer === 0
          ? Math.max(-1.25 * dtSec, Math.min(1.25 * dtSec, (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 2.8)))
          : (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 4.5);
      // Somebody who is in the way moves him over a little; steering by hand always wins
      const nudgeMs = isTT || ctx.playerLateralSteer !== 0 ? 0 : sidewaysMs(scratch.room, playerLatDelta / dtSec) - playerLatDelta / dtSec;
      r.lateralOffsetM = Math.max(-3.25, Math.min(3.25, r.lateralOffsetM + playerLatDelta + nudgeMs * dtSec));

      if (teamOrder === 'leadout' && totalDist - r.distanceM < LEADOUT_RUN_IN_M) {
        for (let j = 0; j < riders.length; j++) {
          const m = riders[j];
          if (scratch.leadoutSlots[j] < 0 || m.leadoutPeelSide !== undefined || m.leadoutLegs === undefined) continue;
          const dx = m.distanceM - r.distanceM;
          if (dx < 1 || dx > 6 || Math.abs(m.lateralOffsetM - r.lateralOffsetM) > 1) continue;
          r.draftFactor = Math.min(0.50, r.draftFactor + LEADOUT_SHELTER * m.leadoutLegs);
          break;
        }
      }

      // Player always delivers true smart-trainer / input watts (zero artificial W' or stamina caps)
      const rawW = Math.max(0, ctx.playerRawWatts);
      r.powerCapped = false;

      let signatureMult = 1;
      if (ctx.signature) {
        let leadM = Infinity;
        if (ctx.signature.type === 'rouleur') for (let j = 0; j < riders.length; j++) if (riders[j] !== r) leadM = Math.min(leadM, r.distanceM - riders[j].distanceM);
        _signatureMoment.distanceM = r.distanceM;
        _signatureMoment.toGoM = totalDist - r.distanceM;
        _signatureMoment.watts = rawW;
        _signatureMoment.ftp = calibration.ftp;
        _signatureMoment.isTimeTrial = isTT;
        _signatureMoment.isInBreak = director?.playerInBreak ?? false;
        _signatureMoment.leadM = leadM;
        signatureMult = stepSignature(ctx.signature, _signatureMoment, dtSec);
      }

      effectivePower = applyEffectivePower(
        rawW,
        calibration.ftp,
        sample.gradePct,
        abilitiesMult,
        ctx.fitness ?? 62,
        signatureMult
      );
      r.powerW = Math.round(rawW);
      r.cadenceRpm =
        rawW < 15
          ? 0
          : ctx.playerCadenceRpm > 0
          ? ctx.playerCadenceRpm
          : Math.round(74 + Math.min(38, (rawW / Math.max(1, calibration.ftp)) * 22 - sample.gradePct * 1.2));
      r.hrBpm =
        ctx.playerHrBpm > 0
          ? ctx.playerHrBpm
          : estimateHeartRate(r.hrBpm, rawW, calibration.ftp, calibration.maxHr, dtSec);

      inTuck = sample.gradePct <= -3.5 && rawW < Math.max(20, calibration.ftp * 0.08) && r.speedMs >= 15.0;
      r.effortState = inTuck
        ? 'tuck'
        : rawW > calibration.ftp * 1.35
        ? 'sprint'
        : sample.gradePct > 5.5 && r.cadenceRpm > 0 && r.cadenceRpm < 76
        ? 'standing'
        : 'seated';

      if (director && director.bunchFrontM > 0) {
        const aheadM = r.distanceM - director.bunchFrontM;
        if (aheadM >= CLEAR_OF_BUNCH_M) {
          r.breakawayTimeSec = (r.breakawayTimeSec ?? 0) + dtSec;
          r.breakawayDistM = (r.breakawayDistM ?? 0) + r.speedMs * dtSec;
        }
        else if (aheadM >= -ON_THE_FRONT_M && r.draftFactor < IN_THE_WIND_DRAFT) r.frontTimeSec = (r.frontTimeSec ?? 0) + dtSec;
      }
    } else {
      const aiScale = r.aiScale ?? 1.0;
      const baseAiFtp = playerFtpWkg * r.weightKg * aiScale;
      const frontBasePct = 0.91 * pelotonTempoMult;
      // Sheltered AI riders modulate effort so the pack cruises cleanly at Z2/low Z3 in the draft
      let plannedPct = isTT ? Math.max(1, r.ttPacePct ?? 1) : 1;
      let targetPct =
        !isTT && r.draftFactor >= 0.14
          ? frontBasePct * (1 - r.draftFactor * 0.50)
          : isTT ? frontBasePct : frontPullPct(frontBasePct, r.distanceM - pelotonDist, isBunchTowed && !r.isTeammate);
      let intent: LiveRiderSimState['aiIntent'] = 'cruise';
      let isBreakActive = false;
      let sprintLineM = Infinity; // metres to the line this rider is sprinting for
      let sprintEffort = 1;
      // "3 Leadout": metres this teammate is short of (+) or past (-) the slot ahead of the player
      let trainDeltaM = Infinity;
      let onDuty = false; // working in the wind for the team

      const grade = sample.gradePct;
      const myDistToFinish = totalDist - r.distanceM;
      const isTrainRider = trains !== null && isInTrain(trains, i, myDistToFinish);

      if (isTT) {
        targetPct = (r.ttPacePct ?? 1) * (1 + terrainShiftPct(grade)) * ttPacingMult(r.ttPacing ?? 0, r.distanceM / totalDist);
        if (myDistToFinish < 300) targetPct += 0.06;
        intent = 'cruise';
      } else {
        // Rotating 4-rider breakaway paceline (or organic mid-stage launch on hills/alpine stages)
        if (r.isBreakawayRider && myDistToFinish > SPRINT_WINDUP_M) {
          const gapAhead = r.distanceM - pelotonDist;
          if (gapAhead >= 20) {
            isBreakActive = true;
            intent = 'break';
            const gapBias =
              gapAhead <= 140
                ? 1.0
                : gapAhead >= breakEaseM
                ? 0.88
                : 1.0 - ((gapAhead - 140) / (breakEaseM - 140)) * 0.12;
            const legs = workingLegs(riderEnergyPct(r));
            const fatigueBias = 0.88 + 0.12 * legs;
            const sinceSettledSec = director ? elapsedSec - director.settledSec : Infinity;
            const phaseBoost =
              sinceSettledSec < BREAK_START_SEC
                ? (isHills ? BREAK_START_BOOST_HILLS : BREAK_START_BOOST) * (1 - sinceSettledSec / BREAK_START_SEC)
                : BREAK_FINALE_BOOST * Math.max(0, Math.min(1, (raceProgress - 0.7) / 0.15)) * legs;
            const chaseResponse = isPlayerOrderedChase
              ? BREAK_CHASE_RESPONSE * Math.max(0, Math.min(1, (200 - gapAhead) / 80))
              : 0;
            const aiBreakPct =
              director?.playerInBreak || isHills
                ? 0
                : BREAK_AI_PCT[stage.tier] * (1 + BREAK_AI_LONG_GAIN * Math.max(0, Math.min(1, (totalDist - 8000) / 12000)));
            const frontPct = (BREAK_FRONT_PCT + aiBreakPct + chaseResponse) * gapBias * fatigueBias + phaseBoost;
            const mySlot = scratch.breakSlots[i];
            if (director && breakLead >= 0 && playerRef) {
              // The player is one of us: ride at the pace we agree on, and give a willing companion time to close up
              const isAttack = director.breakAttacker >= 0;
              const behindM = rotLeadDist - playerRef.distanceM;
              const waitPct = !isAttack && director.cooperation >= 0.4 && behindM > 14 && behindM < 45 ? 0.07 : 0;
              const commitPct =
                director.cooperation >= 0.5 ? BREAK_LONG_RACE_PCT * Math.max(0, Math.min(1, (totalDist - 6000) / 5000)) : 0;
              const pacePct = Math.max(0.7, frontPct + (director.cooperation - 0.7) * BREAK_COOPERATION_PCT + commitPct - waitPct);
              director.breakPacePct = pacePct * aiScale;
              if (i === director.breakAttacker) {
                const leftSec = director.breakAttackUntilSec - elapsedSec;
                targetPct = leftSec > director.breakAttackSec - 6 ? 1.7 : 1.2;
                intent = 'attack';
              } else if (i === breakLead) {
                targetPct = pacePct;
              } else {
                let rank = 1;
                for (let j = 0; j < riders.length; j++) {
                  if (j === i || j === breakLead || scratch.breakSlots[j] < 0) continue;
                  const older = director.lastPullSec[j] - director.lastPullSec[i];
                  if (older < 0 || (older === 0 && j < i)) rank++;
                }
                const slotDelta = riders[breakLead].distanceM - rank * 2.2 - r.distanceM;
                const slotAdj = Math.max(-0.3, Math.min(isAttack ? 0.3 : 0.18, slotDelta * 0.045));
                targetPct = Math.max(0.45, pacePct * (1 - r.draftFactor * 0.42) + slotAdj);
              }
            } else if (mySlot === rotLead) {
              targetPct = frontPct;
            } else {
              const relSlot = (mySlot - rotLead + breakSlotCount) % breakSlotCount;
              const slotTargetDist = rotLeadDist - relSlot * 2.2;
              const slotDelta = slotTargetDist - r.distanceM;
              const slotAdj = Math.max(-0.22, Math.min(0.18, slotDelta * 0.045));
              targetPct = Math.max(0.5, frontPct * (1 - r.draftFactor * 0.42) + slotAdj);
            }
          }
        }

        // Riders who cannot climb roll over an uphill finish instead of sprinting for a place in the thirties
        const hasGivenUp = isHills && grade > 4 && (r.ratings.mountain + r.ratings.hills) / 2 < climbField.giveUpBelow - 2;
        if (isHills && grade > climbField.rampFromPct && (!isBreakActive || grade >= CLIMB_RAMP_FULL_PCT)) {
          const skill = stage.biome === 'alpine' ? r.ratings.mountain : (r.ratings.mountain + r.ratings.hills) / 2;
          const climb = climbAt(director, r.distanceM);
          if (climb) plannedPct = climb.effort;
          const climbPct = (climb?.effort ?? 1) *
            ((stage.biome === 'alpine' ? climbField.alpinePct : climbField.hillsPct) +
            (skill - climbField.refRating) * climbField.skillPct +
            Math.max(0, skill - climbField.topAbove) * climbField.topPct +
            (climb?.isToFinish ? -Math.min(CLIMB_GIVE_UP_MAX, Math.max(0, climbField.giveUpBelow - skill) * CLIMB_GIVE_UP_PCT) * Math.max(0, Math.min(1, (raceProgress - 0.3) / 0.3)) : 0) +
            CLIMB_LATE_PCT * raceProgress);
          const t = Math.min(1, (grade - climbField.rampFromPct) / (CLIMB_RAMP_FULL_PCT - climbField.rampFromPct));
          let groupPct = 0;
          const toGroupM = climbGroupDist - r.distanceM;
          const extraPct = director ? climbExtra(director.climbPlay, riders, i, elapsedSec) : 0;
          if (extraPct < 0.1 && Math.abs(toGroupM) < CLIMB_GROUP_REACH_M && raceProgress < (director?.plot.groupUntil ?? CLIMB_GROUP_UNTIL)) {
            // Wait for company when clear of it, dig in to stay with it while there is something left
            const canDig = r.wPrimeJ > r.wPrimeMaxJ * 0.15;
            groupPct = Math.max(
              climbGroupChasing ? -0.02 : -0.1,
              Math.min(canDig ? 0.03 : 0, toGroupM * 0.005 + (climbGroupChasing ? 0.03 : 0))
            );
          }
          let planPct = 0;
          if (director && director.phase === 'settled' && !director.playerInBreak && !climb?.isToFinish) {
            if (r.isBreakawayRider) planPct = BREAK_CLIMB_PCT[stage.tier];
            else if (extraPct < 0.1 && (!director.isControlling || raceProgress < BUNCH_CLIMB_EASE_UNTIL)) {
              // The best climbers do not ride away from the others for nothing either
              const aheadM = r.distanceM - pelotonDist - CLIMB_WAIT_FROM_M;
              planPct = -(director.isControlling ? BUNCH_CLIMB_EASE_CONTROLLED : BUNCH_CLIMB_EASE) - Math.max(0, Math.min(CLIMB_WAIT_PCT, aheadM * 0.006));
            }
          }
          targetPct += (climbPct + groupPct + planPct - targetPct) * t * t * (3 - 2 * t);
          if (extraPct !== 0 && !isBreakActive && grade > climbField.rampFromPct + 0.5) {
            if (director && director.climbPlay.pullers.includes(i) && director.climbPlay.captain >= 0) {
              // A helper rides at the pace of his captain, which is more than he can hold
              const captain = riders[director.climbPlay.captain];
              const holdM = climbGroupDist + 5 - r.distanceM;
              const capSkill = stage.biome === 'alpine' ? captain.ratings.mountain : (captain.ratings.mountain + captain.ratings.hills) / 2;
              targetPct = Math.max(targetPct, targetPct + (capSkill - skill) * climbField.skillPct + director.climbPlay.press + Math.max(-0.12, Math.min(0.16, holdM * 0.02)));
              intent = 'chase';
            } else {
              targetPct += extraPct;
              if (extraPct > 0.1) intent = 'attack';
            }
          }
        } else if (isHills && grade < -2 && director && director.phase === 'settled' && !director.playerInBreak && !director.isControlling && !r.isBreakawayRider) {
          // Nobody takes risks downhill for a break that has been let go
          targetPct -= BUNCH_DESCENT_EASE;
        } else if (grade >= 5.0) {
          targetPct = 0.94 + (r.ratings.mountain - 70) * 0.01;
          const extraPct = director && !isBreakActive ? climbExtra(director.climbPlay, riders, i, elapsedSec) : 0;
          targetPct += extraPct;
          if (extraPct > 0.1) intent = 'attack';
        }

        if (grade >= 5.0) {
          if (r.isStar && grade >= 7.0 && raceProgress > 0.42 && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
            targetPct += isHills ? CLIMB_STAR_KICK : 0.13;
            intent = 'attack';
          } else if (myDistToFinish < (isHills ? 350 : 1500) && r.wPrimeJ > r.wPrimeMaxJ * 0.15) {
            targetPct += 0.1;
            intent = 'attack';
          }
        }

        if (sample.surface === 'cobbles') {
          targetPct += isOnStones
            ? Math.max(-0.2, Math.min(0.12, (r.ratings.cobbles - PAVE_SKILL_REF[stage.tier]) * PAVE_SKILL_PCT))
            : (r.ratings.cobbles - 70) * 0.005 + 0.03;
        }

        if (upcomingLine) {
          const distToLine = upcomingLine.distKm * 1000 * spline.scaleFactor - r.distanceM;
          if (distToLine > 0 && distToLine < INTERMEDIATE_WINDUP_M) {
            if (upcomingLine.type === 'sprint' && (r.role === 'sprinter' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.42;
              intent = 'sprint';
              sprintLineM = distToLine;
              sprintEffort = INTERMEDIATE_EFFORT;
            } else if (upcomingLine.type === 'kom' && (r.role === 'climber' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.22;
              intent = 'attack';
            }
          }
        }

        if (!isBreakActive && myDistToFinish < finaleM + 300 && myDistToFinish >= SPRINT_WINDUP_M) {
          if (r.isSpent) {
            // Nothing left to work with: just hang on
          } else if (r.role === 'domestique') {
            targetPct = Math.max(targetPct, 1.02);
            intent = 'leadout';
          } else if (r.role === 'sprinter' || r.role === 'leader') {
            // Sprinters fight their way to the front before the last corner, whoever leads the bunch there
            const toFrontM = director && r.role === 'sprinter' ? Math.max(0, director.bunchFrontM - 6 - r.distanceM) : 0;
            targetPct = Math.max(targetPct, 0.94 + Math.min(SPRINTER_MOVE_UP, toFrontM * 0.012));
          }
        } else if (myDistToFinish < SPRINT_WINDUP_M && (r.wPrimeJ > 600 || r.sprintLaunchSec !== undefined)) {
          if (stage.biome === 'alpine') {
            targetPct = Math.max(targetPct, 1.16 + (r.ratings.accel - 65) * 0.008);
            intent = 'attack';
          } else if (myDistToFinish < FINISH_KICK_SEC * r.speedMs && !hasGivenUp) {
            // A full bunch comes to the last corner, but most of it has no business in the sprint
            const isPassenger = !isHills && r.ratings.sprint < PASSENGER_BELOW[stage.tier] && r.role !== 'sprinter' && !r.isBreakawayRider && !r.isTeammate;
            targetPct = Math.max(targetPct, isPassenger ? PASSENGER_PCT : 1.4 + (r.ratings.sprint - 68) * 0.02);
            intent = 'sprint';
            sprintLineM = myDistToFinish;
            sprintEffort = stage.tier === 'continental' && r.ratings.sprint < 66 ? NO_SPRINTER_EFFORT : 1;
            if (isPassenger) sprintEffort *= PASSENGER_EFFORT;
          }
        }

        const move = director ? director.move[i] : MOVE_NONE;
        if (director && move === MOVE_ATTACK && elapsedSec >= director.moveSinceSec[i]) {
          // Jump hard, then ride together with whoever came along
          const behindM = director.moveFrontM - r.distanceM;
          const sinceSec = elapsedSec - director.moveSinceSec[i];
          const holdPct = ATTACK_HOLD_PCT - ATTACK_CLIMB_EASE * Math.max(0, Math.min(1, grade / 6));
          const movePct =
            sinceSec < ATTACK_JUMP_SEC
              ? ATTACK_JUMP_PCT
              : sinceSec < ATTACK_CLEAR_SEC
              ? ATTACK_JUMP_PCT + ((holdPct + 0.1 - ATTACK_JUMP_PCT) * (sinceSec - ATTACK_JUMP_SEC)) / (ATTACK_CLEAR_SEC - ATTACK_JUMP_SEC)
              : (i === director.orderedMate ? holdPct + 0.04 : holdPct) -
                // Nobody holds that for ever: from here on the chase gains
                (director.moveSticks || director.phase === 'settled' || director.isPlayerMove ? 0 : Math.min(ATTACK_FADE_MAX, (sinceSec - ATTACK_CLEAR_SEC) * (ATTACK_FADE_PER_SEC / director.moveScale))) + Math.min(0.22, Math.max(0, behindM - 2) * 0.03) - (director.moveSize > 1 && behindM < 1 ? 0.04 : 0);
          targetPct = Math.max(targetPct, movePct);
          intent = 'attack';
          isBreakActive = true;
        } else if (move === MOVE_SIT_UP) {
          targetPct = Math.min(targetPct, 0.5);
          intent = 'recover';
        } else if (director && (i === director.pullerA || i === director.pullerB) && myDistToFinish > 1000) {
          // The team in charge rides on the front of the bunch, a length apart
          const holdM = pelotonDist + CHASE_FRONT_M - (i === director.pullerB ? CHASE_SLOT_SPACING_M : 0) - r.distanceM;
          targetPct = Math.max(0.35, 1.05 * pelotonTempoMult + Math.max(-0.7, Math.min(0.08, holdM * 0.045)));
          intent = 'chase';
          onDuty = true;
        }

        if (inGutter && !isBreakActive && intent !== 'sprint') {
          // No shelter and no room in the echelon: strong riders hang on a little longer
          targetPct = Math.min(targetPct, GUTTER_PCT + (r.ratings.flat - 70) * 0.006);
        }

        if (r.isHelpingPlayer && playerRef) {
          // Soft-pedal until the player is near, then come up to his speed in time and take him along
          const leadM = r.distanceM - playerRef.distanceM;
          const wantMs = helperSpeedMs(leadM, playerRef.speedMs, pelotonSpeedMs);
          // He sits up and feathers the brakes, or the bunch is out of sight before the two have met
          if (leadM > 12 && r.speedMs > wantMs) r.speedMs = Math.max(wantMs, r.speedMs - HELPER_BRAKE_MS2 * dtSec);
          const bikeKg = 8;
          const airMs = wantMs + headwindMs;
          const holdN = 0.5 * 1.2 * 0.295 * (1 - r.draftFactor) * airMs * Math.abs(airMs) + (r.weightKg + bikeKg) * 9.81 * (0.004 + sample.grade);
          const needW = (holdN + (r.weightKg + bikeKg) * Math.max(-1, Math.min(HELPER_PUSH_MS2, (wantMs - r.speedMs) * 0.9))) * wantMs / 0.97;
          targetPct = Math.max(0.2, Math.min(HELPER_EMPTY_PCT + (HELPER_FRESH_PCT - HELPER_EMPTY_PCT) * workingLegs(riderEnergyPct(r)), needW / Math.max(1, baseAiFtp)));
          intent = 'protect';
          onDuty = leadM < 10;
          // Points on the way are not for him today
          sprintLineM = Infinity;
          r.sprintLaunchSec = undefined;
        }

        // PCM Tactical Team Radio orders for active teammates
        if (scratch.leadoutSlots[i] >= 0) {
          if (isPlayerOrderedChase && myDistToFinish >= 450) {
            const legs = workingLegs(riderEnergyPct(r));
            onDuty = r.isChasePulling === true;
            const isPulling = r.isChasePulling;
            const pullPct = ctx.playerRole === 'leader' ? 1.24 : 1.20;
            const supportPct = ctx.playerRole === 'leader' ? 1.06 : 1.02;
            // Hold station on the front of the bunch: tow it along instead of riding away from it
            const slotRank = (scratch.leadoutSlots[i] - chaseLeadA + chaseCount) % chaseCount;
            const slotDelta = pelotonDist + CHASE_FRONT_M - slotRank * CHASE_SLOT_SPACING_M - r.distanceM;
            const slotAdj = Math.max(-0.85, Math.min(0.06, slotDelta * 0.045));
            const basePct = isPulling ? pullPct - 0.18 * (1 - legs) : supportPct * (1 - r.draftFactor * 0.42);
            targetPct = Math.max(0.35, basePct + slotAdj);
            intent = 'chase';
          } else if (teamOrder === 'leadout' && playerRef && myDistToFinish >= 450) {
            // What counts in the sprint is what the race, and the train itself, have left him
            r.leadoutLegs = kickLegs(r);
            const legs = r.leadoutLegs;
            onDuty = r.draftFactor < 0.3;
            const slotIdx = scratch.leadoutSlots[i];
            const slotDist = playerRef.distanceM + 2.4 + slotIdx * 2.3;
            const leadDelta = slotDist - r.distanceM;
            // Fight for position on the run-in, so the train keeps up when the player moves up the bunch
            const runInBoost =
              myDistToFinish < LEADOUT_RUN_IN_M && r.distanceM < pelotonDist + LEADOUT_CLEAR_M + LEADOUT_FRESH_CLEAR_M * legs ? LEADOUT_RUN_IN_BOOST * legs : 0;
            // Tired men ride along in the bunch, so they win no places for the player either
            const push = LEADOUT_TIRED_PUSH + (1 - LEADOUT_TIRED_PUSH) * legs;
            const leadPct =
              leadDelta > 3.0
                ? 1 + 0.14 * push + runInBoost
                : leadDelta > 0
                ? 1 + 0.07 * push + runInBoost
                : leadDelta > -3.0
                ? 1.0 + runInBoost * 0.75
                : Math.max(0.6, 0.86 + Math.min(0, leadDelta + 8) * 0.03); // too far up the road: wait for the player
            if (leadDelta <= -3.0 && intent !== 'sprint' && intent !== 'attack') {
              targetPct = leadPct;
            } else {
              targetPct = Math.max(targetPct, leadPct);
            }
            const place = r.leadoutPeelSide === undefined ? scratch.train.indexOf(i) : -1;
            if (place === 0) {
              // The front man sets the pace. He only waits when the player cannot hold the wheel
              const pull = (myDistToFinish < LEADOUT_RUN_IN_M ? TRAIN_PULL_LATE_PCT : TRAIN_PULL_PCT) * (0.75 + 0.25 * legs);
              const wait = Math.max(0, Math.min(1.1, (trainGapM - 2) * 0.16));
              targetPct = Math.max(0.6, pull - wait);
              const overW = (targetPct - 1) * baseAiFtp;
              if (overW > 0 && r.draftFactor < 0.3) r.wPrimeJ = Math.max(0, r.wPrimeJ - overW * TRAIN_WIND_COST * dtSec);
              if (r.wPrimeJ < r.wPrimeMaxJ * TRAIN_EMPTY) r.leadoutPeelSide = playerRef.lateralOffsetM >= 0 ? -1 : 1;
            } else if (place > 0) {
              const front = riders[scratch.train[place - 1]];
              const slotM = Math.max(front.distanceM - 2.3, playerRef.distanceM + 2.2) - r.distanceM;
              const wantMs = Math.max(playerRef.speedMs, front.speedMs) + Math.max(-1.2, Math.min(1.6, slotM * 0.35));
              targetPct = linePct(r, wantMs, headwindMs, sample.grade, baseAiFtp);
            }
            if (intent !== 'sprint' && intent !== 'attack') {
              intent = 'leadout';
            }
          }
        }

        if (scratch.leadoutSlots[i] >= 0 && teamOrder === 'leadout' && playerRef && sprintLineM === myDistToFinish) {
          trainDeltaM = playerRef.distanceM + 2.4 + scratch.leadoutSlots[i] * 2.3 - r.distanceM;
          if (trainDeltaM > LEADOUT_TRAIN_REACH_M || trainDeltaM < -LEADOUT_SERVE_REACH_M) trainDeltaM = Infinity;
          if (r.leadoutPeelSide === undefined && Math.abs(playerRef.distanceM - r.distanceM) < LEADOUT_SERVE_REACH_M) {
            // The last man stays until the player goes, however tired he is; those in front of him are done sooner
            let menBehind = 0;
            for (let j = 0; j < riders.length; j++) {
              if (j === i || !isTrainMan(riders[j], director, j) || riders[j].distanceM < playerRef.distanceM - 1) continue;
              if (riders[j].distanceM < r.distanceM || (riders[j].distanceM === r.distanceM && j < i)) menBehind++;
            }
            const peelM =
              sprintGoDistanceM(playerRef.speedMs, playerRef.gradePct) +
              LEADOUT_PEEL_LEAD_M +
              (menBehind > 0 ? LEADOUT_TIRED_PEEL_M * (1 - (r.leadoutLegs ?? leadoutLegs(riderEnergyPct(r)))) + menBehind * LEADOUT_PEEL_STEP_M : 0);
            if (myDistToFinish < peelM) {
              // Swing off to the nearer edge, unless the player is already riding along it
              const nearSide = playerRef.lateralOffsetM >= 0 ? 1 : -1;
              r.leadoutPeelSide = Math.abs(playerRef.lateralOffsetM) < 1.4 ? nearSide : nearSide === 1 ? -1 : 1;
            }
          }
        }
        if (trains && isTrainRider && sprintLineM === Infinity) {
          const train = trains.trains[trains.trainOf[i]];
          const place = trains.placeOf[i];
          if (place === 0 && director) {
            const lateT = Math.max(0, Math.min(1, (1300 - myDistToFinish) / 500));
            // Behind the first riders he brings the line up to them; on the front he does not ride away from it
            const next = riders[train.size > 1 ? train.men[1] : train.sprinter];
            const waitPct = Math.max(0, Math.min(0.5, (r.distanceM - next.distanceM - RIVAL_TRAIN_GAP_M - 2) * 0.08));
            const moveUpPct = Math.max(0, Math.min(0.2, (director.bunchFrontM - 1 - r.distanceM) * 0.02));
            targetPct = RIVAL_TRAIN_PCT + (RIVAL_TRAIN_LATE_PCT - RIVAL_TRAIN_PCT) * lateT + moveUpPct - waitPct;
          } else if (place > 0) {
            const front = riders[train.men[place - 1]];
            const slotM = front.distanceM - RIVAL_TRAIN_GAP_M - r.distanceM;
            // Whoever is ahead of his place drifts back gently, as others are on his wheel
            targetPct = linePct(r, front.speedMs + Math.max(-0.4, Math.min(1.4, slotM * 0.22)), headwindMs, sample.grade, baseAiFtp);
          }
          intent = 'leadout';
        }
        if (director && playerRef && i === director.escort) {
          const leadM = r.distanceM - playerRef.distanceM;
          // He only makes ground with the player on his wheel, so whoever cannot follow is not left behind
          const isOn = leadM > 1 && leadM < 5 && Math.abs(r.lateralOffsetM - playerRef.lateralOffsetM) < 1.6;
          const wantMs = isOn ? Math.max(pelotonSpeedMs + ESCORT_GAIN_MS, playerRef.speedMs) + Math.max(-1, Math.min(0.6, (ESCORT_WHEEL_M - leadM) * 0.5)) : playerRef.speedMs + Math.max(-2, Math.min(2, (ESCORT_WHEEL_M - leadM) * 0.4));
          targetPct = linePct(r, wantMs, headwindMs, sample.grade, baseAiFtp);
          intent = 'protect';
          onDuty = true;
        }
        if (r.leadoutPeelSide !== undefined) intent = 'recover';
        if (playerRef && director && i === director.rivalIdx && (isRivalOnWheel || isRivalFollowing)) {
          const slotM = playerRef.distanceM - RIVAL_WHEEL_GAP_M - r.distanceM;
          targetPct = linePct(r, playerRef.speedMs + Math.max(-1.2, Math.min(isRivalFollowing ? 3 : 1.4, slotM * 0.3)), headwindMs, sample.grade, baseAiFtp, isRivalFollowing ? RIVAL_JUMP_PCT : undefined);
          intent = isRivalFollowing ? 'attack' : 'chase';
        }

        // Keep non-break peloton cohesive with realistic gentle elastic spacing
        if (!isBreakActive && r.groupLabel === 'Peloton' && intent === 'cruise') {
          const offset = r.distanceM - pelotonDist;
          if (offset < -12 && offset >= -OUT_OF_BUNCH_M) targetPct += 0.07;
          else if (offset > 14) targetPct -= 0.08 + Math.min(0.2, (offset - 14) * 0.01);
        }
        if (!isHills && pave === null && !playerIsAway && !isBreakActive && !r.isBreakawayRider && !r.isSpent && !inGutter && intent === 'cruise' && Math.abs(grade) < 3 && myDistToFinish <= finaleM + 300 && myDistToFinish >= SPRINT_WINDUP_M) {
          const backM = pelotonDist - r.distanceM;
          if (backM > RUN_IN_HOLD_FROM_M && backM < RUN_IN_HOLD_TO_M && r.wPrimeJ > r.wPrimeMaxJ * RUN_IN_HOLD_RESERVE)
            targetPct = Math.max(targetPct, Math.min(RUN_IN_HOLD_MAX_PCT, 0.8 + backM * 0.02));
        }
        if (lastTopM > 0 && r.distanceM > lastTopM && r.distanceM > pelotonDist + LATE_CLIMB_AHEAD_M && intent === 'cruise' && !isBreakActive && !r.isSpent && myDistToFinish > finaleM) {
          targetPct = Math.max(targetPct, LATE_CLIMB_TEMPO * (1 - r.draftFactor * 0.5));
        }
        if (holdTogether > 0 && !isBreakActive && !r.isBreakawayRider && intent === 'cruise' && !r.isSpent && myDistToFinish > finaleM) {
          const offset = r.distanceM - pelotonDist;
          if (offset < -HOLD_TOGETHER_BACK_M && targetPct < HOLD_TOGETHER_CLOSE_PCT) {
            targetPct = Math.min(HOLD_TOGETHER_CLOSE_PCT, targetPct + holdTogether * Math.min(0.3, (-offset - HOLD_TOGETHER_BACK_M) * 0.012));
          } else if (offset > HOLD_TOGETHER_FRONT_M) {
            targetPct -= holdTogether * Math.min(0.25, (offset - HOLD_TOGETHER_FRONT_M) * 0.01);
          }
        }
      }

      // Over the top whoever is in front looks round and freewheels, until those just behind are back on. A real split is not waited for
      const isDownhill = grade < HOLE_DESCENT_PCT;
      if (isDownhill && !isTT && intent === 'cruise' && !isBreakActive && !r.isBreakawayRider && myDistToFinish > finaleM) {
        const aheadM = r.distanceM - pelotonDist;
        if (aheadM > DESCENT_WAIT_FROM_M && aheadM < DESCENT_WAIT_TO_M) targetPct = Math.max(0.2, targetPct - Math.min(DESCENT_WAIT_PCT, (aheadM - DESCENT_WAIT_FROM_M) * 0.03));
      }
      // A hole in the bunch is closed before it grows. Uphill, on stones and in the gutter the legs decide who stays
      if (
        !isTT && elapsedSec > HOLE_AFTER_SEC && scratch.room.next >= 0 && (intent === 'cruise' || (intent === 'leadout' && !isTrainRider && teamOrder !== 'leadout')) && !isBreakActive && !r.isBreakawayRider && !r.isSpent && !r.isHelpingPlayer && !isInSideWind && !isOnStones &&
        grade < HOLE_MAX_GRADE_PCT && scratch.room.nextM > HOLE_FROM_M && scratch.room.nextM < HOLE_REACH_M &&
        (isDownhill || r.wPrimeJ > r.wPrimeMaxJ * RUN_IN_HOLD_RESERVE) && isInBunch(riders[scratch.room.next], director, scratch.room.next, pelotonDist + (isDownhill ? HOLE_DESCENT_REACH_M : 0))
      ) {
        const wantMs = riders[scratch.room.next].speedMs + Math.min(1.4, (scratch.room.nextM - HOLE_FROM_M + 0.5) * 0.2);
        targetPct = Math.max(targetPct, linePct(r, wantMs, headwindMs, grade / 100, baseAiFtp, HOLE_MAX_PCT));
      }

      // Riders who lost the bunch share the work: one in the wind, the others in line on his wheel
      const isOffBack =
        !isTT && !isBreakActive && !r.isHelpingPlayer && intent === 'cruise' && grade < 4 && !r.isSpent && r.distanceM < pelotonDist - OFF_BACK_M && myDistToFinish > finaleM;
      if (isOffBack) {
        let nextM = Infinity;
        for (let j = 0; j < riders.length; j++) {
          const dx = scratch.distM[j] - r.distanceM;
          if (j === i || dx < 0 || dx > 12 || (dx === 0 && j > i) || riders[j].isPlayer) continue;
          // Whoever has fresher legs than the man in front comes through, and so the turns go round
          if (dx < 5 && riders[j].staminaPct < r.staminaPct - 2) continue;
          if (dx < nextM) nextM = dx;
        }
        if (nextM < OFF_BACK_WHEEL_M) targetPct = Math.max(0.5, targetPct - (OFF_BACK_WHEEL_M - nextM) * 0.14);
        else if (r.distanceM > pelotonDist - OFF_BACK_SIGHT_M) targetPct = Math.max(targetPct, OFF_BACK_PULL_PCT * (1 - r.draftFactor * 0.35));
      }

      // On a climb of close to an hour the limit lies below FTP, for everyone
      const sustainPct = Math.min(1, plannedPct);
      if (targetPct > 1.06 * sustainPct && r.wPrimeJ < 400) {
        targetPct = 0.96 * sustainPct;
      }
      if (r.staminaPct < 30 && targetPct > 1.18) {
        targetPct = 1.08 + (targetPct - 1.08) * (0.65 + (r.staminaPct / 30) * 0.35);
      }

      const wave = Math.sin(elapsedSec * 0.35 + r.bibNumber * 1.7) * 0.025;
      let aiWatts = Math.max(60, baseAiFtp * (targetPct + wave));
      if (sprintLineM < Infinity) {
        const inTrain = trainDeltaM < Infinity;
        const energy = riderEnergyPct(r);
        // Tired legs sprint slower, and a lead-out man gives what the day has left him
        const legShare = inTrain
          ? LEADOUT_EMPTY_SHARE + (LEADOUT_FRESH_SHARE - LEADOUT_EMPTY_SHARE) * (r.leadoutLegs ?? leadoutLegs(energy))
          : (0.73 + 0.2 * Math.min(1, energy / 70)) * (1 - teamWorkLoss(director, r.teamId, elapsedSec)) +
            // Whoever was towed to the line in a break pays it back with a fresh sprint
            (r.isBreakawayRider ? TOWED_SPRINT_GAIN * Math.max(0, Math.min(1, (energy - 70) / 15)) : 0);
        const peak = sprintPeakWatts(r, player6sWkg, stage.tier, grade) * sprintEffort * legShare;
        // The pace winds up towards the launch, so an early long-range jump gets no free gap
        const secToLine = sprintLineM / Math.max(3, r.speedMs);
        if (secToLine < SPRINT_WINDUP_SEC) {
          const windup = Math.min(1, (2 * (SPRINT_WINDUP_SEC - secToLine)) / SPRINT_WINDUP_SEC);
          const held = inTrain ? 1 : 1 - LEADOUT_HOLDS_BUNCH * trainLegs;
          aiWatts = Math.max(aiWatts, peak * SPRINT_WINDUP_SHARE * (0.75 + 0.25 * windup) * held);
          // A train on its last men still rides as hard as it can, or the bunch would swallow it
          if (inTrain && trainDeltaM > -5) aiWatts = Math.max(aiWatts, baseAiFtp * (r.wPrimeJ > r.wPrimeMaxJ * 0.06 ? TRAIN_LAST_PCT : 1.1));
        }
        // Lead-out men open early and burn out in front, so the player comes off a fast wheel
        const launchSec = inTrain
          ? LEADOUT_LAUNCH_SEC + LEADOUT_FRESH_LAUNCH_SEC * (r.leadoutLegs ?? leadoutLegs(energy))
          : SPRINT_LAUNCH_MIN_SEC +
            laneHash(r.bibNumber + 31) * SPRINT_LAUNCH_SPREAD_SEC +
            (playerHasJumped && r.ratings.sprint >= 70 ? SPRINT_REACT_SEC : 0);
        // If the player goes early, the train goes with them
        if (r.sprintLaunchSec === undefined && (sprintLineM < launchSec * r.speedMs || (inTrain && playerHasJumped))) {
          r.sprintLaunchSec = elapsedSec;
        }
        if (r.sprintLaunchSec !== undefined && r.wPrimeJ > 400) {
          aiWatts = Math.max(aiWatts, peak * sprintPowerShare(elapsedSec - r.sprintLaunchSec));
        }
        // Do not ride the player off the wheel, but never drop below the old finishing effort either
        if (inTrain && trainDeltaM < -2) {
          const eased = Math.max(0.35, 1 + (trainDeltaM + 2) * 0.12);
          aiWatts = trainDeltaM < -9 ? baseAiFtp * 0.8 : Math.max(baseAiFtp * 1.4, aiWatts * eased);
        }
      } else if (r.sprintLaunchSec !== undefined) {
        // Over an intermediate line: sit up and drift back instead of riding away with the points
        const sinceLaunchSec = elapsedSec - r.sprintLaunchSec;
        const isBack =
          sinceLaunchSec > SPRINT_SIT_UP_MAX_SEC ||
          (sinceLaunchSec > SPRINT_SIT_UP_MIN_SEC && r.distanceM < pelotonDist + 6);
        if (isBack) r.sprintLaunchSec = undefined;
        else aiWatts = Math.min(aiWatts, baseAiFtp * 0.55);
      }
      if (r.leadoutPeelSide !== undefined) aiWatts = Math.min(aiWatts, baseAiFtp * LEADOUT_SIT_UP_PCT);
      effectivePower = fieldProgress > 0 ? aiWatts * fieldPowerGain(aiWatts / baseAiFtp, grade, fieldProgress) : aiWatts;
      r.powerW = Math.round(aiWatts);
      r.aiIntent = intent;
      if (
        !isTT &&
        !r.isPlayer &&
        !r.isTeammate &&
        r.isStar &&
        intent === 'attack' &&
        r.distanceM > pelotonDist + 10 &&
        r.distanceM > attackerDist
      ) {
        attackerDist = r.distanceM;
        attackerName = r.name;
      }
      const reserveBefore = r.staminaPct;
      r.staminaPct = stepStamina(
        r.staminaPct,
        aiWatts,
        baseAiFtp,
        r.draftFactor,
        dtSec,
        0.92 + (r.ratings.stamina - 65) * 0.015
      );
      if (!isTT) settleReserve(r, reserveBefore, !onDuty ? 1 : intent === 'chase' ? CHASE_DUTY_COST : r.isHelpingPlayer ? helperDutyCost(totalDist) : LEADOUT_DUTY_COST);
      // A planned effort lasts as long as it was planned for: only what goes beyond it eats into the reserve
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, aiWatts, baseAiFtp * plannedPct, dtSec, r.staminaPct < 30 ? 0.6 : 1.0);
      r.cadenceRpm = Math.round(80 + Math.min(34, (targetPct - 0.6) * 30 - grade * 1.1));
      r.hrBpm = estimateHeartRate(r.hrBpm, aiWatts, baseAiFtp, 194, dtSec);
      inTuck = grade <= -4.5 && r.speedMs >= 15.0 && intent !== 'sprint' && intent !== 'attack' && targetPct < 0.45;
      r.effortState = inTuck
        ? 'tuck'
        : intent === 'sprint'
        ? 'sprint'
        : grade > 6.0 && intent === 'attack'
        ? 'standing'
        : 'seated';

      if (!isTT) {
        // Organic seeded staggered lanes with smooth high-speed / steep-climb echelon narrowing
        const baseLane = laneHash(r.bibNumber) * 2 - 1; // -1..+1
        const weave = Math.sin(elapsedSec * 0.10 + r.bibNumber * 2.13) * 0.04;
        const speedNarrow = pelotonSpeedMs > 12.6 ? Math.max(0.38, 1 - (pelotonSpeedMs - 12.6) * 0.14) : 1.0;
        const climbNarrow = grade > 6.0 ? Math.max(0.45, 1 - (grade - 6.0) * 0.11) : 1.0;
        const widthScale = Math.min(speedNarrow, climbNarrow);

        let desiredLat = (baseLane + weave) * 2.9 * widthScale;
        const isLeadoutTrainRider =
          scratch.leadoutSlots[i] >= 0 &&
          teamOrder === 'leadout' &&
          Boolean(playerRef) &&
          (myDistToFinish >= SPRINT_WINDUP_M || trainDeltaM < Infinity);
        const isBreakPacelineRider = isBreakActive && r.distanceM >= pelotonDist + 20;
        if (r.leadoutPeelSide !== undefined) {
          desiredLat = r.leadoutPeelSide * 3;
        } else if (director && i === director.escort) {
          desiredLat = director.escortSide * 2.6;
        } else if (r.isHelpingPlayer && playerRef) {
          desiredLat = playerRef.lateralOffsetM;
        } else if (isBreakPacelineRider) {
          desiredLat = isInSideWind
            ? Math.max(-2.95, Math.min(2.95, -leewardDir * 1.4 + leewardDir * ((r.bibNumber % 4) * 0.55)))
            : -0.35;
        } else if (trains && isTrainRider) {
          desiredLat = trainLane(trains.trains[trains.trainOf[i]], ownTrainLaneM);
        } else if (isOffBack) {
          desiredLat = isInSideWind ? leewardDir * (1.8 + weave * 0.4) : 0.4 + weave * 0.5;
        } else if ((isLeadoutTrainRider || ((isRivalOnWheel || isRivalFollowing) && director && i === director.rivalIdx)) && playerRef) {
          desiredLat = playerRef.lateralOffsetM;
        } else if (isInSideWind) {
          // Geometric leeward diagonal echelon fanning: leader hugs windward curb, followers step leeward
          const lp = r.linePlace ?? 1;
          if (lp <= ECHELON_SIZE) {
            // The last places do not fit beside the others, so they sit behind them at the leeward edge
            const slot = lp <= ECHELON_WIDE ? lp - 1 : ECHELON_WIDE - 1 - (lp - ECHELON_WIDE);
            desiredLat = leewardDir * Math.min(2.95, -2.7 + slot * ECHELON_STEP_M);
          } else {
            // Gutter riders form single-file line hugging the leeward edge
            desiredLat = leewardDir * (2.25 + ((lp - ECHELON_SIZE) % 3) * 0.22);
          }
        } else if (director && (i === director.pullerA || i === director.pullerB)) {
          desiredLat = (i === director.pullerA ? -0.35 : 0.35) * widthScale;
        } else if (isPlayerOrderedChase && scratch.leadoutSlots[i] >= 0 && intent === 'chase') {
          const slot = scratch.leadoutSlots[i];
          if (slot === chaseLeadA || slot === chaseLeadB) {
            desiredLat = (slot === chaseLeadA ? -0.35 : 0.35) * widthScale;
          } else {
            desiredLat = baseLane * 0.65 * widthScale;
          }
        } else if (intent === 'sprint' || intent === 'attack') {
          // Everybody looks for a line of his own, more to the sides than in the middle
          desiredLat = (Math.sign(baseLane) * (0.7 + Math.abs(baseLane) * 2.1)) * Math.max(0.7, widthScale) + Math.sin(elapsedSec * 0.4 + r.bibNumber) * 0.14;
        }
        for (let j = 0; j < riders.length; j++) {
          const dx = scratch.distM[j] - r.distanceM;
          if (dx >= ROOM_LONG_M || dx <= -ROOM_LONG_M || i === j) continue;
          const dy = r.lateralOffsetM - scratch.latM[j];
          if (dy >= ROOM_WIDE_M || dy <= -ROOM_WIDE_M) continue;
          const o = riders[j];
          const isOwnLine = (isBreakPacelineRider && o.isBreakawayRider) || (isOffBack && scratch.distM[j] < pelotonDist - OFF_BACK_M) || (isLeadoutTrainRider && o.isTeammate && !o.isStar) || (isTrainRider && o.teamId === r.teamId);
          // Grows as they come closer. A push that is simply on or off sends both riders back and forth
          const near = Math.min(1, (ROOM_LONG_M - Math.abs(dx)) / 0.9) * (1 - Math.abs(dy) / ROOM_WIDE_M);
          const push = (isOwnLine ? 0.08 : isInSideWind ? ROOM_PUSH_M * 0.3 : ROOM_PUSH_M) * near;
          desiredLat += dy >= 0 ? push : -push;
        }
        // Who rides in a line stays in it, unless a stranger holds up the train
        const isInLine = (trains !== null && isTrainRider && isMyWheel(trains, i, scratch.room.wheel)) || isBreakPacelineRider || isOffBack;
        const laneSec = isTrainRider ? WAY_ROUND_SEC + 1 : NEW_LANE_SEC;
        if (isInLine) r.wayRoundM = undefined;
        else if ((r.heldBackMs2 ?? 0) > HELD_BACK_MS2 && (intent !== 'cruise' || grade > WAY_ROUND_CLIMB_PCT || (scratch.room.wheel >= 0 && riders[scratch.room.wheel].speedMs < pelotonSpeedMs - SLOW_WHEEL_MS))) {
          // Once he has picked a side he sticks to it for a while
          if (r.wayRoundM === undefined || elapsedSec > (r.wayRoundUntilSec ?? 0) - laneSec + WAY_ROUND_SEC) {
            r.wayRoundM = wayRound(i, riders, scratch.distM, scratch.latM, desiredLat, 3.05) ?? undefined;
            r.wayRoundUntilSec = elapsedSec + laneSec;
          }
        } else if (elapsedSec > (r.wayRoundUntilSec ?? 0)) r.wayRoundM = undefined;
        if (r.wayRoundM !== undefined) desiredLat = r.wayRoundM;
        r.targetLateralM = Math.max(-3.05, Math.min(3.05, desiredLat));
        // He holds his line until there is a reason to leave it, and then he moves over in one smooth go
        const offLineM = r.targetLateralM - r.lateralOffsetM;
        const isCruising = intent === 'cruise' && !isOffBack && !isInSideWind && !isBreakActive;
        const slackM = isCruising && r.wayRoundM === undefined ? HOLD_LINE_M : 0;
        const topLatMs = isInSideWind ? 1.05 : 0.85; // the echelon forms at once
        const wantLatMs = Math.abs(offLineM) <= slackM ? 0 : Math.max(-topLatMs, Math.min(topLatMs, (offLineM - Math.sign(offLineM) * slackM) * 1.15));
        // A train takes its lane with the elbows out, and the others make room
        const freeLatMs = sidewaysMs(scratch.room, wantLatMs);
        const roomLatMs = intent === 'leadout' && Math.abs(wantLatMs) > Math.abs(freeLatMs) ? Math.sign(wantLatMs) * Math.max(Math.sign(wantLatMs) * freeLatMs, Math.min(ELBOW_MS, Math.abs(wantLatMs))) : freeLatMs;
        const latAccel = (roomLatMs !== wantLatMs ? 1.8 : isCruising ? 0.5 : isInSideWind ? 2.5 : 4) * dtSec;
        r.lateralSpeedMs = (r.lateralSpeedMs ?? 0) + Math.max(-latAccel, Math.min(latAccel, roomLatMs - (r.lateralSpeedMs ?? 0)));
        const nextLatM = r.lateralOffsetM + r.lateralSpeedMs * dtSec;
        r.lateralOffsetM = Math.max(-3.05, Math.min(3.05, nextLatM));
        if (nextLatM !== r.lateralOffsetM) r.lateralSpeedMs = 0;
      }
    }

    const aiTier = _teamTierMap.get(r.teamId) ?? stage.tier;
    const bikeWeight = r.isPlayer
      ? equipmentStats.bikeWeightKg
      : aiTier === 'worldtour'
      ? 6.9
      : aiTier === 'proteam'
      ? 7.4
      : 8.1;
    const cdaDelta = r.isPlayer
      ? equipmentStats.totalCdaDelta
      : aiTier === 'worldtour'
      ? -0.013
      : aiTier === 'proteam'
      ? -0.007
      : -0.002;
    const crr = r.isPlayer
      ? equipmentStats.crr
      : aiTier === 'worldtour'
      ? 0.0029
      : aiTier === 'proteam'
      ? 0.0033
      : 0.0037;

    let punchDraft = 0;
    let punchMult = 1;
    if (r.isPlayer && !isTT) {
      r.punch ??= createPunch();
      stepPunch(r.punch, ctx.playerRawWatts, calibration.ftp, r.draftFactor, dtSec);
      // Uphill the legs decide, not the slipstream
      punchMult = sample.gradePct > 4 ? 1 + (punchAccel(r.punch) - 1) * 0.4 : punchAccel(r.punch);
      // In the bunch sprint everybody jumps, so there the wind is the same for all
      if (totalDist - r.distanceM > PUNCH_SHELTER_TO_GO_M) punchDraft = punchShelter(r.punch) * Math.max(0, Math.min(1, 1 - (sample.gradePct - 1.5) / 3));
    }

    const phys = stepRiderPhysics({
      speedMs: r.speedMs,
      powerW: effectivePower,
      riderWeightKg: r.weightKg,
      bikeWeightKg: r.isPlayer ? bikeWeight : withProgress(bikeWeight, TOP_BIKE.bikeWeightKg, fieldProgress),
      grade: sample.grade,
      surface: sample.surface,
      altitudeM: sample.position.y,
      baseCda: isTT ? 0.245 : 0.295, // Realistic pro road/TT aerodynamics (400W flat solo ≈ 45 km/h)
      cdaMult: r.isPlayer ? abilitiesMult.cdaMult : withProgress(1, TOP_SKILLS.cdaMult, fieldProgress),
      cdaDelta: r.isPlayer ? cdaDelta : withProgress(cdaDelta, TOP_BIKE.totalCdaDelta, fieldProgress),
      crr: r.isPlayer ? crr : withProgress(crr, TOP_BIKE.crr, fieldProgress),
      draftFactor: Math.max(r.draftFactor, punchDraft),
      accelMult: punchMult,
      windHeadwindMs: headwindMs,
      inTuck,
      curvatureRadPerM: sample.curvature,
      dtSec,
    });

    // Subtle micro-drafting cohesion ONLY while cruising inside draft (never hold back attacks!)
    let nextSpeed = phys.speedMs;
    if (r.isPlayer && !isTT && totalDist - r.distanceM < BOXED_TO_GO_M) {
      let limitMs = Infinity;
      let ahead = 0;
      for (let j = 0; j < riders.length; j++) {
        const o = riders[j];
        // His own lead-out men get out of the way
        if (o.isPlayer || o.finished || o.leadoutLegs !== undefined || o.leadoutPeelSide !== undefined) continue;
        const aheadM = o.distanceM - r.distanceM;
        if (aheadM > 0 && aheadM < BOXED_AHEAD_M) ahead++;
        limitMs = Math.min(limitMs, boxedSpeedMs(aheadM, o.lateralOffsetM - r.lateralOffsetM, o.speedMs));
      }
      if (ahead >= BOXED_MIN_AHEAD && nextSpeed > limitMs) nextSpeed = Math.max(limitMs, Math.min(nextSpeed, r.speedMs - BOXED_BRAKE_MS2 * dtSec));
    }
    if (
      r.isPlayer &&
      !isTT &&
      r.draftFactor >= 0.25 &&
      ctx.playerRawWatts >= calibration.ftp * (0.55 + ELASTIC_PRESS_PCT * stretched) &&
      ctx.playerRawWatts <= calibration.ftp * 0.92 &&
      sample.gradePct < COHESION_MAX_GRADE_PCT &&
      !isInSideWind &&
      !isOnStones
    ) {
      // Only in the shelter of a flat road: on a climb or out in the gutter the legs decide
      const diff = pelotonSpeedMs - nextSpeed;
      if (diff > 0 && diff < 1.8) {
        nextSpeed += diff * Math.min(1, dtSec * 1.2 * (1 - ELASTIC_HOLD_LOSS * stretched));
      }
    }

    if (!r.isPlayer && !isTT) {
      // In the sprint he squeezes by, as the player can, and a train does not queue behind strangers
      const isSqueezing = r.aiIntent === 'sprint' || (r.aiIntent === 'leadout' && scratch.room.wheel >= 0 && (riders[scratch.room.wheel].teamId !== r.teamId || (trains !== null && !isMyWheel(trains, i, scratch.room.wheel))));
      const wheelMs = scratch.room.wheelMs + (isSqueezing ? BOXED_SQUEEZE_MS : 0);
      const overMs = Math.max(0, nextSpeed - wheelMs);
      const missedMs2 = Math.min(1, overMs / dtSec);
      r.heldBackMs2 = (r.heldBackMs2 ?? 0) + (missedMs2 - (r.heldBackMs2 ?? 0)) * Math.min(1, dtSec / 0.6);
      if (overMs > 0) nextSpeed = Math.max(wheelMs, Math.min(nextSpeed, r.speedMs - WHEEL_BRAKE_MS2 * dtSec));
    }

    const prevDist = r.distanceM;
    r.speedMs = nextSpeed;
    r.draftWattsSaved = Math.round(phys.draftWattsSaved);
    r.distanceM += r.speedMs * dtSec;
    scratch.distM[i] = r.distanceM;
    scratch.latM[i] = r.lateralOffsetM;
    scratch.speedMs[i] = r.speedMs;
    r.crankAngleRad = (r.crankAngleRad + (r.cadenceRpm / 60) * Math.PI * 2 * dtSec) % (Math.PI * 2);

    for (let li = 0; li < stage.lines.length; li++) {
      const line = stage.lines[li];
      const lineDist = line.distKm * 1000 * spline.scaleFactor;
      if (prevDist < lineDist && r.distanceM >= lineDist) {
        const key = `${r.id}:${line.id}`;
        if (!ctx.linesCrossed.has(key)) {
          ctx.linesCrossed.add(key);
          const rank = (ctx.lineCrossCounts[line.id] ?? 0) + 1;
          ctx.lineCrossCounts[line.id] = rank;
          if (line.type === 'split') {
            r.splitsSec = { ...(r.splitsSec ?? {}), [line.id]: tickStartSec + (dtSec * (lineDist - prevDist)) / (r.distanceM - prevDist) };
          }
          const pts = line.points[rank - 1] ?? 0;
          if (line.type === 'sprint') r.sprintPoints += pts;
          if (line.type === 'kom') r.komPoints += pts;
          ctx.onLineCrossed?.(line.id, line.label, line.type, r, rank);
        }
      }
    }

    if (r.distanceM >= totalDist) {
      // Interpolate inside the tick, so riders crossing within the same 1/60 s are still separated
      r.finishTimeSec =
        r.distanceM > prevDist
          ? tickStartSec + (dtSec * (totalDist - prevDist)) / (r.distanceM - prevDist)
          : elapsedSec;
      r.distanceM = totalDist;
      r.finished = true;
    }
    gapClock?.record(r, prevDist, tickStartSec, r.finished ? r.finishTimeSec : elapsedSec);
  }

  scratch.sorted.length = riders.length;
  for (let i = 0; i < riders.length; i++) scratch.sorted[i] = riders[i];
  scratch.sorted.sort(compareByRank);

  const lead = scratch.sorted[0];
  let breakawayCount = 0;
  let maxBreakDist = 0;
  const pelAnchor = scratch.sorted[bunchAnchorIndex(riders, stage)] ?? lead;

  for (let i = 0; i < scratch.sorted.length; i++) {
    const r = scratch.sorted[i];
    r.position = i + 1;
    if (r.finished && r.prevDistanceM < totalDist && stage.format === 'road') {
      r.sprintPoints += FINISH_POINTS[i] ?? 0; // crossed the line this tick
    }
    if (i === 0) {
      r.gapToLeaderSec = 0;
    } else if (lead.finished && r.finished) {
      r.gapToLeaderSec = Math.max(0, r.finishTimeSec - lead.finishTimeSec);
    } else if (gapClock) {
      r.gapToLeaderSec = gapClock.lead.secondsSincePassage(r.distanceM, elapsedSec);
    } else {
      const refSpeed = Math.max(4.5, r.speedMs * 0.65 + lead.speedMs * 0.35);
      r.gapToLeaderSec = Math.max(0, (lead.distanceM - r.distanceM) / refSpeed);
    }
    if (!isTT && r.groupLabel === 'Breakaway') {
      breakawayCount++;
      if (r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (director && director.phase === 'settled') {
    // Once a break is let go it is the riders in it that count, however small the gap
    breakawayCount = director.frontCount;
    maxBreakDist = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if ((r.isBreakawayRider || (r.isPlayer && director.playerInBreak)) && r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (ctx.outMetrics) {
    const pelDistOut = pelAnchor?.distanceM ?? 0;
    const refSpeed = pelAnchor?.finished
      ? Math.max(9.5, pelAnchor.speedMs)
      : Math.max(5, pelAnchor?.speedMs ?? 10);
    ctx.outMetrics.breakawayCount = breakawayCount;
    ctx.outMetrics.maxBreakDist = maxBreakDist;
    ctx.outMetrics.pelotonDist = pelDistOut;
    ctx.outMetrics.pelotonSpeedMs = refSpeed;
    ctx.outMetrics.breakawayGapSec =
      breakawayCount > 0 && maxBreakDist > pelDistOut
        ? gapClock
          ? gapClock.lead.secondsSincePassage(pelDistOut, elapsedSec)
          : (maxBreakDist - pelDistOut) / refSpeed
        : 0;
    ctx.outMetrics.pelotonPaceLabel = pelotonPaceLabel;
    ctx.outMetrics.activeAttackerName = attackerName;
    ctx.outMetrics.isBreakEstablished = director !== undefined && director.phase === 'settled';
    ctx.outMetrics.isPlayerInBreak = director !== undefined && director.playerInBreak;
    ctx.outMetrics.chasingTeamCode = director?.chasingTeamCode;

    // Bridging: player is clear of the bunch with the break still up the road. Prefer the original
    // break riders so someone sitting on the player's wheel isn't mistaken for the break.
    let toBreakM = Infinity;
    let toOtherM = Infinity;
    if (!isTT && playerRef && !playerRef.finished && playerRef.distanceM > pelDistOut + BRIDGE_CLEAR_M) {
      for (let i = 0; i < riders.length; i++) {
        const r = riders[i];
        if (r.isPlayer || r.finished || r.groupLabel !== 'Breakaway') continue;
        const d = r.distanceM - playerRef.distanceM;
        if (d <= 0) continue;
        if (r.isBreakawayRider) toBreakM = Math.min(toBreakM, d);
        else toOtherM = Math.min(toOtherM, d);
      }
    }
    const bridgeM = toBreakM < Infinity ? toBreakM : toOtherM;
    const isBridging = bridgeM < Infinity && bridgeM > BRIDGE_JOINED_M;
    ctx.outMetrics.playerToBreakM = isBridging ? bridgeM : null;
    ctx.outMetrics.playerToBreakSec =
      isBridging && playerRef
        ? gapClock
          ? gapClock.rivalLead.secondsSincePassage(playerRef.distanceM, elapsedSec)
          : bridgeM / refSpeed
        : null;
  }
}
