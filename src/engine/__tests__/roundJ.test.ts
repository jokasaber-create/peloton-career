import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { MISSED_LINE, isPersonalNews, spokenRadio, spokenSprintCue } from '../coachVoice';
import { ContactHold } from '../cueHold';
import { planStageObjectives } from '../objectives';
import { applyEffectivePower, computeAbilityMultipliers } from '../physiology';
import { createReaderInput, RaceReader } from '../raceReader';
import { komTarget } from '../raceTasks';
import { createSprintCoach, SprintCoachInput, updateSprintCoach } from '../sprintCoach';
import { TOUR_TT } from './timeTrials';

const team = () => 'Lidl';

describe('more watts are never slower', () => {
  it('at any level of any skill, on the flat and on a climb', () => {
    for (const level of [1, 3, 5, 10])
      for (const grade of [0, 7]) {
        const mults = computeAbilityMultipliers({ sprintExplosiveness: level, enduranceTank: level, climbingEfficiency: level, pelotonDrafting: level, aeroDescending: level });
        let last = 0;
        for (let w = 50; w <= 1200; w++) {
          const now = applyEffectivePower(w, 361, grade, mults, 70);
          expect(now).toBeGreaterThan(last);
          last = now;
        }
      }
  });
});

describe('what the coach says fits the moment', () => {
  it('does not send him after the next attack when the break is caught near the line', () => {
    expect(spokenRadio('The break is caught with 0.3 km to go', team)).toContain('finish');
    expect(spokenRadio('The break is caught with 9.4 km to go', team)).not.toContain('finish');
  });

  it('tells who attacks and what it means overall, also with company', () => {
    expect(spokenRadio('Milan (LTK) attacks with 2 more on the wheel! He is 8 s ahead of you overall', team)).toBe('Attack! Milan from Lidl, and 2 more go with him. Overall, that is a rider 8 seconds ahead of you.');
  });

  it('does not praise a bad place', () => {
    for (const roll of [0, 0.9]) expect(spokenSprintCue('hold_wheel', true, roll, false)).not.toContain('Good position');
    expect(MISSED_LINE).not.toBe('');
  });

  it('knows the lines that are meant for him', () => {
    expect(isPersonalNews('Wellens drops back for you. Take the wheel!')).toBe(true);
    expect(isPersonalNews('LTK controls the pace for Milan')).toBe(false);
  });

  it('counts him as dropped only when it lasts', () => {
    const c = new ContactHold();
    expect(c.update(false, 10)).toBe(false);
    expect(c.update(true, 11)).toBe(false);
    expect(c.update(false, 12)).toBe(false);
    expect(c.update(true, 13)).toBe(false);
    expect(c.update(true, 15.5)).toBe(true);
    expect(c.update(false, 16)).toBe(true);
    expect(c.update(false, 19)).toBe(false);
  });

  it('leaves the last 800 m before a sprint to the sprint coach', () => {
    const at = (playerM: number) => {
      const reader = new RaceReader([{ kind: 'sprint', label: 'Lock Sprint', atM: 5000 }]);
      return reader.read({ ...createReaderInput(), nowSec: 200, playerM, leftM: 9000, isQuiet: true });
    };
    expect(at(4000)?.kind).toBe('feature');
    expect(at(4350)).toBeNull();
  });

  it('does not ask a man in his own train to move up', () => {
    const input: SprintCoachInput = { elapsedSec: 1, finishM: 1000, intermediateM: Infinity, speedMs: 13, gradePct: 0, powerW: 300, ftp: 361, companyCount: 20, groupPlace: 18, hasWheelAhead: true };
    expect(updateSprintCoach(createSprintCoach(), input)).toBe('move_up');
    expect(updateSprintCoach(createSprintCoach(), { ...input, isInTrain: true })).toBe('hold_wheel');
  });
});

describe('jobs a rider on target can do', () => {
  const stage = (tier: 'continental' | 'proteam' | 'worldtour', i: number, variant = 0) => buildStageFromCalendarEvent(getSeasonCalendar(tier, variant)[i]);

  it('sets the mountain points by the kind of climb', () => {
    expect(komTarget(stage('worldtour', 1), true, 0.25)).toBe(15);
    expect(komTarget(stage('worldtour', 1, 1), true, 0.25)).toBe(2);
    expect(komTarget(stage('proteam', 1), false, 0.25)).toBe(4);
    expect(komTarget(stage('continental', 1), false, 0.25)).toBe(3);
  });

  it('follows the distance, and stops at the full course', () => {
    expect(komTarget(stage('worldtour', 1), true, 1)).toBe(22);
    expect(komTarget(stage('continental', 1), true, 1)).toBe(6);
    expect(komTarget(stage('continental', 1), true, 1.32)).toBe(6);
  });

  it('allows more time on a longer time trial', () => {
    const gaps = (['short', 'long'] as const).map((distanceScale) => {
      for (let seasonNumber = 1; seasonNumber < 9; seasonNumber++) {
        const o = planStageObjectives(TOUR_TT, { ...createInitialCareer(), seasonNumber, distanceScale }).find((x) => x.type === 'finish_gap');
        if (o) return o.targetValue;
      }
      return NaN;
    });
    expect(gaps[0]).toBeLessThan(40);
    expect(gaps[1]).toBeGreaterThan(gaps[0]);
  });
});
