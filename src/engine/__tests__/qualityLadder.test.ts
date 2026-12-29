import { describe, expect, it } from 'vitest';
import { QUALITY_STEPS, QualityLadder } from '../../renderer/qualityLadder';

/** Runs the ladder for some seconds; `ms` gives the time of each frame. */
function run(ladder: QualityLadder, sec: number, ms: (i: number) => number) {
  let changes = 0;
  for (let t = 0, i = 0; t < sec * 1000; i++) {
    const f = ms(i);
    t += f;
    if (ladder.frame(f)) changes++;
  }
  return changes;
}
const probed = (ms: number) => {
  const l = new QualityLadder();
  for (let i = 0; i < 40; i++) l.probe(ms + (i % 5 === 0 ? 30 : 0));
  l.endProbe();
  return l;
};

describe('quality ladder', () => {
  it('leaves a picture alone that keeps up with its screen, at 144, 60, 50, 48 and 30 Hz', () => {
    for (const hz of [144, 60, 50, 48, 30]) {
      const l = probed(1000 / hz);
      expect(run(l, 60, () => 1000 / hz)).toBe(0);
      expect(l.isSlow).toBe(false);
    }
  });

  it('steps down when a 60 Hz screen gets uneven frames, and stops once they are smooth', () => {
    const l = probed(1000 / 60);
    // Every other frame misses its turn until the third step
    run(l, 60, (i) => (l.step < 3 && i % 2 ? 33.3 : 16.7));
    expect(l.step).toBe(3);
    expect(l.isSlow).toBe(false);
  });

  it('gives the quality back when a battery saver starts to hold the frames in the middle of a race', () => {
    const l = probed(1000 / 60);
    run(l, 20, () => 16.7);
    run(l, 60, () => 33.3);
    expect(l.step).toBe(0);
    expect(run(l, 60, () => 33.3)).toBe(0);
    // Back on the mains, 60 a second is the measure again
    run(l, 10, () => 16.7);
    expect(l.screenMs).toBeCloseTo(16.7, 0);
  });

  it('is not fooled by a sleeping tab or by the first seconds', () => {
    const l = probed(1000 / 60);
    run(l, 2.5, () => 80);
    run(l, 600, () => 1000);
    expect(l.step).toBe(0);
  });

  it('takes a slow machine down for real, and to the bare picture only when it crawls', () => {
    const slow = probed(1000 / 60);
    run(slow, 60, (i) => 24 + (i % 3) * 7);
    expect(slow.step).toBe(QUALITY_STEPS.length - 2);
    const crawling = probed(1000 / 60);
    run(crawling, 60, (i) => 50 + (i % 3) * 20);
    expect(crawling.step).toBe(QUALITY_STEPS.length - 1);
  });

  it('never has the finishing pass come back further down', () => {
    const passes = QUALITY_STEPS.map((s) => s.hasPostProcess);
    expect(passes.lastIndexOf(true)).toBeLessThan(passes.indexOf(false));
  });
});
