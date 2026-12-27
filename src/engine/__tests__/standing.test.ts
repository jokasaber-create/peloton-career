import { describe, expect, it } from 'vitest';
import { CareerState } from '../../types/game';
import { careerStorage } from '../../storage/careerStorage';
import * as Career from '../career';
import { withAchievements } from '../careerDepth';
import { fanSupport } from '../fans';
import { roleStance } from '../roles';
import { nextRank, rankLevel, rankOf, RANKS } from '../standing';

const at = (reputation: number, p: Partial<CareerState> = {}): CareerState => ({ ...Career.createInitialCareer('Test Holm', 'DEN'), reputation, seasonTier: 'worldtour', seasonNumber: 6, teamId: 'uae', ...p });

describe('ranks after the WorldTour', () => {
  it('start above the last level of racing and rise with reputation', () => {
    expect(RANKS[0].from).toBeGreaterThan(Career.TIER_THRESHOLDS.worldtour);
    expect(rankOf(at(400))).toBeNull();
    RANKS.forEach((r, i) => {
      expect(rankLevel(at(r.from))).toBe(i + 1);
      expect(rankLevel(at(r.from - 1))).toBe(i);
    });
    expect(nextRank(at(99999))).toBeNull();
  });

  it('pay more in new contracts and open the leader role', () => {
    const fee = (c: CareerState) => Career.generateContractOffers(c).find((o) => o.teamId === 'soudal')!;
    expect(fee(at(RANKS[3].from)).salaryPerRace / fee(at(RANKS[0].from - 1)).salaryPerRace).toBeCloseTo(1.2, 1);
    expect(roleStance(at(RANKS[1].from), fee(at(RANKS[1].from)), 'leader').stance).toBe('likely');
  });

  it('make a team day needless, and it can not be bought either', () => {
    const c = at(RANKS[2].from, { teamId: 'ineos' });
    expect(Career.racePrep(c, 'x').teamDay).toBe(true);
    expect(Career.racePrep(at(RANKS[1].from, { teamId: 'ineos' }), 'x').teamDay).toBe(false);
    expect(Career.offDaysFor({ format: 'road' }, 'ineos', c.reputation)).not.toContain('team');
  });

  it('give trust with a new team, a bigger crowd and a paid camp', () => {
    const sign = (c: CareerState) => Career.applyContract(c, Career.generateContractOffers(c).find((o) => o.teamId === 'soudal')!);
    expect(sign(at(RANKS[3].from)).managerTrust).toBe(70);
    expect(sign(at(RANKS[2].from)).managerTrust).toBe(Career.NEW_TEAM_TRUST);
    expect(fanSupport(at(RANKS[3].from)).share).toBeGreaterThan(0.4);
    expect(Career.campOffer(sign(at(RANKS[4].from)))!.price).toBe(0);
  });

  it('are told once, and quietly for older saves', () => {
    const told = withAchievements(at(RANKS[0].from));
    expect(told.rank).toBe(1);
    expect(told.career.news.some((n) => n.headline.includes('a known rider'))).toBe(true);
    expect(withAchievements(told.career).rank).toBeUndefined();
    const { rankTold: _, ...old } = at(RANKS[1].from);
    const loaded = careerStorage.importJson(JSON.stringify(old));
    expect(loaded.rankTold).toBe(2);
    expect(loaded.news.some((n) => n.headline.includes('The bunch sees'))).toBe(false);
  });
});
