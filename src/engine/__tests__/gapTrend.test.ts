import { describe, expect, it } from 'vitest';
import { GapTrend } from '../gapTrend';

/** Rides `sec` seconds at 10 m/s with a gap that shrinks by `rate(t)` s/km. */
function ride(t: GapTrend, from: number, sec: number, gap: number, rate: (s: number) => number, onSec?: (s: number) => void) {
  for (let s = from; s < from + sec; s++) {
    t.sample(s, s * 10, gap);
    onSec?.(s);
    gap -= rate(s) * 0.01;
  }
  return gap;
}

describe('trend of the gap to the break', () => {
  it('says nothing in the first minute', () => {
    const t = GapTrend.forBreak();
    ride(t, 0, 60, 30, () => 3, (s) => expect(t.label(s)).toBeNull());
    ride(t, 60, 2, 28.2, () => 3);
    expect(t.label(62)?.word).toBe('Closing');
  });

  it('uses words, with a number only for a steady rate', () => {
    const steady = GapTrend.forBreak();
    ride(steady, 0, 91, 60, () => 7, (s) => steady.label(s));
    const l = steady.label(91)!;
    expect(l.word).toBe('Closing fast');
    expect(l.rate).toBeCloseTo(7, 1);

    const held = GapTrend.forBreak();
    ride(held, 0, 90, 30, () => 0.2);
    expect(held.label(90)).toEqual({ word: 'Holding', rate: null });

    const uneven = GapTrend.forBreak();
    ride(uneven, 0, 90, 20, (s) => (s < 45 ? -12 : 0));
    expect(uneven.label(90)).toEqual({ word: 'Growing', rate: null });
  });

  it('is not thrown by a surge, nor by a rider who leaves the break', () => {
    const t = GapTrend.forBreak();
    const words = new Set<string>();
    const note = (s: number) => {
      const l = t.label(s);
      if (l) words.add(l.word);
    };
    let gap = ride(t, 0, 100, 40, () => 3, note);
    gap = ride(t, 100, 5, gap, () => -10, note);
    gap = ride(t, 105, 30, gap, () => 3, note);
    ride(t, 135, 60, gap - 9, () => 3, note);
    expect([...words]).toEqual(['Closing']);
  });

  it('does not flicker between two words around a limit', () => {
    const t = GapTrend.forBreak();
    let changes = 0;
    let last: string | undefined;
    ride(t, 0, 400, 60, (s) => 1 + Math.sin(s / 15) * 2, (s) => {
      const word = t.label(s)?.word;
      if (last && word !== last) changes++;
      last = word;
    });
    expect(changes).toBeLessThanOrEqual(2);
  });
});
