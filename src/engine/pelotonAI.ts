import * as THREE from 'three';
import { TEAMS_2026 } from '../data/teamsAndRiders';
import { LiveRiderSimState, TeamTier } from '../types/game';
import { CourseSample } from './CourseSpline';
import { climbExtra } from './climbPlay';
import { terrainShiftPct } from './pacing';
import { computeFieldDraft, stepRiderPhysics } from './physics';
import { estimateHeartRate, stepStamina, stepWPrime } from './physiology';
import { createPunch, punchAccel, punchShelter, stepPunch } from './playerPunch';
import { MOVE_ATTACK, MOVE_NONE, MOVE_SIT_UP } from './raceDirector';
import { isInTrain, isMyWheel } from './rivalTrains';
import { lookAround } from './roadSpace';
import { sprintLaunchDistanceM } from './sprintCoach';
import { ttPacingMult } from './startList';
import { CHASE_DUTY_COST, helperDutyCost, kickLegs, LEADOUT_DUTY_COST, leadoutLegs, riderEnergyPct, settleReserve, workingLegs } from './teamEnergy';
import { stepAiLateral } from './peloton/aiLateral';
import { aiWattsFor } from './peloton/aiSprint';
import {
  DESCENT_WAIT_FROM_M, DESCENT_WAIT_PCT, DESCENT_WAIT_TO_M, frontPullPct, HOLE_AFTER_SEC, HOLE_DESCENT_PCT,
  HOLE_DESCENT_REACH_M, HOLE_FROM_M, HOLE_MAX_GRADE_PCT, HOLE_MAX_PCT, HOLE_REACH_M, isInBunch, OFF_BACK_M,
  OFF_BACK_PULL_PCT, OFF_BACK_SIGHT_M, OFF_BACK_WHEEL_M, OUT_OF_BUNCH_M,
} from './peloton/bunchPace';
import {
  CLIMB_GIVE_UP_MAX, CLIMB_GIVE_UP_PCT, CLIMB_GROUP_REACH_M, CLIMB_GROUP_UNTIL, CLIMB_LATE_PCT,
  CLIMB_RAMP_FULL_PCT, CLIMB_STAR_KICK, climbAt,
} from './peloton/climbPace';
import {
  ELASTIC_FROM_PLACE, ELASTIC_FULL_PLACES, ELASTIC_HOLD_LOSS, ELASTIC_LOSS, ELASTIC_PRESS_PCT,
  hasWheelMovingUp, PASS_FROM_MS, PASS_LOSS, PASS_SPAN_MS, PLACE_AFTER_SEC, PLACE_MAX_GRADE_PCT,
  PLACE_UNTIL_M,
} from './peloton/elastic';
import { echelonRoomFor, secondEchelonPct } from './peloton/echelon';
import { ESCORT_GAIN_MS, ESCORT_WHEEL_M } from './peloton/escort';
import { AI_DRAFT_BONUS, fieldPowerGain, linePct, TOP_BIKE, TOP_SKILLS, withProgress } from './peloton/fieldPower';
import { captainExtraGainMs, savesNow } from './peloton/mateJobs';
import { noteDeeds } from './peloton/mateDeeds';
import { HELPER_BRAKE_MS2, HELPER_EMPTY_PCT, HELPER_FRESH_PCT, HELPER_PUSH_MS2, helperSpeedMs } from './peloton/helper';
import {
  isTrainMan, LEADOUT_CLEAR_M, LEADOUT_FRESH_CLEAR_M, LEADOUT_PEEL_LEAD_M, LEADOUT_PEEL_STEP_M,
  LEADOUT_RUN_IN_BOOST, LEADOUT_RUN_IN_M, LEADOUT_SERVE_REACH_M, LEADOUT_TIRED_PEEL_M, LEADOUT_TIRED_PUSH,
  LEADOUT_TRAIN_REACH_M, TRAIN_EMPTY, TRAIN_PULL_LATE_PCT, TRAIN_PULL_PCT, TRAIN_WIND_COST,
} from './peloton/leadout';
import { finishTick } from './peloton/metrics';
import { stepPlayer } from './peloton/playerStep';
import { prepareTick } from './peloton/prepareTick';
import { RIVAL_JUMP_PCT, RIVAL_WHEEL_GAP_M } from './peloton/rivalWheel';
import {
  crosswindStrength, ECHELON_SHELTER_LOSS, ECHELON_WHEEL_LOSS, GUTTER_FROM, GUTTER_PCT,
  isOnPave, PAVE_SHELTER_LOSS, PAVE_SKILL_PCT, PAVE_SKILL_REF, windExposure,
} from './peloton/roadConditions';
import { scratch } from './peloton/scratch';
import { BOXED_SQUEEZE_MS, BOXED_TO_GO_M, boxedInSpeedMs, SPRINT_WINDUP_M } from './peloton/sprint';
import { HOLD_TOGETHER_BACK_M, HOLD_TOGETHER_CLOSE_PCT, HOLD_TOGETHER_FRONT_M } from './peloton/tempo';
import { AiRide } from './peloton/tick';
import { PelotonStepContext } from './peloton/types';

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

/** Filled in for every rider of the field, one after the other. */
const ride = {} as AiRide;
/** Closer to the line than this a jump gives speed but no shelter. */
const PUNCH_SHELTER_TO_GO_M = 900;
/** How hard a rider brakes for the wheel in front of him. */
const WHEEL_BRAKE_MS2 = 1.6;

const _teamTierMap = new Map<string, TeamTier>();
for (let i = 0; i < TEAMS_2026.length; i++) {
  _teamTierMap.set(TEAMS_2026[i].id, TEAMS_2026[i].tier);
}

/** "2 Chase": where the front teammate sits ahead of the bunch's midpoint, and spacing down the line. */
const CHASE_FRONT_M = 20;
const CHASE_SLOT_SPACING_M = 2.4;
/** Extra FTP fraction the break finds under an ordered chase, phased in as the bunch gets within 200 m. */
const BREAK_CHASE_RESPONSE = 0.10;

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

/** An intermediate sprint starts this far from its line. */
const INTERMEDIATE_WINDUP_M = 260;
/** On an uphill finish 450 m takes far too long to sprint, so the kick also waits for this. */
const FINISH_KICK_SEC = 45;
const SPRINTER_MOVE_UP = 0.3;
/** Riders do not empty the tank for an intermediate sprint. */
const INTERMEDIATE_EFFORT = 0.85;
/** Continental riders without a sprint roll in behind the ones who have one. */
const NO_SPRINTER_EFFORT = 0.88;
/** Riders without a sprint to ride for roll over the line in the bunch. */
const PASSENGER_EFFORT = 0.82;
const PASSENGER_PCT = 1.2;
const PASSENGER_BELOW: Record<TeamTier, number> = { continental: 69, proteam: 73, worldtour: 75 };

/** Break pace: share of FTP on the front, before the gap, a chase and tired legs change it. */
const BREAK_FRONT_PCT = 0.9;
/**
 * A break without the player works harder on flat roads, or the bunch would ride it down by accident. Not on
 * Continental, where the harder race cost a rider with an ordinary sprint too many places.
 */
const BREAK_AI_PCT: Record<TeamTier, number> = { continental: 0, proteam: 0.085, worldtour: 0.095 };
/** What the young teams get instead: only on longer races, and not against a chase that the player has ordered. */
const BREAK_YOUNG_LONG_PCT = 0.15;
/** More on a rolling course with an open stretch, where the attacks on the hills and the pace in the wind eat up its lead. */
const BREAK_OPEN_ROLLING_PCT: Record<TeamTier, number> = { continental: 0.08, proteam: 0.05, worldtour: 0.08 };
/** As above on a race of 8 km, up to this much more on a full-length one, where there is more time to be caught. */
const BREAK_AI_LONG_GAIN = 0.55;
/** Favourites who went clear together late in the race do not look at each other. */
const COUNTER_PCT = 0.15;
/** Just after being let go, and again when it smells the finish. */
const BREAK_START_BOOST = 0.4;
/** Uphill the bunch is slow enough as it is. */
const BREAK_START_BOOST_HILLS = 0.18;
const BREAK_START_SEC = 170;
const BREAK_FINALE_BOOST = 0.19;
/** Men who ride for the win on a flat road have no use for legs left at the line. The young teams spend them earlier on a long race. */
const BREAK_SPEND_BOOST: Record<TeamTier, number> = { continental: 0.36, proteam: 0.18, worldtour: 0.34 };
/** With the player in the break: how much willing or unwilling company changes its pace. */
const BREAK_COOPERATION_PCT = 0.16;
/** They have stopped working because the player never does. */
const STRIKE_LOSS = 0.1;
/** On longer courses a break that works together also commits more, or the bunch would simply ride it down. */
const BREAK_LONG_RACE_PCT = 0.05;

const COHESION_MAX_GRADE_PCT = 2.5;
/** Pace of a man who has let the bunch go for good. */
const SHED_PCT = 0.5;

/** An attack: a real jump out of the saddle, a hard stretch to open the gap, then a pace that hurts but can be held. */
const ATTACK_JUMP_SEC = 5;
const ATTACK_JUMP_PCT = 2.5;
const ATTACK_CLEAR_SEC = 17;
const ATTACK_HOLD_PCT = 1.44;
/** Uphill nobody gets shelter behind, so the same gap costs less and the effort must last to the top. */
const ATTACK_CLIMB_EASE = 0.14;
const ATTACK_FADE_PER_SEC = 0.0062;
const ATTACK_FADE_MAX = 0.3;

export function stepPelotonSimulation(ctx: PelotonStepContext): void {
  const t = prepareTick(ctx);
  const {
    riders, spline, stage, director, playerRef, elapsedSec, dtSec, tickStartSec, totalDist, isTT, isHills,
    playerFtpWkg, fieldProgress, teamOrder, playerIsAway, pelotonDist, pelotonSpeedMs, climbGroupDist, raceProgress,
    pelotonTempoMult, upcomingLine, isPlayerOrderedChase, distToFinish, finaleM, pave, stones, trainGapM,
    climbGroupChasing, climbField, lastTopM, isBunchTowed, holdTogether, trains, isRivalOnWheel, isRivalFollowing,
    breakLead, breakSlotCount, chaseCount, chaseLeadA, breakEaseM, rotLead, rotLeadDist,
  } = t;
  const { calibration, abilitiesMult, equipmentStats, gapClock } = ctx;
  const { leadoutSlots, breakSlots, distM, latM, speedMs, room } = scratch;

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
    r.draftFactor = isTT ? 0 : computeFieldDraft(i, riders.length, distM, latM, draftBonus, crosswindShiftM);
    let inGutter = false;
    let isInSideWind = false;
    if (stage.crosswindSectors !== undefined && !isTT) {
      const hasNoRoom = (r.linePlace ?? 1) > echelonRoomFor(director?.second, r);
      inGutter = cross > GUTTER_FROM && hasNoRoom;
      isInSideWind = cross > GUTTER_FROM;
      r.draftFactor *= 1 - (hasNoRoom ? ECHELON_SHELTER_LOSS : ECHELON_WHEEL_LOSS) * cross;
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
    if (!isTT) lookAround(room, i, riders.length, distM, latM, speedMs);

    if (r.isPlayer) {
      effectivePower = stepPlayer(t, r, sample.gradePct, crosswindShiftM);
    } else {
      const aiScale = r.aiScale ?? 1.0;
      const baseAiFtp = playerFtpWkg * r.weightKg * aiScale;
      const shortBefore = r.wPrimeJ;
      const saves = savesNow(r, teamOrder, director !== undefined && director.escort === i);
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
                : (BREAK_FINALE_BOOST + (director?.isFlat && !director.playerInBreak && !isPlayerOrderedChase ? BREAK_SPEND_BOOST[stage.tier] * (stage.tier === 'continental' ? 1 - Math.max(0, Math.min(1, (totalDist - 8000) / 6000)) : 1) : 0)) * Math.max(0, Math.min(1, (raceProgress - 0.7) / 0.15)) * legs;
            const chaseResponse = isPlayerOrderedChase
              ? BREAK_CHASE_RESPONSE * Math.max(0, Math.min(1, (200 - gapAhead) / 80))
              : 0;
            const aiBreakPct =
              director?.playerInBreak || isHills
                ? 0
                : (stage.profile === 'rolling' && stage.crosswindSectors ? BREAK_OPEN_ROLLING_PCT[stage.tier] : 0) + (stage.tier === 'continental' && !isPlayerOrderedChase ? BREAK_YOUNG_LONG_PCT * Math.max(0, Math.min(1, (totalDist - 8000) / 12000)) : 0) + BREAK_AI_PCT[stage.tier] * (1 + BREAK_AI_LONG_GAIN * Math.max(0, Math.min(1, (totalDist - 8000) / 12000))) + (director?.day.isCounterUp ? COUNTER_PCT : 0);
            const frontPct = (BREAK_FRONT_PCT + aiBreakPct + chaseResponse) * gapBias * fatigueBias + phaseBoost;
            const mySlot = breakSlots[i];
            if (director && breakLead >= 0 && playerRef) {
              // The player is one of us: ride at the pace we agree on, and give a willing companion time to close up
              const isAttack = director.breakAttacker >= 0;
              const behindM = rotLeadDist - playerRef.distanceM;
              const waitPct = !isAttack && director.cooperation >= 0.4 && behindM > 14 && behindM < 45 ? 0.07 : 0;
              const commitPct =
                director.cooperation >= 0.5 ? BREAK_LONG_RACE_PCT * Math.max(0, Math.min(1, (totalDist - 6000) / 5000)) : 0;
              const pacePct = Math.max(0.7, frontPct + (director.cooperation - 0.7) * BREAK_COOPERATION_PCT + commitPct - waitPct - (director.mark.isStrike && !isAttack ? STRIKE_LOSS : 0));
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
                  if (j === i || j === breakLead || breakSlots[j] < 0) continue;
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

        // Your own men save their legs for your orders. Only one who is up the road goes for the points
        if (upcomingLine && (!r.isTeammate || r.isBreakawayRider)) {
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

        if (director && director.day.isShed[i] && !isBreakActive) targetPct = Math.min(targetPct, SHED_PCT);
        if (director && director.second.isMember[i] && !isBreakActive && intent === 'cruise') {
          targetPct = secondEchelonPct(director, riders, i, isInSideWind, headwindMs, sample.grade, baseAiFtp);
          intent = 'chase';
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
        if (leadoutSlots[i] >= 0) {
          if (isPlayerOrderedChase && myDistToFinish >= 450) {
            const legs = workingLegs(riderEnergyPct(r));
            onDuty = r.isChasePulling === true;
            const isPulling = r.isChasePulling;
            const pullPct = ctx.playerRole === 'leader' ? 1.24 : 1.20;
            const supportPct = ctx.playerRole === 'leader' ? 1.06 : 1.02;
            // Hold station on the front of the bunch: tow it along instead of riding away from it
            const slotRank = (leadoutSlots[i] - chaseLeadA + chaseCount) % chaseCount;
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
            const slotIdx = leadoutSlots[i];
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

        if (leadoutSlots[i] >= 0 && teamOrder === 'leadout' && playerRef && sprintLineM === myDistToFinish) {
          trainDeltaM = playerRef.distanceM + 2.4 + leadoutSlots[i] * 2.3 - r.distanceM;
          if (trainDeltaM > LEADOUT_TRAIN_REACH_M || trainDeltaM < -LEADOUT_SERVE_REACH_M) trainDeltaM = Infinity;
          if (r.leadoutPeelSide === undefined && Math.abs(playerRef.distanceM - r.distanceM) < LEADOUT_SERVE_REACH_M) {
            // The last man stays until the player goes, however tired he is; those in front of him are done sooner
            let menBehind = 0;
            for (let j = 0; j < riders.length; j++) {
              if (j === i || !isTrainMan(riders[j], director, j) || riders[j].distanceM < playerRef.distanceM - 1) continue;
              if (riders[j].distanceM < r.distanceM || (riders[j].distanceM === r.distanceM && j < i)) menBehind++;
            }
            const peelM =
              sprintLaunchDistanceM(playerRef.speedMs, playerRef.gradePct) +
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
          const wantMs = isOn ? Math.max(pelotonSpeedMs + ESCORT_GAIN_MS + captainExtraGainMs(r), playerRef.speedMs) + Math.max(-1, Math.min(0.6, (ESCORT_WHEEL_M - leadM) * 0.5)) : playerRef.speedMs + Math.max(-2, Math.min(2, (ESCORT_WHEEL_M - leadM) * 0.4));
          targetPct = linePct(r, wantMs, headwindMs, sample.grade, baseAiFtp);
          intent = 'protect';
          onDuty = true;
        }
        if (r.leadoutPeelSide !== undefined) intent = 'recover';
        if (playerRef && director && ((isRivalOnWheel && i === director.rivalIdx) || (isRivalFollowing && i === director.followerIdx))) {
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
        !isTT && elapsedSec > HOLE_AFTER_SEC && room.next >= 0 && (intent === 'cruise' || (intent === 'leadout' && !isTrainRider && teamOrder !== 'leadout')) && !isBreakActive && !r.isBreakawayRider && !r.isSpent && !r.isHelpingPlayer && !isInSideWind && !isOnStones &&
        grade < HOLE_MAX_GRADE_PCT && room.nextM > HOLE_FROM_M && room.nextM < HOLE_REACH_M &&
        (isDownhill || r.wPrimeJ > r.wPrimeMaxJ * RUN_IN_HOLD_RESERVE) && isInBunch(riders[room.next], director, room.next, pelotonDist + (isDownhill ? HOLE_DESCENT_REACH_M : 0))
      ) {
        const wantMs = riders[room.next].speedMs + Math.min(1.4, (room.nextM - HOLE_FROM_M + 0.5) * 0.2);
        targetPct = Math.max(targetPct, linePct(r, wantMs, headwindMs, grade / 100, baseAiFtp, HOLE_MAX_PCT));
      }

      // Riders who lost the bunch share the work: one in the wind, the others in line on his wheel
      const isOffBack =
        !isTT && !isBreakActive && !r.isHelpingPlayer && intent === 'cruise' && !director?.day.isShed[i] && grade < 4 && !r.isSpent && r.distanceM < pelotonDist - OFF_BACK_M && myDistToFinish > finaleM;
      if (isOffBack) {
        let nextM = Infinity;
        for (let j = 0; j < riders.length; j++) {
          const dx = distM[j] - r.distanceM;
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

      ride.intent = intent;
      ride.grade = grade;
      ride.targetPct = targetPct;
      ride.baseAiFtp = baseAiFtp;
      ride.myDistToFinish = myDistToFinish;
      ride.sprintLineM = sprintLineM;
      ride.sprintEffort = sprintEffort;
      ride.trainDeltaM = trainDeltaM;
      ride.isBreakActive = isBreakActive;
      ride.isOffBack = isOffBack;
      ride.isTrainRider = isTrainRider;
      ride.isInSideWind = isInSideWind;
      ride.leewardDir = leewardDir;
      const aiWatts = aiWattsFor(t, r, ride);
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
      if (!isTT) settleReserve(r, reserveBefore, !onDuty ? 1 : (1 - saves) * (intent === 'chase' ? CHASE_DUTY_COST : r.isHelpingPlayer ? helperDutyCost(totalDist) : LEADOUT_DUTY_COST));
      // A planned effort lasts as long as it was planned for: only what goes beyond it eats into the reserve
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, aiWatts, baseAiFtp * plannedPct, dtSec, r.staminaPct < 30 ? 0.6 : 1.0);
      if (saves > 0 && r.wPrimeJ < shortBefore) r.wPrimeJ += (shortBefore - r.wPrimeJ) * saves;
      r.cadenceRpm = Math.round(80 + Math.min(34, (targetPct - 0.6) * 30 - grade * 1.1));
      r.hrBpm = estimateHeartRate(r.hrBpm, aiWatts, baseAiFtp, 194, dtSec);
      const inTuck = grade <= -4.5 && r.speedMs >= 15.0 && intent !== 'sprint' && intent !== 'attack' && targetPct < 0.45;
      r.effortState = inTuck
        ? 'tuck'
        : intent === 'sprint'
        ? 'sprint'
        : grade > 6.0 && intent === 'attack'
        ? 'standing'
        : 'seated';

      if (!isTT) stepAiLateral(t, i, r, ride);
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
      inTuck: r.effortState === 'tuck',
      curvatureRadPerM: sample.curvature,
      dtSec,
    });

    // Subtle micro-drafting cohesion ONLY while cruising inside draft (never hold back attacks!)
    let nextSpeed = phys.speedMs;
    if (r.isPlayer && !isTT && totalDist - r.distanceM < BOXED_TO_GO_M) nextSpeed = boxedInSpeedMs(riders, r, nextSpeed, dtSec);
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
      const isSqueezing = r.aiIntent === 'sprint' || (r.aiIntent === 'leadout' && room.wheel >= 0 && (riders[room.wheel].teamId !== r.teamId || (trains !== null && !isMyWheel(trains, i, room.wheel))));
      const wheelMs = room.wheelMs + (isSqueezing ? BOXED_SQUEEZE_MS : 0);
      const overMs = Math.max(0, nextSpeed - wheelMs);
      const missedMs2 = Math.min(1, overMs / dtSec);
      r.heldBackMs2 = (r.heldBackMs2 ?? 0) + (missedMs2 - (r.heldBackMs2 ?? 0)) * Math.min(1, dtSec / 0.6);
      if (overMs > 0) nextSpeed = Math.max(wheelMs, Math.min(nextSpeed, r.speedMs - WHEEL_BRAKE_MS2 * dtSec));
    }

    const prevDist = r.distanceM;
    r.speedMs = nextSpeed;
    r.draftWattsSaved = Math.round(phys.draftWattsSaved);
    r.distanceM += r.speedMs * dtSec;
    distM[i] = r.distanceM;
    latM[i] = r.lateralOffsetM;
    speedMs[i] = r.speedMs;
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

  noteDeeds(t);
  finishTick(t, attackerName);
}
