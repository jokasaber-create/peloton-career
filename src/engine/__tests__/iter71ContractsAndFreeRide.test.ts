import { describe, expect, it } from 'vitest';
import {
  FREE_RIDE_SP_BLOCK_CAP,
  applyFreeRideCompletion,
  applyRaceCompletion,
  createInitialCareer,
  generateContractOffers,
  negotiatePayWithRisk,
} from '../career';
import { teamOpenRoles } from '../roles';
import { FREE_RIDE_CATALOG } from '../../data/workouts';
import { getStageById } from '../../data/stages';

describe('Iteration 71: team open roles, risky pay negotiation & Free Ride challenges', () => {
  it('offers distinct role vacancies across squads while preserving coloquick defaults', () => {
    const cqRoles = teamOpenRoles('coloquick');
    expect(cqRoles).toContain('domestique');
    expect(cqRoles).toContain('free_role');
    expect(cqRoles).toContain('breakaway');
    expect(cqRoles).toContain('sprinter');

    const fresh = createInitialCareer();
    const offers = generateContractOffers(fresh);
    expect(offers.length).toBeGreaterThanOrEqual(2);
    expect(offers[0].teamId).toBe('coloquick');
    expect(offers[0].role).toBe('free_role');

    const roleSignatures = new Set(offers.map((o) => teamOpenRoles(o.teamId).slice().sort().join(',')));
    expect(roleSignatures.size).toBeGreaterThanOrEqual(2);
  });

  it('supports modest low-risk and bold high-risk pay negotiation with soft-lock guard', () => {
    const base = createInitialCareer();
    const [offer] = generateContractOffers(base);

    const modestOk = negotiatePayWithRisk(offer, 'modest', 60, 60, true, 0.1);
    expect(modestOk.accepted).toBe(true);
    expect(modestOk.withdrawn).toBe(false);
    expect(modestOk.offer.salaryPerRace).toBeGreaterThan(offer.salaryPerRace);
    expect(Math.round((modestOk.offer.salaryPerRace / offer.salaryPerRace) * 100)).toBe(110);

    const modestNo = negotiatePayWithRisk(offer, 'modest', -20, 30, true, 0.99);
    expect(modestNo.accepted).toBe(false);
    expect(modestNo.withdrawn).toBe(false);

    const boldOk = negotiatePayWithRisk(offer, 'bold', 80, 75, true, 0.05);
    expect(boldOk.accepted).toBe(true);
    expect(boldOk.withdrawn).toBe(false);
    expect(Math.round((boldOk.offer.salaryPerRace / offer.salaryPerRace) * 100)).toBe(124);

    const boldPull = negotiatePayWithRisk(offer, 'bold', -10, 30, true, 0.99);
    expect(boldPull.accepted).toBe(false);
    expect(boldPull.withdrawn).toBe(true);
    expect(boldPull.offer.withdrawn).toBe(true);

    // Last open offer must never soft-lock the player
    const boldLast = negotiatePayWithRisk(offer, 'bold', -10, 30, false, 0.99);
    expect(boldLast.accepted).toBe(false);
    expect(boldLast.withdrawn).toBe(false);
    expect(boldLast.offer.withdrawn).toBeFalsy();
  });

  it('allows unlimited Free Ride even with 0 prep days left, pays cash/XP, caps SP at 6/block, and resets on race completion', () => {
    const career = { ...createInitialCareer(), trainingDaysLeft: 0, freeRideSpThisBlock: 0, skillPoints: 0 };
    const tenKm = FREE_RIDE_CATALOG.find((w) => w.id === 'free-ride-coffee-10k') ?? FREE_RIDE_CATALOG[1];

    const first = applyFreeRideCompletion(career, tenKm, 200, 1200, 11.2, 120);
    expect(first.career.trainingDaysLeft).toBe(0);
    expect(first.rewards.challengeHit).toBe(true);
    expect(first.rewards.cash).toBeGreaterThan(200);
    expect(first.rewards.skillPoints).toBe(3);
    expect(first.career.freeRideSpThisBlock).toBe(3);

    const second = applyFreeRideCompletion(first.career, tenKm, 200, 1200, 11.0, 80);
    expect(second.career.freeRideSpThisBlock).toBe(FREE_RIDE_SP_BLOCK_CAP);
    expect(second.rewards.spCapRemaining).toBe(0);

    // Third Free Ride still pays cash & XP but grants 0 bonus SP until next race
    const third = applyFreeRideCompletion(second.career, tenKm, 210, 1300, 12.0, 150);
    expect(third.rewards.skillPoints).toBe(0);
    expect(third.rewards.cash).toBeGreaterThan(200);
    expect(third.rewards.skillXp).toBeGreaterThan(0);
    expect(third.career.cash).toBeGreaterThan(second.career.cash);
    expect(third.career.freeRideSpThisBlock).toBe(FREE_RIDE_SP_BLOCK_CAP);

    const stage = getStageById('nordic-coastal-classic');
    const afterRace = applyRaceCompletion(
      third.career,
      stage,
      [
        {
          riderId: 'player',
          name: third.career.riderName,
          teamId: 'coloquick',
          teamCode: 'CQ',
          nationality: 'DEN',
          isPlayer: true,
          isTeammate: true,
          position: 8,
          timeSec: 1800,
          gapSec: 12,
          avgWatts: 250,
          sprintPoints: 0,
          komPoints: 0,
        },
      ],
      [],
      620
    );
    expect(afterRace.career.freeRideSpThisBlock).toBe(0);
  });
});
