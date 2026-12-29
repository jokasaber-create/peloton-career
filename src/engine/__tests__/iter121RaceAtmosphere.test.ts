import { describe, expect, it } from 'vitest';
import { planFeedZone, planSectorSigns } from '../routeMarkers';
import { CourseSpline } from '../CourseSpline';
import { getStageById } from '../../data/stages';

describe('Iteration 121 — sector signs and mid-race feed zone planners', () => {
  it('detects cobbled sectors on pave-classic with 1-5 star ratings', () => {
    const spline = new CourseSpline(getStageById('pave-classic'), 0.56);
    const signs = planSectorSigns(spline, false);
    expect(signs.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < signs.length; i++) {
      expect(signs[i].number).toBe(signs.length - i); // counted down, like "Sector 5: Mill Lane" on the course
      expect(signs[i].title).toBe('PAVÉ SECTOR');
      expect(signs[i].isGravel).toBe(false);
      expect(signs[i].stars).toBeGreaterThanOrEqual(1);
      expect(signs[i].stars).toBeLessThanOrEqual(5);
      expect(signs[i].lengthM).toBeGreaterThanOrEqual(40);
    }
  });

  it('detects white gravel sectors on white-roads', () => {
    const spline = new CourseSpline(getStageById('white-roads'), 0.56);
    const signs = planSectorSigns(spline, true);
    expect(signs.length).toBeGreaterThanOrEqual(2);
    for (const s of signs) {
      expect(s.title).toBe('WHITE ROAD');
      expect(s.isGravel).toBe(true);
    }
  });

  it('returns no sector signs on pure asphalt courses', () => {
    const spline = new CourseSpline(getStageById('tdf-alpe-dhuez'), 0.56);
    expect(planSectorSigns(spline, false)).toEqual([]);
  });

  it('places one feed zone mid-stage on road races >= 2.2 km only', () => {
    expect(planFeedZone(12000, true, false)).toEqual({ distM: Math.round(12000 * 0.46), lengthM: 48 });
    expect(planFeedZone(12000, false, false)).toBeNull();
    expect(planFeedZone(12000, true, true)).toBeNull();
    expect(planFeedZone(1800, true, false)).toBeNull();
  });
});
