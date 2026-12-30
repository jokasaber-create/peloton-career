import { describe, expect, it } from 'vitest';
import { applyWorkoutCompletion, computeWorkoutRewards, createInitialCareer, getWorkoutPlannedSec } from '../career';
import { BlockLog, ergResumeFactor } from '../blockLog';
import { spokenBlock, spokenLength } from '../coachVoice';
import { recommendDay, rehearsalFor, workoutForStage } from '../condition';
import { getCourse, planRider, RaceKind, racePlan } from '../courseInsight';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageById } from '../../data/stages';
import { isWorkBlock, lastRoundIdx, rehearsal, REHEARSAL_MINUTES, WORKOUT_CATALOG } from '../../data/workouts';
import { nearestThree } from '../../components/race/RaceRightColumn';
import { NearbyRider } from '../../components/race/hudState';

const KINDS: RaceKind[] = ['tt', 'bunch_sprint', 'summit', 'hills', 'crosswind', 'pave', 'rolling', 'late_climb', 'flat'];
const stage = getStageById('ardennes-vejle-hills');

describe('the rehearsal of the next race', () => {
  it('lasts exactly 30, 45 or 60 minutes for every kind of race', () => {
    for (const kind of KINDS) {
      for (const minutes of REHEARSAL_MINUTES) {
        const w = rehearsal(stage, kind, minutes);
        expect(getWorkoutPlannedSec(w), `${kind} ${minutes}`).toBe(minutes * 60);
        expect(w.estMinutes).toBe(minutes);
        expect(new Set(w.intervals.map((iv) => iv.id)).size).toBe(w.intervals.length);
        for (const iv of w.intervals) {
          expect(iv.durationSec).toBeGreaterThanOrEqual(15);
          expect(iv.targetFtpPct).toBeGreaterThan(0.4);
        }
      }
    }
  });

  it('never holds a rider above 120% of FTP, and lets every sprint go free', () => {
    for (const kind of KINDS) {
      for (const iv of rehearsal(stage, kind, 60).intervals) {
        if (iv.targetFtpPct > 1.2) expect(iv.mode).toBe('free');
        if (iv.mode === 'free') expect(iv.durationSec).toBeLessThanOrEqual(15);
      }
      const { intervals } = rehearsal(stage, kind, 30);
      expect(intervals[0].targetFtpPct).toBeLessThanOrEqual(0.55);
      expect(intervals[intervals.length - 1].targetFtpPctEnd).toBeLessThan(0.5);
    }
  });

  it('pays the same for every length, the same as the workout it replaces, and by the share ridden', () => {
    const career = createInitialCareer();
    const pay = (w: (typeof WORKOUT_CATALOG)[number], share = 1) => computeWorkoutRewards(career, w, 100, getWorkoutPlannedSec(w) * share);
    for (const s of ['ardennes-vejle-hills', 'tdf-alpe-dhuez', 'coastal-chrono-tt', 'nordic-coastal-classic'].map(getStageById)) {
      const base = workoutForStage(s);
      for (const minutes of REHEARSAL_MINUTES) {
        const w = rehearsalFor(career, s, minutes);
        expect(w.targetSkill).toBe(base.targetSkill);
        expect(pay(w)).toEqual(pay(base));
        expect(pay(w, 0.5)).toEqual(pay(base, 0.5));
        expect(pay(w, 0.5).skillXp).toBeLessThan(pay(w).skillXp);
      }
    }
  });

  it('is the suggestion for every race of the calendars, and is done at any length', () => {
    const raced = { ...createInitialCareer(), trainingDaysLeft: 2 };
    raced.totals = { ...raced.totals, races: 1 };
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      for (const event of getSeasonCalendar(tier)) {
        const next = buildStageFromCalendarEvent(event);
        const advice = recommendDay(raced, next);
        expect(advice).toMatchObject({ kind: 'workout', workout: { rehearsalStageId: next.id, estMinutes: 30 } });
        const w = rehearsalFor(raced, next, 60);
        const after = applyWorkoutCompletion(raced, w, 200, 100, 3600).career;
        const again = recommendDay(after, next);
        expect(again.kind === 'workout' && again.workout.rehearsalStageId).toBeFalsy();
      }
    }
  });
});

describe('what the coach says in training', () => {
  it('names the next block in plain words', () => {
    expect(spokenBlock(90, 240, false)).toBe('Next: ninety seconds at 240 watts.');
    expect(spokenBlock(180, 332, true)).toBe('Last one. Next: three minutes at 332 watts.');
    expect(spokenBlock(15, null, false)).toBe('Next: sprint for fifteen seconds.');
    expect(spokenLength(60)).toBe('one minute');
  });

  it('knows the hard blocks and the start of the last round', () => {
    const w = rehearsal(stage, 'hills', 45);
    const work = w.intervals.filter(isWorkBlock);
    expect(work).toHaveLength(18);
    expect(w.intervals[lastRoundIdx(w.intervals)].label).toBe('Under 7');
    for (const old of WORKOUT_CATALOG) {
      const n = old.intervals.filter(isWorkBlock).length;
      if (old.category === 'recovery') expect(n).toBe(0);
      else expect(n).toBeGreaterThan(0);
      expect(lastRoundIdx(old.intervals) >= 0).toBe(n > 0);
    }
  });
});

describe('block by block', () => {
  it('lists only hard blocks that were ridden, and gives no tick to one that was cut short', () => {
    const { intervals } = rehearsal(stage, 'bunch_sprint', 30);
    const log = new BlockLog(intervals);
    const ride = (idx: number, sec: number, watts: number, hit = true) => {
      for (let i = 0; i < sec; i++) log.tick(idx, watts, 200, hit, 1);
    };
    ride(0, 360, 150);
    ride(1, 180, 251);
    ride(2, 20, 240);
    ride(3, 15, 700, false);
    log.tick(5, 900, 200, true, 1);
    expect(log.ridden()).toEqual([
      { label: 'On the wheel 1', avgW: 251, targetW: 200, sec: 180, isOnTarget: true },
      { label: 'Move up 1', avgW: 240, targetW: 200, sec: 20, isOnTarget: false },
      { label: 'Sprint 1', avgW: 700, targetW: null, sec: 15, isOnTarget: false },
    ]);
  });
});

describe('the score of a workout', () => {
  const intervals = [
    { id: 'e', label: 'Easy', durationSec: 285, targetFtpPct: 0.6, targetCadence: 85, cue: '' },
    { id: 's', label: 'Sprint', durationSec: 15, targetFtpPct: 1.8, targetCadence: 110, cue: '', mode: 'free' as const },
  ];
  const scoreOf = (easyHit: boolean, sprintHit: boolean) => {
    const log = new BlockLog(intervals);
    for (let i = 0; i < 285; i++) log.tick(0, 150, 150, easyHit, 1);
    for (let i = 0; i < 15; i++) log.tick(1, 150, 450, sprintHit, 1);
    return log.score();
  };

  it('halves for somebody who misses every short sprint', () => {
    expect(scoreOf(true, true)).toBe(100);
    expect(scoreOf(true, false)).toBe(50);
    expect(scoreOf(false, true)).toBe(50);
  });

  it('goes by the clock where most of the ride is hard, or nothing is', () => {
    const log = new BlockLog([{ ...intervals[0], targetFtpPct: 0.95 }, intervals[0]]);
    for (let i = 0; i < 90; i++) log.tick(0, 240, 240, i < 45, 1);
    for (let i = 0; i < 10; i++) log.tick(1, 150, 150, true, 1);
    expect(log.score()).toBe(55);
    const easy = new BlockLog([intervals[0]]);
    expect(easy.score()).toBe(100);
    easy.tick(0, 150, 150, true, 1);
    easy.tick(0, 0, 150, false, 1);
    expect(easy.score()).toBe(50);
  });
});

describe('one next thing', () => {
  it('starts the plan of a bunch sprint at the start', () => {
    const flat = getStageById('nordic-coastal-classic');
    const plan = racePlan(flat, getCourse(flat, 1), planRider(createInitialCareer()), 200);
    expect(plan[0].when).toBe('From the start');
    expect(plan).toHaveLength(4);
  });

  it('always shows you among the nearest three', () => {
    const row = (position: number, isPlayer: boolean) => ({ id: `${position}`, position, isPlayer }) as NearbyRider;
    for (const me of [1, 2, 4, 5]) {
      const three = nearestThree([1, 2, 3, 4, 5].map((p) => row(p, p === me)));
      expect(three).toHaveLength(3);
      expect(three.some((r) => r.isPlayer)).toBe(true);
    }
  });
});

describe('back from a pause', () => {
  it('brings the load back over a few seconds and never above the target', () => {
    expect(ergResumeFactor(0)).toBeCloseTo(0.6);
    expect(ergResumeFactor(4)).toBeCloseTo(0.8);
    expect(ergResumeFactor(8)).toBe(1);
    expect(ergResumeFactor(Infinity)).toBe(1);
  });
});
