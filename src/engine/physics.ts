import { SurfaceType } from '../types/game';

export const GRAVITY = 9.80665;
export const AIR_DENSITY_SEA = 1.225;
export const DRIVETRAIN_EFFICIENCY = 0.97;

export interface PhysicsStepInput {
  speedMs: number;
  powerW: number;
  riderWeightKg: number;
  bikeWeightKg: number;
  grade: number;            // decimal rise/run
  surface: SurfaceType;
  altitudeM: number;
  baseCda: number;          // ~0.30..0.34
  cdaMult: number;          // from Aero skill
  cdaDelta: number;         // from equipment
  crr: number;              // base rolling resistance
  draftFactor: number;      // 0..0.44 reduction in air drag
  windHeadwindMs: number;   // positive = headwind, negative = tailwind
  inTuck: boolean;
  /** Quicker pick-up of speed in the first seconds of a jump, 1 = none. */
  accelMult?: number;
  curvatureRadPerM: number;
  dtSec: number;
}

export interface PhysicsStepOutput {
  speedMs: number;
  aeroWatts: number;
  gravityWatts: number;
  rollingWatts: number;
  draftWattsSaved: number;
  totalResistN: number;
}

/**
 * Air density falls smoothly with altitude (realistic boost at Alpe d'Huez ~1860m).
 */
export function airDensityAtAltitude(altitudeM: number): number {
  const h = Math.max(0, Math.min(4000, altitudeM));
  return AIR_DENSITY_SEA * Math.exp(-h / 8500);
}

/**
 * Calculates slipstream drafting CdA reduction factor (0..0.54) from riders ahead and surrounding pack.
 * Realistic pro cycling feel: sitting in a tight wheel saves ~38-42%, heart of a peloton saves ~48-54%.
 */
export function computeDraftFactor(
  myDistM: number,
  myLatM: number,
  allRiders: Array<{ id: string; distanceM: number; lateralOffsetM: number; speedMs: number }>,
  myId: string,
  skillBonusAdd = 0,
  isTT = false,
  crosswindShiftM = 0
): number {
  if (isTT) return 0;
  let bestDraft = 0;
  let sumDraft = 0;
  let nearbyCount = 0;
  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === myId) continue;
    const dx = other.distanceM - myDistM;
    if (dx <= -1.5 || dx >= 20) continue;
    const rawDy = myLatM - other.lateralOffsetM;
    if (Math.abs(rawDy) < 4.2) nearbyCount++;
    const effDy = Math.abs(rawDy - crosswindShiftM * Math.min(1, Math.max(0, dx) / 2.5));
    const d = wheelShelter(dx, effDy);
    sumDraft += d;
    bestDraft = Math.max(bestDraft, d);
  }
  return shelterToDraft(bestDraft, sumDraft, nearbyCount, skillBonusAdd);
}

/** The same, for the race loop: flat arrays instead of rider objects keep the many-to-many check cheap. */
export function computeFieldDraft(
  me: number,
  count: number,
  distM: Float64Array,
  latM: Float64Array,
  skillBonusAdd: number,
  crosswindShiftM = 0
): number {
  const myDistM = distM[me];
  const myLatM = latM[me];
  let bestDraft = 0;
  let sumDraft = 0;
  let nearbyCount = 0;
  for (let i = 0; i < count; i++) {
    const dx = distM[i] - myDistM;
    if (dx <= -1.5 || dx >= 20 || i === me) continue;
    const rawDy = myLatM - latM[i];
    if (Math.abs(rawDy) < 4.2) nearbyCount++;
    const effDy = Math.abs(rawDy - crosswindShiftM * Math.min(1, Math.max(0, dx) / 2.5));
    const d = wheelShelter(dx, effDy);
    sumDraft += d;
    if (d > bestDraft) bestDraft = d;
  }
  return shelterToDraft(bestDraft, sumDraft, nearbyCount, skillBonusAdd);
}

/** Half a bike of overlap already puts the head out in the wind; a full bike back the shelter is whole. */
const OVERLAP_M = 0.95;
const ON_WHEEL_M = 1.75;

/** Shelter from one rider ahead: best 1.75-5 m behind the wheel, none alongside, gone at 18 m or off to the side. */
function wheelShelter(dx: number, dy: number): number {
  if (dx <= OVERLAP_M || dx > 18.0 || dy > 1.6) return 0;
  const distScore = dx <= 5.0 ? 1.0 - (Math.abs(dx - 2.6) / 5.5) * 0.18 : Math.max(0, 1.0 - (dx - 5.0) / 13.5);
  const behind = Math.min(1, (dx - OVERLAP_M) / (ON_WHEEL_M - OVERLAP_M));
  const latScore = dy <= 0.6 ? 1.0 : Math.max(0, 1.0 - (dy - 0.6) / 1.0);
  return distScore * behind * latScore * 0.36;
}

/** What a second and third rider ahead add when none of them is straight in front. */
const SIDE_SHELTER = 0.35;

function shelterToDraft(best: number, sum: number, nearbyCount: number, skillBonusAdd: number): number {
  const bestDraft = Math.min(0.36, best + (sum - best) * SIDE_SHELTER);
  if (bestDraft <= 0.04) return 0;
  // Riders all around shelter more than one wheel does; ramp smoothly so partial draft never snaps to 14%
  const packBonus = Math.min(0.085, Math.max(0, nearbyCount - 1) * 0.016) * Math.min(1, bestDraft / 0.25);
  return Math.max(0, Math.min(0.49, bestDraft + packBonus + skillBonusAdd * (bestDraft / 0.36)));
}

export function stepRiderPhysics(input: PhysicsStepInput): PhysicsStepOutput {
  const totalMass = input.riderWeightKg + input.bikeWeightKg;
  const rho = airDensityAtAltitude(input.altitudeM);

  const cobbleCrrBonus = input.surface === 'cobbles' ? 0.0042 : 0;
  const effCrr = input.crr + cobbleCrrBonus;

  const gradeAngle = Math.atan(input.grade);
  const fGravity = totalMass * GRAVITY * Math.sin(gradeAngle);
  const fRolling = totalMass * GRAVITY * Math.cos(gradeAngle) * effCrr;

  const tuckMult = input.inTuck ? 0.78 : 1.0;
  const rawCda = Math.max(0.18, (input.baseCda + input.cdaDelta) * input.cdaMult * tuckMult);
  const effCda = rawCda * (1 - input.draftFactor);

  const v = Math.max(0.5, input.speedMs);
  const vAir = v + input.windHeadwindMs;
  const fAero = 0.5 * rho * effCda * vAir * Math.abs(vAir);
  const fAeroNoDraft = 0.5 * rho * rawCda * vAir * Math.abs(vAir);

  const effectivePower = Math.max(0, input.powerW) * DRIVETRAIN_EFFICIENCY;
  const fDrive = effectivePower / v;

  // Add slight braking safety on steep descents if speed exceeds 24 m/s (86 km/h)
  const fBrake = v > 24.5 ? (v - 24.5) * 40 : 0;
  const fNet = fDrive - fGravity - fRolling - fAero - fBrake;

  // Effective inertial mass includes slight wheel rotational inertia
  const accel = (fNet / (totalMass + 0.45)) * (fNet > 0 ? input.accelMult ?? 1 : 1);
  let nextSpeed = v + accel * input.dtSec;

  // Gentle corner speed clamp on sharp switchbacks (works for both left and right turns)
  const absCurv = Math.abs(input.curvatureRadPerM);
  if (absCurv > 0.015) {
    const latGrip = input.surface === 'cobbles' ? 5.2 : 6.8;
    const cornerMax = Math.max(6.2, Math.sqrt(latGrip / absCurv));
    if (nextSpeed > cornerMax) nextSpeed = Math.max(cornerMax, nextSpeed - 2.5 * input.dtSec);
  }

  const speedFloor = input.grade > 0.02 && input.powerW < 10 ? 0.25 : 0.8;
  nextSpeed = Math.max(speedFloor, Math.min(26.5, nextSpeed));

  return {
    speedMs: nextSpeed,
    aeroWatts: Math.max(0, fAero * v),
    gravityWatts: fGravity * v,
    rollingWatts: Math.max(0, fRolling * v),
    draftWattsSaved: Math.max(0, (fAeroNoDraft - fAero) * v),
    totalResistN: fGravity + fRolling + fAero,
  };
}
