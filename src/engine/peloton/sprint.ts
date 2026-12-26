import { LiveRiderSimState, TeamTier } from '../../types/game';

/** In the last metres of a race nobody rides through a wheel in front of him: he has to come round it first. */
export const BOXED_TO_GO_M = 300;
/** With fewer men than this ahead of him there is room at the front. */
const BOXED_MIN_AHEAD = 6;
const BOXED_AHEAD_M = 25;
const BOXED_SIDE_M = 0.45;
const BOXED_REACH_M = 3;
/** Wheel to wheel, and how much faster he may close in per metre of room that is left. */
const BOXED_CONTACT_M = 1.6;
const BOXED_CLOSING = 2.5;
/** There is always a little room to squeeze by. */
export const BOXED_SQUEEZE_MS = 0.9;
const BOXED_BRAKE_MS2 = 2;

/** The speed a rider can have with this wheel in front of him. Infinity when it is not in his way. */
export function boxedSpeedMs(aheadM: number, sideM: number, wheelMs: number): number {
  if (aheadM < 0.3 || aheadM > BOXED_REACH_M || Math.abs(sideM) > BOXED_SIDE_M) return Infinity;
  return wheelMs + BOXED_SQUEEZE_MS + Math.max(0, aheadM - BOXED_CONTACT_M) * BOXED_CLOSING;
}

/** Bunch sprints: riders wind it up from here and open their own sprint a few seconds from the line. */
export const SPRINT_WINDUP_M = 450;
/** Rating at which an AI rider's peak equals the player's own 6 s W/kg. */
const SPRINT_PAR_RATING = 75;
const SPRINT_PEAK_SEC = 5;
const SPRINT_FADE_TAU_SEC = 12;
const SPRINT_TIER_MULT: Record<TeamTier, number> = { continental: 1.27, proteam: 1.25, worldtour: 1.09 };

/**
 * Peak sprint watts, scaled from the player's 6 s W/kg. The best Continental sprinters (72-73) nearly match
 * the player; ratings carry most of the step up to ProTeam and WorldTour.
 */
export function sprintPeakWatts(r: LiveRiderSimState, player6sWkg: number, tier: TeamTier, gradePct: number): number {
  // Uphill kicks reward punch over pure top speed
  const skill = gradePct > 4 ? (r.ratings.sprint + r.ratings.hills) / 2 : r.ratings.sprint;
  const share = Math.max(0.65, 1 + (skill - SPRINT_PAR_RATING) * 0.022);
  return player6sWkg * r.weightKg * share * SPRINT_TIER_MULT[tier];
}

/** Share of the peak still available `sec` after opening the sprint: a short jump, a peak, then a fade. */
export function sprintPowerShare(sec: number): number {
  if (sec < 1) return 0.7 + 0.3 * sec;
  if (sec < SPRINT_PEAK_SEC) return 1;
  return 0.5 + 0.5 * Math.exp(-(sec - SPRINT_PEAK_SEC) / SPRINT_FADE_TAU_SEC);
}

/** The speed the player can have on the last metres with the riders in front of him in the way. */
export function boxedInSpeedMs(riders: LiveRiderSimState[], r: LiveRiderSimState, nextSpeed: number, dtSec: number): number {
  let limitMs = Infinity;
  let ahead = 0;
  for (let j = 0; j < riders.length; j++) {
    const o = riders[j];
    // His own lead-out men get out of the way
    if (o.isPlayer || o.finished || o.leadoutLegs !== undefined || o.leadoutPeelSide !== undefined) continue;
    const aheadM = o.distanceM - r.distanceM;
    if (aheadM > 0 && aheadM < BOXED_AHEAD_M) ahead++;
    limitMs = Math.min(limitMs, boxedSpeedMs(aheadM, o.lateralOffsetM - r.lateralOffsetM, o.speedMs));
  }
  if (ahead >= BOXED_MIN_AHEAD && nextSpeed > limitMs) return Math.max(limitMs, Math.min(nextSpeed, r.speedMs - BOXED_BRAKE_MS2 * dtSec));
  return nextSpeed;
}
