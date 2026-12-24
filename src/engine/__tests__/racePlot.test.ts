import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { buildStartList } from '../pelotonAI';
import { getRaceDirector } from '../raceDirector';
import { dayForm, drawPlot } from '../racePlot';

const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const stageAt = (i: number) => buildStageFromCalendarEvent(getSeasonCalendar('continental')[i]);

describe('no two races alike', () => {
  it('draws many kinds of day, and none of them most of the time', () => {
    for (const event of [0, 1, 4]) {
      const count: Record<string, number> = {};
      const rng = random(77 + event);
      for (let i = 0; i < 2000; i++) {
        const p = drawPlot(stageAt(event), rng);
        count[p.kind] = (count[p.kind] ?? 0) + 1;
        expect(p.settleAt).toBeGreaterThan(0.02);
        expect(p.settleAt).toBeLessThan(0.6);
        expect(p.breakMax).toBeGreaterThanOrEqual(p.breakMin);
      }
      expect(Object.keys(count).length).toBeGreaterThanOrEqual(7);
      expect(Math.max(...Object.values(count))).toBeLessThan(2000 * 0.35);
    }
  });

  it('gives riders good and bad days without changing who they are', () => {
    const rng = random(5);
    const days = Array.from({ length: 4000 }, () => dayForm(rng, false));
    const mean = days.reduce((a, b) => a + b, 0) / days.length;
    expect(mean).toBeCloseTo(1, 2);
    expect(Math.min(...days)).toBeGreaterThan(0.9);
    expect(Math.max(...days)).toBeLessThan(1.1);
  });

  it('is the same race again for the same seed, and another one for the next', () => {
    const race = (seed: number) => {
      const stage = stageAt(1);
      const riders = buildStartList({ stage, career: { ...createInitialCareer(), teamId: 'coloquick' }, spline: new CourseSpline(stage, 0.25), seed });
      return { scales: riders.map((r) => r.aiScale), settleAt: getRaceDirector(riders)!.settleAt };
    };
    expect(race(11)).toEqual(race(11));
    expect(race(12)).not.toEqual(race(11));
  });
});
