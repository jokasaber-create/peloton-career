import { describe, expect, it } from 'vitest';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { getStageById } from '../../data/stages';
import { CareerState, RaceStory } from '../../types/game';
import * as Career from '../career';
import { teamGivesText } from '../condition';
import { buildRideReport } from '../raceStory';
import { partPrice } from '../teamPerks';
import { spendHint } from '../upgrades';

const base = Career.createInitialCareer();
const signed = (over: Partial<CareerState> = {}): CareerState => {
  const offer = Career.generateContractOffers(base).find((o) => o.teamId === 'coloquick')!;
  const c = Career.applyContract(base, offer);
  return { ...c, seasonNumber: 2, totals: { ...c.totals, races: 5 }, cash: 5000, ...over };
};
const seen = (c: CareerState, tip: string): CareerState => ({ ...c, seenTips: [...c.seenTips, tip] });

describe('one decision at a time', () => {
  it('asks for the camp first, then the big race, then nothing', () => {
    const c = signed();
    expect(Career.seasonDecision(c)).toBe('camp');
    const after = Career.takeCamp(c, 'skills');
    expect(Career.seasonDecision(after)).toBe('bigrace');
    expect(Career.seasonDecision(Career.pickBigRace(after, Career.bigRaceChoices(after)[0].id))).toBeNull();
  });

  it('takes no for an answer, and the big race can still be picked', () => {
    const home = seen(signed(), Career.campTip(signed()));
    expect(Career.seasonDecision(home)).toBe('bigrace');
    const none = seen(home, Career.bigRaceTip(home));
    expect(Career.seasonDecision(none)).toBeNull();
    const [race] = Career.bigRaceChoices(none);
    expect(Career.pickBigRace(none, race.id).bigRaceId).toBe(race.id);
    expect(Career.seasonDecision({ ...none, seasonNumber: 3 })).toBe('camp');
  });

  it('waits for the first race, and for an answer to the leader offer', () => {
    expect(Career.seasonDecision(signed({ seasonNumber: 1, totals: { ...base.totals, races: 0 } }))).toBeNull();
    expect(Career.seasonDecision(signed({ leaderOffer: 'open' }))).toBeNull();
    expect(Career.seasonDecision(signed({ seasonCompleted: true }))).toBeNull();
  });
});

describe('unspent money while saving', () => {
  const part = [...EQUIPMENT_CATALOG].sort((a, b) => b.price - a.price)[0];
  const savingFor = { kind: 'part', id: part.id } as const;
  const price = partPrice(signed(), part);

  it('is quiet until the part can be paid for, then points to it', () => {
    expect(spendHint(signed({ cash: price - 1, skillPoints: 90 }))).toMatchObject({ kind: 'plan' });
    expect(spendHint(signed({ cash: price - 1, skillPoints: 90, savingFor }))).toBeNull();
    expect(spendHint(signed({ cash: price, savingFor }))).toMatchObject({ kind: 'buy', target: savingFor, name: part.name, price });
  });

  it('does not send him to a teammate who needs more races first', () => {
    const mate = { cash: 99999, savingFor: { kind: 'teammate', id: 'protege' } as const };
    expect(spendHint(signed({ ...mate, protege: { id: 'talent-emil', level: 1, races: 0, best: null } }))).toBeNull();
    expect(spendHint(signed({ ...mate, protege: { id: 'talent-emil', level: 1, races: 99, best: null } }))).toMatchObject({ kind: 'buy' });
  });
});

it('says why a day off is missing', () => {
  const road = getStageById('nordic-coastal-classic');
  expect(teamGivesText(road, 'coloquick')).toMatch(/team day/);
  expect(Career.offDaysFor(road, 'coloquick')).not.toContain('team');
  expect(teamGivesText({ format: 'tt' }, 'coloquick')).toBeNull();
  expect(teamGivesText(road, 'bhs')).toBeNull();
});

it('does not say the bunch came back after a solo win', () => {
  const ride = { bunchSec: 0, lastMoveAtM: 300, contactLostAtM: null, soloFromM: 5800, isFlatFinish: false, moments: [] } as unknown as RaceStory;
  const text = (r: RaceStory) => buildRideReport({ format: 'road', tier: 'proteam' }, 1, 850, r)!.rows.find((x) => x.title === 'Moves')!.text;
  expect(text(ride)).toMatch(/rode away/);
  expect(text({ ...ride, soloFromM: null })).toMatch(/came back/);
});
