import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, CalendarEvent, EDITION_COUNT, getSeasonCalendar } from '../../data/seasonCalendar';
import { RETIRED_RACES } from '../../data/retiredRaces';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, PlotKind, RaceResultRecord, TeamTier } from '../../types/game';
import * as Career from '../career';
import { terrainOf } from '../raceCatalog';
import { isPlotFor, RECON_TEXT } from '../racePlot';
import { careerCalendar } from '../seasonRaces';

type Old = [name: string, course: string];
/** Seasons as earlier versions held them: iteration, level, calendarVariant, races. */
const OLD_SEASONS: [number, TeamTier, number, Old[]][] = [
  [91, 'proteam', 0, [['Tour of Denmark — Stage 1', 'polder-crosswind'], ['Ardennes Classic Pro', 'mur-classic'], ['Chrono de la Côte Prologue (TT)', 'coastal-chrono-tt'], ['Grand Boulevard Pro Classic', 'vineyard-rolling'], ['Grand Prix des Ardennes Pro', 'ardennes-vejle-hills']]],
  [91, 'worldtour', 1, [['North Sea Dyke Race', 'polder-crosswind'], ['Ardennes Wall Classic', 'mur-classic'], ['Stage 1: Hill Time Trial', 'hilly-chrono'], ['Stage 2: Vineyard Roads', 'vineyard-rolling'], ["Stage 3: Queen Stage Alpe d'Huez", 'tdf-alpe-dhuez']]],
  [101, 'proteam', 1, [['Cobbled Classic Pro', 'pave-classic'], ['Ardennes Classic Pro', 'mur-classic'], ['Vineyard Pro Race', 'vineyard-rolling'], ['Canal Classic Pro', 'canal-cobbles'], ['Grand Prix des Ardennes Pro', 'ardennes-vejle-hills']]],
  [101, 'proteam', 3, [['White Roads Pro', 'white-roads'], ['Ardennes Classic Pro', 'mur-classic'], ['Sunflower Pro Classic', 'sunflower-sprint'], ['Vineyard Pro Race', 'vineyard-rolling'], ['Autumn Lake Pro', 'autumn-lakes']]],
  [101, 'continental', 2, [['Sunflower GP', 'sunflower-sprint'], ['Circuit of the Green Hills', 'green-walls'], ['Canal Stones GP', 'canal-cobbles'], ['Vineyard GP', 'vineyard-rolling'], ['Autumn Lake GP', 'autumn-lakes']]],
  [113, 'worldtour', 3, [['North Sea Dyke Race', 'polder-crosswind'], ['Ardennes Wall Classic', 'mur-classic'], ['Stage 1: White Roads', 'white-roads'], ['Stage 2: Along the Riviera', 'riviera-capes'], ["Stage 3: Queen Stage Alpe d'Huez", 'tdf-alpe-dhuez']]],
  [124, 'proteam', 1, [['Cobbled Classic Pro', 'pave-classic'], ['Flanders Bergs Pro Classic', 'flanders-bergs'], ['Vineyard Pro Race', 'vineyard-rolling'], ['Canal Classic Pro', 'canal-cobbles'], ['Col du Tourmalet Pro', 'pyrenees-tourmalet']]],
];

function oldSave(iteration: number, tier: TeamTier, variant: number, races: Old[], ridden: number): CareerState {
  const start = Career.createInitialCareer('Old Rider', 'DEN');
  const { seasonRaces: _, calendarEditions, ...signed } = Career.applyContract(start, Career.generateContractOffers(start)[0]);
  const ids = getSeasonCalendar(tier, 0).map((e) => e.id);
  const done = races.slice(0, ridden);
  const history = done.map(([stageName], i) => ({ id: `r${i}`, stageId: ids[i], stageName, tier, position: i + 2, timeSec: 1800, seasonNumber: variant + 1, objectivesCompleted: [] }) as unknown as RaceResultRecord);
  // Last season's race under the same id has another name and must not be taken for this one
  const lastYear = { ...history[0], id: 'old', seasonNumber: variant, stageName: 'Skagen Coastal GP' };
  return careerStorage.importJson(JSON.stringify({
    ...signed, ...(iteration >= 100 ? { calendarEditions } : {}), seasonTier: tier, seasonNumber: variant + 1, calendarVariant: variant,
    calendarIndex: Math.min(ridden, 4), seasonCompleted: ridden === 5,
    calendarResults: Object.fromEntries(done.map((_race, i) => [ids[i], { eventId: ids[i], position: i + 2, completedAt: '', objectivesCompleted: [] }])),
    history: ridden > 0 ? [...history].reverse().concat(lastYear) : [],
    raceRecords: Object.fromEntries(done.map(([name], i) => [name, { starts: 1, wins: 0, best: i + 2, bestYear: 2026, lastWinner: null, lastYear: 2026 }])),
  }));
}

const spelledToday = (name: string) => name.replace(' — ', ', ');

describe('a season that began before the calendar changed', () => {
  it('shows the races that were ridden, and never brings one course twice', () => {
    for (const [iteration, tier, variant, races] of OLD_SEASONS)
      for (let ridden = 0; ridden <= 5; ridden++) {
        const label = `iteration ${iteration} ${tier} ${variant} after ${ridden}`;
        const c = oldSave(iteration, tier, variant, races, ridden);
        const now = careerCalendar(c);
        expect(now.slice(0, ridden).map((e): Old => [e.name, e.baseStageId]), label).toEqual(races.slice(0, ridden).map(([n, id]) => [spelledToday(n), id]));
        expect(new Set(now.map((e) => e.baseStageId)).size, label).toBe(5);
        for (const e of now.slice(ridden)) expect(e.format, label).toBe('road');
        for (const e of now.slice(0, ridden)) expect(c.raceRecords[e.name]?.starts, `${label} ${e.name}`).toBe(1);
      }
  });

  it('gives back the canal race when the vineyard was ridden the race before', () => {
    const [iteration, tier, variant, races] = OLD_SEASONS[6];
    expect(careerCalendar(oldSave(iteration, tier, variant, races, 3)).map((e) => e.name)[3]).toBe('Canal Classic Pro');
  });

  it('keeps what the recon found when it can still happen, and nothing that cannot', () => {
    const [iteration, tier, variant, races] = OLD_SEASONS[6];
    for (const plot of Object.keys(RECON_TEXT) as PlotKind[]) {
      const { seasonRaces: _, ...before } = oldSave(iteration, tier, variant, races, 2);
      const c = careerStorage.importJson(JSON.stringify({ ...before, recon: { eventId: 'pro-3-chrono', plot } }));
      const stage = buildStageFromCalendarEvent(careerCalendar(c)[2]);
      expect(isPlotFor(stage, c.recon!.plot), plot).toBe(true);
      if (isPlotFor(stage, plot)) expect(c.recon!.plot).toBe(plot);
    }
  });

  it('is fixed once, and the next contract starts on the calendar of today', () => {
    const [iteration, tier, variant, races] = OLD_SEASONS[6];
    const c = oldSave(iteration, tier, variant, races, 5);
    expect(careerStorage.importJson(careerStorage.exportJson(c)).seasonRaces).toEqual(c.seasonRaces);
    const next = Career.startNextSeason(c);
    expect(next.seasonRaces).toBeUndefined();
    const signed = Career.applyContract(next, Career.generateContractOffers(next)[0]);
    expect(careerCalendar(signed)).toEqual(getSeasonCalendar(signed.seasonTier, signed.calendarVariant));
    expect(signed.seasonRaces?.races).toHaveLength(5);
  });
});

describe('a season under way', () => {
  it('keeps its races when the calendar in the game changes', () => {
    const c = Career.createInitialCareer('New Rider', 'DEN');
    const signed = Career.applyContract(c, Career.generateContractOffers(c)[0]);
    const other: CalendarEvent[] = signed.seasonRaces!.races.map((e, i) => (i === 3 ? { ...e, name: 'A race of its own', baseStageId: 'two-passes' } : e));
    const kept = careerStorage.importJson(JSON.stringify({ ...signed, seasonRaces: { ...signed.seasonRaces!, races: other } }));
    expect(careerCalendar(kept)[3].name).toBe('A race of its own');
    expect(buildStageFromCalendarEvent(careerCalendar(kept)[3]).biome).toBe('alpine');
  });

  it('falls back to the calendar when what was kept cannot be read', () => {
    const c = Career.createInitialCareer('New Rider', 'DEN');
    const signed = Career.applyContract(c, Career.generateContractOffers(c)[0]);
    const broken = { ...signed, seasonRaces: { ...signed.seasonRaces, races: [{ id: 'x' }] } };
    expect(careerCalendar(careerStorage.importJson(JSON.stringify(broken)))).toEqual(getSeasonCalendar('continental', 0));
  });
});

describe('races that left the calendar', () => {
  it('are known by land, and none of them is still on it under that id', () => {
    for (const r of RETIRED_RACES) {
      expect(terrainOf(r.name), r.name).not.toBeNull();
      for (let v = 0; v < EDITION_COUNT; v++) expect(getSeasonCalendar(r.tier, v).some((e) => e.id === r.id && e.name === r.name)).toBe(false);
    }
    expect(terrainOf('Tour of Denmark — Stage 1')).toBe(terrainOf('Tour of Denmark, Stage 1'));
  });
});
