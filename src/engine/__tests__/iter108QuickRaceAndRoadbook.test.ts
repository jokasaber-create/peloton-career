import { describe, expect, it } from 'vitest';
import { getDistanceScaleFactor, STAGES } from '../../data/stages';
import { getStageWeather, WEATHER_LABEL } from '../../data/weather';
import { createInitialCareer } from '../career';
import { compareSetups, estimateMinutes } from '../courseInsight';

describe('Iteration 108 — Quick Race & Roadbook pre-race insights', () => {
  it('produces valid setup comparisons, weather labels, and time estimates across terrain types', () => {
    const career = createInitialCareer();
    const factor = getDistanceScaleFactor('short');
    const sampleIds = ['nordic-coastal-classic', 'pave-classic', 'tdf-alpe-dhuez', 'coastal-chrono-tt'];
    for (const id of sampleIds) {
      const stage = STAGES.find((s) => s.id === id);
      expect(stage).toBeDefined();
      const cmp = compareSetups(stage!, factor, career);
      expect(['aero', 'climbing', 'same']).toContain(cmp.faster);
      expect(cmp.seconds).toBeGreaterThanOrEqual(0);
      const w = getStageWeather(stage!, 1);
      expect(WEATHER_LABEL[w]).toBeTruthy();
      const est = estimateMinutes(stage!, 'short', career);
      expect(est.low).toBeGreaterThan(0);
      expect(est.high).toBeGreaterThanOrEqual(est.low);
    }
  });
});
