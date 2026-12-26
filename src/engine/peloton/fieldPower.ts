import { LiveRiderSimState } from '../../types/game';
import { applyEffectivePower, computeAbilityMultipliers } from '../physiology';

/** Shelter every rider in the field knows how to find. */
export const AI_DRAFT_BONUS = 0.02;

/** What the best teams ride on and train towards. The field gets a share of it that grows with the seasons. */
export const TOP_SKILLS = computeAbilityMultipliers({ sprintExplosiveness: 6, enduranceTank: 6, climbingEfficiency: 6, pelotonDrafting: 6, aeroDescending: 6 });
export const TOP_BIKE = { bikeWeightKg: 6.73, totalCdaDelta: -0.061, crr: 0.0023 };

/** A value for the field: its own, moved towards that of a top kit when that is better (lower). */
export const withProgress = (base: number, top: number, share: number) => base + Math.min(0, top - base) * share;

/** What the field's share of the top skills does to its power, by the same rules as for the player. */
export function fieldPowerGain(intensity: number, gradePct: number, share: number): number {
  return 1 + (applyEffectivePower(intensity, 1, gradePct, TOP_SKILLS) - intensity) / intensity * share;
}

/** Share of his FTP a man in a line needs to reach `wantMs` and hold it, within what his short reserve allows. */
export function linePct(r: LiveRiderSimState, wantMs: number, headwindMs: number, grade: number, ftpW: number, maxPct = 1.75): number {
  const kg = r.weightKg + 8;
  const airMs = wantMs + headwindMs;
  const holdN = 0.5 * 1.2 * 0.295 * (1 - r.draftFactor) * airMs * Math.abs(airMs) + kg * 9.81 * (0.004 + grade);
  const needW = ((holdN + kg * Math.max(-0.8, Math.min(0.7, (wantMs - r.speedMs) * 0.8))) * wantMs) / 0.97;
  return Math.max(0.35, Math.min(r.wPrimeJ > r.wPrimeMaxJ * 0.2 ? maxPct : 1.02, needW / Math.max(1, ftpW)));
}
