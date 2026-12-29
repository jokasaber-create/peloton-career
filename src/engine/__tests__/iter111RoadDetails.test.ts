import { dressOf } from '../../renderer/raceDress';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { addRaceBunting, planBendChevrons } from '../../renderer/roadSigns';
import { DetailContext, DisposeTrack } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';

function makeTrack(): DisposeTrack {
  return { geos: new Set(), mats: new Set(), texs: new Set() };
}

describe('Iteration 111 — Bend chevrons and GPU race bunting', () => {
  it('places chevron boards on the outside of sharp bends on curvy courses', () => {
    const alpe = new CourseSpline(getStageById('tdf-alpe-dhuez'), 0.56);
    const alpeSpots = planBendChevrons(alpe, Infinity, () => 180);
    expect(alpeSpots.length).toBeGreaterThan(0);
    for (const s of alpeSpots) {
      expect(s.side).toBe(s.turnSign);
      expect(s.distM).toBeGreaterThanOrEqual(45);
      expect(s.distM).toBeLessThan(alpe.totalLengthM - 320);
    }

    const flat = new CourseSpline(getStageById('sunflower-sprint'), 0.56);
    const flatSpots = planBendChevrons(flat, Infinity, () => 180);
    expect(flatSpots.length).toBeLessThan(alpeSpots.length);
  });

  it('respects cityFromM, reach, isWater, and isTaken exclusions', () => {
    const hills = new CourseSpline(getStageById('ardennes-vejle-hills'), 0.56);
    const base = planBendChevrons(hills, Infinity, () => 180);
    expect(base.length).toBeGreaterThan(0);

    expect(planBendChevrons(hills, 50, () => 180)).toEqual([]);
    expect(planBendChevrons(hills, Infinity, () => 4)).toEqual([]);
    expect(planBendChevrons(hills, Infinity, () => 180, () => true)).toEqual([]);
    expect(planBendChevrons(hills, Infinity, () => 180, undefined, () => true)).toEqual([]);
  });

  it('places decoration bunting flagpoles and animated pennants near finish and KOMs', () => {
    const stage = getStageById('tdf-alpe-dhuez');
    const spline = new CourseSpline(stage, 0.28);
    const root = new THREE.Group();
    const ctx: DetailContext = {
      root,
      spline,
      biome: stage.biome,
      track: makeTrack(),
      roadHalfWidth: 4.6,
      offsetY: () => 0,
      time: { value: 0 },
      reach: () => 180,
      dress: dressOf({ id: 'test' }),
      cityFromM: Infinity,
    };

    addRaceBunting(ctx, [spline.totalLengthM * 0.5]);

    expect(root.children.length).toBeGreaterThanOrEqual(2);
    const keys = root.children.map((c) => {
      expect(c).toBeInstanceOf(THREE.InstancedMesh);
      expect(c.userData.decoration).toBe(true);
      const mat = (c as THREE.InstancedMesh).material as THREE.Material;
      return typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey() : '';
    });
    expect(keys).toContain('race-bunting');
  });
});
