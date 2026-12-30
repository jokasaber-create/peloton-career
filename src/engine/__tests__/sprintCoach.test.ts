import { LiveRiderSimState } from '../../types/game';
import { describe, expect, it } from 'vitest';
import { VirtualTrainerState } from '../../hardware/virtualTrainer';
import {
  createSprintCoach,
  isBunchSprintStage,
  SprintCoachInput,
  sprintGoDistanceM,
  createWheelState,
  followTrain,
  updateWheel,
  updateSprintCoach,
} from '../sprintCoach';

const bunch: SprintCoachInput = {
  elapsedSec: 0,
  finishM: 1400,
  intermediateM: Infinity,
  speedMs: 12.5,
  gradePct: 0,
  powerW: 250,
  ftp: 265,
  companyCount: 20,
  groupPlace: 5,
  hasWheelAhead: true,
};

describe('sprint coach', () => {
  it('times the jump by speed and gradient', () => {
    expect(sprintGoDistanceM(12.5, 0)).toBeGreaterThan(240);
    expect(sprintGoDistanceM(12.5, 0)).toBeLessThan(270);
    expect(sprintGoDistanceM(5, 8)).toBeLessThan(130);
    expect(sprintGoDistanceM(30, -5)).toBeLessThanOrEqual(450);
    // A fast bunch covers more road in the same 15 s
    expect(sprintGoDistanceM(17, 0)).toBeGreaterThan(sprintGoDistanceM(12.5, 0) + 60);
  });

  it('walks through the finish one cue at a time and never goes back after GO', () => {
    const coach = createSprintCoach();
    const at = (o: Partial<SprintCoachInput>) => updateSprintCoach(coach, { ...bunch, ...o });
    expect(at({ finishM: 1600 })).toBeNull();
    expect(at({ groupPlace: 15 })).toBe('move_up');
    expect(at({ elapsedSec: 5, groupPlace: 9 })).toBe('move_up');
    expect(at({ elapsedSec: 6, groupPlace: 8 })).toBe('hold_wheel');
    expect(at({ elapsedSec: 9, groupPlace: 10 })).toBe('hold_wheel');
    expect(at({ elapsedSec: 60, finishM: 215 })).toBe('go');
    expect(at({ elapsedSec: 60.2, finishM: 214, speedMs: 11 })).toBe('go');
    expect(at({ elapsedSec: 61, finishM: 200, powerW: 850 })).toBe('keep_pushing');
    expect(at({ elapsedSec: 70, finishM: 40, powerW: 300 })).toBe('keep_pushing');
    expect(at({ elapsedSec: 75, finishM: 0 })).toBeNull();
  });

  it('warns a few seconds before the GO, also in the middle of another cue', () => {
    const coach = createSprintCoach();
    const at = (o: Partial<SprintCoachInput>) => updateSprintCoach(coach, { ...bunch, ...o });
    expect(at({ elapsedSec: 50, finishM: 330 })).toBe('hold_wheel');
    expect(at({ elapsedSec: 52, finishM: 300 })).toBe('get_ready');
    expect(at({ elapsedSec: 56, finishM: 250 })).toBe('go');
  });

  it('holds a cue for a moment instead of flickering, but never delays the GO', () => {
    const coach = createSprintCoach();
    updateSprintCoach(coach, bunch);
    expect(updateSprintCoach(coach, { ...bunch, elapsedSec: 0.5, hasWheelAhead: false })).toBe('hold_wheel');
    expect(updateSprintCoach(coach, { ...bunch, elapsedSec: 5.5, hasWheelAhead: false })).toBe('find_wheel');
    expect(updateSprintCoach(coach, { ...bunch, elapsedSec: 5.7, finishM: 210 })).toBe('go');
  });

  it('gives a rider alone on the road no bunch-sprint cues', () => {
    const coach = createSprintCoach();
    const solo = { ...bunch, companyCount: 0, groupPlace: 1, hasWheelAhead: false };
    expect(updateSprintCoach(coach, solo)).toBeNull();
    expect(updateSprintCoach(coach, { ...solo, finishM: 200 })).toBe('to_the_line');
  });

  it('starts later before an intermediate sprint and starts over afterwards', () => {
    const coach = createSprintCoach();
    const far = { ...bunch, finishM: 5000 };
    expect(updateSprintCoach(coach, { ...far, intermediateM: 700 })).toBeNull();
    expect(updateSprintCoach(coach, { ...far, intermediateM: 550 })).toBe('hold_wheel');
    expect(updateSprintCoach(coach, { ...far, intermediateM: 150 })).toBe('go');
    expect(updateSprintCoach(coach, far)).toBeNull();
    expect(updateSprintCoach(coach, bunch)).toBe('hold_wheel');
  });

  it('plans a bunch sprint only for flat road finishes', () => {
    expect(isBunchSprintStage({ format: 'road', biome: 'coastal' }, 0.5)).toBe(true);
    expect(isBunchSprintStage({ format: 'road', biome: 'coastal' }, 5)).toBe(false);
    expect(isBunchSprintStage({ format: 'road', biome: 'alpine' }, 0)).toBe(false);
    expect(isBunchSprintStage({ format: 'tt', biome: 'coastal' }, 0)).toBe(false);
  });
});

describe('simulated sprint', () => {
  it('peaks for 6 s, fades like tired legs, returns to the set watts and can be repeated', () => {
    const vt = new VirtualTrainerState();
    vt.setWatts(200);
    const space = (repeat = false) => vt.onKeyDown({ key: ' ', repeat } as KeyboardEvent);
    let t = 0;
    const rideTo = (sec: number) => {
      let w = 0;
      for (; t < sec; t += 1 / 60) w = vt.step(1 / 60, 265, 1000).powerW;
      return w / 960;
    };
    space();
    expect(rideTo(5.9)).toBeGreaterThan(0.98);
    space(true);
    expect(rideTo(10)).toBeCloseTo(0.8, 1);
    expect(rideTo(15)).toBeCloseTo(0.6, 1);
    expect(rideTo(20) * 960).toBeLessThan(205);
    space();
    expect(rideTo(23)).toBeGreaterThan(0.98);
    vt.setWatts(180);
    expect(rideTo(25) * 960).toBeLessThan(185);
  });
});

describe('the wheel of the own train', () => {
  const man = (distanceM: number, o = {}) => ({ distanceM, lateralOffsetM: 0, ratings: { sprint: 70 }, ...o }) as unknown as LiveRiderSimState;
  it('is that of its last man ahead, and falls away when the train is spent', () => {
    const riders = [man(110), man(107.6), man(95), man(130), man(105, { isPlayer: true })];
    const wheel = createWheelState();
    const isTrain = (i: number) => i <= 2;
    expect(followTrain(wheel, riders, riders[4], isTrain)).toBe(true);
    expect(wheel).toMatchObject({ target: 1, isOn: true });
    expect(followTrain(wheel, riders, riders[4], () => false)).toBe(false);
    // Then the best wheel that is left will do
    expect(updateWheel(wheel, riders, riders[4], () => false, () => false, true, 50)).toBe(false);
    expect(wheel.target).toBe(1);
  });
});
