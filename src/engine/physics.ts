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
  isTT = false
): number {
  if (isTT) return 0;
  let bestDraft = 0;

  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === myId) continue;
    const dx = other.distanceM - myDistM;
    if (dx < 0.7 || dx > 18.0) continue;
    const dy = Math.abs(other.lateralOffsetM - myLatM);
    if (dy > 1.85) continue;

    // Peak draft ~1.5-5.0m behind; smooth falloff to 18m
    const distScore =
      dx <= 5.0
        ? 1.0 - (Math.abs(dx - 2.6) / 5.5) * 0.18
        : Math.max(0, 1.0 - (dx - 5.0) / 13.5);
    const latScore = dy <= 0.95 ? 1.0 : Math.max(0, 1.0 - (dy - 0.95) / 0.9);

    const d = distScore * latScore * 0.40;
    if (d > bestDraft) bestDraft = d;
  }

  // Multi-rider peloton sheltering bonus
  let nearbyCount = 0;
  for (let i = 0; i < allRiders.length; i++) {
    const other = allRiders[i];
    if (other.id === myId) continue;
    const dx = other.distanceM - myDistM;
    if (dx > -1.5 && dx < 20.0 && Math.abs(other.lateralOffsetM - myLatM) < 4.2) {
      nearbyCount++;
    }
  }
  const packBonus = Math.min(0.10, Math.max(0, nearbyCount - 1) * 0.016);
  const rawTotal = bestDraft > 0.04 ? bestDraft + packBonus + skillBonusAdd * (bestDraft / 0.40) : 0;
  return Math.max(0, Math.min(0.54, rawTotal));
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
  const accel = fNet / (totalMass + 0.45);
  let nextSpeed = v + accel * input.dtSec;

  // Gentle corner speed clamp on sharp switchbacks
  if (input.curvatureRadPerM > 0.015) {
    const cornerMax = Math.max(6.2, Math.sqrt(6.8 / input.curvatureRadPerM));
    if (nextSpeed > cornerMax) nextSpeed = Math.max(cornerMax, nextSpeed - 2.5 * input.dtSec);
  }

  nextSpeed = Math.max(1.4, Math.min(26.5, nextSpeed));

  return {
    speedMs: nextSpeed,
    aeroWatts: Math.max(0, fAero * v),
    gravityWatts: fGravity * v,
    rollingWatts: Math.max(0, fRolling * v),
    draftWattsSaved: Math.max(0, (fAeroNoDraft - fAero) * v),
    totalResistN: fGravity + fRolling + fAero,
  };
}
