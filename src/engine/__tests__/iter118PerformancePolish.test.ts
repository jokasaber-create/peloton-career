import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  CINEMATIC_GRADE_SHADER,
  formatGpuRendererLabel,
  getPostProcessConfig,
} from '../../renderer/postProcess';
import { addHouses } from '../../renderer/houses';
import type { DetailContext } from '../../renderer/worldDetails';
import { CourseSpline } from '../CourseSpline';
import { STAGES } from '../../data/stages';
import type { Stretch } from '../landscape';

describe('Iteration 118 — lean post-process, GPU label, and distance-culled village shadows', () => {
  it('formats WebGL renderer strings cleanly to <= 32 chars', () => {
    expect(
      formatGpuRendererLabel(
        'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU (0x00002D18) Direct3D11 vs_5_0 ps_5_0, D3D11)'
      )
    ).toBe('NVIDIA GeForce RTX 5070 Laptop G');
    expect(
      formatGpuRendererLabel(
        'ANGLE (Intel, Intel(R) UHD Graphics (0x0000A78B) Direct3D11 vs_5_0 ps_5_0, D3D11)'
      )
    ).toBe('Intel(R) UHD Graphics');
    expect(formatGpuRendererLabel('Apple M3 Pro')).toBe('Apple M3 Pro');
    expect(formatGpuRendererLabel('Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2)')).toBe(
      'Mesa Intel(R) Iris(R) Xe Graphic'
    );
    expect(formatGpuRendererLabel('')).toBe('');
    expect(formatGpuRendererLabel('   ')).toBe('');
  });

  it('keeps PostProcessConfig and CINEMATIC_GRADE_SHADER intact after removing EffectComposer', () => {
    const sunny = getPostProcessConfig('sunny');
    const golden = getPostProcessConfig('golden');
    expect(Number.isFinite(sunny.bloomStrength)).toBe(true);
    expect(golden.bloomStrength).toBeGreaterThan(sunny.bloomStrength);
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('tDiffuse');
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('uVignette');
    expect(CINEMATIC_GRADE_SHADER.fragmentShader).toContain('gl_FragColor');
  });

  it('distance-culls shadow casting strictly on front-row houses and churches within 185m', () => {
    const stage = STAGES.find((s) => s.biome === 'hills') ?? STAGES[0];
    const spline = new CourseSpline(stage);
    const root = new THREE.Group();
    const ctx: DetailContext = {
      root,
      spline,
      biome: 'hills',
      track: { geos: new Set(), mats: new Set(), texs: new Set() },
      roadHalfWidth: 4.6,
      offsetY: () => 0,
      time: { value: 0 },
      reach: () => 120,
      cityFromM: Infinity,
    };
    const plan: Stretch[] = [
      { kind: 'village', fromM: 100, toM: 520, seed: 0.4 },
      { kind: 'open', fromM: 520, toM: 1400, seed: 0.7 },
      { kind: 'village', fromM: 1400, toM: 1800, seed: 0.2 },
    ];
    const updateHouses = addHouses(ctx, plan, []);
    expect(typeof updateHouses).toBe('function');

    const insts: THREE.InstancedMesh[] = [];
    root.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        insts.push(obj as THREE.InstancedMesh);
      }
    });
    expect(insts.length).toBeGreaterThan(0);

    // Initially all start with castShadow = false
    expect(insts.every((m) => m.castShadow === false)).toBe(true);

    // Near village 1 (mid around 300m)
    updateHouses(300);
    const nearCasting = insts.filter((m) => m.castShadow);
    expect(nearCasting.length).toBeGreaterThan(0);
    for (const m of nearCasting) {
      expect(Math.abs(m.userData.midM - 300)).toBeLessThan(185);
    }

    // Far away from both villages (950m)
    updateHouses(950);
    expect(insts.every((m) => m.castShadow === false)).toBe(true);
  });
});
