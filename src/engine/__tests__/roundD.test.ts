import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, SEASON_CALENDARS } from '../../data/seasonCalendar';
import { WORKOUT_CATALOG } from '../../data/workouts';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, RiderTypeId } from '../../types/game';
import { applyWorkoutCompletion, createInitialCareer, upgradeAbility } from '../career';
import { CourseSpline } from '../CourseSpline';
import { findClimbs } from '../pacing';
import { applyEffectivePower, computeAbilityMultipliers } from '../physiology';
import { canChangeType, canChooseType, chooseType, OPEN_CAP, raiseSignature, refundFor, skillCap } from '../riderType';
import { createSignature, SHORT_CLIMB_M, SignatureMoment, stepSignature } from '../signature';
import { nextSkill } from '../upgrades';

const base = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), ...over });
const levels = (n: number) => ({ sprintExplosiveness: n, enduranceTank: n, climbingEfficiency: n, pelotonDrafting: n, aeroDescending: n });
const roundTrip = (c: unknown) => careerStorage.importJson(JSON.stringify(c));

describe('rider type', () => {
  it('opens after the first season and lifts the cap for two skills only', () => {
    const rookie = base({ skillPoints: 5000, abilities: levels(5) });
    expect(canChooseType(rookie)).toBe(false);
    expect(chooseType(rookie, 'climber')).toBe(rookie);
    expect(upgradeAbility(rookie, 'climbingEfficiency')).toBe(rookie);
    expect(nextSkill(rookie)).toBeUndefined();
    expect(canChooseType({ ...rookie, seasonCompleted: true })).toBe(true);
    const climber = chooseType({ ...rookie, seasonNumber: 2, calendarIndex: 3 }, 'climber');
    expect(climber.specialty).toEqual({ type: 'climber', signature: 1, changedFor: null });
    expect(climber.skillPoints).toBe(5000);
    expect(upgradeAbility(climber, 'climbingEfficiency').abilities.climbingEfficiency).toBe(6);
    expect(upgradeAbility(climber, 'sprintExplosiveness')).toBe(climber);
    expect(skillCap(climber, 'enduranceTank')).toBe(8);
  });

  it('sells the signature levels', () => {
    let c = chooseType(base({ seasonNumber: 2, skillPoints: 460 }), 'sprinter');
    c = raiseSignature(raiseSignature(c));
    expect([c.specialty!.signature, c.skillPoints]).toEqual([3, 10]);
    expect(raiseSignature(c)).toBe(c);
  });

  it('changes once per winter and pays back what is lost', () => {
    let c = chooseType(base({ seasonNumber: 3, skillPoints: 450 }), 'climber');
    c = raiseSignature(raiseSignature({ ...c, abilities: { ...levels(5), climbingEfficiency: 8, enduranceTank: 6 } }));
    expect(c.skillPoints).toBe(0);
    expect(canChangeType({ ...c, calendarIndex: 1 })).toBe(false);
    // Threshold 5 to 6 is 90, both signature levels are 450; climbing stays with a puncheur
    expect(refundFor(c, 'puncheur')).toBe(540);
    const p = chooseType(c, 'puncheur');
    expect(p.skillPoints).toBe(540);
    expect(p.abilities).toEqual({ ...levels(5), climbingEfficiency: 8 });
    expect(p.specialty).toEqual({ type: 'puncheur', signature: 1, changedFor: 3 });
    expect(chooseType(p, 'rouleur')).toBe(p);
    expect(canChangeType({ ...p, seasonCompleted: true, calendarIndex: 4 })).toBe(true);
    // The winter is the same one before and after the new season is opened
    const late = chooseType({ ...p, seasonCompleted: true, calendarIndex: 4 }, 'rouleur');
    expect(canChangeType({ ...late, seasonNumber: 4, seasonCompleted: false, calendarIndex: 0 })).toBe(false);
  });

  it('loads old saves and lets a rider keep levels above the cap', () => {
    const old = JSON.parse(careerStorage.exportJson(base({ seasonNumber: 5, abilities: levels(7) }))).career;
    delete old.specialty;
    const c = roundTrip(old);
    expect(c.specialty).toBeNull();
    expect(c.abilities).toEqual(levels(7));
    expect(chooseType(c, 'rouleur').abilities).toEqual(levels(7));
    expect(roundTrip({ ...old, specialty: { type: 'nobody' } }).specialty).toBeNull();
  });

  it('sends training for a full skill to the lower skill of the type', () => {
    const wo = WORKOUT_CATALOG.find((w) => w.targetSkill === 'sprintExplosiveness')!;
    const c = chooseType(base({ seasonNumber: 2, abilities: { ...levels(OPEN_CAP), climbingEfficiency: 6 } }), 'climber');
    const after = applyWorkoutCompletion(c, wo, 200, 100, 36000).career;
    expect(after.skillXp.sprintExplosiveness).toBe(0);
    expect(after.skillXp.enduranceTank + (after.abilities.enduranceTank - 5) * 1000).toBeGreaterThan(0);
  });
});

describe('signature', () => {
  const stage = buildStageFromCalendarEvent(SEASON_CALENDARS.continental[1]);
  const spline = new CourseSpline(stage, 1);
  const make = (type: RiderTypeId, signature = 3) => createSignature({ specialty: { type, signature, changedFor: null } }, stage, spline)!;
  const m = (over: Partial<SignatureMoment>): SignatureMoment => ({ distanceM: 0, toGoM: 9000, watts: 200, ftp: 250, isTimeTrial: false, isInBreak: false, leadM: -50, ...over });

  it('counts more, and leaves the watts alone without a type', () => {
    const mults = computeAbilityMultipliers(levels(1));
    expect(applyEffectivePower(200, 250, 0, mults, 60, 1.04)).toBeCloseTo(208);
    expect(applyEffectivePower(200, 250, 0, mults, 60)).toBe(200);
    expect(createSignature(base(), stage, spline)).toBeUndefined();
  });

  it('sprinter: last 500 m and above 120% of FTP', () => {
    expect(stepSignature(make('sprinter'), m({ toGoM: 501, watts: 600 }), 1)).toBe(1);
    expect(stepSignature(make('sprinter'), m({ toGoM: 499, watts: 299 }), 1)).toBe(1);
    expect(stepSignature(make('sprinter'), m({ toGoM: 499, watts: 301 }), 0.05)).toBeCloseTo(1.04);
  });

  it('climber: last third of a categorised climb; puncheur: short climbs', () => {
    const last = findClimbs(spline).at(-1)!;
    const len = last.endM - last.startM;
    expect(stepSignature(make('climber'), m({ distanceM: last.startM + len * 0.6 }), 0.05)).toBe(1);
    expect(stepSignature(make('climber', 1), m({ distanceM: last.startM + len * 0.7 }), 0.05)).toBeCloseTo(1.02);
    // The limit is the length of the climb on the full course, whatever the race distance
    for (const c of findClimbs(spline))
      expect(stepSignature(make('puncheur'), m({ distanceM: (c.startM + c.endM) / 2 }), 0.05) > 1).toBe(c.endM - c.startM < SHORT_CLIMB_M * spline.scaleFactor);
  });

  it('rouleur: break, alone in front or time trial, without flicker', () => {
    const s = make('rouleur');
    let switches = 0;
    let was = false;
    // A lead that jumps over and under the limit every second
    for (let i = 0; i < 600; i++) {
      stepSignature(s, m({ leadM: Math.floor(i / 20) % 2 ? 16 : 14 }), 0.05);
      if (s.isActive !== was) switches++;
      was = s.isActive;
    }
    expect(switches).toBeLessThanOrEqual(1);
    for (const on of [{ isInBreak: true }, { isTimeTrial: true }, { leadM: 40 }]) {
      const r = make('rouleur');
      expect(stepSignature(r, m(on), 0.5)).toBe(1);
      expect(stepSignature(r, m(on), 2)).toBeCloseTo(1.04);
      expect(stepSignature(r, m({}), 1)).toBeCloseTo(1.04);
      expect(stepSignature(r, m({}), 3.5)).toBe(1);
    }
  });
});
