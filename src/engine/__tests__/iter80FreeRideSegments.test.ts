import { describe, expect, it } from 'vitest';
import {
  FreeRideSegmentTracker,
  resolveCourseSegments,
  SEGMENT_BONUS_CASH,
  SEGMENT_PR_BONUS_CASH,
  SEGMENT_SESSION_CASH_CAP,
} from '../freeRideSegments';

describe('Iteration 80 — FreeRideSegmentTracker', () => {
  it('resolves Town-Sign Sprint and KOM segments for Free Ride courses', () => {
    const coastal = resolveCourseSegments('nordic-coastal-classic', 10000);
    expect(coastal.length).toBe(2);
    expect(coastal[0].kind).toBe('sprint');
    expect(coastal[0].startM).toBe(2400);
    expect(coastal[0].endM).toBe(3800);

    const hills = resolveCourseSegments('ardennes-vejle-hills', 10000);
    expect(hills.some((s) => s.kind === 'kom')).toBe(true);
    expect(resolveCourseSegments('unknown-stage', 10000)).toEqual([]);
  });

  it('tracks live segment timing, avg power, PR detection, and bonus cash', () => {
    const tracker = new FreeRideSegmentTracker('nordic-coastal-classic', 10000);
    // Start before the first segment
    expect(tracker.step(2350, 200, 1)).toBeNull();
    // Enter segment (2400..3800)
    expect(tracker.step(2410, 350, 1)).toBeNull();
    const active = tracker.getHudSnapshot();
    expect(active?.state).toBe('active');
    expect(active?.name).toBe('Town-Sign Sprint');
    expect(active?.distLeftM).toBe(1390);

    // Mid segment
    expect(tracker.step(3000, 400, 10)).toBeNull();
    // Finish segment
    const done = tracker.step(3810, 450, 9);
    expect(done).not.toBeNull();
    expect(done?.isNewPr).toBe(true);
    expect(done?.timeSec).toBe(20);
    expect(done?.avgWatts).toBe(400);
    expect(done?.bonusCash).toBe(SEGMENT_BONUS_CASH + SEGMENT_PR_BONUS_CASH);
    expect(tracker.getUpdatedPrs()['coastal-town-sprint']).toBe(20);
  });

  it('awards only base bonus when not beating PR and enforces session cap', () => {
    const tracker = new FreeRideSegmentTracker('nordic-coastal-classic', 10000, {
      'coastal-town-sprint': 15,
    });
    tracker.step(2350, 200, 1);
    tracker.step(2410, 300, 1);
    const slower = tracker.step(3810, 300, 20);
    expect(slower?.isNewPr).toBe(false);
    expect(slower?.bonusCash).toBe(SEGMENT_BONUS_CASH);
    expect(tracker.getUpdatedPrs()['coastal-town-sprint']).toBe(15);

    // Repeat laps until session cap hits
    for (let lap = 0; lap < 6; lap++) {
      tracker.onWrap();
      tracker.step(2350, 200, 1);
      tracker.step(2410, 300, 1);
      tracker.step(3810, 300, 20);
    }
    expect(tracker.getSessionBonusCash()).toBe(SEGMENT_SESSION_CASH_CAP);
  });
});
