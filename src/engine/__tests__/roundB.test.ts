import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, EDITION_COUNT, getSeasonCalendar } from '../../data/seasonCalendar';
import { STAGES } from '../../data/stages';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, CoachObjective, RaceResultEntry, TeamTier } from '../../types/game';
import * as Career from '../career';
import { planStageObjectives } from '../objectives';
import { editionMemory } from '../champion';
import { earnings } from '../rewardLines';
import { selectStartListEntries } from '../startList';

const sign = (c: CareerState = Career.createInitialCareer('Test Rider', 'DEN')) => {
  const offer = Career.generateContractOffers(c).find((o) => o.minReputation <= c.reputation)!;
  return Career.applyContract(c, offer);
};
const calendarOf = (c: CareerState) => getSeasonCalendar(c.seasonTier, c.calendarVariant);

function race(c: CareerState, position: number, done = false) {
  const stage = buildStageFromCalendarEvent(calendarOf(c)[c.calendarIndex]);
  const order = selectStartListEntries(stage, c.teamId).map((e) => ({
    riderId: e.rider.id, name: e.rider.name, teamId: e.team.id, teamCode: e.team.code, isPlayer: false, isTeammate: e.isTeammate,
  }));
  order.splice(position - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'YOU', isPlayer: true, isTeammate: false });
  const results: RaceResultEntry[] = order.map((r, i) => ({
    ...r, nationality: 'X', avgWatts: 210, sprintPoints: 0, komPoints: 0, position: i + 1, timeSec: 1800 + i, gapSec: i,
  }));
  const objectives: CoachObjective[] = planStageObjectives(stage, c).map((o) => ({ ...o, completed: done }));
  return { stage, results, objectives, ...Career.applyRaceCompletion(c, stage, results, objectives, 800) };
}
const season = (c: CareerState, place: number, done = true) => {
  while (!c.seasonCompleted) c = race(c, place, done).career;
  return c;
};

describe('calendar that changes', () => {
  it('keeps ids and dates, swaps the courses and only uses known ones', () => {
    for (const tier of ['continental', 'proteam', 'worldtour'] as TeamTier[]) {
      const [even, odd] = [getSeasonCalendar(tier), getSeasonCalendar(tier, 1)];
      expect(odd.map((e) => [e.id, e.dateLabel, e.format])).toEqual(even.map((e) => [e.id, e.dateLabel, e.format]));
      expect(odd.filter((e, i) => e.name !== even[i].name)).toHaveLength({ continental: 3, proteam: 3, worldtour: 5 }[tier]);
      expect(getSeasonCalendar(tier, EDITION_COUNT)).toBe(even);
      for (const e of odd) {
        expect(STAGES.some((s) => s.id === e.baseStageId)).toBe(true);
        expect(buildStageFromCalendarEvent(e).format).toBe(STAGES.find((s) => s.id === e.baseStageId)!.format);
      }
    }
  });

  it('leaves an older season under way on its calendar and changes the next one', () => {
    const { calendarVariant: _v, raceRecords: _r, bigRaceId: _b, demandLevel: _d, ...old } = race(race(sign(), 8).career, 3).career;
    const c = careerStorage.importJson(JSON.stringify(old));
    expect(c).toMatchObject({ calendarVariant: 0, bigRaceId: null, demandLevel: 0, calendarIndex: 2 });
    expect(c.raceRecords['Skagen Coastal GP']).toMatchObject({ starts: 1, wins: 0, best: 8, bestYear: 2026, lastWinner: null });
    const next = Career.startNextSeason(season(c, 8));
    expect(next.calendarVariant).toBe(1);
  });

  it('completes the Tour on the other courses, across a save', () => {
    let c = sign({ ...Career.createInitialCareer(), reputation: 900, seasonTier: 'worldtour', seasonNumber: 4, calendarVariant: 1 });
    expect(c.seasonTier).toBe('worldtour');
    c = race(race(c, 9).career, 9).career;
    c = Career.startMiniTour(c, ['wt-3-tdf-1', 'wt-4-tdf-2', 'wt-5-tdf-3']);
    c = race(c, 2).career;
    c = careerStorage.importJson(careerStorage.exportJson(c));
    c = race(race(c, 2).career, 2).career;
    expect(c.seasonCompleted).toBe(true);
    expect(c.miniTour!.active).toBe(false);
    expect(c.miniTour!.standings.player.stagesDone).toBe(3);
    expect(c.totals.tours).toBe(1);
  });
});

const memory = (c: CareerState) => editionMemory(c, { id: 'conti-1-skagen', name: 'Skagen Coastal GP' });

describe('races that remember', () => {
  it('tells what happened last time and marks a better place', () => {
    let c = sign();
    expect(memory(c)).toBeNull();
    const first = race(c, 8);
    expect(first.record.previousBest).toBeUndefined();
    c = first.career;
    const winner = first.results[0].name;
    expect(memory({ ...c, seasonNumber: 3, calendarIndex: 0, calendarResults: {} })).toMatch(new RegExp(`^${winner} won this race in 2026.*, and you were 8th\\. .* is back with number 1\\.$`));
    const saved = careerStorage.importJson(careerStorage.exportJson(c));
    expect(saved.raceRecords).toEqual(c.raceRecords);
    const again = { ...c, seasonNumber: 3, calendarIndex: 0, calendarResults: {} };
    const won = race(again, 1);
    expect(won.record.previousBest).toBe(8);
    expect(won.career.raceRecords['Skagen Coastal GP']).toMatchObject({ starts: 2, wins: 1, best: 1, bestYear: 2028 });
    expect(memory({ ...won.career, seasonNumber: 5 })).toMatch(/^You won this race in 2028.* ahead of .*\. You start with number 1\.$/);
    const lost = race({ ...again, seasonNumber: 5, raceRecords: won.career.raceRecords }, 6);
    expect(lost.record.previousBest).toBeUndefined();
    expect(memory({ ...lost.career, seasonNumber: 7 })).toMatch(new RegExp(`^${lost.results[0].name} won this race in 2030`));
  });
});

describe('the big race', () => {
  it('gives one more day and half more for the place, and nothing more for the rest', () => {
    const c = sign();
    expect(Career.pickBigRace(c, 'conti-1-skagen')).toBe(c); // the day before it is already gone
    const picked = Career.pickBigRace(c, 'conti-2-ardennes');
    expect(Career.pickBigRace(picked, 'conti-3-kattegat-wind').bigRaceId).toBe('conti-3-kattegat-wind');
    const [plain, big] = [race(c, 9).career, race(picked, 9).career];
    expect([plain.trainingDaysLeft, big.trainingDaysLeft]).toEqual([2, 3]);
    expect(Career.bigRaceChoices(big)).toEqual([]);
    expect(Career.pickBigRace(big, 'conti-5-isere')).toBe(big);

    const a = race(plain, 2, true);
    const b = race(big, 2, true);
    const place = (r: typeof a.record, k: 'Sp' | 'Rep') => r[`earned${k}`] - r[`obj${k}`]!;
    const fee = c.contract!.salaryPerRace;
    expect(place(b.record, 'Sp')).toBe(Math.round(place(a.record, 'Sp') * 1.5));
    expect(place(b.record, 'Rep')).toBe(Math.round(place(a.record, 'Rep') * 1.5));
    expect(b.record.earnedCash - b.record.objCash! - fee).toBe(Math.round((a.record.earnedCash - a.record.objCash! - fee) * 1.5));
    expect(b.record.objCash).toBe(a.record.objCash);
    expect(b.record.trustDelta! - a.record.trustDelta!).toBe(5);
    expect(b.career.trainingDaysLeft).toBe(2);

    const lines = earnings(big, b.objectives, { ...b.record, challengeSteps: [] });
    expect(lines.map((l) => l.label)).toContain('2nd place in your big race');
    expect(lines.reduce((s, l) => s + l.cash, 0)).toBe(b.record.earnedCash);
    expect(lines.reduce((s, l) => s + l.sp, 0)).toBe(b.record.earnedSp);
    expect(lines.reduce((s, l) => s + l.rep, 0)).toBe(b.record.earnedRep);
    expect(Career.startNextSeason(season(b.career, 9)).bigRaceId).toBeNull();
  });
});

describe('demands that grow', () => {
  it('rise over six good seasons, pay more, and ease after a bad year', () => {
    let c = Career.createInitialCareer('Test Rider', 'DEN');
    const seen: { tier: TeamTier; level: number; goals: Record<string, number>; cash: number }[] = [];
    for (let s = 1; s <= 6; s++) {
      // A proven rider is now asked as captain or helper, which have goals of their own, so take a free role to compare years
      const offer = Career.generateContractOffers(c).find((o) => o.minReputation <= c.reputation)!;
      c = Career.applyContract(c, s < 3 ? offer : { ...offer, role: 'free_role' });
      expect(c.contract).not.toBeNull();
      seen.push({ tier: c.seasonTier, level: c.demandLevel, goals: Object.fromEntries(c.seasonGoals.map((g) => [g.kind, g.target])), cash: c.seasonGoals[0].rewardCash });
      c = Career.startNextSeason(season(c, s === 6 ? 40 : 1, s !== 6));
    }
    expect(seen.map((s) => s.tier)).toEqual(['continental', 'proteam', 'worldtour', 'worldtour', 'worldtour', 'worldtour']);
    expect(seen.map((s) => s.level)).toEqual([0, 0, 0, 1, 2, 3]);
    expect(seen[2].goals).toEqual({ top10s: 2, team_podiums: 2, season_rank: 15 });
    expect(seen[3].goals).toEqual({ top10s: 3, team_podiums: 2, season_rank: 10 });
    expect(seen[4].goals).toEqual({ top10s: 4, podiums: 1, season_rank: 5 });
    expect(seen[5].goals).toEqual({ top10s: 4, podiums: 1, season_rank: 3 });
    expect(seen[4].cash).toBeGreaterThan(seen[2].cash * 1.4);
    expect(sign(c).demandLevel).toBe(2);
  });

  it('leaves out teams two levels down', () => {
    const c = { ...Career.createInitialCareer(), reputation: 900, seasonTier: 'worldtour' as const };
    expect(Career.generateContractOffers(c).some((o) => o.minReputation < 100)).toBe(false);
  });
});
