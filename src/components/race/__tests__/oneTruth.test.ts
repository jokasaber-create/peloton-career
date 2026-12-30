import { describe, expect, it } from 'vitest';
import { getStageById } from '../../../data/stages';
import { createInitialCareer } from '../../../engine/career';
import { SituationHold } from '../../../engine/cueHold';
import { createPlayerGroups } from '../../../engine/groups';
import { buildCalibration } from '../../../engine/physiology';
import { createNextActionInput, describeFinale, pickNextAction } from '../../../engine/raceHud';
import { createSprintCoach, updateSprintCoach } from '../../../engine/sprintCoach';
import { RideStyle, rideRaceScreen } from './raceScreenSim';
import { ScreenCheck } from './screenCheck';

describe('one truth about groups on the race screen', () => {
  // The same check runs over every course, level and strength in development; these are the races where it found most
  const races: Array<[string, string, RideStyle, number, number]> = [
    ['mur-classic', 'proteam', 'attack', 1.6, 361],
    ['two-passes', 'proteam', 'sit', 0.8, 361],
    ['canal-cobbles', 'worldtour', 'sit', 0.8, 361],
    ['green-walls', 'worldtour', 'sit', 1.7, 200],
  ];
  it.each(races)('%s, %s, %s: pill, advice, list and dots agree', (id, tier, style, maxPct, ftp) => {
    const career = { ...createInitialCareer(), teamId: ({ proteam: 'tudor', worldtour: 'lidl-trek' } as Record<string, string>)[tier], seasonTier: tier as 'proteam' };
    career.calibration = buildCalibration(ftp, ftp * 2.8, ftp > 300 ? 71 : 68);
    const check = new ScreenCheck();
    rideRaceScreen({ stage: { ...getStageById(id), tier: tier as 'proteam' }, career, scale: 0.28, seed: 7919, style, maxPct, onFrame: (f) => check.read(f) });
    const isFlip = (kind: string) => kind.startsWith('advice there and back');
    expect(check.finish().filter((f) => !isFlip(f.kind))).toEqual([]);
    expect(check.faults.length).toBeLessThanOrEqual(2);
  }, 60_000);

  it('tells a rider far down the front group how far, and never to wait in the last metres', () => {
    const g = { ...createPlayerGroups(), groupNumber: 1, groupCount: 1, groupSize: 30, place: 14, toHeadM: 30, wheelGapM: 8 };
    expect(describeFinale(g, 900)).toMatchObject({ lead: 'FRONT GROUP (30)', detail: 'you are P14, 30 m from the front' });
    expect(describeFinale({ ...g, toHeadM: 10 }, 900)?.detail).toBe('hold the wheel');
    expect(describeFinale({ ...g, toHeadM: 10 }, 177)?.detail).toBe('you are P14, 10 m from the front');
  });

  it('names the gap to the bunch once', () => {
    const clear = { ...createNextActionInput(), spot: { kind: 'clear' as const, bunchSec: 5 } };
    expect(pickNextAction(clear)?.detail).toContain('bunch 5s back');
    expect(pickNextAction({ ...clear, isGapShown: true })?.detail).not.toContain('bunch');
  });

  it('builds the effort uphill instead of waiting for the last 60 metres', () => {
    const coach = createSprintCoach();
    const at = (finishM: number, o = {}) => updateSprintCoach(coach, {
      elapsedSec: 100 - finishM / 5, finishM, intermediateM: Infinity, speedMs: 4.5, gradePct: 9, powerW: 380, ftp: 361, companyCount: 12, groupPlace: 14, hasWheelAhead: true, ...o,
    });
    expect(at(700)).toBe('move_up');
    expect(at(500, { isFrontGone: true })).toBeNull(); // nobody to move up to, and no wheel worth looking for uphill
    expect(at(190)).toBe('wind_up');
    expect(at(60)).toBe('go');
  });

  it('keeps the words of the pill for four seconds while the numbers move', () => {
    const hold = new SituationHold();
    const s = (lead: string) => ({ lead, detail: '', tone: 'neutral' as const });
    hold.update(s('YOUR GROUP (4)'), 10);
    expect(hold.update(s('YOUR GROUP (5)'), 11)?.lead).toBe('YOUR GROUP (5)');
    expect(hold.update(null, 12)?.lead).toBe('YOUR GROUP (5)');
    expect(hold.update(null, 14.1)).toBeNull();
  });
});
