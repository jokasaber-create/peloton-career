import { describe, expect, it } from 'vitest';
import { formatFinishMargin, formatGap, wholeGapSec } from '../../utils/format';
import {
  FREE_RIDE_SEGMENTS,
  FreeRideSegmentTracker,
  resolveCourseSegments,
  SEGMENT_BONUS_CASH,
  SEGMENT_PR_BONUS_CASH,
} from '../freeRideSegments';

describe('Iteration 102 — Finish margin, and Free Ride PRs', () => {
  it('gives the same finish margin as the results table', () => {
    expect(formatFinishMargin(1, 600, 600.02)).toBe('Photo finish');
    expect(formatFinishMargin(1, 600, 600.3)).toBe('Won by 0.3 s');
    expect(formatFinishMargin(1, 600, 614.8)).toBe('Won by 15 seconds');
    expect(formatFinishMargin(3, 600.2, 600)).toBe('Same time as the winner');
    expect(formatFinishMargin(15, 719.7, 600)).toBe('+2:00');
    expect(formatFinishMargin(1, 600, undefined)).toBeNull();
    for (const [me, winner] of [[603.67, 600.4], [612.4, 599.6], [674.2, 600.1]]) {
      expect(formatFinishMargin(4, me, winner)).toBe(formatGap(wholeGapSec(me, winner)));
    }
  });

  it('exposes at least the 8 core Free Ride segments across 4 courses', () => {
    expect(FREE_RIDE_SEGMENTS.length).toBeGreaterThanOrEqual(8);
    for (const id of ['nordic-coastal-classic', 'ardennes-vejle-hills', 'tdf-alpe-dhuez', 'tdf-boulevard-sprint']) {
      const segs = resolveCourseSegments(id, 10000);
      expect(segs).toHaveLength(2);
      for (const s of segs) {
        expect(s.startM).toBeGreaterThan(0);
        expect(s.endM).toBeGreaterThan(s.startM);
        expect(s.endM).toBeLessThan(10000);
      }
    }
  });

  it('records session completions and computes distance-proportional ghost PR delta', () => {
    const tracker = new FreeRideSegmentTracker('nordic-coastal-classic', 10000, {
      'coastal-town-sprint': 100,
    });
    tracker.step(2350, 200, 1);
    // 50 / 1400 ~= 3.6% (< 8%) -> null
    tracker.step(2450, 350, 2);
    expect(tracker.getHudSnapshot()?.deltaSec).toBeNull();

    // 700 / 1400 = 50%, expected 50s, elapsed 44s -> -6.0s ahead
    tracker.step(3100, 420, 42);
    expect(tracker.getHudSnapshot()?.deltaSec).toBe(-6);

    // 1050 / 1400 = 75%, expected 75s, elapsed 79s -> +4.0s behind
    tracker.step(3450, 310, 35);
    expect(tracker.getHudSnapshot()?.deltaSec).toBe(4);

    const done = tracker.step(3810, 400, 16);
    expect(done?.isNewPr).toBe(true);
    expect(done?.bonusCash).toBe(SEGMENT_BONUS_CASH + SEGMENT_PR_BONUS_CASH);

    const all = tracker.getSessionCompletions();
    expect(all).toHaveLength(1);
    expect(all[0].segmentId).toBe('coastal-town-sprint');
    expect(all[0].timeSec).toBe(95);
    expect(all[0].prSec).toBe(100);
  });
});
