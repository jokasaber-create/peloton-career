import { describe, expect, it } from 'vitest';
import { stayAwaySecPerKm } from '../raceDirector';
import { ChaseJudge, drawChaseJudge, finaleDoubt, neededClosingMs, stepChaseJudge } from '../chaseJudge';

const DT = 0.05;
/** Close enough to be back in the bunch. */
const CAUGHT_M = 5;

/** A break with a gap in metres, and a bunch that rides away from or up to it with the tempo it chooses. */
function ride(judge: ChaseJudge, gapM: number, toGoM: number) {
  let maxTempo = 0;
  let startedAtM = 0;
  while (toGoM > 0 && gapM > CAUGHT_M) {
    const tempo = stepChaseJudge(judge, gapM, toGoM, 11.5, DT);
    if (tempo !== null && !startedAtM) startedAtM = toGoM;
    maxTempo = Math.max(maxTempo, tempo ?? 0);
    gapM -= ((tempo ?? 0.9) - 0.95) * 12 * DT;
    toGoM -= 11.5 * DT;
  }
  return { caughtAtM: gapM <= CAUGHT_M ? toGoM : null, maxTempo, startedAtM };
}

const middling = () => 0.5;

describe('how the bunch judges a chase', () => {
  it('asks for more speed the wider the gap and the closer the line', () => {
    expect(neededClosingMs(300, 6000, 11.5)).toBeGreaterThan(neededClosingMs(150, 6000, 11.5));
    expect(neededClosingMs(150, 3000, 11.5)).toBeGreaterThan(neededClosingMs(150, 6000, 11.5));
    expect(neededClosingMs(-20, 3000, 11.5)).toBe(0);
  });

  it('lets a small gap ride far from the line, and starts in time to catch it', () => {
    const judge = drawChaseJudge(0, 0, 14000, middling);
    expect(stepChaseJudge(judge, 120, 12000, 11.5, DT)).toBeNull();
    const day = ride(judge, 200, 12000);
    expect(day.startedAtM).toBeLessThan(11000);
    expect(day.caughtAtM).not.toBeNull();
  });

  it('never rides harder than its legs, so a big gap stays away', () => {
    const judge = drawChaseJudge(0, 0, 14000, middling);
    const day = ride(judge, 900, 5000);
    expect(day.maxTempo).toBeLessThanOrEqual(judge.hardest + 1e-9);
    expect(day.caughtAtM).toBeNull();
  });

  it('is keener with ruthless teams than with teams that look at each other', () => {
    const keen = drawChaseJudge(1, 0, 14000, middling);
    const shy = drawChaseJudge(-1, 0, 14000, middling);
    expect(ride(keen, 250, 9000).startedAtM).toBeGreaterThan(ride(shy, 250, 9000).startedAtM);
    expect(keen.hardest).toBeGreaterThan(shy.hardest);
  });
});

describe('a bunch that is not chasing', () => {
  it('sits up when the gap falls by itself, and stops doing so once the chase is on', () => {
    const judge = drawChaseJudge(0, 0, 14000, middling);
    let gapM = 200;
    for (let t = 0; t < 40; t += DT) {
      expect(stepChaseJudge(judge, gapM, 12000, 11.5, DT)).toBeNull();
      gapM -= 1 * DT;
    }
    expect(judge.ease).toBeGreaterThan(0.05);
    const eased = judge.ease;
    for (let t = 0; t < 40; t += DT) stepChaseJudge(judge, gapM, 1600, 11.5, DT);
    expect(judge.isOn).toBe(true);
    expect(judge.ease).toBeLessThan(eased);
  });

  it('keeps its tempo when the gap grows', () => {
    const judge = drawChaseJudge(0, 0, 14000, middling);
    for (let t = 0; t < 40; t += DT) stepChaseJudge(judge, 80 + t, 12000, 11.5, DT);
    expect(judge.ease).toBe(0);
  });

  it('looks round in the finale when its eye is poor', () => {
    const judge = drawChaseJudge(0, 0, 14000, middling);
    expect(finaleDoubt({ ...judge, eye: 0.95 })).toBe(0);
    expect(finaleDoubt({ ...judge, eye: 0.55 })).toBeGreaterThan(finaleDoubt({ ...judge, eye: 0.75 }));
    expect(finaleDoubt({ ...judge, eye: 0.1 })).toBe(1);
  });
});

it('asks for more seconds per kilometre the closer to the line the gap is judged', () => {
  expect(stayAwaySecPerKm(5000)).toBeCloseTo(3.4);
  expect(stayAwaySecPerKm(3000)).toBeGreaterThan(5);
});
