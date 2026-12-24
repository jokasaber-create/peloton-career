import { describe, expect, it } from 'vitest';
import { newestReadable } from '../../storage/careerStorage';
import { createInitialCareer } from '../career';
import { ActivityRecorder, DEFAULT_GEO_ANCHOR } from '../activityRecorder';

const saved = (riderName: string, savedAtMs?: number) => ({ ...createInitialCareer(riderName, 'DEN'), savedAtMs });

describe('the career survives', () => {
  it('takes the newest copy, whichever place it was kept in', () => {
    expect(newestReadable([saved('Old', 10), saved('New', 20)])!.riderName).toBe('New');
    expect(newestReadable([saved('New', 20), saved('Old', 10)])!.riderName).toBe('New');
    // Saves from before the time was noted still load
    expect(newestReadable([saved('Older version'), null])!.riderName).toBe('Older version');
  });

  it('skips a damaged copy instead of starting over', () => {
    const damaged = { ...saved('Damaged', 99), get seasonGoals(): never { throw new Error('broken'); } };
    expect(newestReadable([damaged, saved('Whole', 1)])!.riderName).toBe('Whole');
    expect(newestReadable([null, undefined])).toBeNull();
  });
});

describe('a ride in progress', () => {
  it('can be copied halfway without ending the recording', () => {
    const start = 1_700_000_000_000;
    const rec = new ActivityRecorder(DEFAULT_GEO_ANCHOR, start, 300);
    const ride = (from: number, to: number) => {
      for (let i = from; i < to; i++) rec.tick(250, 90, 140, 10, i * 10, 0, 0, 0, 1, start + i * 1000, 0);
    };
    ride(0, 120);
    const half = rec.snapshot(start + 120_000);
    ride(120, 240);
    const whole = rec.finish(start + 240_000);
    expect(half.sampleCount).toBeGreaterThan(100);
    expect(half.timerEvents[half.timerEvents.length - 1].type).toBe('stop');
    expect(whole.distanceM).toBeGreaterThan(half.distanceM * 1.9);
    expect(whole.timerEvents.filter((e) => e.type === 'stop')).toHaveLength(1);
  });
});
