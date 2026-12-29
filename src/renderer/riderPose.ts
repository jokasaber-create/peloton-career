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

/** What makes one rider ride unlike the next. The same rider has the same habits in every race. */
export interface RiderHabits {
  /** Turns of the pedals against what the race asks for: some spin, some push. */
  cadence: number;
  /** Lower or more upright than the rest, in radians of the back. */
  leanRad: number;
  /** Rides fast stretches with his hands in the drops. */
  likesDrops: boolean;
  opensJersey: boolean;
  /** Which hand takes the bottle. */
  drinksWith: 1 | -1;
}

export function habitsOf(seed: number): RiderHabits {
  return {
    cadence: 0.94 + frac(seed * 0.7548777) * 0.13,
    leanRad: (frac(seed * 0.4142136) - 0.5) * 0.17,
    likesDrops: frac(seed * 0.3819661) < 0.22,
    opensJersey: frac(seed * 0.2360679) < 0.55,
    drinksWith: frac(seed * 0.6457513) < 0.7 ? -1 : 1,
  };
}

const DRINK_SEC = 5;

/** A drink every two to four minutes, each rider at his own times. */
export function isDrinkTime(seed: number, sec: number): boolean {
  const everySec = 120 + frac(seed * 0.8541019) * 120;
  return (sec + frac(seed * 0.1803398) * everySec) % everySec < DRINK_SEC;
}

const FAST_MS = 11.5;

/** The back lies flatter at speed and comes up on a climb. */
export function seatedLeanRad(habits: RiderHabits, speedMs: number, gradePct: number): number {
  const fast = Math.max(0, Math.min(1, (speedMs - 8) / 6)) * Math.max(0, 1 - Math.abs(gradePct) / 6);
  const climb = Math.max(0, Math.min(1, (gradePct - 3) / 5));
  return habits.leanRad + 0.06 * fast - 0.13 * climb;
}

export function isInDrops(habits: RiderHabits, speedMs: number, gradePct: number): boolean {
  return habits.likesDrops && speedMs > FAST_MS && gradePct < 2;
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

/** Subtle broadcast camera roll (rad) proportional to lateral G in bends, clamped to +-0.035 rad (2 deg). */
export function computeCameraBankRad(speedMs: number, curvature: number, mode: CameraMode): number {
  const scale = MODE_BANK_SCALE[mode];
  if (scale === 0 || speedMs <= 0) return 0;
  const latG = (speedMs * speedMs * curvature) / 9.81;
  return Math.max(-0.035, Math.min(0.035, latG * scale));
}

/** Subtle vertical camera chatter (m) for cobbles and white gravel; ordinary asphalt is still. */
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
  return 0;
}
