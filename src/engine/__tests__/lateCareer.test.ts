import { describe, expect, it } from 'vitest';
import { getUpgradeIndicators } from '../../components/HeaderBar';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { FAN_GEAR } from '../../data/style';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState } from '../../types/game';
import { applyContract, campOffer, campTip, createInitialCareer, generateContractOffers, takeCamp } from '../career';
import { buyClubItem } from '../club';
import { buyFanGear, countFans, FAN_DAY_FANS, fanSupport, isRoadFull } from '../fans';
import { RANKS } from '../standing';
import { moneyTarget, nextDream, readSavingFor, saveFor, spendHint } from '../upgrades';

const FASTEST = Object.fromEntries((['frame', 'wheels', 'helmet', 'drivetrain'] as const).map((slot) => [slot, EQUIPMENT_CATALOG.filter((e) => e.slot === slot).pop()!.id])) as unknown as CareerState['equipped'];
const rich = (p: Partial<CareerState> = {}): CareerState => ({
  ...createInitialCareer('Test Rider', 'DEN'), seasonNumber: 7, seasonTier: 'worldtour', reputation: 2500, cash: 500000, skillPoints: 0,
  ownedEquipment: EQUIPMENT_CATALOG.map((e) => e.id), equipped: FASTEST, aeroPreset: FASTEST, climbingPreset: FASTEST, ...p,
});
const signed = (p: Partial<CareerState> = {}) => {
  const c = rich({ fitness: 70, managerTrust: 50, ...p });
  return applyContract(c, generateContractOffers(c)[0]);
};
const buyDream = (c: CareerState) => {
  const d = nextDream(c)!;
  const next = d.target.kind === 'fan' ? buyFanGear(c, d.target.id as (typeof FAN_GEAR)[number]['id']) : buyClubItem(c, d.target.id);
  expect(c.cash - next.cash).toBe(d.price);
  return next;
};

describe('money late in a career', () => {
  it('has something of another kind next, not one house after the other', () => {
    let c = rich({ reputation: 6000 });
    const names: string[] = [];
    while (nextDream(c)) {
      names.push(nextDream(c)!.target.id);
      c = buyDream(c);
    }
    expect(names[0]).toBe('youth');
    expect(names).toContain('stand');
    const houses = names.map((n) => n.startsWith('house'));
    for (let i = 2; i < names.indexOf('stand'); i++) expect(houses[i] && houses[i - 1] && houses[i - 2]).toBe(false);
    expect(500000 - c.cash).toBeGreaterThan(200000);
  });

  it('suggests fan gear only when there are fans to use it, and lets the player save for it', () => {
    const few = rich({ reputation: 100, wins: 0 });
    expect(countFans(few)).toBeLessThan(FAN_GEAR.find((g) => g.id === 'stand')!.fans);
    let c = few;
    while (nextDream(c)) c = buyDream(c);
    expect(c.fanGear).not.toContain('stand');
    expect(buyFanGear(c, 'stand')).toBe(c);
    const poor = saveFor(rich({ cash: 100 }), { kind: 'fan', id: 'stand' });
    expect(moneyTarget(poor)).toMatchObject({ price: 30000, isPicked: true });
    expect(careerStorage.importJson(JSON.stringify(poor)).savingFor).toEqual({ kind: 'fan', id: 'stand' });
    const bought = buyFanGear({ ...poor, cash: 30000 }, 'stand');
    expect([bought.cash, bought.savingFor]).toEqual([0, null]);
    expect(fanSupport(bought).gear).toContain('stand');
    expect(readSavingFor({ ...poor, fanGear: ['stand'] })).toBeNull();
    expect(spendHint({ ...poor, cash: 30000 })).toMatchObject({ kind: 'buy', target: { kind: 'fan', id: 'stand' } });
  });

  it('says so when more fans change nothing along the road', () => {
    const c = rich({ reputation: 1000 });
    expect(isRoadFull(c)).toBe(false);
    const more = { ...c, club: { ...c.club, fanDays: 1 } };
    expect(countFans(more) - countFans(c)).toBe(FAN_DAY_FANS);
    expect(fanSupport(more).share).toBeGreaterThan(fanSupport(c).share);
    const full = rich({ reputation: 3000 });
    expect(isRoadFull(full)).toBe(true);
    expect(fanSupport({ ...full, wins: 100 }).share).toBe(fanSupport(full).share);
  });

  it('does not point to the garage for a part that would make the bike slower', () => {
    const c = rich({ ownedEquipment: Object.values(FASTEST) });
    expect(getUpgradeIndicators(c).bikeReady).toBe(false);
  });
});

describe('a second winter camp', () => {
  it('is offered at the top level to someone who can pay, once, and for something else', () => {
    const c = signed({ cash: 30000 });
    const first = takeCamp(c, 'skills');
    const offer = campOffer(first)!;
    expect(offer).toMatchObject({ price: 15000, isSecond: true, open: { skills: false, form: true } });
    expect(takeCamp(first, 'skills')).toBe(first);
    const both = takeCamp(first, 'form');
    expect([first.cash - both.cash, both.fitness]).toEqual([15000, 90]);
    expect(both.camp).toEqual({ seasonNumber: 7, kind: 'skills', second: 'form' });
    expect(campOffer({ ...both, cash: 99999 })).toBeNull();
    expect(campOffer(careerStorage.importJson(JSON.stringify({ ...both, cash: 99999 })))).toBeNull();
    expect(campOffer({ ...both, seasonNumber: 8 })!.isSecond).toBe(false);
  });

  it('is not mentioned to anyone else', () => {
    const c = signed({ cash: 20000 });
    expect(campOffer(takeCamp(c, 'skills'))).toBeNull();
    const first = takeCamp({ ...c, cash: 90000 }, 'skills');
    expect(campOffer({ ...first, seasonTier: 'proteam' })).toBeNull();
    expect(campOffer({ ...first, seenTips: [campTip(first)] })).toBeNull();
    // The team pays for one camp of the greatest, not for two
    const great = signed({ cash: 90000, reputation: RANKS[4].from });
    expect(campOffer(great)!.price).toBe(0);
    expect(campOffer(takeCamp(great, 'skills'))!.price).toBe(15000);
  });
});
