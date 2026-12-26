import { getDistanceScaleFactor, getStageById } from '../data/stages';
import { TRAINING_ROUTES, TrainingRoute } from '../data/trainingRoutes';
import { CareerState, WorkoutDefinition } from '../types/game';
import { CourseSpline } from './CourseSpline';

/** The road ends here, just before the line, so the ride is over before the course is. */
export const ROUTE_END_M = 8;
/** What an easy ride takes: per kilometre, and per metre climbed on top of that. */
const MIN_PER_KM = 2;
const MIN_PER_CLIMBED_M = 0.045;

export interface RouteInfo {
  route: TrainingRoute;
  km: number;
  climbM: number;
  minutes: number;
  points: number;
  profile: { distM: number; elevM: number }[];
}

type RouteOwner = Pick<CareerState, 'routesRidden' | 'seasonNumber'>;

/** Ridden to the end this season, so its points are taken until the next one. */
export const isRouteDone = (career: RouteOwner, routeId: string) => career.routesRidden?.[routeId] === career.seasonNumber;

export const routesDone = (career: RouteOwner) => TRAINING_ROUTES.filter((r) => isRouteDone(career, r.id)).length;

export function routeInfo(route: TrainingRoute, scale: CareerState['distanceScale']): RouteInfo {
  const stage = getStageById(route.id);
  const factor = getDistanceScaleFactor(scale);
  const spline = new CourseSpline(stage, factor);
  // The same number as on every other page that shows this road
  const climbM = stage.elevationGainM * factor;
  const km = spline.totalLengthM / 1000;
  return {
    route,
    km,
    climbM: Math.round(climbM),
    minutes: Math.round(km * MIN_PER_KM + climbM * MIN_PER_CLIMBED_M),
    points: route.points + (scale === 'long' ? 1 : 0),
    profile: spline.sampleElevationProfile(90),
  };
}

/** A route is a Free Ride with a finish: no targets, no prep day, and points once a season for reaching the end. */
export function routeWorkout({ route, km, minutes, points }: RouteInfo): WorkoutDefinition {
  return {
    id: `route-${route.id}`,
    name: route.name,
    subtitle: route.place,
    category: 'recovery',
    targetSkill: route.skill,
    skillXp: 30,
    estMinutes: minutes,
    description: route.text,
    freeRide: true,
    // Counted from the start line and rounded down, so whoever reaches the end has always ridden it all
    freeRideChallenge: { kind: 'distance_km', target: Math.floor(km * 10 - 1) / 10, label: 'Ride the whole route' },
    route: { id: route.id, points },
    intervals: [{ id: 'route', label: 'Route', durationSec: minutes * 60, targetFtpPct: 0.65, targetCadence: 88, mode: 'free', cue: 'Ride any power you like, all the way to the finish.' }],
  };
}
