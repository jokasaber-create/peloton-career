import { describe, expect, it } from 'vitest';
import { climbCameraLookOffset } from '../../renderer/riderPose';
import { FreeRideSegmentTracker } from '../freeRideSegments';

describe('Iteration 109 — Climb camera look & segment start lifecycle', () => {
  it('computes deadzone, monotonic climb lift, and descent drop with caps', () => {
    expect(climbCameraLookOffset(0)).toBe(0);
    expect(climbCameraLookOffset(3)).toBe(0);
    expect(climbCameraLookOffset(-3)).toBe(0);

    const g6 = climbCameraLookOffset(6);
    const g9 = climbCameraLookOffset(9);
    const g12 = climbCameraLookOffset(12);
    const g18 = climbCameraLookOffset(18);
    expect(g6).toBeGreaterThan(0);
    expect(g9).toBeGreaterThan(g6);
    expect(g12).toBeCloseTo(1.05, 5);
    expect(g18).toBe(1.05);

    const d6 = climbCameraLookOffset(-6);
    const d9 = climbCameraLookOffset(-9);
    const d15 = climbCameraLookOffset(-15);
    expect(d6).toBeLessThan(0);
    expect(d9).toBeCloseTo(-0.45, 5);
    expect(d15).toBe(-0.45);
  });

  it('tracks active segment id through enter, active, finish, and wrap', () => {
    const tracker = new FreeRideSegmentTracker('nordic-coastal-classic', 10000);
    expect(tracker.getActiveSegmentId()).toBeNull();

    // First segment starts at 2400 m, ends at 3800 m
    tracker.step(2000, 220, 1);
    expect(tracker.getActiveSegmentId()).toBeNull();

    tracker.step(2450, 320, 1);
    expect(tracker.getActiveSegmentId()).toBe('coastal-town-sprint');

    tracker.step(3000, 340, 1);
    expect(tracker.getActiveSegmentId()).toBe('coastal-town-sprint');

    const done = tracker.step(3850, 350, 1);
    expect(done?.segmentId).toBe('coastal-town-sprint');
    expect(tracker.getActiveSegmentId()).toBeNull();

    // Re-enter and wrap resets active segment id
    tracker.step(6100, 220, 1);
    tracker.step(6250, 330, 1);
    expect(tracker.getActiveSegmentId()).toBe('coastal-dunes-flyer');
    tracker.onWrap();
    expect(tracker.getActiveSegmentId()).toBeNull();
  });
});
