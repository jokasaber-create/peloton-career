import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createWallMaterial } from '../../renderer/houses';
import { createVehicleMaterial } from '../../renderer/raceVehicles';

describe('Iteration 117 — reflective village windows & clearcoat LED race vehicles', () => {
  it('upgrades house wall materials to v2 with reflective glass and masonry bump hooks', () => {
    const stone = createWallMaterial(false);
    const boards = createWallMaterial(true);

    expect(stone.customProgramCacheKey()).toBe('house-v2');
    expect(boards.customProgramCacheKey()).toBe('house-boards-v2');
    expect(stone.vertexColors).toBe(true);
    expect(boards.vertexColors).toBe(true);
    expect(typeof stone.onBeforeCompile).toBe('function');
    expect(typeof boards.onBeforeCompile).toBe('function');
  });

  it('creates a clearcoat MeshPhysicalMaterial for race vehicles with LED shader hook', () => {
    const mat = createVehicleMaterial();
    expect(mat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(mat.clearcoat).toBeGreaterThanOrEqual(0.8);
    expect(mat.clearcoatRoughness).toBeLessThanOrEqual(0.12);
    expect(mat.vertexColors).toBe(true);
    expect(mat.customProgramCacheKey()).toBe('race-vehicle-pbr-v1');
    expect(typeof mat.onBeforeCompile).toBe('function');
  });
});
