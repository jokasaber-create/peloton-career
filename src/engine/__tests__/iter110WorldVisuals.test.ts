import { dressOf } from '../../renderer/raceDress';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { computeSunGlow, sunDirectionForWeather } from '../../renderer/atmosphere';
import { addLakes, Lake } from '../../renderer/lakes';
import { createBoatMaterial } from '../../renderer/landscapeExtras';
import { addSkyBirds, DetailContext, DisposeTrack } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';

function makeTrack(): DisposeTrack {
  return { geos: new Set(), mats: new Set(), texs: new Set() };
}

describe('Iteration 110 — Atmospheric sky, shimmering lakes, bobbing boats, and gliding birds', () => {
  it('computes normalized sun directions with lower golden-hour elevation', () => {
    const sunny = sunDirectionForWeather('sunny');
    const golden = sunDirectionForWeather('golden');
    expect(sunny.length()).toBeCloseTo(1, 5);
    expect(golden.length()).toBeCloseTo(1, 5);
    expect(golden.y).toBeLessThan(sunny.y);
  });

  it('peaks sun glow at direct alignment and decays cleanly to zero away from sun', () => {
    const peakSunny = computeSunGlow(1, false);
    const peakGolden = computeSunGlow(1, true);
    const mid = computeSunGlow(0.75, false);
    const back = computeSunGlow(0, false);
    const opposite = computeSunGlow(-0.5, true);

    expect(peakSunny.disc).toBeCloseTo(1, 5);
    expect(peakGolden.halo).toBeGreaterThan(peakSunny.halo);
    expect(peakGolden.rim).toBeGreaterThan(peakSunny.rim);
    expect(mid.disc).toBeLessThan(peakSunny.disc);
    expect(mid.halo).toBeLessThan(peakSunny.halo);
    expect(back).toEqual({ disc: 0, halo: 0, rim: 0 });
    expect(opposite).toEqual({ disc: 0, halo: 0, rim: 0 });
  });

  it('builds animated rippling lake meshes using lake-water shader key', () => {
    const root = new THREE.Group();
    const track = makeTrack();
    const spline = new CourseSpline(getStageById('autumn-lakes'), 0.28);
    const time = { value: 1.5 };
    const lakes: Lake[] = [{ fromM: 200, toM: 500, side: 1, levelY: 120, farM: 90 }];

    addLakes(root, spline, lakes, track, time, '#25707d');

    expect(root.children).toHaveLength(1);
    const mesh = root.children[0] as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    expect(mat.customProgramCacheKey()).toBe('lake-water-v2');
    expect(mat.color.getHexString()).toBe('25707d');
  });

  it('creates GPU-animated sailing boat material with sailing-boat cache key', () => {
    const mat = createBoatMaterial({ value: 0 });
    expect(mat.customProgramCacheKey()).toBe('sailing-boat');
    expect(mat.side).toBe(THREE.DoubleSide);
  });

  it.each(['nordic-coastal-classic', 'tdf-alpe-dhuez', 'ardennes-vejle-hills'])('places soaring decoration birds over %s', (stageId) => {
    const stage = getStageById(stageId);
    const root = new THREE.Group();
    const track = makeTrack();
    const spline = new CourseSpline(stage, 0.28);
    const ctx: DetailContext = {
      root,
      spline,
      biome: stage.biome,
      track,
      roadHalfWidth: 4.6,
      offsetY: () => 0,
      time: { value: 0 },
      reach: () => 180,
      dress: dressOf({ id: 'test' }),
      cityFromM: Infinity,
    };

    addSkyBirds(ctx);

    expect(root.children.length).toBeGreaterThan(0);
    for (const child of root.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh);
      expect(child.userData.decoration).toBe(true);
      const mat = (child as THREE.InstancedMesh).material as THREE.MeshLambertMaterial;
      expect(mat.customProgramCacheKey()).toBe('sky-birds');
    }
  });
});
