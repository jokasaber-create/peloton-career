import { describe, expect, it } from 'vitest';
import { drawChaseJudge, neededClosingMs, stepChaseJudge } from '../chaseJudge';
import { drawOpening } from '../opening';
import { seededRandom } from '../startList';

describe('the start of a race', () => {
  it('is different from day to day, and sooner on a short course', () => {
    const rng = seededRandom(5);
    const days = Array.from({ length: 300 }, () => drawOpening('classic', 1, rng));
    expect(new Set(days.map((d) => d.kind)).size).toBe(5);
    const firsts = days.map((d) => d.firstSec).sort((a, b) => a - b);
    expect(firsts[30]).toBeLessThan(12);
    expect(firsts[270]).toBeGreaterThan(90);
    expect(drawOpening('controlled', 0.5, () => 0.4).firstSec).toBeLessThan(drawOpening('controlled', 1, () => 0.4).firstSec);
  });

  it('follows the kind of day: no break from the gun when everybody attacks', () => {
    const rng = seededRandom(9);
    const share = (plot: 'early_break' | 'nervous') => Array.from({ length: 200 }, () => drawOpening(plot, 1, rng)).filter((d) => d.kind === 'from_the_gun').length / 200;
    expect(share('nervous')).toBe(0);
    expect(share('early_break')).toBeGreaterThan(0.35);
  });
});

describe('judging the catch', () => {
  /** Rides a break of `gapM` down over `roadM`, with a bunch whose tempo turns into speed. Returns the metres left at the line. */
  function chase(will: number, gapM: number, roadM = 6000) {
    const j = drawChaseJudge(will, 0, 15000, () => 0.5);
    let gap = gapM;
    let hardest = 0;
    for (let toGo = roadM; toGo > 0 && gap > 0; toGo -= 11 * 0.1) {
      const tempo = stepChaseJudge(j, gap, toGo, 11, 0.1) ?? 0.88;
      hardest = Math.max(hardest, tempo);
      gap -= (tempo - 0.92) * 10 * 0.1;
    }
    return { left: gap, hardest };
  }

  it('asks for more the bigger the gap and the shorter the road', () => {
    expect(neededClosingMs(300, 5000, 11)).toBeGreaterThan(neededClosingMs(150, 5000, 11));
    expect(neededClosingMs(300, 3000, 11)).toBeGreaterThan(neededClosingMs(300, 5000, 11));
    expect(stepChaseJudge(drawChaseJudge(0, 0, 15000, () => 0.5), 50, 9000, 11, 0.1)).toBeNull();
  });

  it('catches what can be caught, rides harder for a bigger gap, and lets a very big one win', () => {
    const small = chase(0.6, 200);
    const big = chase(0.6, 420);
    expect(small.left).toBeLessThan(5);
    expect(big.hardest).toBeGreaterThan(small.hardest);
    expect(chase(-1, 1400).left).toBeGreaterThan(0);
  });
});
