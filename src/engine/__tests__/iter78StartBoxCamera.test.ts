import { describe, expect, it } from 'vitest';
import { computeStartBoxCameraPose, START_BOX_ROLLOUT_MS } from '../startBox';

describe('Iteration 78: Cinematic 3D Start Box camera sweep & neutral rollout', () => {
  it('uses a gentle positive neutral rollout speed', () => {
    expect(START_BOX_ROLLOUT_MS).toBeGreaterThan(0);
    expect(START_BOX_ROLLOUT_MS).toBeLessThanOrEqual(4);
  });

  it('sweeps smoothly from front-side TV shot into exact chase camera at progress = 1', () => {
    const start = computeStartBoxCameraPose(0);
    const mid = computeStartBoxCameraPose(0.6);
    const blend = computeStartBoxCameraPose(0.8);
    const end = computeStartBoxCameraPose(1);

    expect(start.forwardM).toBeGreaterThan(10);
    expect(start.blendToChase).toBe(0);
    expect(mid.forwardM).toBeCloseTo(2.0, 4);
    expect(mid.rightM).toBeCloseTo(4.6, 4);
    expect(blend.blendToChase).toBeGreaterThan(0);
    expect(blend.blendToChase).toBeLessThan(1);

    // Exact convergence with chase camera
    expect(end.forwardM).toBeCloseTo(-7.4, 4);
    expect(end.rightM).toBeCloseTo(0.25, 4);
    expect(end.upM).toBeCloseTo(3.5, 4);
    expect(end.lookForwardM).toBeCloseTo(16, 4);
    expect(end.lookUpM).toBeCloseTo(-0.25, 4);
    expect(end.blendToChase).toBe(1);

    // Clamping outside [0, 1]
    expect(computeStartBoxCameraPose(-0.5)).toEqual(start);
    expect(computeStartBoxCameraPose(1.5)).toEqual(end);
  });
});
