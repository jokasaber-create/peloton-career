import { describe, expect, it } from 'vitest';
import { routeTimeText } from '../../components/WorkoutResultView';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { POWER_TEST_LINES } from '../coachVoice';
import { POWER_TEST_PHASES, POWER_TEST_SEC } from '../powerTest';
import { applyFreeRideCompletion, createInitialCareer } from '../career';
import { readRouteBests, RouteBest, routeBestOf, RouteClock, routeGapText } from '../routeBest';
import { routeInfo, routeWorkout } from '../trainingRoutes';

/** Rides from 30 m to 5030 m at a set speed. */
function ride(speedMs: number, best: RouteBest | null = null, toM = 5030) {
  const clock = new RouteClock(30, 5030, best);
  let m = 30;
  let sec = 0;
  while (m < toM) {
    sec += 1 / 60;
    m += speedMs / 60;
    clock.tick(m, sec);
  }
  return { clock, sec };
}
const ridden = (speedMs: number) => {
  const { clock, sec } = ride(speedMs);
  return clock.finish(sec)!;
};

describe('best ride over a route', () => {
  it('says how far ahead the rider is, and where the best ride was by now', () => {
    const best = ridden(10);
    expect(best.timeSec).toBeCloseTo(500, 0);
    const { clock } = ride(12.5, best, 2530); // 200 s for what took 250 s
    expect(clock.gapSec()).toBeCloseTo(-50, 0);
    expect(clock.bestDistM()).toBeCloseTo(2030, -1);
    expect(routeGapText(clock.gapSec()!)).toBe('50 s ahead of your best');
    expect(routeGapText(3.4)).toBe('3 s behind your best');
    expect(routeGapText(-0.3)).toBe('Level with your best');
  });

  it('keeps quiet without a best ride and on the first metres', () => {
    expect(ride(10, null, 2000).clock.gapSec()).toBeNull();
    expect(ride(10, null, 2000).clock.bestDistM()).toBeNull();
    expect(ride(10, ridden(10), 200).clock.gapSec()).toBeNull();
  });

  it('counts only a whole ride', () => {
    const { clock, sec } = ride(10, null, 4000);
    expect(clock.finish(sec)).toBeNull();
  });

  it('is kept when it is faster, per length, and only from the finish', () => {
    const info = routeInfo(TRAINING_ROUTES[0], 'short');
    const go = (c: ReturnType<typeof createInitialCareer>, km: number, r: RouteBest | null) =>
      applyFreeRideCompletion(c, routeWorkout(info), 200, 700, km, 10, 0, undefined, r).career;
    const start = { ...createInitialCareer(), distanceScale: 'short' as const };
    const id = info.route.id;
    const first = go(start, info.km, ridden(10));
    expect(routeBestOf(first, id)!.timeSec).toBeCloseTo(500, 0);
    expect(routeBestOf({ ...first, distanceScale: 'long' }, id)).toBeNull();
    expect(routeBestOf(go(first, info.km, ridden(9)), id)).toEqual(routeBestOf(first, id));
    expect(routeBestOf(go(first, info.km, ridden(11)), id)!.timeSec).toBeLessThan(460);
    expect(routeBestOf(go(start, info.km, null), id)).toBeNull();
  });

  it('survives a save, and a broken one is left out', () => {
    const good = ridden(10);
    const saved = JSON.parse(JSON.stringify({ a: good, b: { timeSec: 5 }, c: { ...good, marksSec: good.marksSec.slice(3) }, d: null }));
    expect(readRouteBests(saved)).toEqual({ a: good });
    expect(readRouteBests(undefined)).toEqual({});
  });

  it('tells the result in one line', () => {
    expect(routeTimeText(600, null)).toContain('time to beat');
    expect(routeTimeText(588, 600)).toBe('New best here, 00:12 faster.');
    expect(routeTimeText(630, 600)).toBe('Your best here is 10:00, 00:30 faster.');
    expect(routeTimeText(600.3, 600)).toBe('The same as your best here, 10:00.');
  });
});

describe('coach in the power test', () => {
  it('speaks before the steady block, halfway and a minute from the end, and nothing more', () => {
    const [easy, steady] = POWER_TEST_PHASES;
    expect(POWER_TEST_LINES.map((l) => l.atSec)).toEqual([easy.durationSec - 10, easy.durationSec + steady.durationSec / 2, POWER_TEST_SEC - 60]);
  });
});
