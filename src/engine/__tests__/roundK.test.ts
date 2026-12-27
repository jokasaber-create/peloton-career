import { rankFee } from '../standing';
import { describe, expect, it } from 'vitest';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getTeamsByTier, TEAMS_2026 } from '../../data/teamsAndRiders';
import { WORKOUT_CATALOG } from '../../data/workouts';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, RaceResultEntry, SeasonHistoryEntry, TeamTier } from '../../types/game';
import * as Career from '../career';
import { recommendDay } from '../condition';
import { getTourJerseyForRider, selectStartListEntries } from '../startList';
import { roleStance } from '../roles';
import { hasGoldCuffs, leadGap, seasonLeaderId } from '../seasonGoals';
import { raceStakes } from '../stakes';
import { loyaltyText, partPrice, perkOf, yearsWith } from '../teamPerks';
import { moneyTarget, spendPlan } from '../upgrades';

const nextStage = (c: CareerState) => buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier, c.calendarVariant)[c.calendarIndex]);

function signedWith(teamId: string, extra: Partial<CareerState> = {}): CareerState {
  const team = TEAMS_2026.find((t) => t.id === teamId)!;
  const c: CareerState = { ...Career.createInitialCareer('Test Rider', 'DEN'), teamId, seasonTier: team.tier, reputation: 2000, ...extra };
  const offer = Career.generateContractOffers(c).find((o) => o.teamId === teamId)!;
  return Career.applyContract(c, offer);
}

function race(c: CareerState, position: number) {
  const stage = nextStage(c);
  const order = selectStartListEntries(stage, c.teamId, c.protege).map((e) => ({ riderId: e.rider.id, name: e.rider.name, teamId: e.team.id, teamCode: e.team.code, isPlayer: false, isTeammate: e.isTeammate }));
  order.splice(position - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'YOU', isPlayer: true, isTeammate: false });
  const results = order.map((r, i) => ({ ...r, nationality: 'X', avgWatts: 210, sprintPoints: 0, komPoints: 0, position: i + 1, timeSec: 1800 + i, gapSec: i })) as RaceResultEntry[];
  return Career.applyRaceCompletion(c, stage, results, [], 800);
}

const finish = (c: CareerState, position: number) => {
  while (!c.seasonCompleted) c = race(c, position).career;
  return c;
};

const past = (teamId: string, n: number): SeasonHistoryEntry[] =>
  Array.from({ length: n }, (_, i) => ({
    seasonNumber: n - i, year: 2025 + n - i, tier: 'continental' as TeamTier, teamId, role: 'free_role' as const, rank: 9, points: 5, races: 5, wins: 0,
    podiums: 0, top10s: 0, goalsMet: 1, goalsTotal: 3, reputation: 10, reputationGained: 5,
  }));

const entry = (riderId: string, points: number, wins = 0) => ({ riderId, name: riderId, teamCode: 'X', points, wins, isPlayer: riderId === 'player' });

describe('the leader’s jersey', () => {
  it('goes to the first in the standings after one race, and says what the race did to it', () => {
    const c = signedWith('coloquick');
    expect(seasonLeaderId(c)).toBeNull();
    const won = race(c, 1);
    expect(seasonLeaderId(won.career)).toBe('player');
    expect(won.record.seasonLead).toBe('taken');
    expect(won.career.history[0].seasonLead).toBe('taken');
    expect(getTourJerseyForRider('player', won.career)).toBe('leader');
    const kept = race(won.career, 2);
    expect(kept.record.seasonLead).toBe(seasonLeaderId(kept.career) === 'player' ? 'kept' : 'lost');
    const narrow = { ...won.career, seasonStandings: { player: entry('player', 50), other: entry('other', 49) } };
    expect(race(narrow, 1).record.seasonLead).toBe('kept');
    expect(race(narrow, 30).record.seasonLead).toBe('lost');
    expect(race(signedWith('coloquick'), 20).record.seasonLead).toBeUndefined();
  });

  it('breaks ties like the standings do', () => {
    const c = { ...signedWith('coloquick'), seasonStandings: { a: entry('a', 50), player: entry('player', 50, 1) } };
    expect(seasonLeaderId(c)).toBe('player');
    expect(leadGap(c)).toEqual({ isLeading: true, points: 0, other: 'a' });
  });

  it('comes after any Tour jersey', () => {
    const c = signedWith('uae');
    const tour = { riderId: 'player', name: 'x', teamId: 'uae', teamCode: 'X', isPlayer: true, gcTimeSec: 100, sprintPoints: 0, komPoints: 0, stagesDone: 1 };
    const leading: CareerState = {
      ...c, seasonStandings: { player: entry('player', 50) },
      miniTour: { active: true, name: 'T', stageIds: ['a', 'b'], currentStageIdx: 1, standings: { player: tour, b: { ...tour, riderId: 'b', isPlayer: false, gcTimeSec: 110 } } },
    };
    expect(getTourJerseyForRider('player', leading)).toBe('yellow');
    expect(getTourJerseyForRider('b', { ...leading, seasonStandings: { b: entry('b', 50) } })).toBe('leader');
  });

  it('is worn by the champion in race 1 at the same level, and by nobody after promotion', () => {
    const done = finish(signedWith('coloquick', { reputation: 0 }), 1);
    const same = Career.startNextSeason({ ...done, reputation: -5000 });
    expect(same.seasonTier).toBe('continental');
    expect(getTourJerseyForRider('player', same)).toBe('leader');
    expect(hasGoldCuffs(same)).toBe(true);
    const up = Career.startNextSeason({ ...done, reputation: 200 });
    expect(up.seasonTier).toBe('proteam');
    expect(seasonLeaderId(up)).toBeNull();
    expect(seasonLeaderId({ ...same, seasonNumber: same.seasonNumber + 1 })).toBeNull();
  });

  it('is named as a stake when a win could reach it', () => {
    const c = { ...signedWith('coloquick'), seasonGoals: [], role: 'leader' as const, seasonStandings: { a: entry('a', 62), player: entry('player', 50) } };
    expect(raceStakes(c, nextStage(c))).toBe('You are 12 points off the leader’s jersey. A win here is worth 50.');
    const far = { ...c, seasonStandings: { a: entry('a', 101), player: entry('player', 50) } };
    expect(raceStakes(far, nextStage(far))).toBeNull();
  });
});

describe('what a team gives', () => {
  it('is one thing for every team', () => {
    for (const t of TEAMS_2026) expect(perkOf(t.id), t.id).not.toBeNull();
    expect(perkOf(null)).toBeNull();
  });

  it('drilled: a team day before every race, and no such day to choose', () => {
    const c = signedWith('unibet-rose');
    expect(Career.racePrep(c, nextStage(c).id).teamDay).toBe(true);
    expect(Career.offDaysFor({ format: 'road' }, 'unibet-rose')).toEqual(['recon', 'sponsor']);
    expect(Career.applyOffDay(c, 'team')).toBe(c);
  });

  it('scouts: every road race is known beforehand, time trials are not', () => {
    let c = signedWith('rembe-radnet', { seasonTier: 'continental', totals: { ...Career.createInitialCareer().totals, races: 3 } });
    while (!c.seasonCompleted) {
      const stage = nextStage(c);
      expect(Career.racePrep(c, stage.id).plot !== undefined).toBe(stage.format === 'road');
      expect(Career.offDaysFor(stage, c.teamId)).not.toContain('recon');
      const advice = recommendDay(c, stage);
      expect(advice.kind).not.toBe('off');
      c = race(c, 9).career;
    }
  });

  it('workshop: parts cost less wherever a price is named, paint does not', () => {
    const c = signedWith('q365', { cash: 100000 });
    const part = EQUIPMENT_CATALOG.find((e) => e.price > 0)!;
    const price = partPrice(c, part);
    expect(price).toBe(Math.round((part.price * 0.8) / 10) * 10);
    expect(c.cash - Career.purchaseEquipment(c, part.id).cash).toBe(price);
    expect(moneyTarget({ ...c, savingFor: { kind: 'part', id: part.id } })!.price).toBe(price);
    expect(partPrice(signedWith('tudor'), part)).toBe(part.price);
  });

  it('trainers: workouts give half as much again', () => {
    const w = WORKOUT_CATALOG[0];
    const plain = Career.computeWorkoutRewards(signedWith('cofidis'), w, 100, Career.getWorkoutPlannedSec(w));
    const good = Career.computeWorkoutRewards(signedWith('tudor'), w, 100, Career.getWorkoutPlannedSec(w));
    expect(good.skillXp).toBe(Math.round(w.skillXp * 1.5));
    expect(good.skillPoints).toBeGreaterThan(plain.skillPoints);
    expect(good.fitnessDelta).toBe(plain.fitnessDelta);
  });

  it('time: a day more before every road race, the first one too', () => {
    let c = signedWith('totalenergies');
    while (!c.seasonCompleted) {
      expect(c.trainingDaysLeft).toBe(nextStage(c).format === 'tt' ? 2 : 3);
      c = race(c, 9).career;
    }
    expect(signedWith('tudor').trainingDaysLeft).toBe(2);
  });

  it('budget: the fee on the page is the fee that is paid, also in an older save', () => {
    const c = signedWith('uae');
    // His reputation makes him a star, and that is in the fee too
    expect(c.contract!.salaryPerRace).toBe(Math.round(1510 * 1.35 * rankFee(c)));
    expect(careerStorage.importJson(JSON.stringify(c)).contract!.salaryPerRace).toBe(c.contract!.salaryPerRace);
    const old = { ...c, contract: { ...c.contract!, salaryPerRace: 1510, hasBudgetFee: undefined } };
    const loaded = careerStorage.importJson(JSON.stringify(old));
    expect(loaded.contract!.salaryPerRace).toBe(Math.round(1510 * 1.35));
    expect(careerStorage.importJson(JSON.stringify(loaded)).contract!.salaryPerRace).toBe(Math.round(1510 * 1.35));
  });

  it('shows every team that wants the rider at his level, and two from below', () => {
    const c: CareerState = { ...Career.createInitialCareer(), seasonTier: 'worldtour', seasonNumber: 4, reputation: 2000 };
    const ids = Career.generateContractOffers(c).map((o) => o.teamId);
    for (const t of getTeamsByTier('worldtour')) expect(ids).toContain(t.id);
    expect(ids.filter((id) => getTeamsByTier('proteam').some((t) => t.id === id))).toHaveLength(2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('trusts a rider to lead in his third season in a row', () => {
    const c: CareerState = { ...Career.createInitialCareer(), seasonNumber: 3, managerTrust: 50, seasonHistory: past('coloquick', 2) };
    expect(yearsWith(c, 'coloquick')).toBe(2);
    expect(yearsWith({ seasonHistory: [...past('visma-dev', 1), ...past('coloquick', 2)] }, 'coloquick')).toBe(0);
    const offer = Career.generateContractOffers(c).find((o) => o.teamId === 'coloquick')!;
    expect(roleStance(c, offer, 'leader')).toEqual({ stance: 'likely', reason: 'You have been here long enough to lead.' });
    expect(roleStance({ ...c, seasonHistory: past('coloquick', 1) }, offer, 'leader').stance).toBe('unlikely');
    expect(Career.negotiateContractOffer(offer, 'leader_role', 0, 50, 2).accepted).toBe(true);
    expect(loyaltyText(c, 'coloquick')).toBe('Third season together. They trust you to lead if you ask.');
  });
});

describe('the winter camp', () => {
  const winter = (extra: Partial<CareerState> = {}) => signedWith('coloquick', { seasonNumber: 2, cash: 5000, fitness: 70, managerTrust: 50, ...extra });

  it('is open once a season, from the second, until the first race', () => {
    expect(Career.campOffer(signedWith('coloquick'))).toBeNull();
    const c = winter();
    expect(Career.campOffer(c)).toMatchObject({ price: 1000, points: 20 });
    const after = Career.takeCamp(c, 'skills');
    expect([after.cash, after.skillPoints - c.skillPoints, after.trainingDaysLeft]).toEqual([4000, 20, c.trainingDaysLeft]);
    expect(Career.takeCamp(after, 'form')).toBe(after);
    expect(Career.campOffer(race(c, 9).career)).toBeNull();
    expect(Career.campOffer({ ...c, seenTips: ['camp-2'] })).toBeNull();
    expect(Career.campOffer({ ...after, seasonNumber: 3 })).not.toBeNull();
  });

  it('never lowers anything and is never given on credit', () => {
    expect(Career.takeCamp(winter(), 'form').fitness).toBe(90);
    expect(Career.takeCamp(winter({ fitness: 95 }), 'form').fitness).toBe(95);
    const mate = winter({ managerTrust: 88, protege: { id: 'talent-emil', level: 1, races: 2, best: null } });
    expect(Career.takeCamp(mate, 'team')).toMatchObject({ managerTrust: 88, protege: { races: 7 } });
    const poor = winter({ cash: 999 });
    expect(Career.takeCamp(poor, 'skills')).toBe(poor);
  });
});

describe('unspent money and points', () => {
  it('is worked out without touching the career', () => {
    const c = signedWith('coloquick', { cash: 20000, skillPoints: 100 });
    const copy = structuredClone(c);
    const plan = spendPlan(c);
    expect(c).toEqual(copy);
    expect(plan.flatSec + plan.climbSec).toBeGreaterThan(20);
    expect([plan.parts > 0, plan.skills > 0]).toEqual([true, true]);
  });

  it('is nothing for a new career', () => {
    const plan = spendPlan(Career.createInitialCareer());
    expect(plan.flatSec + plan.climbSec).toBeLessThan(5);
  });
});

it('loads an older save with the new fields empty', () => {
  const old = { ...signedWith('coloquick') } as Partial<CareerState>;
  delete old.titleHolder;
  delete old.camp;
  expect(careerStorage.importJson(JSON.stringify(old))).toMatchObject({ titleHolder: null, camp: null });
});
