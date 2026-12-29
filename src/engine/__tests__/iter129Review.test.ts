import { afterEach, describe, expect, it } from 'vitest';
import { applyTransfersOf, getRidersByTeam } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, Project } from '../../types/game';
import { applyContract, createInitialCareer, generateContractOffers } from '../career';
import { turnPro } from '../club';
import { canTeach, chooseFollower, squadOf, teachMate } from '../crew';
import { pickProtege, TALENTS } from '../protege';
import { projectPay, readProject, riderForm } from '../project';

const base = (over: Partial<CareerState> = {}): CareerState => ({
  ...createInitialCareer('Test Rider', 'DEN'), teamId: 'cofidis', seasonTier: 'proteam', seasonNumber: 4, reputation: 900, skillPoints: 2000, cash: 100000,
  abilities: { sprintExplosiveness: 4, enduranceTank: 4, climbingEfficiency: 4, pelotonDrafting: 4, aeroDescending: 4 }, ...over,
});
const teachLast = (c: CareerState) => {
  const last = squadOf(c)[4];
  expect(canTeach(c, last)).toBe(true);
  return { last, c: teachMate(c, 'flat', last.id) };
};

afterEach(() => applyTransfersOf({ rival: null }));

describe('nobody with a job is pushed out of the team unnoticed', () => {
  it('pays back all the points when the own youth rider takes the place', () => {
    const c0 = base();
    const { last, c } = teachLast({ ...c0, club: { ...c0.club, youth: { ...c0.club.youth, stage: 4, rider: 'Ole Test' } } });
    const next = turnPro(c);
    expect(next.protege?.name).toBe('Ole Test');
    expect(next.crew.mates.some((m) => m.riderId === last.id)).toBe(false);
    expect(next.skillPoints).toBe(c0.skillPoints);
  });

  it('keeps a helper at the start when he goes back with the player to his first team, where he was the last man', () => {
    const { last, c } = teachLast(base());
    const sign = (s: CareerState, teamId: string): CareerState => {
      const free = { ...s, contract: null, calendarIndex: 0, calendarResults: {}, seasonNumber: s.seasonNumber + 1 };
      const next = applyContract(free, { ...generateContractOffers(free)[0], teamId, role: 'free_role' });
      applyTransfersOf(next);
      return next;
    };
    const away = pickProtege(sign(chooseFollower(c, last.id), 'q365'), TALENTS[0].id);
    expect(squadOf(away).some((r) => r.id === last.id)).toBe(true);
    const home = sign(away, 'cofidis');
    expect(home.crew.mates.map((m) => m.riderId)).toEqual([last.id]);
    expect(squadOf(home).some((r) => r.id === last.id)).toBe(true);
    expect(new Set(getRidersByTeam('cofidis').map((r) => r.id)).size).toBe(getRidersByTeam('cofidis').length);
  });
});

describe('a two-season aim out of an old or edited save', () => {
  const aim: Project = { id: 'tour_stage', teamId: 'ineos', tier: 'worldtour', fromSeason: 3, place: 5, count: 2, hits: ['x'], state: 'open' };
  const load = (project: unknown) => careerStorage.importJson(JSON.stringify({ career: { ...base(), project } })).project ?? null;

  it('comes back as it was', () => {
    expect(load(aim)).toEqual(aim);
    const rival: Project = { ...aim, id: 'rival', who: { id: 'ltk-1', name: 'Mads Pedersen' }, state: 'done', endSeason: 4 };
    expect(load(rival)).toEqual(rival);
  });

  it('never pays an amount that is no number', () => {
    const p = readProject({ ...aim, tier: undefined })!;
    expect(Object.values(projectPay(p)).every(Number.isFinite)).toBe(true);
    expect(p.tier).toBe('worldtour');
  });

  it('is dropped when it cannot be told or judged', () => {
    for (const odd of [{ id: 'toString' }, { id: 'rival' }, { id: 'young_rider' }, { id: 'team_rise' }, { teamId: 'gone' }, { teamId: undefined }, { state: 'x' }, { state: undefined }, { count: 0 }, { fromSeason: null }]) {
      expect(load({ ...aim, ...odd }), JSON.stringify(odd)).toBeNull();
    }
  });

  it('throws out kinds of course that do not exist, and rows of the team standings that are none', () => {
    expect(readProject({ ...aim, id: 'courses', hits: ['hills', 'moon', 3] })!.hits).toEqual(['hills']);
    const row = { teamCode: 'IGD', points: 5, own: 0 };
    expect(careerStorage.importJson(JSON.stringify({ career: { ...base(), teamTable: [null, row, { teamCode: 'X' }] } })).teamTable).toEqual([row]);
  });

  it('reads a result without a level of racing as one from the first level', () => {
    expect(riderForm([{ position: 3 } as never], 'continental')).toEqual(riderForm([{ position: 3, tier: 'continental' }], 'continental'));
  });
});
