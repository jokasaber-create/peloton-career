import { describe, expect, it } from 'vitest';
import { churchBellLoop, cicadaLoop, cowbellLoop, crowdLoop, grazingLoop, gullLoop, gustLoop, pinkLoop, sheepLoop, waveLoop } from '../../renderer/soundSynth';

const RATE = 24000;
const stats = (b: Float32Array) => {
  let sum = 0;
  let peak = 0;
  let step = 0;
  for (let i = 0; i < b.length; i++) {
    sum += b[i] * b[i];
    peak = Math.max(peak, Math.abs(b[i]));
    if (i) step = Math.max(step, Math.abs(b[i] - b[i - 1]));
  }
  return { rms: Math.sqrt(sum / b.length), peak, step, seam: Math.abs(b[0] - b[b.length - 1]) };
};

describe('sounds of the country', () => {
  it.each([
    ['waves', waveLoop],
    ['gulls', gullLoop],
    ['cicadas', cicadaLoop],
    ['church', churchBellLoop],
    ['sheep', sheepLoop],
    ['cows', grazingLoop],
    ['gusts', gustLoop],
  ])('%s: never loud, and no click where the loop starts over', (_name, make) => {
    const s = stats(make(RATE, 13, 31));
    expect(s.rms).toBeGreaterThan(0.01);
    expect(s.rms).toBeLessThan(0.12);
    expect(s.peak).toBeLessThan(0.72);
    expect(s.seam).toBeLessThanOrEqual(s.step);
  });
});

describe('sounds along the road', () => {
  it.each([
    ['crowd', crowdLoop(RATE, 3, 17)],
    ['cowbells', cowbellLoop(RATE, 3, 23)],
    ['wind and tyres', pinkLoop(RATE, 3, 71)],
  ])('%s: audible, never clipping, and no click where the loop starts over', (_name, buf) => {
    const s = stats(buf);
    expect(Number.isFinite(s.rms)).toBe(true);
    expect(s.rms).toBeGreaterThan(0.05);
    expect(s.peak).toBeLessThanOrEqual(1);
    expect(s.seam).toBeLessThanOrEqual(s.step);
  });
});
