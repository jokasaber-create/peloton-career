import { describe, expect, it } from 'vitest';
import { LadderMemory, QUALITY_STEPS, QualityLadder, readLadderMemory } from '../../renderer/qualityLadder';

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

  /** A 60 Hz machine that needs `cost(step, sec)` ms of work per picture: a late one waits for the next turn of the screen. */
  function ride(from: LadderMemory | null, sec: number, cost: (step: number, sec: number) => number) {
    const l = new QualityLadder();
    l.reset(from);
    const stepAt: number[] = [];
    let late = 0;
    let frames = 0;
    for (let t = 0, i = 0; t < sec * 1000; i++) {
      const work = cost(l.step, t / 1000) * (0.94 + ((i * 7) % 13) / 100);
      const ms = Math.max(1, Math.ceil(work / 16.7)) * 16.7;
      if (ms > 17) late++;
      frames++;
      t += ms;
      l.frame(ms);
      stepAt[Math.floor(t / 60_000)] = l.step;
    }
    return { l, stepAt, lateShare: late / frames };
  }
  const HOUR = 3600;
  /** Work per step for a laptop that only manages the plain surfaces. */
  const WEAK = [44, 36, 29, 23, 18.5, 14.5, 11];

  it('leaves a fast machine at the best picture for an hour, and says so for next time', () => {
    const { l, lateShare } = ride(null, HOUR, () => 7);
    expect(l.step).toBe(0);
    expect(lateShare).toBe(0);
    expect(l.memory).toMatchObject({ step: 0, failures: 0 });
  });

  it('takes a weak laptop to the plain surfaces and starts the next race there', () => {
    const first = ride(null, 240, (s) => WEAK[s]);
    expect(QUALITY_STEPS[first.l.step].lean).toBe(2);
    expect(first.l.memory!.step).toBe(5);
    const second = ride(first.l.memory, 60, (s) => WEAK[s]);
    expect(second.stepAt[0]).toBe(5);
    expect(second.lateShare).toBe(0);
  });

  it('tries for more less and less often on a machine that cannot do more', () => {
    let memory: LadderMemory | null = { step: 5, failures: 0, calmMs: 0 };
    let ups = 0;
    let late = 0;
    for (let race = 0; race < 4; race++) {
      const r: ReturnType<typeof ride> = ride(memory, HOUR, (s) => WEAK[s]);
      memory = r.l.memory;
      ups += r.stepAt.filter((s, i) => s === 4 && r.stepAt[i - 1] === 5).length;
      late += r.lateShare / 4;
      expect(memory!.step).toBe(5);
    }
    expect(memory!.failures).toBe(5);
    expect(late).toBeLessThan(0.003);
    expect(ups).toBeLessThanOrEqual(5);
  });

  it('follows a machine that gets hot after ten minutes, without swinging to and fro', () => {
    const cost = (s: number, sec: number) => [11, 9.5, 8, 7, 6, 5, 4][s] * (sec > 600 ? 2.1 : 1);
    const { l, stepAt, lateShare } = ride(null, HOUR, cost);
    expect(stepAt[8]).toBe(0);
    expect(cost(l.step, HOUR)).toBeLessThan(16.7);
    expect(stepAt.filter((s, i) => i > 0 && s !== stepAt[i - 1]).length).toBeLessThan(8);
    expect(lateShare).toBeLessThan(0.01);
  });

  it('climbs back when the machine turns out to be fast after all, and to the finishing pass only between races', () => {
    let memory: LadderMemory | null = { step: 5, failures: 0, calmMs: 0 };
    const first = ride(memory, 2 * HOUR, () => 6);
    expect(first.l.step).toBe(1);
    memory = first.l.memory;
    const second = ride(memory, 60, () => 6);
    expect(second.l.step).toBe(0);
  });

  it('gives nothing up in a window the browser holds back at an even pace, and learns nothing from it', () => {
    const l = new QualityLadder();
    run(l, 300, () => 200);
    expect(l.step).toBe(0);
    expect(l.memory).toBeNull();
    // Back in front, everything is judged as usual
    run(l, 30, () => 16.7);
    expect(l.step).toBe(0);
  });

  it('does not take a machine that crawls for a window held back, however even its pace', () => {
    const l = new QualityLadder();
    run(l, 60, () => 320 * 0.97 ** l.step);
    expect(l.step).toBe(QUALITY_STEPS.length - 1);
    expect(l.memory!.step).toBe(QUALITY_STEPS.length - 1);
  });

  it('starts afresh from a memory it cannot read', () => {
    for (const bad of [null, 3, {}, { step: 99, failures: 0 }, { step: 2.5, failures: 0 }, { step: 1, failures: -1 }]) expect(readLadderMemory(bad)).toBeNull();
    expect(readLadderMemory({ step: 4, failures: 2 })).toEqual({ step: 4, failures: 2, calmMs: 0 });
  });
});
