import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { StageBiome, StageLandscape } from '../../types/game';
import { isOnLake, planLakes, sinkLakes } from '../../renderer/lakes';
import { LAND_LOOKS, landLookOf } from '../../renderer/landscapeLooks';
import { pickFrom, plantLandscape } from '../../renderer/landscapePlanting';
import { buildTree, Species } from '../../renderer/treeShapes';
import type { DetailContext } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';
import { cropOf, planLandscape } from '../landscape';

const USED: Array<[StageLandscape, StageBiome, string]> = [
  ['tuscany', 'hills', 'ardennes-vejle-hills'],
  ['tuscany', 'boulevard', 'pave-classic'],
  ['riviera', 'coastal', 'nordic-coastal-classic'],
  ['riviera', 'hills', 'mur-classic'],
  ['fjord', 'coastal', 'nordic-coastal-classic'],
  ['sierra', 'alpine', 'tdf-alpe-dhuez'],
  ['autumn', 'hills', 'ardennes-vejle-hills'],
  ['basque', 'hills', 'green-walls'],
];

describe('landscapes of their own', () => {
  it.each(USED)('%s covers a %s course and plants it', (land, biome, stageId) => {
    const spline = new CourseSpline(getStageById(stageId), 0.28);
    const plan = planLandscape(biome, spline.totalLengthM, 77, land);
    expect(plan[0].fromM).toBe(0);
    expect(plan[plan.length - 1].toM).toBe(spline.totalLengthM);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i].fromM).toBeCloseTo(plan[i - 1].toM);
      expect(plan[i].kind).not.toBe(plan[i - 1].kind);
    }
    const grown = new Map<Species, number>();
    plantLandscape({ spline, biome } as DetailContext, LAND_LOOKS[land].planting, plan, (sp, d, lat) => {
      expect(Number.isFinite(d) && Number.isFinite(lat)).toBe(true);
      // The road and its shoulder stay clear
      expect(Math.abs(lat)).toBeGreaterThan(6);
      grown.set(sp, (grown.get(sp) ?? 0) + 1);
    });
    expect(grown.size).toBeGreaterThanOrEqual(3);
  });

  it('leaves the usual country alone', () => {
    expect(planLandscape('hills', 6000, 5, undefined)).toEqual(planLandscape('hills', 6000, 5));
    expect(planLandscape('hills', 6000, 5, 'tuscany')).not.toEqual(planLandscape('hills', 6000, 5));
  });

  it('grows sunflowers along the course that is named after them, and nowhere else', () => {
    const stage = getStageById('sunflower-sprint');
    const look = landLookOf(stage)!;
    expect(look.crop).toBe('sunflower');
    expect(look.houses).toBe(LAND_LOOKS.tuscany.houses);
    const L = new CourseSpline(stage, 0.28).totalLengthM;
    const fields = planLandscape(stage.biome, L, 5, stage.landscape, cropOf(stage.id)).filter((s) => s.kind === 'hedges');
    expect(fields.length).toBeGreaterThanOrEqual(5);
    expect(landLookOf(getStageById('white-roads'))).toBe(LAND_LOOKS.tuscany);
    expect(landLookOf(getStageById('two-passes'))).toBeUndefined();
  });

  it('picks from a mix by weight', () => {
    expect(pickFrom([['olive', 1], ['cypress', 3]], 0.2)).toBe('olive');
    expect(pickFrom([['olive', 1], ['cypress', 3]], 0.3)).toBe('cypress');
    expect(pickFrom([['olive', 1], ['cypress', 3]], 1)).toBe('cypress');
  });

  it.each(['cypress', 'olive', 'umbrella', 'palm', 'vine', 'oleander', 'scrub', 'agave', 'goldBeech', 'goldBirch'] as Species[])('draws a %s that stands on the ground and has a lighter version', (sp) => {
    const count = (share: number) => {
      const t = buildTree(sp, share);
      return [t.leaves, t.wood].reduce((n, g) => {
        if (!g) return n;
        g.computeBoundingBox();
        expect(g.boundingBox!.min.y).toBeGreaterThan(-1);
        return n + g.getAttribute('position').count;
      }, 0);
    };
    expect(count(0.34)).toBeLessThan(count(1));
  });
});

describe('lakes', () => {
  const spline = new CourseSpline(getStageById('ardennes-vejle-hills'), 0.28);
  const plan = planLandscape('hills', spline.totalLengthM, 'ardennes-vejle-hills'.split('').reduce((a, c) => a + c.charCodeAt(0), 0), 'autumn');
  const lakes = planLakes(spline, plan, () => 180);

  it('lie below the road, and never under it', () => {
    expect(lakes.length).toBeGreaterThan(0);
    for (const l of lakes) {
      const mid = (l.fromM + l.toM) / 2;
      for (let d = l.fromM; d <= l.toM; d += 10) {
        const roadY = spline.sampleAtDistance(d).position.y;
        expect(l.levelY).toBeLessThan(roadY - 2);
        // Road and verge keep their height
        for (const lat of [-13, 0, 13]) expect(sinkLakes(lakes, -0.2, lat, d, roadY)).toBe(-0.2);
      }
      const roadY = spline.sampleAtDistance(mid).position.y;
      expect(roadY + sinkLakes(lakes, 8, l.side * 70, mid, roadY)).toBeLessThan(l.levelY);
      expect(isOnLake(lakes, mid, l.side * 70)).toBe(true);
      expect(isOnLake(lakes, mid, -l.side * 70)).toBe(false);
    }
  });

  it('need room beside the road', () => {
    expect(planLakes(spline, plan, () => 60)).toEqual([]);
  });
});
