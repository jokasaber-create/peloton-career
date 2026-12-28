import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { computeCameraBankRad, computeRoadVibrationM } from '../../renderer/riderPose';
import { createVehicleMaterial } from '../../renderer/raceVehicles';

describe('Iteration 120 — broadcast corner camera roll, road vibration & pulsing vehicle beacon', () => {
  it('computes bounded camera bank angle matching turn sign and mode scale', () => {
    expect(computeCameraBankRad(16, 0.005, 'heli')).toBe(0);
    expect(computeCameraBankRad(0, 0.01, 'fpv')).toBe(0);

    const leftFpv = computeCameraBankRad(12, 0.004, 'fpv');
    const rightFpv = computeCameraBankRad(12, -0.004, 'fpv');
    expect(leftFpv).toBeGreaterThan(0);
    expect(rightFpv).toBeCloseTo(-leftFpv, 6);

    const chase = Math.abs(computeCameraBankRad(12, 0.004, 'chase'));
    const moto = Math.abs(computeCameraBankRad(12, 0.004, 'moto'));
    expect(leftFpv).toBeGreaterThan(chase);
    expect(chase).toBeGreaterThan(moto);

    // Hard clamp at +-0.055 rad
    expect(computeCameraBankRad(30, 0.05, 'fpv')).toBe(0.055);
    expect(computeCameraBankRad(30, -0.05, 'fpv')).toBe(-0.055);
  });

  it('produces crisp vibration on cobbles, softer buzz on gravel, and subtle fast-descent hum', () => {
    expect(computeRoadVibrationM(3, 'cobbles', false, 1.2)).toBe(0);
    expect(computeRoadVibrationM(10, 'asphalt', false, 1.2)).toBe(0);

    let maxCobble = 0;
    let maxGravel = 0;
    let maxFastAsphalt = 0;
    for (let i = 0; i < 60; i++) {
      const t = i * 0.017;
      maxCobble = Math.max(maxCobble, Math.abs(computeRoadVibrationM(12, 'cobbles', false, t)));
      maxGravel = Math.max(maxGravel, Math.abs(computeRoadVibrationM(12, 'cobbles', true, t)));
      maxFastAsphalt = Math.max(maxFastAsphalt, Math.abs(computeRoadVibrationM(24, 'asphalt', false, t)));
    }
    expect(maxCobble).toBeGreaterThan(maxGravel);
    expect(maxGravel).toBeGreaterThan(maxFastAsphalt);
    expect(maxFastAsphalt).toBeGreaterThan(0);
    expect(maxFastAsphalt).toBeLessThanOrEqual(0.012);
  });

  it('accepts a shared time uniform on createVehicleMaterial for pulsing beacons', () => {
    const mat = createVehicleMaterial({ value: 1.5 });
    expect(mat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(mat.clearcoat).toBeGreaterThanOrEqual(0.8);
    expect(mat.customProgramCacheKey()).toBe('race-vehicle-pbr-v1');
  });
});
