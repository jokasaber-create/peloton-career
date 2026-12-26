import { TeamTier } from '../../types/game';

/** The finale is the last 2.5 km, or less on short races so they get a middle part too. */
export function finaleLengthM(totalDistM: number): number {
  return Math.min(2500, Math.max(1500, totalDistM * 0.3));
}

/** Bunch tempo behind mates who chase: what they always reach, and what fresh legs add to it. */
export const CHASE_TEMPO_FLOOR = 0.97;
export const CHASE_TEMPO_BOOST = 0.075;
export const CHASE_TEMPO_BOOST_LEADER = 0.095;
/** Extra bunch tempo in hill races when the player rides clear. */
export const HILL_CHASE_BOOST = 0.28;
/** The same on flat roads: a rider who simply rides off the front pulls the bunch along behind. */
export const FLAT_CHASE_BOOST: Record<TeamTier, number> = { continental: 0.3, proteam: 0.2, worldtour: 0.2 };
/** Metres ahead at which that extra tempo is in full. */
export const HILL_CHASE_FULL_M = 45;

/** From this length on, fully at the second one, the bunch rides an easier first part and saves itself for the end. */
const LONG_RACE_FROM_M = 12000;
const LONG_RACE_FULL_M = 16000;
/** Taken off the bunch tempo of a long race while nothing happens. Gone by the time the race opens up. */
const LONG_RACE_EASE = 0.06;
const LONG_RACE_EASE_UNTIL = 0.65;
const LONG_RACE_EASE_GONE = 0.8;

/**
 * What a long race takes off the bunch tempo. Only quiet riding on roads that are close to flat gets easier:
 * the faster the race already asks the bunch to go, the less is left of it.
 */
export function longRaceEase(totalM: number, progress: number, tempo: number, gradePct: number): number {
  const length = Math.max(0, Math.min(1, (totalM - LONG_RACE_FROM_M) / (LONG_RACE_FULL_M - LONG_RACE_FROM_M)));
  const early = Math.max(0, Math.min(1, (LONG_RACE_EASE_GONE - progress) / (LONG_RACE_EASE_GONE - LONG_RACE_EASE_UNTIL)));
  const quiet = Math.max(0, Math.min(1, (1.02 - tempo) / 0.08));
  const flat = Math.max(0, Math.min(1, (4 - gradePct) / 2));
  return LONG_RACE_EASE * length * early * quiet * flat;
}
