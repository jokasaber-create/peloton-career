import { describe, expect, it } from 'vitest';
import { STAGES } from '../../data/stages';
import { CourseSpline } from '../CourseSpline';
import { findClimbs } from '../pacing';
import { buildClimbHud, formatFinishMargin, matchClimbName, sampleClimbProfile } from '../climbProfile';
import {
  FREE_RIDE_SEGMENTS,
  FreeRideSegmentTracker,
  resolveCourseSegments,
  SEGMENT_BONUS_CASH,
  SEGMENT_PR_BONUS_CASH,
} from '../freeRideSegments';

describe('Iteration 102 — Climb profile strip, finish margin, and Free Ride PRs', () => {
  it('samples climb profiles, matches KOM names, and builds live ClimbHud', () => {
    const ardennes = STAGES.find((s) => s.id === 'ardennes-vejle-hills')!;
    const spline = new CourseSpline(ardennes, 1.0);
    const climbs = findClimbs(spline);
    expect(climbs.length).toBeGreaterThan(0);

    const climb = climbs[0];
    const profile = sampleClimbProfile(spline, climb, ardennes, 18);
    expect(profile.bins).toHaveLength(18);
    expect(profile.lengthM).toBeGreaterThan(200);
    for (const bin of profile.bins) {
      expect(bin.elevFrac).toBeGreaterThanOrEqual(0.08);
      expect(bin.elevFrac).toBeLessThanOrEqual(1);
    }

    const matched = matchClimbName(ardennes, climb, spline.scaleFactor);
    expect(matched).toBe(profile.name);

    const midDist = (climb.startM + climb.endM) / 2;
    const midElev = spline.sampleAtDistance(midDist).position.y;
    const hud = buildClimbHud(profile, midDist, midElev, 7.24);
    expect(hud.progressPct).toBeCloseTo(50, 0);
    expect(hud.distLeftM).toBeGreaterThan(0);
    expect(hud.currentGradePct).toBe(7.2);
  });

  it('formats finish margins cleanly for photo finishes, wins, same time, and gaps', () => {
    expect(formatFinishMargin(1, 0.12)).toBe('PHOTO FINISH!');
    expect(formatFinishMargin(1, 2.44)).toBe('Won by 2.4s');
    expect(formatFinishMargin(1, 14.8)).toBe('Won by 15s');
    expect(formatFinishMargin(3, 0.2)).toBe('Same time');
    expect(formatFinishMargin(4, 3.67)).toBe('+3.7s');
    expect(formatFinishMargin(8, 12.4)).toBe('+12s');
    expect(formatFinishMargin(15, 74)).toBe('+1:14');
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
