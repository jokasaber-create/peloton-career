import { describe, expect, it } from 'vitest';
import { getStageById, STAGES } from '../../data/stages';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { getRaceDirector, stageNow } from '../raceDirector';
import { crosswindStrength, GUTTER_FROM } from '../peloton/roadConditions';
import { buildStartList, seededRandom } from '../startList';
import { drawWindDay, endWindDay, stepWindDay } from '../windDay';

describe('wind that turns during a race', () => {
  const flat = getStageById('nordic-coastal-classic');
  const polder = getStageById('polder-crosswind');

  it('happens on some days only, and never in a time trial', () => {
    for (const stage of STAGES) {
      const spline = new CourseSpline(stage, 0.4);
      let days = 0;
      for (let s = 1; s <= 200; s++) if (drawWindDay(stage, spline, seededRandom(s * 7919))) days++;
      if (stage.format === 'tt') expect(days).toBe(0);
      // A course with one windy stretch is made for it, so that one always blows
      else if (stage.crosswindSectors?.length === 1) expect(days).toBe(0);
      else expect(days).toBeGreaterThan(20);
      expect(days).toBeLessThan(110);
    }
  });

  it('brings up a crosswind stretch, told well before it, with the wind from the side when it comes', () => {
    let seen = 0;
    for (let s = 1; s <= 20; s++) {
      const spline = new CourseSpline(flat, 0.4);
      const w = drawWindDay(flat, spline, seededRandom(s * 7919), 'rise');
      if (!w) continue;
      seen++;
      const [open] = w.sectorsAfter!;
      const startM = open.fromKm * 1000 * spline.scaleFactor;
      expect(startM - w.fromM).toBeGreaterThan(1300);
      expect(stepWindDay(w, w.fromM - 1)).toBeNull();
      expect(w.stage.crosswindSectors).toBeUndefined();
      expect(stepWindDay(w, w.fromM + 1)).toContain('Crosswind in');
      expect(stepWindDay(w, w.fromM + 2)).toBeNull();
      expect(w.stage.windSpeedMs).toBeCloseTo(flat.windSpeedMs, 1);
      stepWindDay(w, startM + 5);
      const heading = spline.sampleAtDistance(startM + 5).headingRad;
      expect(crosswindStrength(w.stage.windSpeedMs, heading - (w.stage.windDirectionDeg * Math.PI) / 180)).toBeGreaterThan(GUTTER_FROM);
      stepWindDay(w, spline.totalLengthM);
      expect(w.stage.windSpeedMs).toBeLessThan(4);
    }
    expect(seen).toBeGreaterThan(10);
    expect(flat.crosswindSectors).toBeUndefined();
    expect(flat.windSpeedMs).toBeLessThan(4);
  });

  it('takes the last crosswind stretch away on a windy course, and leaves the course itself alone', () => {
    const w = drawWindDay(polder, new CourseSpline(polder, 0.4), seededRandom(5), 'fade')!;
    expect(stepWindDay(w, w.fromM + 1)).toContain('No crosswind');
    expect(w.stage.crosswindSectors).toHaveLength(2);
    expect(polder.crosswindSectors).toHaveLength(3);
  });

  it('leaves an ordinary race behind once the wind has dropped and the bunch is one again', () => {
    const w = [...Array(40)].map((_, s) => drawWindDay(flat, new CourseSpline(flat, 0.56), seededRandom(s * 7919), 'rise')).find((x) => x)!;
    stepWindDay(w, w.fromM + 1);
    endWindDay(w, w.dropToM - 1, true);
    expect(w.stage.crosswindSectors).toHaveLength(1);
    endWindDay(w, w.dropToM + 1, false);
    expect(w.stage.crosswindSectors).toHaveLength(1);
    endWindDay(w, w.dropToM + 1, true);
    expect(w.stage.crosswindSectors).toBeUndefined();
    const fade = drawWindDay(polder, new CourseSpline(polder, 0.4), seededRandom(5), 'fade')!;
    stepWindDay(fade, fade.fromM + 1);
    endWindDay(fade, 1e6, true);
    expect(fade.stage.crosswindSectors).toHaveLength(2);
  });

  it('is what the screens read', () => {
    const career = createInitialCareer();
    const riders = buildStartList({ stage: flat, career, spline: new CourseSpline(flat, 0.4), seed: 7919, wind: 'rise' });
    const wind = getRaceDirector(riders)!.wind!;
    expect(stageNow(riders, flat)).toBe(wind.stage);
    expect(stageNow([], flat)).toBe(flat);
  });
});
