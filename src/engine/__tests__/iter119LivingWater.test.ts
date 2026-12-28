import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addLakes, createSeaMaterial } from '../../renderer/lakes';
import { CourseSpline } from '../CourseSpline';
import { getStageById } from '../../data/stages';

describe('Iteration 119 — living sea/lake water shaders', () => {
  it('creates a coastal-sea-v2 material with ripple normal hook', () => {
    const sea = createSeaMaterial({ value: 2.5 }, '#0a6d9c', '#22a3d4');
    expect(sea).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(sea.customProgramCacheKey()).toBe('coastal-sea-v2');
    expect(sea.roughness).toBeLessThan(0.2);
    expect(typeof sea.onBeforeCompile).toBe('function');
  });

  it('attaches lake-water-v2 material with Fresnel & ripple normal hook for non-sea lakes', () => {
    const root = new THREE.Group();
    const spline = new CourseSpline(getStageById('dolomites-pass'), 0.56);
    const track = { geos: new Set<THREE.BufferGeometry>(), mats: new Set<THREE.Material>(), texs: new Set<THREE.Texture>() };
    addLakes(root, spline, [{ fromM: 200, toM: 520, side: 1, levelY: 10, farM: 90 }], track, { value: 1.0 }, '#3c808d');
    expect(track.mats.size).toBe(1);
    const mat = [...track.mats][0] as THREE.MeshStandardMaterial;
    expect(mat.customProgramCacheKey()).toBe('lake-water-v2');
    expect(typeof mat.onBeforeCompile).toBe('function');
    expect(root.children.length).toBe(1);
  });
});
