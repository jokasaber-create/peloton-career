import { describe, expect, it } from 'vitest';
import { STAGES } from '../../data/stages';
import { MAP_HEIGHT, MAP_WIDTH, toMap } from '../../data/routeMapLand';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { careerStorage } from '../../storage/careerStorage';
import { applyFreeRideCompletion, createInitialCareer, FREE_RIDE_SP_BLOCK_CAP, freeRideLive } from '../career';
import { CourseSpline } from '../CourseSpline';
import { getDistanceScaleFactor, getStageById } from '../../data/stages';
import { isRouteDone, ROUTE_END_M, routeInfo, routesDone, routeWorkout } from '../trainingRoutes';

const alpe = TRAINING_ROUTES.find((r) => r.id === 'tdf-alpe-dhuez')!;
const finish = (career: ReturnType<typeof createInitialCareer>, route = alpe) => {
  const info = routeInfo(route, career.distanceScale);
  return applyFreeRideCompletion(career, routeWorkout(info), 180, info.minutes * 60, info.km, info.climbM);
};

describe('Iteration 93 — route map', () => {
  it('has every course once, inside the map', () => {
    expect(TRAINING_ROUTES.map((r) => r.id).sort()).toEqual(STAGES.map((s) => s.id).sort());
    for (const r of TRAINING_ROUTES) {
      const { x, y } = toMap(r.lat, r.lon);
      expect(x).toBeGreaterThan(20);
      expect(x).toBeLessThan(MAP_WIDTH - 20);
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(MAP_HEIGHT - 20);
    }
  });

  it('keeps every pin clear of the others, so each can be seen and pressed', () => {
    const at = TRAINING_ROUTES.map((r) => ({ id: r.id, ...toMap(r.lat, r.lon) }));
    for (const a of at) for (const b of at) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} and ${b.id}`).toBeGreaterThan(22);
  });

  it('counts as ridden before the road ends, from the usual place on the start line', () => {
    for (const scale of ['short', 'long'] as const)
      for (const r of TRAINING_ROUTES) {
        const length = new CourseSpline(getStageById(r.id), getDistanceScaleFactor(scale)).totalLengthM;
        const target = routeWorkout(routeInfo(r, scale)).freeRideChallenge!.target * 1000;
        expect(target).toBeLessThan(length - ROUTE_END_M - 12);
        expect(target).toBeGreaterThan(length - 250);
      }
  });

  it('pays its points once a season, also when the Free Ride points are used up', () => {
    const c = { ...createInitialCareer(), freeRideSpThisBlock: FREE_RIDE_SP_BLOCK_CAP };
    const first = finish(c);
    expect(first.rewards).toMatchObject({ skillPoints: 4, routePoints: 4, challengeHit: true });
    expect(first.career.freeRideSpThisBlock).toBe(FREE_RIDE_SP_BLOCK_CAP);
    expect(routesDone(first.career)).toBe(1);
    expect(finish(first.career).rewards.routePoints).toBe(0);
    const later = { ...first.career, seasonNumber: 2 };
    expect(isRouteDone(later, alpe.id)).toBe(false);
    expect(finish(later).rewards.routePoints).toBe(4);
  });

  it('gives no route points for stopping on the way', () => {
    const c = createInitialCareer();
    const info = routeInfo(alpe, c.distanceScale);
    const { career, rewards } = applyFreeRideCompletion(c, routeWorkout(info), 180, 600, info.km / 2, 100);
    expect(rewards.routePoints).toBe(0);
    expect(routesDone(career)).toBe(0);
    expect(freeRideLive(c, routeWorkout(info), info.km / 2, 100, 600).finishPoints).toBe(4);
    expect(freeRideLive(c, routeWorkout(info), info.km, info.climbM, 1200).finishPoints).toBe(0);
  });

  it('is kept in the save, and an older save starts with an empty map', () => {
    const { career } = finish(createInitialCareer());
    expect(careerStorage.importJson(careerStorage.exportJson(career)).routesRidden).toEqual({ [alpe.id]: 1 });
    const { routesRidden: _, ...old } = createInitialCareer();
    expect(careerStorage.importJson(JSON.stringify(old)).routesRidden).toEqual({});
  });

  it('knows who has been everywhere', () => {
    const c = TRAINING_ROUTES.reduce((acc, r) => finish(acc, r).career, createInitialCareer());
    expect(c.achievements['all-routes']).toBeDefined();
  });
});
