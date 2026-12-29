import { describe, expect, it } from 'vitest';
import { STAGES } from '../../data/stages';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { FREE_RIDE_SEGMENTS, getSegmentsForCourse } from '../freeRideSegments';
import { routeInfo, routeWorkout } from '../trainingRoutes';

describe('Iteration 106 — Timed segments & Route Map integrity', () => {
  it('defines at least 14 unique timed segments on valid courses with sane bounds', () => {
    expect(FREE_RIDE_SEGMENTS.length).toBeGreaterThanOrEqual(14);
    const stageIds = new Set(STAGES.map((s) => s.id));
    const seen = new Set<string>();
    for (const seg of FREE_RIDE_SEGMENTS) {
      expect(seen.has(seg.id)).toBe(false);
      seen.add(seg.id);
      expect(stageIds.has(seg.stageId)).toBe(true);
      expect(seg.startFrac ?? 0.1).toBeGreaterThan(0);
      expect(seg.startFrac === undefined).toBe(seg.kind === 'sprint');
      expect(seg.endFrac).toBeLessThan(1);
      expect(seg.endFrac).toBeGreaterThan(seg.startFrac ?? 0);
      expect(seg.name.length).toBeGreaterThan(3);
    }
    expect(getSegmentsForCourse('mur-classic')).toHaveLength(1);
    expect(getSegmentsForCourse('pave-classic')).toHaveLength(1);
    expect(getSegmentsForCourse('white-roads')).toHaveLength(1);
    expect(getSegmentsForCourse('autumn-lakes')).toHaveLength(1);
    expect(getSegmentsForCourse('sierra-summit')).toHaveLength(1);
    expect(getSegmentsForCourse('sunflower-sprint')).toHaveLength(1);
  });

  it('builds valid routeInfo and routeWorkout for all training routes', () => {
    expect(TRAINING_ROUTES.length).toBeGreaterThanOrEqual(20);
    for (const r of TRAINING_ROUTES) {
      const info = routeInfo(r, 'short');
      expect(info.km).toBeGreaterThan(1);
      expect(info.minutes).toBeGreaterThan(0);
      expect(info.profile.length).toBeGreaterThanOrEqual(2);
      const wo = routeWorkout(info);
      expect(wo.freeRide).toBe(true);
      expect(wo.route?.id).toBe(r.id);
      expect(wo.route?.points).toBe(r.points);
    }
  });
});
