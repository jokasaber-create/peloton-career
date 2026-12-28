import { describe, expect, it } from 'vitest';
import { EDITION_COUNT, getSeasonCalendar } from '../../data/seasonCalendar';
import { getDistanceScaleFactor, getStageById, LANDSCAPE_LABEL } from '../../data/stages';
import { houseOfRoute } from '../club';
import { getCourse, getRaceKind } from '../courseInsight';
import { CourseSpline } from '../CourseSpline';
import { getSegmentsForCourse, resolveCourseSegments } from '../freeRideSegments';
import { buildPassMonument } from '../../renderer/courseLandmarks';
import { LAND_LOOKS } from '../../renderer/landscapeLooks';

describe('Iteration 123 — High Pyrenees world, Col du Tourmalet & calendar rotation', () => {
  it('registers the pyrenees landscape label, look, and summit stage', () => {
    expect(LANDSCAPE_LABEL.pyrenees).toBe('Pyrenees');
    expect(LAND_LOOKS.pyrenees.key).toBe('pyrenees');
    const stage = getStageById('pyrenees-tourmalet');
    expect(stage.landscape).toBe('pyrenees');
    expect(stage.biome).toBe('alpine');
    expect(getRaceKind(stage, getCourse(stage, 0.56))).toBe('summit');
  });

  it('matches elevationGainM closely and stays smooth on short and long scales', () => {
    const stage = getStageById('pyrenees-tourmalet');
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

  it('builds valid passMonument geometry, resolves Free Ride segment, and links to house-pyrenees', () => {
    const monument = buildPassMonument(LAND_LOOKS.pyrenees.houses);
    expect(monument.getAttribute('position').count).toBeGreaterThan(100);
    monument.dispose();

    const spline = new CourseSpline(getStageById('pyrenees-tourmalet'), getDistanceScaleFactor('long'));
    expect(getSegmentsForCourse('pyrenees-tourmalet').map((s) => s.id)).toContain('pyrenees-tourmalet-kom');
    expect(resolveCourseSegments('pyrenees-tourmalet', spline.totalLengthM)[0].lengthM).toBeGreaterThan(100);
    expect(houseOfRoute('pyrenees-tourmalet')?.id).toBe('house-pyrenees');
  });

  it('rotates both flanders-bergs and pyrenees-tourmalet into calendar editions with 5 unique courses each', () => {
    const used = new Set<string>();
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      for (let v = 0; v < EDITION_COUNT; v++) {
        const events = getSeasonCalendar(tier, v);
        expect(new Set(events.map((e) => e.baseStageId)).size).toBe(5);
        for (const e of events) used.add(e.baseStageId);
      }
    }
    expect(used.has('flanders-bergs')).toBe(true);
    expect(used.has('pyrenees-tourmalet')).toBe(true);
  });
});
