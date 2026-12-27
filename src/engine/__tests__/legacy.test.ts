import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { CareerState, RaceRecord, RaceResultRecord, SeasonHistoryEntry } from '../../types/game';
import { careerStorage } from '../../storage/careerStorage';
import { createInitialCareer } from '../career';
import { LEGACY_GOALS, legacyViews, nearestGoals, payLegacy, readLegacy, titleOf, wayOfWinning, wearTitle } from '../legacy';
import { terrainOf } from '../raceCatalog';

const base = (p: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), ...p });
const won = (wins: number): RaceRecord => ({ starts: wins, wins, best: 1, bestYear: 2026, lastWinner: null, lastYear: 2026 });
const season = (seasonNumber: number, p: Partial<SeasonHistoryEntry> = {}) => ({ seasonNumber, year: 2025 + seasonNumber, tier: 'worldtour', teamId: 'uae', role: 'leader', rank: 4, points: 1, races: 5, wins: 0, podiums: 0, top10s: 0, goalsMet: 0, goalsTotal: 3, reputation: 1, reputationGained: 1, ...p }) as SeasonHistoryEntry;
const reload = (c: unknown) => careerStorage.importJson(JSON.stringify(c));

/** One race name for each kind of land. */
function oneOfEach(): string[] {
  const names = new Map<string, string>();
  for (const tier of ['continental', 'proteam', 'worldtour'] as const) for (const v of [0, 1]) for (const e of getSeasonCalendar(tier, v)) names.set(terrainOf(e.name)!, e.name);
  return [...names.values()];
}

describe('legacy', () => {
  it('pays a goal once and never takes progress back', () => {
    const names = oneOfEach();
    expect(names).toHaveLength(4);
    const some = payLegacy(base({ raceRecords: { [names[0]]: won(1), [names[1]]: won(1) } })).career;
    expect(some.legacy.lands).toEqual({ best: 2 });
    const all = payLegacy({ ...some, raceRecords: Object.fromEntries(names.map((n) => [n, won(1)])) });
    expect(all.reached).toEqual(['lands']);
    expect(all.career.skillPoints).toBe(some.skillPoints + LEGACY_GOALS.find((g) => g.id === 'lands')!.sp!);
    expect(titleOf(all.career)).toBe('The All-Rounder');
    expect(payLegacy(all.career).career).toBe(all.career);
    expect(legacyViews({ ...all.career, raceRecords: {} }).find((v) => v.goal.id === 'lands')).toMatchObject({ value: 4, season: 1 });
  });

  it('gives an old save credit for what it has done, once', () => {
    const history = [1, 2, 3].map((n) => ({ id: `r${n}`, stageId: 'x', stageName: oneOfEach()[0], tier: 'continental', position: 1, timeSec: 900, avgWatts: 1, maxWatts: 1, seasonNumber: n, isBigRace: true })) as unknown as RaceResultRecord[];
    const old: Record<string, unknown> = { ...base({ seasonNumber: 7, history, seasonHistory: [6, 5, 4, 3, 2, 1].map((n) => season(n, { rank: n > 1 ? 1 : 4, wins: 1 })) }) };
    for (const k of ['legacy', 'winWays', 'title']) delete old[k];
    const c = reload(old);
    expect(c.legacy.loyal.season).toBe(7);
    expect(c.legacy.champion.season).toBe(7);
    expect(c.ownedPaints).toContain('champion-ice');
    expect(c.legacy.bigday).toEqual({ best: 3 });
    expect(c.winWays).toHaveLength(1);
    const again = reload(c);
    expect([again.skillPoints, again.legacy, again.news.length]).toEqual([c.skillPoints, c.legacy, c.news.length]);
  });

  it('counts the leader’s jersey within one season only', () => {
    const jersey = (seasons: number[]) => legacyViews(base({ history: seasons.map((s, i) => ({ id: `${i}`, tier: 'worldtour', seasonNumber: s, seasonLead: 'kept', position: 4 })) as unknown as RaceResultRecord[] })).find((v) => v.goal.id === 'jersey')!.value;
    expect(jersey([1, 1, 1, 2, 2])).toBe(3);
    expect(jersey([2, 2, 2, 2, 2])).toBe(5);
  });

  it('tells a climb from a bunch sprint and a break', () => {
    const stage = (id: string) => buildStageFromCalendarEvent(getSeasonCalendar('worldtour', 0).find((e) => e.id === id)!);
    const field = (gap: number) => Array.from({ length: 30 }, (_, i) => ({ timeSec: 1000 + (i > 3 ? gap : 0) }));
    expect(wayOfWinning(stage('wt-5-tdf-3'), field(0))).toBe('climb');
    expect(wayOfWinning(stage('wt-4-tdf-2'), field(1))).toBe('bunch');
    expect(wayOfWinning(stage('wt-4-tdf-2'), field(20))).toBe('break');
  });

  it('lets him wear only titles he has', () => {
    const c = base({ legacy: { lands: { best: 4, season: 2 }, ways: { best: 1 } } });
    expect(wearTitle(c, 'ways')).toBe(c);
    const worn = wearTitle(c, 'lands');
    expect(titleOf(worn)).toBe('The All-Rounder');
    expect(titleOf(wearTitle(worn, 'lands'))).toBeNull();
    expect(reload({ ...c, title: 'ways' }).title).toBeNull();
  });

  it('remembers which steps of the young rider are done, not just how many', () => {
    const rider = (level: number, best: number | null) => ({ id: 'talent-emil', level, races: 9, best });
    const doneOf = (c: CareerState) => legacyViews(c).find((v) => v.goal.id === 'mentor')!.steps!.filter((s) => s.done).map((s) => s.label);
    const first = payLegacy(base({ protege: rider(5, 8) })).career;
    expect(doneOf({ ...first, protege: rider(1, null) })).toEqual(['A top 10 for him', 'Level 5']);
    // The next one wins at once: that is all four, so it is paid
    const all = payLegacy({ ...first, protege: rider(1, 1) });
    expect(all.reached).toContain('mentor');
    // A save from before holds only the count
    const old = base({ legacy: { mentor: { best: 3 } }, protege: rider(4, 1) });
    expect(doneOf(old)).toEqual(['A top 10 for him', 'A podium', 'A win']);
    expect(payLegacy(old).reached).not.toContain('mentor');
    const moved = payLegacy(base({ legacy: { mentor: { best: 2 } }, protege: rider(1, null) }));
    expect(doneOf(moved.career)).toEqual(['A top 10 for him', 'Level 5']);
    expect(payLegacy(moved.career).career).toBe(moved.career);
    expect(readLegacy(JSON.parse(JSON.stringify(moved.career.legacy)))).toEqual(moved.career.legacy);
  });

  it('shows a new rider the three goals he is closest to', () => {
    const views = legacyViews(base({ winWays: ['bunch', 'climb'] }));
    const near = nearestGoals(views, 3);
    expect(near).toHaveLength(3);
    expect(near.map((v) => v.goal.id)).toContain('ways');
  });
});
