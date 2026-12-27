import { getPaveSectors } from '../../data/stages';
import { LiveRiderSimState, StageDefinition, TeamTier } from '../../types/game';

/** Crosswind: from this side wind on, in m/s, only so many riders fit in the first echelon. */
const ECHELON_FROM_MS = 4;
const ECHELON_FULL_MS = 9;
export const ECHELON_SIZE = 16;
/** So many of them ride side by side across the road, this far apart. */
export const ECHELON_WIDE = 12;
export const ECHELON_STEP_M = 0.51;
export const ECHELON_SHELTER_LOSS = 0.8;
/** Even inside the echelon a wheel gives less than on a calm road. */
export const ECHELON_WHEEL_LOSS = 0.25;
const SHELTERED_EXPOSURE = 0.25;
export const GUTTER_FROM = 0.35;
export const GUTTER_PCT = 0.87;
/** A hole this long ends the line: whoever comes after it can start an echelon of his own. */
export const ECHELON_GAP_M = 13;
/** The first echelon rides this hard on an open sector, and riders in the gutter cannot answer it. */
export const ECHELON_TEMPO = 1.08;
/** A wind that comes up during the race finds nobody prepared, so the front rides a little less hard. */
export const RISING_WIND_TEMPO = 1.04;
/** Once the field has split, the riders in front do not let the others back in. */
export const SPLIT_TEMPO = 0.94;

/**
 * Cobbles: a wheel gives less shelter, because nobody dares to sit close. On a race built around them the sectors
 * are also ridden hard. Those who are poor on stones lose the wheels, and in the second half nobody waits for them.
 */
const PAVE_MIN_SECTORS = 3;
export const PAVE_SHELTER_LOSS = 0.35;
export const PAVE_TEMPO = 1.0;
export const PAVE_TEMPO_LATE = 0.1;
export const PAVE_SKILL_PCT = 0.012;
export const PAVE_SKILL_REF: Record<TeamTier, number> = { continental: 68, proteam: 74, worldtour: 80 };
export const PAVE_SPLIT_TEMPO = 1.0;
export const PAVE_SPLIT_FROM = 0.5;
const _paveCache = new WeakMap<StageDefinition, { fromKm: number; toKm: number }[]>();

/** The cobbled sectors of a road race, without a paved finish straight. */
export function paveSectors(stage: StageDefinition): { fromKm: number; toKm: number }[] {
  let out = _paveCache.get(stage);
  if (out === undefined) {
    const endKm = stage.waypoints[stage.waypoints.length - 1].distKm;
    out = stage.format === 'tt' ? [] : getPaveSectors(stage).filter((x) => x.toKm < endKm - 0.2);
    _paveCache.set(stage, out);
  }
  return out;
}

/** The same sectors when there are enough of them to decide the race, otherwise null. */
export function paveRaceSectors(stage: StageDefinition): { fromKm: number; toKm: number }[] | null {
  const all = paveSectors(stage);
  return all.length >= PAVE_MIN_SECTORS ? all : null;
}

export function isOnPave(sectors: { fromKm: number; toKm: number }[], distM: number, scaleFactor: number): boolean {
  const km = distM / (1000 * scaleFactor);
  for (let i = 0; i < sectors.length; i++) if (km >= sectors[i].fromKm && km < sectors[i].toKm) return true;
  return false;
}

export function crosswindStrength(windMs: number, relativeRad: number): number {
  return Math.max(0, Math.min(1, (windMs * Math.abs(Math.sin(relativeRad)) - ECHELON_FROM_MS) / (ECHELON_FULL_MS - ECHELON_FROM_MS)));
}

/** How open the road is at this point: fully on a crosswind sector, sheltered by houses and trees elsewhere. */
export function windExposure(stage: StageDefinition, distM: number, scaleFactor: number): number {
  const sectors = stage.crosswindSectors;
  if (!sectors) return 0;
  const km = distM / (1000 * scaleFactor);
  for (let i = 0; i < sectors.length; i++) if (km >= sectors[i].fromKm && km < sectors[i].toKm) return 1;
  return SHELTERED_EXPOSURE;
}

/** Place on the road of the rider who stands for the bunch. Echelons split the field, and the first one is the race. */
export function bunchAnchorIndex(riders: LiveRiderSimState[], stage: StageDefinition): number {
  const middle = Math.min(riders.length - 1, Math.floor(riders.length * 0.42));
  if (!stage.crosswindSectors && (stage.tier === 'continental' || !paveRaceSectors(stage))) return middle;
  let inFront = 0;
  for (let i = 0; i < riders.length; i++) if (riders[i].isBreakawayRider) inFront++;
  return Math.min(middle, inFront + 8);
}
