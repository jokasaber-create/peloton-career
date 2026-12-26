import { TeamTier } from '../../types/game';
import { RaceDirector } from '../raceDirector';

/**
 * Climbing pace, as a share of what the length of the climb allows (the same plan the player's
 * target comes from). The bunch eases into it between a false flat and a proper climb, and it hardens
 * through the race so only the best climbers are left late on.
 */
export const CLIMB_RAMP_FULL_PCT = 5;
/**
 * What each level makes of its climbers. Continental ratings lie close together, so there every point counts;
 * higher up the ratings themselves already spread the field.
 */
export interface ClimbField {
  /** False flats up to this gradient are still ridden as flat road. */
  rampFromPct: number;
  /** Pace of a rider with the reference rating on a mountain and on a short hill. */
  alpinePct: number;
  hillsPct: number;
  refRating: number;
  skillPct: number;
  /** Extra for each point above this rating: the best climbers are a class of their own. */
  topAbove: number;
  topPct: number;
  /** Below this rating riders stop fighting on the last climb. */
  giveUpBelow: number;
}
export const CLIMB_FIELD: Record<TeamTier, ClimbField> = {
  continental: { rampFromPct: 1.5, alpinePct: 0.96, hillsPct: 0.94, refRating: 70, skillPct: 0.011, topAbove: 69, topPct: 0.004, giveUpBelow: 69 },
  proteam: { rampFromPct: 2.5, alpinePct: 0.82, hillsPct: 0.78, refRating: 75, skillPct: 0.01, topAbove: 76, topPct: 0.007, giveUpBelow: 66 },
  worldtour: { rampFromPct: 2.5, alpinePct: 0.76, hillsPct: 0.78, refRating: 74, skillPct: 0.003, topAbove: 82, topPct: 0.01, giveUpBelow: 68 },
};
export const CLIMB_STAR_KICK = 0.03;
/** On the last climb those who cannot climb stop fighting for a place that is already gone. */
export const CLIMB_GIVE_UP_PCT = 0.035;
export const CLIMB_GIVE_UP_MAX = 0.16;
export const CLIMB_LATE_PCT = 0.05;
/** The best climbers ride as a group around the rider in this place on the road, until the finale. */
export const CLIMB_GROUP_PLACE = 4;
export const CLIMB_GROUP_REACH_M = 60;
export const CLIMB_GROUP_UNTIL = 0.65;

export function climbAt(director: RaceDirector | undefined, distM: number): RaceDirector['climbs'][number] | null {
  if (!director) return null;
  for (let i = 0; i < director.climbs.length; i++) {
    const c = director.climbs[i];
    if (distM >= c.startM - 20 && distM < c.endM) return c;
  }
  return null;
}
