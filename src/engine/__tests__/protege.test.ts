import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, SEASON_CALENDARS } from '../../data/seasonCalendar';
import { RIDERS_2026 } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, RaceResultEntry } from '../../types/game';
import { applyRaceCompletion, createInitialCareer, startMiniTour } from '../career';
import { CourseSpline } from '../CourseSpline';
import { buildStartList } from '../pelotonAI';
import { pickProtege, raiseProtege, TALENTS } from '../protege';
import { getRaceDirector } from '../raceDirector';
import { moneyTarget, saveFor } from '../upgrades';

const base = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), seasonNumber: 2, ...over });
const road = buildStageFromCalendarEvent(SEASON_CALENDARS.continental[0]);
const spline = new CourseSpline(road, 0.25);
const list = (career: CareerState, stage = road) => buildStartList({ stage, career, spline, seed: 31 });
const results = (career: CareerState, protegePlace: number): RaceResultEntry[] =>
  [...list(career)].sort((a, b) => Number(b.id === career.protege?.id) - Number(a.id === career.protege?.id)).map((r, i, all) => ({
    ...r, riderId: r.id, position: i === 0 ? protegePlace : i < protegePlace ? i : i + 1, timeSec: 1000 + i, gapSec: i, avgWatts: 200, total: all.length,
  })) as unknown as RaceResultEntry[];

describe('young teammate', () => {
  it('is picked after season 1, never carries a real name and is not picked during the Tour', () => {
    for (const t of TALENTS) expect(RIDERS_2026.some((r) => r.name === t.name || r.id === t.id)).toBe(false);
    expect(pickProtege(base({ seasonNumber: 1 }), TALENTS[0].id).protege).toBeNull();
    expect(pickProtege(startMiniTour(base()), TALENTS[0].id).protege).toBeNull();
    expect(pickProtege(base(), TALENTS[0].id).protege).toEqual({ id: TALENTS[0].id, level: 1, races: 0, best: null });
  });

  it('takes the last teammate’s place and ratings, on every team, in road races only', () => {
    const c = pickProtege(base(), TALENTS[0].id);
    for (const teamId of ['coloquick', 'visma-dev']) {
      const before = list(base({ teamId }));
      const now = list({ ...c, teamId });
      expect(now.length).toBe(before.length);
      const at = now.findIndex((r) => r.id === TALENTS[0].id);
      expect(now[at].isTeammate).toBe(true);
      expect(now[at].ratings).toEqual(before[at].ratings);
      expect(now[at].wPrimeMaxJ).toBe(before[at].wPrimeMaxJ);
      expect(now.map((r) => r.aiScale)).toEqual(before.map((r) => r.aiScale));
    }
    const tt = buildStageFromCalendarEvent(SEASON_CALENDARS.continental[2]);
    expect(list(c, tt).some((r) => r.id === TALENTS[0].id)).toBe(false);
  });

  it('grows with money and races', () => {
    let c = { ...pickProtege(base({ cash: 20000 }), TALENTS[1].id) };
    expect(raiseProtege(c)).toBe(c);
    c = saveFor({ ...c, protege: { ...c.protege!, races: 30 } }, { kind: 'teammate', id: 'protege' });
    expect(moneyTarget(c)).toMatchObject({ price: 1000, isPicked: true });
    const plain = list(c).find((r) => r.id === TALENTS[1].id)!;
    const reserve: number[] = [];
    const chasers: number[] = [];
    for (let i = 0; i < 4; i++) {
      c = raiseProtege(c);
      const riders = list(c);
      reserve.push(riders.find((r) => r.id === TALENTS[1].id)!.wPrimeMaxJ / plain.wPrimeMaxJ);
      chasers.push(getRaceDirector(riders)!.extraChasers);
      if (i === 3) expect(riders.find((r) => r.id === TALENTS[1].id)!.ratings.flat).toBe(plain.ratings.flat + 8);
    }
    expect(chasers).toEqual([0, 1, 1, 1]);
    expect(reserve[0]).toBeCloseTo(1.15);
    expect(reserve[2]).toBeCloseTo(1.3);
    expect([c.protege!.level, c.cash, c.savingFor]).toEqual([5, 20000 - 17500, null]);
    expect(raiseProtege(c)).toBe(c);
  });

  it('counts races together, his best place and his points', () => {
    let c = pickProtege(base(), TALENTS[2].id);
    let done = applyRaceCompletion(c, road, results(c, 9), [], 600);
    expect(done.record.protege).toEqual({ name: TALENTS[2].name, position: 9, isBest: false });
    c = done.career;
    done = applyRaceCompletion(c, road, results(c, 6), [], 600);
    expect(done.record.protege!.isBest).toBe(true);
    expect(done.career.protege).toMatchObject({ races: 2, best: 6 });
    expect(done.career.seasonStandings[TALENTS[2].id].points).toBeGreaterThan(0);
    expect(done.career.rival?.riderId).not.toBe(TALENTS[2].id);
  });

  it('survives a save and is missing from an old one', () => {
    const c = pickProtege(base(), TALENTS[0].id);
    expect(careerStorage.importJson(careerStorage.exportJson(c)).protege).toEqual(c.protege);
    const old = JSON.parse(careerStorage.exportJson(base())).career;
    delete old.protege;
    expect(careerStorage.importJson(JSON.stringify(old)).protege).toBeNull();
  });
});
