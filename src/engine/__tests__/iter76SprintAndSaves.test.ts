import { describe, expect, it } from 'vitest';
import { buildCalibrationFromFtp, learnSprint } from '../physiology';

const ride = (peak6sW: number, sprintPeak6sW = 0, opened = true) => ({ peak6sW, sprintPeak6sW, sprintOpenedAtM: opened ? 220 : null });

describe('the sprint level', () => {
  const cal = buildCalibrationFromFtp(360, 71); // estimated at 1224 W

  it('goes up at once to watts that were really ridden', () => {
    expect(learnSprint(cal, ride(1300, 1300))!.power6s).toBe(1300);
  });

  it('comes down in steps towards a weaker real sprint, and then stays there', () => {
    let c = cal;
    const steps: number[] = [];
    for (let i = 0; i < 12; i++) {
      c = learnSprint(c, ride(920, 920)) ?? c;
      steps.push(c.power6s);
    }
    expect(steps[0]).toBeGreaterThan(1100);
    expect(c.power6s).toBeGreaterThan(995);
    expect(c.power6s).toBeLessThan(1050);
  });

  it('learns nothing from a race without a sprint, and has a floor', () => {
    expect(learnSprint(cal, ride(600, 300, false))).toBeNull();
    let c = cal;
    for (let i = 0; i < 40; i++) c = learnSprint(c, ride(400, 400)) ?? c;
    expect(c.power6s).toBeGreaterThanOrEqual(360 * 2);
  });

  it('survives a new FTP once it is learned', () => {
    const learned = learnSprint(cal, ride(1300))!;
    expect(buildCalibrationFromFtp(340, 71, learned)).toMatchObject({ ftp: 340, power6s: 1300, sprintLearned: true });
    expect(buildCalibrationFromFtp(340, 71, cal).power6s).toBe(1156);
  });
});
