import { describe, expect, it } from 'vitest';
import { getDistanceScaleFactor, getStageById, LANDSCAPE_LABEL } from '../../data/stages';
import { houseOfRoute } from '../club';
import { CourseSpline } from '../CourseSpline';
import { getSegmentsForCourse, resolveCourseSegments } from '../freeRideSegments';
import { planSectorSigns } from '../routeMarkers';
import { buildFlandersChapel } from '../../renderer/courseLandmarks';
import { LAND_LOOKS } from '../../renderer/landscapeLooks';

describe('Iteration 122 — Flanders cobble bergs world & Kapelmuur chapel', () => {
  it('registers the flanders landscape label, look, and flanders-bergs stage', () => {
    expect(LANDSCAPE_LABEL.flanders).toBe('Flanders');
    expect(LAND_LOOKS.flanders.key).toBe('flanders');
    const stage = getStageById('flanders-bergs');
    expect(stage.landscape).toBe('flanders');
    expect(stage.biome).toBe('hills');
    expect(stage.baseDistanceKm).toBe(23.0);
  });

  it('matches elevationGainM closely and stays smooth on short and long scales', () => {
    const stage = getStageById('flanders-bergs');
    const full = new CourseSpline(stage, 1);
    const prof = full.sampleElevationProfile(600);
    let climbed = 0;
    for (let i = 1; i < prof.length; i++) climbed += Math.max(0, prof[i].elevM - prof[i - 1].elevM);
    expect(Math.abs(climbed - stage.elevationGainM)).toBeLessThan(1.5);

    for (const scale of ['short', 'long'] as const) {
      const spline = new CourseSpline(stage, getDistanceScaleFactor(scale));
      for (let d = 0; d <= spline.totalLengthM; d += 5) {
        expect(Math.abs(spline.sampleAtDistance(d).curvature), `${scale} ${d}`).toBeLessThan(0.0075);
      }
    }
  });

  it('detects at least 2 cobbled berg sectors, valid chapel geometry, segment, and club house', () => {
    const stage = getStageById('flanders-bergs');
    const spline = new CourseSpline(stage, getDistanceScaleFactor('long'));
    const signs = planSectorSigns(spline, false);
    expect(signs.length).toBeGreaterThanOrEqual(2);
    expect(signs.every((s) => !s.isGravel && s.title === 'PAVÉ SECTOR')).toBe(true);

    const chapel = buildFlandersChapel(LAND_LOOKS.flanders.houses);
    expect(chapel.getAttribute('position').count).toBeGreaterThan(100);
    chapel.dispose();

    const segs = getSegmentsForCourse('flanders-bergs');
    expect(segs.map((s) => s.id)).toContain('flanders-kapelmuur-kom');
    expect(resolveCourseSegments('flanders-bergs', spline.totalLengthM)[0].lengthM).toBeGreaterThan(100);
    expect(houseOfRoute('flanders-bergs')).toBeDefined();
  });
});
