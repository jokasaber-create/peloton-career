import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent } from '../../data/seasonCalendar';
import { getTeamById } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, Project, RaceResultEntry, RiderRole } from '../../types/game';
import * as Career from '../career';
import { closeSeason } from '../careerDepth';
import { chanceOfCount, chanceOfPlace, projectChance, projectChoices, projectNote, projectPay, projectTitle, riderForm, teamTable } from '../project';
import { goalStatusText, isGoalOutOfReach } from '../seasonGoals';
import { careerCalendar } from '../seasonRaces';
import { CourseSpline } from '../CourseSpline';
import { buildStartList, selectStartListEntries } from '../startList';

const offerOf = (c: CareerState, teamId: string, role: RiderRole = 'free_role') => ({ ...Career.generateContractOffers(c)[0], id: `offer-${teamId}-s${c.seasonNumber}`, teamId, role });

/** A rider before his third season, with the places of the two before. */
function veteran(places: number[], over: Partial<CareerState> = {}): CareerState {
  const history = places.map((position, i) => ({ id: `h${i}`, position, tier: 'worldtour', stageName: 'x', stageId: 'x', seasonNumber: 2, objectivesCompleted: [] })) as unknown as CareerState['history'];
  return {
    ...Career.createInitialCareer('Test Rider', 'DEN'), seasonNumber: 3, calendarVariant: 2, seasonTier: 'worldtour', reputation: 900, teamId: 'ineos', history,
    specialty: { type: 'climber', signature: 1, changedFor: null }, protege: { id: 'talent-emil', level: 2, races: 5, best: 12 },
    rival: { riderId: 'ltk-1', name: 'Mads Pedersen', teamId: 'lidl-trek', sinceSeason: 2, wins: 4, losses: 4, lastMeeting: null }, ...over,
  };
}
const DECENT = [8, 12, 6, 15, 9, 11, 7, 10, 14, 5];

function race(c: CareerState, place: number, isTaskDone = false) {
  const stage = buildStageFromCalendarEvent(careerCalendar(c)[c.calendarIndex]);
  const others = selectStartListEntries(stage, c.teamId, c.protege).map(({ team, rider, isTeammate }) => ({ riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, isPlayer: false, isTeammate }));
  others.splice(place - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: getTeamById(c.teamId).code, isPlayer: true, isTeammate: false });
  const results = others.map((r, i) => ({ ...r, position: i + 1, timeSec: 1000 + i * 5, gapSec: i * 5, avgWatts: 200, sprintPoints: 0, komPoints: 0 })) as unknown as RaceResultEntry[];
  return Career.applyRaceCompletion(c, stage, results, isTaskDone ? [{ kind: 'bonus', title: 'x', completed: true, rewardSp: 0, rewardCash: 0, rewardRep: 0 } as never] : [], 800);
}
const season = (c: CareerState, places: number[]) => places.reduce((x, p) => race(x, p).career, c);
const withAim = (p: Partial<Project>, teamId = 'ineos'): CareerState => {
  const c = Career.applyContract(veteran(DECENT), offerOf(veteran(DECENT), teamId));
  return { ...c, project: { id: 'tour_stage', teamId, tier: 'worldtour', fromSeason: 3, place: 1, count: 1, hits: [], state: 'open', ...p } };
};

describe('the two-season aim at the table', () => {
  it('comes from the third season on, three at a time, and stays the same when asked again', () => {
    const c = veteran(DECENT);
    const aims = projectChoices(c, 'ineos', 'free_role');
    expect(aims).toHaveLength(3);
    expect(new Set(aims.map((a) => a.id)).size).toBe(3);
    expect(projectChoices(c, 'ineos', 'free_role')).toEqual(aims);
    expect(projectChoices({ ...c, seasonNumber: 2 }, 'ineos', 'free_role')).toEqual([]);
    const seen = new Set(['uae', 'visma', 'alpecin', 'unox', 'ineos', 'soudal', 'redbull-bora'].flatMap((t) => projectChoices(c, t, 'free_role').map((a) => a.id)));
    expect(seen.size).toBeGreaterThan(4);
  });

  it('finds three for a rider with nothing but results and a rival, at every level of racing', () => {
    for (const [tier, team, rivalTeam] of [['continental', 'coloquick', 'visma-dev'], ['proteam', 'tudor', 'cofidis'], ['worldtour', 'ineos', 'uae']] as const)
      for (const places of [[], [25, 30, 28, 22, 31], DECENT, [3, 5, 2, 8, 4]])
        for (const role of ['free_role', 'domestique'] as const)
          expect(projectChoices(veteran(places, { seasonTier: tier, specialty: null, protege: null, rival: { ...veteran([]).rival!, teamId: rivalTeam } }), team, role).length, `${tier} ${places}`).toBe(3);
  });

  it('asks more of a better rider', () => {
    const ask = (places: number[]) => ['ineos', 'uae', 'visma', 'unox', 'alpecin'].flatMap((t) => projectChoices(veteran(places), t, 'leader')).filter((p) => p.id === 'classic' || p.id === 'tour_stage').map((p) => p.place);
    expect(Math.min(...ask([25, 20, 30, 18, 22, 28, 24, 19, 26, 21]))).toBeGreaterThan(3);
    expect(Math.min(...ask([2, 4, 1, 6, 3, 2, 5, 1, 3, 4]))).toBe(1);
  });

  it('counts chances the right way', () => {
    expect(chanceOfCount(2, 0.5, 1)).toBeCloseTo(0.75);
    expect(chanceOfCount(3, 0.5, 3)).toBeCloseTo(0.125);
    const good = riderForm([{ position: 2, tier: 'worldtour' }, { position: 3, tier: 'worldtour' }], 'worldtour');
    const up = riderForm([{ position: 2, tier: 'proteam' }, { position: 3, tier: 'proteam' }], 'worldtour');
    expect(chanceOfPlace(good, 3)).toBeGreaterThan(chanceOfPlace(up, 3));
    expect(chanceOfPlace(good, 10)).toBeGreaterThan(chanceOfPlace(good, 3));
  });

  it('takes the place of one yearly goal, in both seasons', () => {
    const c = veteran(DECENT);
    const [aim] = projectChoices(c, 'ineos', 'free_role');
    expect(Career.applyContract(c, offerOf(c, 'ineos')).seasonGoals).toHaveLength(3);
    const signed = Career.applyContract(c, offerOf(c, 'ineos'), aim.id);
    expect(signed.project).toMatchObject({ id: aim.id, state: 'open', fromSeason: 3 });
    expect(signed.seasonGoals).toHaveLength(2);
    const next = Career.startNextSeason({ ...withAim({}), seasonCompleted: true, calendarResults: {} });
    expect(projectChoices(next, 'ineos', 'free_role')).toEqual([]);
    const again = Career.applyContract(next, offerOf(next, 'ineos'));
    expect(again.project).toMatchObject({ id: 'tour_stage', state: 'open' });
    expect(again.seasonGoals).toHaveLength(2);
  });
});

describe('the two-season aim on the road', () => {
  it('is paid the moment it is reached, and once', () => {
    let c = season(withAim({ count: 2, place: 3 }), [9, 9]);
    c = race(c, 2).career;
    expect(c.project!.hits).toHaveLength(1);
    expect(c.history[0].project).toMatchObject({ isDone: false });
    const done = race(c, 3);
    const pay = projectPay(c.project!);
    expect(done.record.project).toMatchObject({ isDone: true, ...pay });
    expect(done.career.project).toMatchObject({ state: 'done', endSeason: 3 });
    expect(done.career.history[0].project).toEqual(done.record.project);
    const without = race({ ...c, project: null }, 3).career;
    expect(done.career.cash - without.cash).toBe(pay.cash);
    expect(done.career.skillPoints - without.skillPoints).toBe(pay.sp);
    expect(race(done.career, 1).record.project).toBeUndefined();
    const next = Career.startNextSeason(done.career);
    const fee = (x: CareerState) => Career.generateContractOffers(x).find((o) => o.teamId === 'ineos')!.salaryPerRace;
    expect(fee(next) / fee({ ...next, project: null })).toBeCloseTo(1.1, 2);
  });

  it('counts each kind of course once', () => {
    const c = season(withAim({ id: 'courses', place: 5, count: 4 }), [1, 2, 3]);
    expect(new Set(c.project!.hits).size).toBe(c.project!.hits.length);
  });

  it('counts the rival by who is in front, and the young rider only with some help', () => {
    const rival = withAim({ id: 'rival', count: 5, who: { id: 'uae-1', name: 'Tadej Pogačar' } });
    expect(race(rival, 1).career.project!.hits).toHaveLength(1);
    expect(race(rival, 40).career.project!.hits).toHaveLength(0);
    const young = withAim({ id: 'young_rider', place: 40, count: 9, who: { id: 'talent-emil', name: 'Emil Ravnholt' } });
    expect(race(young, 1).career.project!.hits).toHaveLength(0);
    expect(race(young, 1, true).career.project!.hits).toHaveLength(1);
    expect(race(young, 42).career.project!.hits).toHaveLength(1);
  });

  it('judges the team standings at the end of the second season', () => {
    const c = season(withAim({ id: 'team_rise', place: 5, fromRank: 7 }), [1, 1, 1, 1, 1]);
    expect(teamTable(c).find((r) => r.own > 0)!.own).toBe(250);
    expect(closeSeason(c).career.project!.state).toBe('open');
    expect(closeSeason({ ...c, project: { ...c.project!, fromSeason: 2, place: 7 } }).career.project!.state).toBe('done');
  });

  it('costs nothing when it is missed', () => {
    const c = season(withAim({ fromSeason: 2 }), [9, 9, 9, 9, 9]);
    const closed = closeSeason(c).career;
    const without = closeSeason({ ...c, project: null }).career;
    expect(closed.project!.state).toBe('missed');
    expect([closed.managerTrust, closed.reputation, closed.cash, closed.skillPoints]).toEqual([without.managerTrust, without.reputation, without.cash, without.skillPoints]);
    expect(projectChoices(Career.startNextSeason(c), 'ineos', 'free_role').length).toBeGreaterThan(0);
  });

  it('ends without a grudge when the rider changes team, and a new one can begin', () => {
    const next = Career.startNextSeason(season(withAim({}), [9, 9, 9, 9, 9]));
    const [aim] = projectChoices(next, 'uae', 'free_role');
    const plain = Career.applyContract(next, offerOf(next, 'uae'));
    expect(plain.project!.state).toBe('left');
    expect(plain.seasonGoals).toHaveLength(3);
    expect(plain.news.some((n) => n.body === 'Nothing is held against you.')).toBe(true);
    expect(Career.applyContract(next, offerOf(next, 'uae'), aim.id).project).toMatchObject({ teamId: 'uae', state: 'open', fromSeason: 4 });
  });

  it('survives a save, and an older save gets it with the next contract', () => {
    const c = race(withAim({ id: 'classic', place: 10, count: 3 }), 4).career;
    expect(careerStorage.importJson(careerStorage.exportJson(c)).project).toEqual(c.project);
    const { project: _p, teamTable: _t, ...old } = season(withAim({}), [9, 9, 9, 9, 9]);
    const loaded = careerStorage.importJson(JSON.stringify(old));
    expect(loaded.project).toBeNull();
    expect(projectChoices(Career.startNextSeason(loaded), 'ineos', 'free_role')).toHaveLength(3);
    expect(careerStorage.importJson(JSON.stringify({ ...old, project: { id: 'nonsense' } })).project).toBeNull();
  });
});

describe('the words of the manager', () => {
  it('has something to say at every point, without repeating itself all season', () => {
    let c = withAim({ count: 3, place: 10 });
    const notes = new Set([projectNote(c, c.project!)]);
    for (const place of [20, 20, 5, 20, 5]) {
      c = race(c, place).career;
      notes.add(projectNote(c, c.project!));
    }
    expect(notes.size).toBeGreaterThanOrEqual(4);
    for (const id of ['classic', 'tour_stage', 'courses', 'home_roads', 'rival', 'young_rider', 'helper', 'team_rise'] as const)
      expect(projectTitle({ ...c.project!, id, who: { id: 'x', name: 'A B' }, fromRank: 6 })).not.toMatch(/undefined|—/);
  });
});

describe('before a race', () => {
  const classic: Project = { id: 'classic', teamId: 'ineos', tier: 'worldtour', fromSeason: 3, place: 3, count: 2, hits: ['x'], state: 'open' };
  const stageAt = (c: CareerState, i: number) => buildStageFromCalendarEvent(careerCalendar(c)[i]);

  it('says that the race counts for the aim, and only when it does', () => {
    const c = veteran(DECENT, { project: classic });
    expect(projectChance(c, stageAt(c, 0))).toBe('Counts for your two-season aim: Reach the podium in two big classics. 1 of 2.');
    expect(projectChance(c, stageAt(c, 2))).toBeNull();
    expect(projectChance({ ...c, project: { ...classic, id: 'tour_stage' } }, stageAt(c, 2))).toContain('Tour');
    expect(projectChance({ ...c, project: { ...classic, state: 'done', endSeason: 3 } }, stageAt(c, 0))).toBeNull();
    expect(projectChance({ ...c, teamId: 'uae' }, stageAt(c, 0))).toBeNull();
  });

  it('gives every rider a place of his own on the board before the flag', () => {
    const c = veteran(DECENT);
    for (let seed = 1; seed <= 6; seed++) {
      const stage = stageAt(c, 1);
      const places = buildStartList({ stage, career: c, spline: new CourseSpline(stage, 1), seed }).map((r) => r.position);
      expect(new Set(places).size).toBe(places.length);
    }
  });
});

describe('goals on the list', () => {
  const result = (position: number) => ({ eventId: 'x', position, completedAt: '', objectivesCompleted: [] });
  const goal = (kind: 'top10s' | 'season_rank', target: number) => ({ id: 'g', kind, target, title: 'x', description: 'x', rewardSp: 0, rewardCash: 0, rewardRep: 0 });

  it('says so when more results are missing than there are races left', () => {
    const c = veteran(DECENT, { calendarResults: { a: result(12), b: result(4) } });
    expect(isGoalOutOfReach(goal('top10s', 4), c, 3)).toBe(false);
    expect(isGoalOutOfReach(goal('top10s', 5), c, 3)).toBe(true);
    expect(isGoalOutOfReach(goal('season_rank', 3), c, 1)).toBe(false);
  });

  it('writes a place as a place', () => {
    const c = veteran(DECENT);
    const row = (riderId: string, points: number, isPlayer = false) => ({ riderId, name: riderId, teamCode: 'X', points, wins: 0, podiums: 0, isPlayer });
    expect(goalStatusText(goal('season_rank', 3), { ...c, seasonStandings: { a: row('a', 9), player: row('player', 5, true) } as never })).toBe('Now 2nd');
  });
});
