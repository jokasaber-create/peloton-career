import { LiveRiderSimState, TeamOrder } from '../../types/game';
import { stepClimbPlay } from '../climbPlay';
import { directRace, getRaceDirector, offBackLimitM, say, stageNow, surname } from '../raceDirector';
import { hasTrain, stepRivalTrains } from '../rivalTrains';
import { compareByDistDesc, fieldFtpWkg } from '../startList';
import { OUT_OF_BUNCH_M } from './bunchPace';
import { CLIMB_GROUP_PLACE } from './climbPace';
import { stepSecondEchelon } from './echelon';
import { giveDuties, pickChaseCrew } from './duties';
import { ELASTIC_FROM_MS, ELASTIC_MIN_GRADE_PCT, ELASTIC_SPAN_MS, PLACE_AFTER_SEC } from './elastic';
import { escortUntilM, stepEscort } from './escort';
import { LEADOUT_TRAIN_REACH_M, lineUpTrain } from './leadout';
import { canTakeWheel, RIVAL_LOST_M, RIVAL_WHEEL_FROM_M } from './rivalWheel';
import { bunchAnchorIndex, crosswindStrength, ECHELON_GAP_M, GUTTER_FROM } from './roadConditions';
import { scratch } from './scratch';
import { SPRINT_WINDUP_M } from './sprint';
import { finishBunchTempo, setBunchTempo } from './tempo';
import { endWindDay, stepWindDay } from '../windDay';
import { Tick, tick } from './tick';
import { PelotonStepContext } from './types';

/** With the middle of the field this close to its front the bunch counts as one again after a windy stretch. */
const TOGETHER_M = 40;
/** Nothing about that changes any more this close to the line. */
const SETTLED_BEFORE_M = 2500;

/** Where everybody is, who belongs to which group, and what the race director makes of it. */
function readField(t: Tick, ctx: PelotonStepContext): void {
  const { riders, spline, calibration, elapsedSec, dtSec, gapClock } = ctx;
  const stage = stageNow(riders, ctx.stage);
  const { sorted } = scratch;
  const tickStartSec = elapsedSec - dtSec;

  const totalDist = spline.totalLengthM;
  const isTT = stage.format === 'tt';
  const givenOrder: TeamOrder = ctx.teamOrder ?? 'sit_in';

  // Record previous positions & reuse preallocated ranking scratch array (zero GC!)
  let playerRef: LiveRiderSimState | null = null;
  sorted.length = riders.length;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    ri.prevDistanceM = ri.distanceM;
    ri.prevLateralOffsetM = ri.lateralOffsetM;
    ri.prevCrankAngleRad = ri.crankAngleRad;
    if (ri.isPlayer) playerRef = ri;
    sorted[i] = ri;
  }

  sorted.sort(compareByDistDesc);
  const leaderDist = sorted[0]?.distanceM ?? 0;
  const pelotonAnchorIdx = bunchAnchorIndex(riders, stage);
  const pelotonDist = sorted[pelotonAnchorIdx]?.distanceM ?? leaderDist;
  const pelotonSpeedMs = sorted[pelotonAnchorIdx]?.speedMs ?? 10.0;
  const climbGroupDist = sorted[Math.min(sorted.length - 1, CLIMB_GROUP_PLACE)]?.distanceM ?? leaderDist;

  let breakawayCountPre = 0;
  let maxBreakDistPre = 0;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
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

  const preRefSpeed = sorted[pelotonAnchorIdx]?.finished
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
  if (director?.wind) {
    const news = stepWindDay(director.wind, pelotonDist);
    if (news !== null) say(director, elapsedSec, news, true);
    const middle = sorted[Math.floor(riders.length * 0.42)];
    endWindDay(director.wind, pelotonDist, totalDist - pelotonDist > SETTLED_BEFORE_M && !director.second.isOn && pelotonDist - middle.distanceM < TOGETHER_M);
  }
  if (director) {
    // The anchor of the bunch is another man from tick to tick, so its speed is smoothed first
    if (director.bunchNowMs < 0) director.bunchNowMs = pelotonSpeedMs;
    director.bunchNowMs += (pelotonSpeedMs - director.bunchNowMs) * Math.min(1, dtSec / 0.5);
    if (director.bunchSlowMs < 0) director.bunchSlowMs = pelotonSpeedMs;
    director.bunchSlowMs += (pelotonSpeedMs - director.bunchSlowMs) * Math.min(1, dtSec / 10);
    // Speed that comes from a road going down, or from the start, is no change of pace
    const isDown = (sorted[pelotonAnchorIdx]?.gradePct ?? 0) < ELASTIC_MIN_GRADE_PCT;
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

  t.ctx = ctx;
  t.riders = riders;
  t.spline = spline;
  t.stage = stage;
  t.director = director;
  t.playerRef = playerRef;
  t.elapsedSec = elapsedSec;
  t.dtSec = dtSec;
  t.tickStartSec = tickStartSec;
  t.totalDist = totalDist;
  t.isTT = isTT;
  t.isHills = stage.biome === 'alpine' || stage.biome === 'hills';
  t.playerFtpWkg = fieldFtpWkg(calibration.ftp / calibration.weightKg);
  t.player6sWkg = calibration.power6s / calibration.weightKg;
  t.fieldProgress = ctx.fieldProgress ?? 0;
  t.teamOrder = teamOrder;
  t.playerIsAway = playerIsAway;
  t.leaderDist = leaderDist;
  t.pelotonAnchorIdx = pelotonAnchorIdx;
  t.pelotonDist = pelotonDist;
  t.pelotonSpeedMs = pelotonSpeedMs;
  t.climbGroupDist = climbGroupDist;
  t.raceProgress = raceProgress;
  t.breakawayCountPre = breakawayCountPre;
}

/** The field as flat arrays, and the place of every rider in his own line, starting over after each hole. */
function indexField(t: Tick): void {
  const { riders } = t;
  const { sorted } = scratch;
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
  const second = t.director?.second;
  let isSecond = false;
  for (let k = 0, place = 0; k < sorted.length; k++) {
    // The men of the second echelon count their places from its own front man
    if (second?.isOn && !isSecond && second.isMember[riders.indexOf(sorted[k])]) {
      isSecond = true;
      place = 1;
    } else place = k > 0 && sorted[k - 1].distanceM - sorted[k].distanceM > ECHELON_GAP_M ? 1 : place + 1;
    sorted[k].linePlace = place;
  }
}

/** Rival trains on the run-in, and the rival who wants the wheel of the player. */
function watchRivals(t: Tick): void {
  const {
    riders, stage, director, playerRef, elapsedSec, totalDist, teamOrder, playerIsAway, pelotonDist, distToFinish,
    finaleM,
  } = t;
  // With the player up the road the last chase is hard enough without them
  const trains = director && director.isFlat && !playerIsAway && stage.profile !== 'late_climb' && t.ctx.stage.crosswindSectors === undefined && !director.second.isOn ? director.rivalTrains : null;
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
    !riders[director.followerIdx].isBreakawayRider && !riders[director.followerIdx].finished && playerRef.distanceM - riders[director.followerIdx].distanceM < RIVAL_LOST_M;
  if (isRivalOnWheel && director && playerRef && !director.isRivalWheelTold) {
    const behindM = playerRef.distanceM - riders[director.rivalIdx].distanceM;
    if (behindM > 1 && behindM < 5) {
      director.isRivalWheelTold = true;
      say(director, elapsedSec, `${surname(riders[director.rivalIdx].name)} is on your wheel`, true);
    }
  }
  t.trains = trains;
  t.ownTrainLaneM = ownTrainLaneM;
  t.isRivalOnWheel = isRivalOnWheel;
  t.isRivalFollowing = isRivalFollowing;
}

/** Who leads the break, and what is left in the train of the player. */
function readBreakAndTrain(t: Tick): void {
  const { ctx, riders, director, playerRef, elapsedSec, totalDist, teamOrder, pelotonDist, breakSlotCount } = t;
  const { calibration } = ctx;
  const { leadoutSlots, breakSlots } = scratch;
  const breakLead = director ? director.breakLead : -1;
  const breakEaseM = 380 * Math.max(1, Math.min(3, totalDist / 9000));
  const rotLead = breakSlotCount > 0 ? Math.floor(elapsedSec / 12) % breakSlotCount : 0;
  let rotLeadDist = 0;
  if (breakLead >= 0) {
    rotLeadDist = riders[breakLead].distanceM;
  } else if (breakSlotCount > 0) {
    for (let i = 0; i < riders.length; i++) {
      if (breakSlots[i] === rotLead) {
        rotLeadDist = riders[i].distanceM;
        break;
      }
    }
  }

  let trainLegs = 0;
  if (teamOrder === 'leadout' && playerRef && totalDist - playerRef.distanceM < SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      const aheadM = m.distanceM - playerRef.distanceM;
      if (leadoutSlots[i] < 0 || m.leadoutPeelSide !== undefined || aheadM < 0.5 || aheadM > LEADOUT_TRAIN_REACH_M) continue;
      trainLegs = Math.max(trainLegs, m.leadoutLegs ?? 0);
    }
  }
  t.breakLead = breakLead;
  t.breakEaseM = breakEaseM;
  t.rotLead = rotLead;
  t.rotLeadDist = rotLeadDist;
  t.trainLegs = trainLegs;
  t.playerHasJumped =
    playerRef !== null && ctx.playerRawWatts > calibration.ftp * 2.2 && playerRef.distanceM > pelotonDist - 5;
  if (t.playerHasJumped && director && playerRef && director.day.sprintFromSec === 0) {
    const toGoM = totalDist - playerRef.distanceM;
    if (toGoM < SPRINT_WINDUP_M) director.day.sprintFromSec = toGoM / Math.max(5, playerRef.speedMs);
  }
}

/** Everything the riders need to know before the first of them moves. The order is fixed: each step reads what the ones before it found. */
export function prepareTick(ctx: PelotonStepContext): Tick {
  const t = tick;
  readField(t, ctx);
  setBunchTempo(t);
  lineUpTrain(t);
  finishBunchTempo(t);
  if (t.director && t.stage.crosswindSectors !== undefined) {
    const { sorted } = scratch;
    const wind = t.stage.windSpeedMs > 0 ? crosswindStrength(t.stage.windSpeedMs, t.spline.sampleAtDistance(t.pelotonDist).headingRad - (t.stage.windDirectionDeg * Math.PI) / 180) : 0;
    stepSecondEchelon(t.director, t.riders, sorted, t.isOnOpenRoad && wind > GUTTER_FROM, t.isFinale, t.elapsedSec, t.dtSec, ctx.calibration.ftp, ctx.teamOrder === 'chase');
  }
  indexField(t);
  const { director, riders, stage, elapsedSec } = t;
  if (director && !t.isTT) {
    stepClimbPlay(
      director.climbPlay, riders, scratch.sorted, director.climbs,
      { isHillRace: t.isHills || stage.profile !== undefined, isMountain: stage.biome === 'alpine', nowSec: elapsedSec, dtSec: t.dtSec, totalDistM: t.totalDist, isBusy: director.moveActive },
      (text) => say(director, elapsedSec, text, true)
    );
    pickChaseCrew(t, director);
  }
  watchRivals(t);
  giveDuties(t);
  readBreakAndTrain(t);
  return t;
}
