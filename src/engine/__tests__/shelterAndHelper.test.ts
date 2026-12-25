import { describe, expect, it } from 'vitest';
import { helperSpeedMs } from '../pelotonAI';
import { computeFieldDraft } from '../physics';

const draft = (others: Array<[number, number]>) => {
  const dist = Float64Array.from([100, ...others.map(([ahead]) => 100 + ahead)]);
  const lat = Float64Array.from([0, ...others.map(([, side]) => side)]);
  return computeFieldDraft(0, dist.length, dist, lat, 0);
};

describe('shelter', () => {
  it('is whole on the wheel and gone beside another rider', () => {
    expect(draft([[2.4, 0]])).toBeGreaterThan(0.35); // one wheel gives at most 0.36
    expect(draft([[0, 0.8]])).toBe(0);
    expect(draft([[0.8, 0.7]])).toBe(0);
    expect(draft([[2.4, 1.7]])).toBe(0);
  });

  it('fades gradually when pulling out of the line', () => {
    const steps = [0, 0.8, 1.1, 1.4, 1.7].map((side) => draft([[2.4, side]]));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]);
  });

  it('is better between two wheels than half behind one, never better than right behind', () => {
    expect(draft([[2.4, 0.9], [2.4, -0.9]])).toBeGreaterThan(draft([[2.4, 0.9]]));
    expect(draft([[2.4, 0.9], [2.4, -0.9]])).toBeLessThanOrEqual(draft([[2.4, 0]]) + 0.03);
  });
});

describe('a teammate who comes back for the player', () => {
  it('waits while the gap is big and has the speed of the player when he arrives', () => {
    const playerMs = 10;
    expect(helperSpeedMs(80, playerMs, 11)).toBeLessThan(playerMs * 0.75);
    expect(helperSpeedMs(3, playerMs, 11)).toBeGreaterThan(playerMs * 0.94);
    let lead = 80;
    let speed = 11;
    let closest = Infinity;
    for (let t = 0; t < 90; t += 0.05) {
      const want = helperSpeedMs(lead, playerMs, 11);
      speed += Math.max(-0.4, Math.min(0.5, (want - speed) * 0.9)) * 0.05;
      lead += (speed - playerMs) * 0.05;
      closest = Math.min(closest, lead);
    }
    expect(closest).toBeGreaterThan(1);
    expect(lead).toBeLessThan(8);
  });
});
