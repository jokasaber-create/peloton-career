import { describe, expect, it } from 'vitest';
import { habitsOf, isDrinkTime, isInDrops, seatedLeanRad } from '../../renderer/riderPose';

const FIELD = Array.from({ length: 40 }, (_, i) => i + 1);

describe('rider habits', () => {
  it('gives every rider of a full field his own way of riding, the same in every race', () => {
    const all = FIELD.map(habitsOf);
    expect(new Set(all.map((h) => `${h.cadence.toFixed(3)} ${h.leanRad.toFixed(3)}`)).size).toBe(40);
    expect(habitsOf(17)).toEqual(habitsOf(17));
    for (const h of all) {
      expect(h.cadence).toBeGreaterThan(0.93);
      expect(h.cadence).toBeLessThan(1.08);
      expect(Math.abs(h.leanRad)).toBeLessThan(0.09);
    }
    const open = all.filter((h) => h.opensJersey).length;
    expect(open).toBeGreaterThan(12);
    expect(open).toBeLessThan(30);
  });

  it('has each rider drink now and then, and never the whole bunch at once', () => {
    let most = 0;
    const drank = new Set<number>();
    for (let sec = 0; sec < 300; sec++) {
      const now = FIELD.filter((s) => isDrinkTime(s, sec));
      most = Math.max(most, now.length);
      now.forEach((s) => drank.add(s));
    }
    expect(drank.size).toBe(40);
    expect(most).toBeLessThan(6);
  });

  it('flattens the back at speed and raises it on a climb', () => {
    const h = habitsOf(5);
    expect(seatedLeanRad(h, 13, 0)).toBeGreaterThan(seatedLeanRad(h, 8, 0));
    expect(seatedLeanRad(h, 5, 9)).toBeLessThan(seatedLeanRad(h, 8, 0));
    const low = FIELD.map(habitsOf).filter((x) => isInDrops(x, 13, 0)).length;
    expect(low).toBeGreaterThan(3);
    expect(low).toBeLessThan(16);
    expect(FIELD.map(habitsOf).some((x) => isInDrops(x, 13, 6))).toBe(false);
  });
});
