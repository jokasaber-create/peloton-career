import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, RaceRecord, RaceResultEntry } from '../../types/game';
import * as Career from '../career';
import { defendingChampion, editionMemory } from '../champion';
import { CourseSpline } from '../CourseSpline';
import { getRaceDirector } from '../raceDirector';
import { buildStartList, selectStartListEntries } from '../startList';

const RACE = 'North Sea WorldTour Classic';
const eventOf = (c: CareerState, i = 0) => buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier, c.calendarVariant)[i]);

function worldTour(over: Partial<CareerState> = {}): CareerState {
  const c = { ...Career.createInitialCareer('Test Rider', 'DEN'), seasonTier: 'worldtour' as const, reputation: 900, seasonNumber: 5, calendarVariant: 4, ...over };
  return Career.applyContract(c, Career.generateContractOffers(c).find((o) => o.teamId === 'ineos')!);
}

const edition = (winnerId: string, name: string, place: number, year = 2028): RaceRecord => ({
  starts: 1, wins: winnerId === 'player' ? 1 : 0, best: place, bestYear: year, lastWinner: name, lastYear: year,
  last: { winnerId, runnerUp: 'Mads Pedersen', gapSec: 12, way: 'break', place },
});

function race(c: CareerState, place: number) {
  const stage = eventOf(c, c.calendarIndex);
  const others = selectStartListEntries(stage, c.teamId).map(({ team, rider }) => ({ riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, isPlayer: false }));
  others.splice(place - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'X', isPlayer: true });
  const results = others.map((r, i) => ({ ...r, position: i + 1, timeSec: 1000 + i * 5, gapSec: i * 5, avgWatts: 200, sprintPoints: 0, komPoints: 0 })) as unknown as RaceResultEntry[];
  return Career.applyRaceCompletion(c, stage, results, [], 800);
}

describe('the defending champion', () => {
  it('is whoever won it last time, however many years ago that was', () => {
    // The first WorldTour classic is held in every other season
    const c = worldTour({ seasonNumber: 7, calendarVariant: 6, raceRecords: { [RACE]: edition('player', 'Test Rider', 1, 2030) } });
    expect(defendingChampion(c, eventOf(c))).toMatchObject({ riderId: 'player', year: 2030, of: 'race' });
    expect(defendingChampion(c, eventOf(c, 1))).toBeNull();
  });

  it('is nobody when the race was held without the player in between', () => {
    const c = worldTour({ seasonNumber: 7, calendarVariant: 6, raceRecords: { [RACE]: edition('player', 'Test Rider', 1, 2028) } });
    expect(defendingChampion(c, eventOf(c))).toBeNull();
    expect(editionMemory(c, eventOf(c))).toContain('in 2028, when you last rode it');
  });

  it('starts with number 1, and the player gets his number', () => {
    const c = worldTour({ raceRecords: { [RACE]: edition('apt-1', 'Mathieu van der Poel', 7) } });
    const stage = eventOf(c);
    const riders = buildStartList({ stage, career: c, spline: new CourseSpline(stage, 0.3), seed: 7 });
    const number = (id: string) => { const r = riders.find((x) => x.id === id)!; return r.raceNumber ?? r.bibNumber; };
    expect(number('apt-1')).toBe(1);
    expect(new Set(riders.map((r) => r.raceNumber ?? r.bibNumber)).size).toBe(riders.length);
    expect(getRaceDirector(riders)!.mark.champion).toBeNull();
    expect(editionMemory(c, stage, new Set(riders.map((r) => r.id)))).toBe('Mathieu van der Poel won this race in 2028, and you were 7th. Van der Poel is back with number 1.');
    expect(editionMemory(c, stage, new Set())).toContain('is not at the start this time');
    const fresh = buildStartList({ stage, career: worldTour(), spline: new CourseSpline(stage, 0.3), seed: 7 });
    expect(fresh.some((r) => (r.raceNumber ?? r.bibNumber) === 1)).toBe(false);
  });

  it('makes a player who defends a marked man, with the same riders at the same strength', () => {
    const stage = eventOf(worldTour());
    const field = (c: CareerState) => buildStartList({ stage, career: c, spline: new CourseSpline(stage, 0.3), seed: 7 });
    const champion = field(worldTour({ raceRecords: { [RACE]: edition('player', 'Test Rider', 1) } }));
    const other = field(worldTour());
    expect(getRaceDirector(champion)!.mark).toMatchObject({ champion: 'race', weight: 0.5, man: -1 });
    expect(champion.find((r) => r.isPlayer)!.bibNumber).toBe(1);
    expect(champion.map((r) => [r.id, r.aiScale, r.wPrimeMaxJ])).toEqual(other.map((r) => [r.id, r.aiScale, r.wPrimeMaxJ]));
  });

  it('remembers a title that was defended, through a save', () => {
    const c = worldTour({ raceRecords: { [RACE]: edition('player', 'Test Rider', 1) } });
    const won = race(c, 1);
    expect(won.record.defence).toBe('race');
    const saved = careerStorage.importJson(careerStorage.exportJson(won.career));
    expect(saved.raceRecords[RACE]).toMatchObject({ defended: [2030], last: { winnerId: 'player', place: 1, gapSec: 5 } });
    const lost = race(c, 3);
    expect(lost.record.defence).toBeUndefined();
    expect(lost.career.raceRecords[RACE].defended).toBeUndefined();
  });

  it('reads the champion from an older record', () => {
    const { last: _l, ...old } = edition('player', 'Test Rider', 1);
    const mine = worldTour({ raceRecords: { [RACE]: old } });
    expect(defendingChampion(mine, eventOf(mine))?.riderId).toBe('player');
    const his = worldTour({ raceRecords: { [RACE]: { ...old, best: 4, lastWinner: 'Mathieu van der Poel' } } });
    expect(defendingChampion(his, eventOf(his))?.riderId).toBe('apt-1');
  });

  it('has one Tour champion for all three stages', () => {
    const c = worldTour({ tourRecord: { starts: 1, best: 4, bestYear: 2029, champion: { riderId: 'uae-1', name: 'Tadej Pogačar', year: 2029 } } });
    for (const i of [2, 3, 4]) expect(defendingChampion(c, eventOf(c, i))).toMatchObject({ riderId: 'uae-1', of: 'tour' });
    const before = worldTour({ tourRecord: { starts: 1, best: 1, bestYear: 2028 } });
    expect(defendingChampion(before, eventOf(before, 2))).toBeNull();
  });
});
