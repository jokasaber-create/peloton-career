import { describe, expect, it } from 'vitest';
import { STAGES, getStageById } from '../../data/stages';
import { isOnLake, namedLakes, sinkLakes } from '../../renderer/lakes';
import { takenBy } from '../../renderer/landmarks';
import { CourseSpline } from '../CourseSpline';
import { placesOf, planLandscape, stretchAt, withPlaces } from '../landscape';

const named = STAGES.filter((s) => s.scenery);
const planOf = (id: string, scale: number) => {
  const stage = getStageById(id);
  const totalM = stage.baseDistanceKm * 1000 * scale;
  const places = placesOf(stage.scenery, scale, totalM);
  return { totalM, places, plan: withPlaces(planLandscape(stage.biome, totalM, 5, stage.landscape), places.stretches) };
};

describe('scenery at named places', () => {
  it.each(named.flatMap((s) => [0.28, 0.56].map((k) => [s.id, k] as const)))('%s at scale %s has its places where the map says, without gaps', (id, scale) => {
    const { plan, totalM } = planOf(id, scale);
    expect(plan[0].fromM).toBe(0);
    expect(plan[plan.length - 1].toM).toBe(totalM);
    for (let i = 1; i < plan.length; i++) expect(plan[i].fromM).toBeCloseTo(plan[i - 1].toM);
    for (const p of getStageById(id).scenery!) {
      expect(p.fromKm).toBeLessThanOrEqual(getStageById(id).baseDistanceKm);
      if (!('toKm' in p)) continue;
      expect(p.toKm).toBeGreaterThan(p.fromKm);
      const kind = p.kind === 'lake' ? 'open' : p.kind === 'town' ? 'village' : p.kind;
      for (const t of [0.02, 0.5, 0.98]) expect(stretchAt(plan, (p.fromKm + (p.toKm - p.fromKm) * t) * 1000 * scale).kind).toBe(kind);
    }
  });

  it('leaves a course without named places as it was', () => {
    const plan = planLandscape('hills', 6000, 5);
    const none = placesOf(undefined, 0.28, 6000);
    expect(withPlaces(plan, none.stretches)).toBe(plan);
    expect(takenBy(none.landmarks)).toBeUndefined();
  });

  it('puts the lake front beside the finish, and open water on both sides of the fjord road', () => {
    for (const scale of [0.28, 0.56]) {
      const shore = new CourseSpline(getStageById('autumn-lakes'), scale);
      const L = shore.totalLengthM;
      const [lake] = namedLakes(shore, planOf('autumn-lakes', scale).places.lakes, () => 180);
      expect(isOnLake([lake], L - 20, lake.side * 60)).toBe(true);
      expect(lake.levelY).toBeLessThan(shore.sampleAtDistance(L).position.y);

      const fjord = new CourseSpline(getStageById('fjord-road'), scale);
      const [sea] = namedLakes(fjord, planOf('fjord-road', scale).places.lakes, () => 180, -1.6);
      const mid = 16300 * scale;
      const roadY = fjord.sampleAtDistance(mid).position.y;
      expect(roadY + sinkLakes([sea], 6, -90, mid, roadY)).toBeLessThan(-1.6);
      expect(sinkLakes([sea], -0.2, 13, mid, roadY)).toBe(-0.2);
    }
  });

  it('keeps trees off a landmark and out of the view to it, on its own side only', () => {
    const taken = takenBy([{ kind: 'chapel', atM: 1000 }])!;
    expect(taken(1010, 17)).toBe(true);
    expect(taken(975, 9)).toBe(true);
    expect(taken(1010, -17)).toBe(false);
    expect(taken(1100, 17)).toBe(false);
  });
});
