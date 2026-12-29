import { dressOf } from '../../renderer/raceDress';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { addHorizon, createTerrainMaterial, DetailContext, SURFGRAD_BUMP_GLSL } from '../../renderer/worldDetails';
import { computeSunGlow, getSunOffset, sunDirectionForWeather } from '../../renderer/atmosphere';
import { CourseSpline } from '../CourseSpline';
import { STAGES } from '../../data/stages';
import type { StageBiome } from '../../types/game';

function dummyTex() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

function makeDetailContext(biome: StageBiome): DetailContext {
  const stage = STAGES.find((s) => s.biome === biome) ?? STAGES[0];
  const spline = new CourseSpline(stage);
  return {
    root: new THREE.Group(),
    spline,
    biome,
    track: { geos: new Set(), mats: new Set(), texs: new Set() },
    roadHalfWidth: 4.6,
    offsetY: () => 0,
    time: { value: 0 },
    reach: () => 120,
    dress: dressOf({ id: 'test' }),
    cityFromM: Infinity,
    sunDir: getSunOffset('sunny').normalize(),
  };
}

describe('Iteration 116 — smooth horizons, cloud-shadow terrain & foliage support', () => {
  it('exports valid SURFGRAD_BUMP_GLSL helper', () => {
    expect(SURFGRAD_BUMP_GLSL).toContain('vec3 wdSurfgradBump(');
    expect(SURFGRAD_BUMP_GLSL).toContain('dFdx(viewPos)');
    expect(SURFGRAD_BUMP_GLSL).toContain('dFdy(h)');
    expect(SURFGRAD_BUMP_GLSL).toContain('normalize(');
  });

  it('upgrades createTerrainMaterial to terrain-v2 and accepts optional time uniform', () => {
    const tex = dummyTex();
    const sharedTime = { value: 4.2 };
    const mat = createTerrainMaterial(
      'alpine',
      { map: tex, normalMap: tex, roughnessMap: tex },
      { map: tex },
      1200,
      Infinity,
      undefined,
      sharedTime
    );
    expect(mat.customProgramCacheKey()).toContain('terrain-v2-alpine');
    expect(typeof mat.onBeforeCompile).toBe('function');

    const fallbackMat = createTerrainMaterial(
      'hills',
      { map: tex, normalMap: tex, roughnessMap: tex },
      { map: tex },
      1400,
      Infinity
    );
    expect(fallbackMat.customProgramCacheKey()).toContain('terrain-v2-hills');
  });

  it('renders crisp facets on craggy mountains and smooth rolling hills on the horizon', () => {
    for (const biome of ['alpine', 'hills'] as StageBiome[]) {
      const ctx = makeDetailContext(biome);
      const follow = addHorizon(ctx);
      expect(typeof follow).toBe('function');
      let meshCount = 0;
      ctx.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          meshCount++;
          const mat = (obj as THREE.Mesh).material as THREE.MeshLambertMaterial;
          expect(mat.flatShading).toBe(biome === 'alpine');
        }
      });
      expect(meshCount).toBeGreaterThanOrEqual(2);
      follow(250);
    }
  });

  it('preserves normalized sun directions and bounded Mie sun glow', () => {
    const sunnyDir = sunDirectionForWeather('sunny');
    const goldenDir = sunDirectionForWeather('golden');
    expect(sunnyDir.length()).toBeCloseTo(1, 5);
    expect(goldenDir.length()).toBeCloseTo(1, 5);
    expect(goldenDir.y).toBeLessThan(sunnyDir.y);

    const gDirect = computeSunGlow(1.0, true);
    expect(gDirect.disc).toBeCloseTo(1, 5);
    expect(gDirect.halo).toBeGreaterThan(0);
    expect(gDirect.rim).toBeGreaterThan(0);
    const gAway = computeSunGlow(-0.5, false);
    expect(gAway.disc).toBe(0);
    expect(gAway.halo).toBe(0);
    expect(gAway.rim).toBe(0);
  });
});
