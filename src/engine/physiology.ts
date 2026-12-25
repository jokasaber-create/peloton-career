import { EquippedLoadout, RiderAbilities, RaceStory, RiderCalibration } from '../types/game';
import { FULL_STEP_ABILITY, getEquipmentById } from '../data/equipmentAndSkills';

export interface DerivedEquipmentStats {
  bikeWeightKg: number;
  totalCdaDelta: number;
  crr: number;
  rimDepthMm: number;
  frameColorHex: string;
  helmetColorHex: string;
}

export const DEFAULT_SPRINT_TO_FTP = 3.4;
const MIN_SPRINT_TO_FTP = 2;

/** Computes RiderCalibration from FTP and weight (kg). The sprint is an estimate until `before` has learned the real one. */
export function buildCalibrationFromFtp(ftp: number, weightKg: number, before?: RiderCalibration): RiderCalibration {
  const safeFtp = Math.max(75, Math.min(550, Math.round(ftp)));
  const safeWeight = Math.max(42, Math.min(130, Number(weightKg.toFixed(1))));
  const power20m = Math.round(safeFtp / 0.95);
  const power6s = before?.sprintLearned ? Math.max(before.power6s, Math.round(safeFtp * MIN_SPRINT_TO_FTP)) : Math.round(safeFtp * DEFAULT_SPRINT_TO_FTP);
  const wPrimeMax = Math.round(Math.max(13000, Math.min(28000, 260 * safeWeight)));

  return {
    power20m,
    power6s,
    weightKg: safeWeight,
    ftp: safeFtp,
    wPrimeMax,
    maxHr: 192,
    calibratedAt: new Date().toISOString(),
    ...(before?.sprintLearned ? { sprintLearned: true } : {}),
  };
}

/** A sprint at the end of a race reaches about this share of a fresh one. */
const RACE_SPRINT_SHARE = 0.92;
/** One race moves the level this far down, so a lazy sprint does little. Up it goes at once: those watts were real. */
const SPRINT_LEARN_DOWN = 0.4;
/** Differences below this are noise. */
const SPRINT_LEARN_FROM = 0.04;

/**
 * The sprint field is scaled to the sprint of the player, who only enters an FTP. So the level follows what he really
 * does on a trainer. Null when the ride says nothing new.
 */
export function learnSprint(
  cal: RiderCalibration,
  ride: Pick<RaceStory, 'peak6sW' | 'sprintPeak6sW' | 'sprintOpenedAtM'>
): RiderCalibration | null {
  let next = cal.power6s;
  if (ride.peak6sW > cal.power6s * (1 + SPRINT_LEARN_FROM)) {
    next = Math.min(2200, ride.peak6sW);
  } else if (ride.sprintOpenedAtM !== null && ride.sprintPeak6sW) {
    const shown = Math.max(cal.ftp * MIN_SPRINT_TO_FTP, ride.peak6sW, ride.sprintPeak6sW / RACE_SPRINT_SHARE);
    if (shown < cal.power6s * (1 - SPRINT_LEARN_FROM)) next = cal.power6s + (shown - cal.power6s) * SPRINT_LEARN_DOWN;
  }
  next = Math.round(next);
  return next === cal.power6s ? null : { ...cal, power6s: next, sprintLearned: true };
}

/** Computes RiderCalibration strictly from 20-min power, max 6-sec power, and weight (kg). */
export function buildCalibration(power20m: number, power6s: number, weightKg: number): RiderCalibration {
  const safe20m = Math.max(80, Math.min(600, Math.round(power20m)));
  const safe6s = Math.max(Math.round(safe20m * 1.4), Math.min(2200, Math.round(power6s)));
  const safeWeight = Math.max(42, Math.min(130, Number(weightKg.toFixed(1))));
  const ftp = Math.round(safe20m * 0.95);

  // Derive W' from anaerobic sprint ratio (6s/20m) scaled to body mass
  const sprintRatio = safe6s / Math.max(1, safe20m);
  const wPrimePerKg = Math.max(180, Math.min(390, 155 + (sprintRatio - 2.2) * 85));
  const wPrimeMax = Math.round(Math.max(13000, Math.min(30000, wPrimePerKg * safeWeight)));

  return {
    power20m: safe20m,
    power6s: safe6s,
    weightKg: safeWeight,
    ftp,
    wPrimeMax,
    maxHr: 192,
    calibratedAt: new Date().toISOString(),
  };
}

export function classifyRiderArchetype(cal: RiderCalibration): {
  label: string;
  description: string;
  color: string;
} {
  const wkg = cal.ftp / cal.weightKg;
  const ratio = cal.power6s / Math.max(1, cal.power20m);
  if (ratio >= 4.2) {
    return {
      label: 'Pure Sprinter',
      description: 'Explosive 6-second kick built for boulevard leadouts and bunch finishes.',
      color: '#10b981',
    };
  }
  if (wkg >= 4.1 && ratio < 3.4) {
    return {
      label: 'Grand Tour Climber',
      description: 'High W/kg engine made to dance up Alpe d’Huez and fight for the yellow jersey.',
      color: '#ef4444',
    };
  }
  if (ratio >= 3.55) {
    return {
      label: 'Puncheur / Classics',
      description: 'Punchy acceleration over short steep walls and cobbled sectors.',
      color: '#facc15',
    };
  }
  return {
    label: 'All-Rounder / Rouleur',
    description: 'Balanced threshold power and durability across flats, TTs, and hills.',
    color: '#38bdf8',
  };
}

export function computeEquipmentStats(equipped: EquippedLoadout): DerivedEquipmentStats {
  const frame = getEquipmentById(equipped.frame);
  const wheels = getEquipmentById(equipped.wheels);
  const helmet = getEquipmentById(equipped.helmet);
  const drive = getEquipmentById(equipped.drivetrain);

  const bikeWeightKg = Math.max(6.4, frame.weightKg + wheels.weightKg + helmet.weightKg + drive.weightKg);
  const totalCdaDelta = frame.cdaDelta + wheels.cdaDelta + helmet.cdaDelta + drive.cdaDelta;
  const crr = Math.max(0.0022, wheels.crr + drive.crr);

  return {
    bikeWeightKg: Number(bikeWeightKg.toFixed(2)),
    totalCdaDelta: Number(totalCdaDelta.toFixed(4)),
    crr: Number(crr.toFixed(5)),
    rimDepthMm: wheels.rimDepthMm ?? 24,
    frameColorHex: frame.colorHex ?? '#64748b',
    helmetColorHex: helmet.colorHex ?? '#94a3b8',
  };
}

export interface AbilityMultipliers {
  sprintPowerMult: number;    // active when > 135% FTP
  thresholdPowerMult: number; // active when 85–118% FTP
  wPrimeMaxMult: number;
  wPrimeRecoveryMult: number;
  enduranceDrainMult: number;
  climbPowerMult: number;     // active when grade >= 4%
  draftBonusAdd: number;      // added draft savings
  cdaMult: number;            // aero multiplier (< 1 is faster)
}

/** How many full steps of bonus a level is worth. */
export function abilitySteps(level = 1): number {
  return Math.max(0, Math.min(level, FULL_STEP_ABILITY) - 1) + Math.max(0, level - FULL_STEP_ABILITY) * 0.5;
}

export function computeAbilityMultipliers(abilities: RiderAbilities): AbilityMultipliers {
  const sLvl = abilitySteps(abilities.sprintExplosiveness);
  const eLvl = abilitySteps(abilities.enduranceTank);
  const cLvl = abilitySteps(abilities.climbingEfficiency);
  const dLvl = abilitySteps(abilities.pelotonDrafting);
  const aLvl = abilitySteps(abilities.aeroDescending);

  return {
    sprintPowerMult: 1 + sLvl * 0.035,
    thresholdPowerMult: 1 + eLvl * 0.018,
    wPrimeMaxMult: 1 + eLvl * 0.08,
    wPrimeRecoveryMult: 1 + eLvl * 0.1,
    enduranceDrainMult: 1 + eLvl * 0.14,
    climbPowerMult: 1 + cLvl * 0.025,
    draftBonusAdd: dLvl * 0.035,
    cdaMult: 1 - aLvl * 0.022,
  };
}

/** Form up to here changes nothing; above it every watt counts a little more. It never costs anything. */
export const FORM_NEUTRAL = 60;
const FORM_BEST_BONUS = 0.03;

export function formMultiplier(form: number): number {
  return 1 + (Math.max(0, Math.min(100, form) - FORM_NEUTRAL) / (100 - FORM_NEUTRAL)) * FORM_BEST_BONUS;
}

/** The endurance skill counts in full up to here, as a share of FTP, and is gone at the second. */
const THRESHOLD_FULL = 1.18;
const THRESHOLD_GONE = 1.7;

/**
 * Applies Rider Ability upgrades onto real hometrainer watts without mutating telemetry display.
 */
export function applyEffectivePower(
  rawWatts: number,
  ftp: number,
  gradePct: number,
  mults: AbilityMultipliers,
  form = FORM_NEUTRAL,
  signatureMult = 1
): number {
  let effective = rawWatts;
  effective *= formMultiplier(form) * signatureMult;

  if (rawWatts > ftp * 1.35) {
    effective *= mults.sprintPowerMult;
  }
  if (rawWatts >= ftp * 0.85) {
    // Fades out above threshold: with a sudden end, one watt more would make the rider slower
    const share = Math.max(0, Math.min(1, (THRESHOLD_GONE - rawWatts / ftp) / (THRESHOLD_GONE - THRESHOLD_FULL)));
    effective *= 1 + (mults.thresholdPowerMult - 1) * share;
  }
  if (gradePct >= 4.0) {
    effective *= mults.climbPowerMult;
  }
  return effective;
}

/**
 * Skiba W'bal depletion and exponential recovery.
 */
export function stepWPrime(
  wPrimeJ: number,
  wPrimeMaxJ: number,
  powerW: number,
  cpW: number,
  dtSec: number,
  recoveryMult = 1.0
): number {
  if (powerW > cpW) {
    const drained = (powerW - cpW) * dtSec;
    return Math.max(0, wPrimeJ - drained);
  }
  const dcp = cpW - powerW;
  // Skiba tau approximation
  const tauSec = (546 * Math.exp(-0.01 * dcp) + 316) / Math.max(0.8, recoveryMult);
  const next = wPrimeMaxJ - (wPrimeMaxJ - wPrimeJ) * Math.exp(-dtSec / tauSec);
  return Math.min(wPrimeMaxJ, Math.max(0, next));
}

/**
 * Aerobic stamina reserve (0..100) for dual energy pacing.
 * Riding above 85% FTP slowly drains stamina (faster above threshold, eased by enduranceMult);
 * spinning easily below 78% FTP inside the draft gently recovers up to ~0.25%/s.
 */
export function stepStamina(
  staminaPct: number,
  rawPowerW: number,
  ftp: number,
  draftFactor: number,
  dtSec: number,
  enduranceMult = 1.0
): number {
  const safeFtp = Math.max(1, ftp);
  const ratio = Math.max(0, rawPowerW) / safeFtp;
  const drainResist = Math.max(0.75, enduranceMult) * 1.09;

  let delta = 0;
  if (ratio > 0.85) {
    const cappedRatio = Math.min(1.45, Math.max(0.85, ratio));
    const over = cappedRatio - 0.85;
    const baseRate =
      cappedRatio <= 1.0
        ? over * 0.55
        : 0.0825 + Math.pow(cappedRatio - 1.0, 1.25) * 1.15;
    delta = -(baseRate / drainResist) * dtSec;
  } else if (draftFactor >= 0.22 && ratio < 0.78) {
    const easeFactor = Math.min(1, (0.78 - ratio) / 0.35);
    const draftBonus = Math.min(1, draftFactor / 0.40);
    delta = 0.25 * easeFactor * (0.55 + 0.45 * draftBonus) * dtSec;
  }

  return Math.max(0, Math.min(100, staminaPct + delta));
}

export function estimateHeartRate(
  currentHr: number,
  powerW: number,
  ftp: number,
  maxHr: number,
  dtSec: number
): number {
  const restHr = 54;
  const pct = Math.max(0, Math.min(1.55, powerW / Math.max(1, ftp)));
  const target =
    pct <= 1.0
      ? restHr + (maxHr - restHr) * (0.28 + 0.62 * Math.pow(pct, 0.92))
      : maxHr * Math.min(1.0, 0.9 + (pct - 1.0) * 0.2);
  const tau = target > currentHr ? 14 : 26;
  return currentHr + (target - currentHr) * (1 - Math.exp(-dtSec / tau));
}
