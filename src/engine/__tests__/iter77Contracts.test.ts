import { describe, expect, it } from 'vitest';
import * as Career from '../career';
import { roleStance } from '../roles';

const unsigned = () => ({ ...Career.createInitialCareer('Test Rider', 'DEN'), seasonNumber: 2, teamId: 'coloquick', managerTrust: 95 });

describe('contract talks', () => {
  it('stand until a contract is signed, also after leaving the page', () => {
    const career = unsigned();
    const [first, second] = Career.generateContractOffers(career);
    const pulled = Career.negotiatePayWithRisk(first, 'bold', 0, 40, true, 0.99).offer;
    expect(pulled.withdrawn).toBe(true);

    const later = Career.keepOfferTalks(career, pulled);
    const again = Career.generateContractOffers(later);
    expect(again[0]).toEqual(pulled);
    expect(again[1]).toEqual(second);
    expect(Career.applyContract(later, second).offerTalks).toBeUndefined();
  });

  it('count trust with his own manager only', () => {
    const career = unsigned();
    expect(Career.trustAtTable(career, 'coloquick')).toBe(95);
    expect(Career.trustAtTable(career, 'coop-repsol')).toBe(Career.NEW_TEAM_TRUST);
    const offers = Career.generateContractOffers(career);
    const stanceAt = (teamId: string) => roleStance(career, { ...offers.find((o) => o.teamId === teamId)!, role: 'free_role' }, 'leader').stance;
    expect(stanceAt('coloquick')).toBe('likely');
    expect(stanceAt('coop-repsol')).toBe('unlikely');
  });
});
