import { describe, expect, it } from 'vitest';
import { getDistanceScaleFactor, getStageById } from '../../data/stages';
import { planAmbience } from '../../renderer/ambience';
import { buildObservatory, buildViaduct } from '../../renderer/courseLandmarks';
import { LAND_LOOKS, landLookOf } from '../../renderer/landscapeLooks';
import { plantLandscape } from '../../renderer/landscapePlanting';
import { takenBy } from '../../renderer/landmarks';
import { Species } from '../../renderer/treeShapes';
import type { DetailContext } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';
import { placesOf, planLandscape, withPlaces } from '../landscape';

describe('Iteration 112 — Provence world, lavender crop, viaduct, and Ventoux', () => {
  it('configures provence landscape and applies lavender crop only on provence-lavender', () => {
    const lavStage = getStageById('provence-lavender');
    const ventouxStage = getStageById('ventoux-giant');

    const lavLook = landLookOf(lavStage)!;
    const ventouxLook = landLookOf(ventouxStage)!;

    expect(lavLook.crop).toBe('lavender');
    expect(lavLook.houses).toBe(LAND_LOOKS.provence.houses);
    expect(ventouxLook).toBe(LAND_LOOKS.provence);
    expect(ventouxLook.crop).toBeUndefined();

    const spline = new CourseSpline(lavStage, 0.28);
    const plan = planLandscape(lavStage.biome, spline.totalLengthM, 19, 'provence');
    const grown = new Set<Species>();
    plantLandscape({ spline, biome: lavStage.biome } as DetailContext, LAND_LOOKS.provence.planting, plan, (sp, _d, lat) => {
      expect(Math.abs(lat)).toBeGreaterThan(6);
      grown.add(sp);
    });
    expect(grown.size).toBeGreaterThanOrEqual(3);
  });

  it('builds valid viaduct and observatory geometries and reserves landmark ground', () => {
    for (const geo of [buildViaduct(), buildObservatory()]) {
      geo.computeBoundingBox();
      expect(geo.getAttribute('position').count).toBeGreaterThan(30);
      expect(Number.isFinite(geo.boundingBox!.max.y)).toBe(true);
      expect(Number.isFinite(geo.boundingBox!.min.y)).toBe(true);
      expect(geo.boundingBox!.max.y).toBeGreaterThan(20);
    }
    const obsTaken = takenBy([{ kind: 'observatory', atM: 2000 }])!;
    expect(obsTaken(2015, -26)).toBe(true);
    expect(obsTaken(2015, 26)).toBe(false);
  });

  it('keeps both Provence courses smooth, landmark-aligned, and rich with cicadas ambience', () => {
    for (const id of ['provence-lavender', 'ventoux-giant']) {
      const stage = getStageById(id);
      for (const l of stage.lines) {
        if (l.type === 'flamme') continue;
        expect(stage.waypoints.find((w) => w.distKm === l.distKm)?.landmark, `${id} ${l.label}`).toContain(l.label);
      }
      for (const scale of ['short', 'long'] as const) {
        const spline = new CourseSpline(stage, getDistanceScaleFactor(scale));
        for (let d = 0; d <= spline.totalLengthM; d += 5) {
          expect(Math.abs(spline.sampleAtDistance(d).curvature), `${id} ${scale} ${d}`).toBeLessThan(0.0075);
        }
      }
      const spline = new CourseSpline(stage, 0.28);
      const places = placesOf(stage.scenery, 0.28, spline.totalLengthM);
      const plan = withPlaces(planLandscape(stage.biome, spline.totalLengthM, 5, stage.landscape), places.stretches);
      expect(planAmbience(stage, spline, plan, places).sounds).toContain('cicadas');
    }
  });
});
