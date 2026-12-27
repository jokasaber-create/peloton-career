import { describe, expect, it } from 'vitest';
import { shouldBikeThrow } from '../../renderer/riderPose';

describe('Iteration 104 — Close-sprint bike throw', () => {
  it('triggers bike throw only in close road sprints within 8m of the finish', () => {
    expect(shouldBikeThrow(4.5, 'sprint', false, false, true)).toBe(true);
    expect(shouldBikeThrow(8.0, 'sprint', false, false, true)).toBe(true);
    expect(shouldBikeThrow(0.1, 'sprint', false, false, true)).toBe(true);
  });

  it('does not trigger outside 8m, after crossing, solo, celebrating, TT, or non-sprint', () => {
    expect(shouldBikeThrow(8.1, 'sprint', false, false, true)).toBe(false);
    expect(shouldBikeThrow(0, 'sprint', false, false, true)).toBe(false);
    expect(shouldBikeThrow(-2, 'sprint', false, false, true)).toBe(false);
    expect(shouldBikeThrow(4.0, 'sprint', false, false, false)).toBe(false);
    expect(shouldBikeThrow(4.0, 'sprint', true, false, true)).toBe(false);
    expect(shouldBikeThrow(4.0, 'sprint', false, true, true)).toBe(false);
    expect(shouldBikeThrow(4.0, 'standing', false, false, true)).toBe(false);
    expect(shouldBikeThrow(4.0, 'seated', false, false, true)).toBe(false);
    expect(shouldBikeThrow(4.0, 'tuck', false, false, true)).toBe(false);
  });
});
