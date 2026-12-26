import { LiveRiderSimState } from '../../types/game';
import { applyEffectivePower, estimateHeartRate } from '../physiology';
import { sidewaysMs } from '../roadSpace';
import { SignatureMoment, stepSignature } from '../signature';
import { LEADOUT_RUN_IN_M, LEADOUT_SHELTER } from './leadout';
import { scratch } from './scratch';
import { Tick } from './tick';

/** This far ahead of the first rider in the bunch, the player has got away. */
const CLEAR_OF_BUNCH_M = 14;
/** Up to this far behind him, the player is one of those setting the pace. */
const ON_THE_FRONT_M = 4;
/** With less shelter than this he takes the wind himself. */
const IN_THE_WIND_DRAFT = 0.15;

const _signatureMoment: SignatureMoment = { distanceM: 0, toGoM: 0, watts: 0, ftp: 1, isTimeTrial: false, isInBreak: false, leadM: 0 };

/** Where on the road the player rides: by hand, round a blocker on a hard effort, or drawn to the wheel in front. */
function steerPlayer(t: Tick, r: LiveRiderSimState, crosswindShiftM: number): void {
  const { ctx, riders, director, elapsedSec, dtSec, totalDist, isTT, teamOrder, pelotonPaceLabel } = t;
  const { calibration } = ctx;
  const { leadoutSlots, room } = scratch;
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
          if (leadoutSlots[j] < 0 || o.leadoutPeelSide !== undefined) continue;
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
  const nudgeMs = isTT || ctx.playerLateralSteer !== 0 ? 0 : sidewaysMs(room, playerLatDelta / dtSec) - playerLatDelta / dtSec;
  r.lateralOffsetM = Math.max(-3.25, Math.min(3.25, r.lateralOffsetM + playerLatDelta + nudgeMs * dtSec));
}

/** The player: always the true watts of the trainer. Returns the power that moves the bike. */
export function stepPlayer(t: Tick, r: LiveRiderSimState, gradePct: number, crosswindShiftM: number): number {
  const { ctx, riders, director, dtSec, totalDist, isTT, teamOrder } = t;
  const { calibration, abilitiesMult } = ctx;
  const { leadoutSlots } = scratch;
  steerPlayer(t, r, crosswindShiftM);

  if (teamOrder === 'leadout' && totalDist - r.distanceM < LEADOUT_RUN_IN_M) {
    for (let j = 0; j < riders.length; j++) {
      const m = riders[j];
      if (leadoutSlots[j] < 0 || m.leadoutPeelSide !== undefined || m.leadoutLegs === undefined) continue;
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

  const effectivePower = applyEffectivePower(
    rawW,
    calibration.ftp,
    gradePct,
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
      : Math.round(74 + Math.min(38, (rawW / Math.max(1, calibration.ftp)) * 22 - gradePct * 1.2));
  r.hrBpm =
    ctx.playerHrBpm > 0
      ? ctx.playerHrBpm
      : estimateHeartRate(r.hrBpm, rawW, calibration.ftp, calibration.maxHr, dtSec);

  const inTuck = gradePct <= -3.5 && rawW < Math.max(20, calibration.ftp * 0.08) && r.speedMs >= 15.0;
  r.effortState = inTuck
    ? 'tuck'
    : rawW > calibration.ftp * 1.35
    ? 'sprint'
    : gradePct > 5.5 && r.cadenceRpm > 0 && r.cadenceRpm < 76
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
  return effectivePower;
}
