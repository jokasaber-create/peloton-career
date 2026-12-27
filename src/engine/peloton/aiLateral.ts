import { LiveRiderSimState } from '../../types/game';
import { isMyWheel, trainLane } from '../rivalTrains';
import { sidewaysMs, wayRound } from '../roadSpace';
import { OFF_BACK_M } from './bunchPace';
import { ECHELON_SIZE, ECHELON_STEP_M, ECHELON_WIDE } from './roadConditions';
import { scratch } from './scratch';
import { SPRINT_WINDUP_M } from './sprint';
import { AiRide, Tick } from './tick';

/** The pick-up of speed he has to miss behind a wheel before he looks for a way round. */
const HELD_BACK_MS2 = 0.1;
/** He waits behind a wheel that is no slower than this against the bunch. */
const SLOW_WHEEL_MS = 0.3;
const ELBOW_MS = 0.55;
/** Uphill the wheel saves little, so nobody waits behind a man who climbs slower. */
const WAY_ROUND_CLIMB_PCT = 3;
const WAY_ROUND_SEC = 2.5;
/** The lane he found is his for this long, so he does not swing straight back. */
const NEW_LANE_SEC = 14;

/** Room a rider wants around him, and how far he gives way when somebody is right beside him. */
const ROOM_LONG_M = 2;
const ROOM_WIDE_M = 0.9;
const ROOM_PUSH_M = 0.35;
/** So far off his line he does nothing about it. */
const HOLD_LINE_M = 0.25;

export function laneHash(bib: number): number {
  const x = Math.sin(bib * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
}

/** The line a rider of the field takes: where he wants to be, room for the others, and one smooth move to get there. */
export function stepAiLateral(t: Tick, i: number, r: LiveRiderSimState, ride: AiRide): void {
  const {
    riders, director, playerRef, elapsedSec, dtSec, teamOrder, pelotonDist, pelotonSpeedMs, isPlayerOrderedChase,
    trains, ownTrainLaneM, isRivalOnWheel, isRivalFollowing, chaseLeadA, chaseLeadB,
  } = t;
  const {
    intent, grade, myDistToFinish, trainDeltaM, isBreakActive, isOffBack, isTrainRider, isInSideWind, leewardDir,
  } = ride;
  const { leadoutSlots, distM, latM, room } = scratch;
  // Organic seeded staggered lanes with smooth high-speed / steep-climb echelon narrowing
  const baseLane = laneHash(r.bibNumber) * 2 - 1; // -1..+1
  const weave = Math.sin(elapsedSec * 0.10 + r.bibNumber * 2.13) * 0.04;
  const speedNarrow = pelotonSpeedMs > 12.6 ? Math.max(0.38, 1 - (pelotonSpeedMs - 12.6) * 0.14) : 1.0;
  const climbNarrow = grade > 6.0 ? Math.max(0.45, 1 - (grade - 6.0) * 0.11) : 1.0;
  const widthScale = Math.min(speedNarrow, climbNarrow);

  let desiredLat = (baseLane + weave) * 2.9 * widthScale;
  const isLeadoutTrainRider =
    leadoutSlots[i] >= 0 &&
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
  } else if ((isLeadoutTrainRider || (director && ((isRivalOnWheel && i === director.rivalIdx) || (isRivalFollowing && i === director.followerIdx)))) && playerRef) {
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
  } else if (director && director.second.isMember[i]) {
    desiredLat = 0.4 + weave * 0.5;
  } else if (director && (i === director.pullerA || i === director.pullerB)) {
    desiredLat = (i === director.pullerA ? -0.35 : 0.35) * widthScale;
  } else if (isPlayerOrderedChase && leadoutSlots[i] >= 0 && intent === 'chase') {
    const slot = leadoutSlots[i];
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
    const dx = distM[j] - r.distanceM;
    if (dx >= ROOM_LONG_M || dx <= -ROOM_LONG_M || i === j) continue;
    const dy = r.lateralOffsetM - latM[j];
    if (dy >= ROOM_WIDE_M || dy <= -ROOM_WIDE_M) continue;
    const o = riders[j];
    const isOwnLine = (isBreakPacelineRider && o.isBreakawayRider) || (isOffBack && distM[j] < pelotonDist - OFF_BACK_M) || (isLeadoutTrainRider && o.isTeammate && !o.isStar) || (isTrainRider && o.teamId === r.teamId);
    // Grows as they come closer. A push that is simply on or off sends both riders back and forth
    const near = Math.min(1, (ROOM_LONG_M - Math.abs(dx)) / 0.9) * (1 - Math.abs(dy) / ROOM_WIDE_M);
    const push = (isOwnLine ? 0.08 : isInSideWind ? ROOM_PUSH_M * 0.3 : ROOM_PUSH_M) * near;
    desiredLat += dy >= 0 ? push : -push;
  }
  // Who rides in a line stays in it, unless a stranger holds up the train
  const isInLine = (trains !== null && isTrainRider && isMyWheel(trains, i, room.wheel)) || isBreakPacelineRider || isOffBack;
  const laneSec = isTrainRider ? WAY_ROUND_SEC + 1 : NEW_LANE_SEC;
  if (isInLine) r.wayRoundM = undefined;
  else if ((r.heldBackMs2 ?? 0) > HELD_BACK_MS2 && (intent !== 'cruise' || grade > WAY_ROUND_CLIMB_PCT || (room.wheel >= 0 && riders[room.wheel].speedMs < pelotonSpeedMs - SLOW_WHEEL_MS))) {
    // Once he has picked a side he sticks to it for a while
    if (r.wayRoundM === undefined || elapsedSec > (r.wayRoundUntilSec ?? 0) - laneSec + WAY_ROUND_SEC) {
      r.wayRoundM = wayRound(i, riders, distM, latM, desiredLat, 3.05) ?? undefined;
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
  const freeLatMs = sidewaysMs(room, wantLatMs);
  const roomLatMs = intent === 'leadout' && Math.abs(wantLatMs) > Math.abs(freeLatMs) ? Math.sign(wantLatMs) * Math.max(Math.sign(wantLatMs) * freeLatMs, Math.min(ELBOW_MS, Math.abs(wantLatMs))) : freeLatMs;
  const latAccel = (roomLatMs !== wantLatMs ? 1.8 : isCruising ? 0.5 : isInSideWind ? 2.5 : 4) * dtSec;
  r.lateralSpeedMs = (r.lateralSpeedMs ?? 0) + Math.max(-latAccel, Math.min(latAccel, roomLatMs - (r.lateralSpeedMs ?? 0)));
  const nextLatM = r.lateralOffsetM + r.lateralSpeedMs * dtSec;
  r.lateralOffsetM = Math.max(-3.05, Math.min(3.05, nextLatM));
  if (nextLatM !== r.lateralOffsetM) r.lateralSpeedMs = 0;
}
