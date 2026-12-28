import { describe, expect, it } from 'vitest';
import { LAND } from '../../data/routeMapLand';
import { getDistanceScaleFactor, getStageById, STAGES } from '../../data/stages';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { buildCastle } from '../../renderer/courseLandmarks';
import { LAND_LOOKS } from '../../renderer/landscapeLooks';
import { plantLandscape } from '../../renderer/landscapePlanting';
import { takenBy } from '../../renderer/landmarks';
import { Species } from '../../renderer/treeShapes';
import type { DetailContext } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';
import { FREE_RIDE_SEGMENTS } from '../freeRideSegments';
import { planLandscape } from '../landscape';

describe('Iteration 113 — Dolomites & Scottish Highlands worlds', () => {
  it('configures dolomites and highlands with lakes and plants diverse species', () => {
    for (const [land, stageId] of [
      ['dolomites', 'dolomites-pass'],
      ['highlands', 'highland-lochs'],
    ] as const) {
      expect(LAND_LOOKS[land].hasLakes).toBe(true);
      const stage = getStageById(stageId);
      const spline = new CourseSpline(stage, 0.28);
      const plan = planLandscape(stage.biome, spline.totalLengthM, 41, land);
      const grown = new Set<Species>();
      plantLandscape({ spline, biome: stage.biome } as DetailContext, LAND_LOOKS[land].planting, plan, (sp, _d, lat) => {
        expect(Math.abs(lat)).toBeGreaterThan(6);
        grown.add(sp);
      });
      expect(grown.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('builds valid Highland castle geometry and protects rockGallery mountain shoulder only', () => {
    const castle = buildCastle();
    castle.computeBoundingBox();
    expect(castle.getAttribute('position').count).toBeGreaterThan(40);
    expect(castle.boundingBox!.max.y).toBeGreaterThan(20);

    const galleryTaken = takenBy([{ kind: 'rockGallery', atM: 1000 }])!;
    expect(galleryTaken(1000, -8)).toBe(true);
    expect(galleryTaken(1000, 8)).toBe(false);
    expect(galleryTaken(1200, -8)).toBe(false);
  });

  it('keeps both new courses smooth, landmark-aligned, and updates UK map host + totals', () => {
    for (const id of ['dolomites-pass', 'highland-lochs']) {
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
    }
    expect(LAND.find((c) => c.country === 'United Kingdom')?.isHost).toBe(true);
    expect(STAGES).toHaveLength(24);
    expect(TRAINING_ROUTES).toHaveLength(24);
    expect(FREE_RIDE_SEGMENTS).toHaveLength(18);
  });
});
