import { describe, expect, it } from 'vitest';
import { planLandscape, stretchAt } from '../landscape';

describe('the country along the course', () => {
  it.each(['boulevard', 'hills', 'coastal', 'alpine'] as const)('covers a whole %s course without gaps and keeps changing', (biome) => {
    const plan = planLandscape(biome, 24_000, 1234);
    expect(plan[0].fromM).toBe(0);
    expect(plan[plan.length - 1].toM).toBe(24_000);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i].fromM).toBeCloseTo(plan[i - 1].toM);
      expect(plan[i].kind).not.toBe(plan[i - 1].kind);
    }
    expect(new Set(plan.map((s) => s.kind)).size).toBeGreaterThanOrEqual(3);
    expect(stretchAt(plan, 12_000).toM).toBeGreaterThan(12_000);
  });

  it('is the same every time a course is ridden', () => {
    expect(planLandscape('hills', 5000, 77)).toEqual(planLandscape('hills', 5000, 77));
  });
});
