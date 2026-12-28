import { CameraMode, LiveRiderSimState } from '../types/game';

/** What a rider's body shows, read from what he is doing. Looks only: nothing here goes back into the race. */
type Effort = LiveRiderSimState['effortState'];

const ATTACK_STANDS_SEC = 8;
const CLIMB_PCT = 5;
export const TIRED_STAMINA_PCT = 30;
const AERO_MIN_MS = 5.5;
const AERO_MAX_PCT = 6;

const frac = (x: number) => x - Math.floor(x);

/** Out of the saddle for 8 to 14 s, then down for 35 to 60 s, every rider on his own rhythm. */
export function isUpOnClimb(seed: number, sec: number): boolean {
  const standSec = 8 + frac(seed * 0.618034) * 6;
  const sitSec = 35 + frac(seed * 0.754878) * 25;
  const cycleSec = standSec + sitSec;
  return (sec + frac(seed * 0.569841) * cycleSec) % cycleSec < standSec;
}

/** For the riders the game moves. The player's own pose comes from his cadence and watts alone. */
export function chooseEffort(effort: Effort, isAttacking: boolean, attackSec: number, gradePct: number, seed: number, sec: number): Effort {
  if (effort === 'tuck' || effort === 'sprint') return effort;
  if (isAttacking && attackSec < ATTACK_STANDS_SEC) return 'standing';
  return gradePct > CLIMB_PCT && isUpOnClimb(seed, sec) ? 'standing' : 'seated';
}

/** Down on the extensions of a time trial bike: at speed, in the saddle and not on a steep climb. */
export function isAeroPosition(isTimeTrial: boolean, effort: Effort, speedMs: number, gradePct: number): boolean {
  return isTimeTrial && effort === 'seated' && speedMs > AERO_MIN_MS && gradePct <= AERO_MAX_PCT;
}

/** True when a sprinter lunges the bike across the line in a close road-race finish. */
export function shouldBikeThrow(
  distToFinishM: number,
  effort: Effort,
  isCelebrating: boolean,
  isTimeTrial: boolean,
  isCloseFinish: boolean
): boolean {
  return !isTimeTrial && !isCelebrating && isCloseFinish && effort === 'sprint' && distToFinishM > 0 && distToFinishM <= 8;
}

/** Vertical look-target shift (m) so climbs open the road ahead and descents open the horizon. */
export function climbCameraLookOffset(gradePct: number): number {
  if (gradePct > 3) return Math.min(1.05, ((gradePct - 3) / 9) * 1.05);
  if (gradePct < -3) return Math.max(-0.45, ((gradePct + 3) / 6) * 0.45);
  return 0;
}

const MODE_BANK_SCALE: Record<CameraMode, number> = {
  fpv: 0.28,
  peloton: 0.16,
  chase: 0.12,
  moto: 0.08,
  heli: 0,
};

/** Subtle broadcast camera roll (rad) proportional to lateral G in bends, clamped to +-0.055 rad (~3.1 deg). */
export function computeCameraBankRad(speedMs: number, curvature: number, mode: CameraMode): number {
  const scale = MODE_BANK_SCALE[mode];
  if (scale === 0 || speedMs <= 0) return 0;
  const latG = (speedMs * speedMs * curvature) / 9.81;
  return Math.max(-0.055, Math.min(0.055, latG * scale));
}

/** Subtle vertical camera chatter (m) for cobbles, white gravel, and fast asphalt descents. */
export function computeRoadVibrationM(
  speedMs: number,
  surface: 'asphalt' | 'cobbles',
  isGravel: boolean,
  elapsedSec: number
): number {
  if (speedMs <= 4) return 0;
  if (surface === 'cobbles') {
    const speedScale = Math.min(1.25, 0.5 + (speedMs - 4) / 10);
    if (isGravel) {
      return (Math.sin(elapsedSec * 52) * 0.024 + Math.sin(elapsedSec * 83) * 0.008) * speedScale;
    }
    return (Math.sin(elapsedSec * 42) * 0.042 + Math.sin(elapsedSec * 67) * 0.015) * speedScale;
  }
  if (speedMs > 15) {
    return Math.sin(elapsedSec * 29) * Math.min(0.012, (speedMs - 15) * 0.0014);
  }
  return 0;
}
