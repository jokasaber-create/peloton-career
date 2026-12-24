import { describe, expect, it } from 'vitest';
import { CareerState, CoachObjective, RaceResultEntry, RiderRole } from '../../types/game';
import { answerLeaderOffer, applyContract, applyRaceCompletion, createInitialCareer, generateContractOffers, negotiateContractOffer } from '../career';
import { CONTRACT_ROLES, requestRole, roleStance } from '../roles';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { generateSeasonGoals } from '../seasonGoals';
import { buildCalibration } from '../physiology';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';

const fresh = (over: Partial<CareerState> = {}): CareerState => ({ ...createInitialCareer('Test Rider', 'DEN'), ...over });
const firstOffer = (c: CareerState) => generateContractOffers(c)[0];
const stageAt = (tier: 'continental' | 'proteam' | 'worldtour', i: number) => buildStageFromCalendarEvent(getSeasonCalendar(tier)[i]);

describe('role talks', () => {
  it('lets the rider switch between the open jobs and back without a loss', () => {
    const c = fresh();
    const offer = firstOffer(c);
    const helper = requestRole(c, offer, 'domestique').offer;
    expect(helper.role).toBe('domestique');
    expect(helper.salaryPerRace).toBeGreaterThan(offer.salaryPerRace);
    expect(helper.winBonusPct).toBeLessThan(offer.winBonusPct);
    const back = requestRole(c, requestRole(c, helper, 'breakaway').offer, offer.role).offer;
    expect([back.role, back.winBonusPct]).toEqual([offer.role, offer.winBonusPct]);
    expect(Math.abs(back.salaryPerRace - offer.salaryPerRace)).toBeLessThanOrEqual(1);
    expect(back.negotiatedRole).toBeFalsy();
  });

  it('pays an unproven specialist less, and one with the numbers in full', () => {
    const unproven = fresh({ calibration: buildCalibration(265, 800, 80) });
    const proven = fresh({ calibration: buildCalibration(265, 1150, 80) });
    const offer = firstOffer(unproven);
    expect(roleStance(unproven, offer, 'sprinter').stance).toBe('unproven');
    expect(requestRole(unproven, offer, 'sprinter').offer.salaryPerRace).toBeLessThan(offer.salaryPerRace);
    const team = generateContractOffers(proven).find((o) => roleStance(proven, o, 'sprinter').stance === 'likely')!;
    expect(requestRole(proven, team, 'sprinter').offer.salaryPerRace).toBe(team.salaryPerRace);
  });

  it('answers a bigger request once, keeps the offer after a no and keeps the raise', () => {
    const c = fresh();
    const raised = negotiateContractOffer(firstOffer(c), 'higher_bonus', c.reputation).offer;
    const no = requestRole(c, raised, 'leader');
    expect(no.accepted).toBe(false);
    expect([no.offer.role, no.offer.salaryPerRace, no.offer.winBonusPct]).toEqual([raised.role, raised.salaryPerRace, raised.winBonusPct]);
    expect(requestRole(c, no.offer, 'sprinter').accepted).toBe(false);
    expect(requestRole(c, no.offer, 'breakaway').offer.winBonusPct).toBe(25 + 12);
  });
});

describe('tasks by role', () => {
  it('gives every job its own races, all year and on every level', () => {
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      const teamId = { continental: 'coloquick', proteam: 'tudor', worldtour: 'uae' }[tier];
      const plans = CONTRACT_ROLES.map((role) =>
        getSeasonCalendar(tier).map((_, i) => planStageObjectives(stageAt(tier, i), { role, teamId }).map((o) => `${o.type}${o.targetValue}`).join()).join('|')
      );
      expect(new Set(plans).size).toBe(CONTRACT_ROLES.length);
      for (const role of CONTRACT_ROLES)
        for (let i = 0; i < 5; i++) {
          const objs = planStageObjectives(stageAt(tier, i), { role, teamId });
          expect(objs.map((o) => o.kind)).toEqual(['primary', 'bonus']);
          expect(objs[0].type).not.toBe(objs[1].type);
        }
    }
  });

  it('counts pulling, riding clear and a teammate’s place', () => {
    const stage = stageAt('continental', 0);
    const rider = (o: object) => ({ position: 20, distanceM: 0, isTeammate: false, ...o }) as never;
    const run = (role: RiderRole, me: object, finished = false) =>
      evaluateObjectives(planStageObjectives(stage, { role, teamId: 'coloquick' }), rider(me), [rider(me), rider({ isTeammate: true, position: 3 })], finished, null, null);
    expect(run('domestique', { frontTimeSec: 5 })[0].completed).toBe(false);
    expect(run('domestique', { frontTimeSec: 500 })[0].completed).toBe(true);
    expect(run('breakaway', { breakawayTimeSec: 500 })[0].completed).toBe(true);
    expect(run('domestique', {})[1].completed).toBe(false);
    expect(run('domestique', {}, true)[1].completed).toBe(true);
  });

  it('sets season goals that fit the job', () => {
    const goals = (role: RiderRole) => generateSeasonGoals({ seasonNumber: 1, fitness: 60 }, { tier: 'continental', shortName: 'T' }, role).map((g) => g.kind);
    expect(goals('domestique')).toContain('team_podiums');
    expect(goals('sprinter')).toContain('podiums');
    expect(goals('breakaway')).toContain('coach_orders');
  });
});

describe('leader place during the season', () => {
  const finishTenth = (c: CareerState) => {
    const stage = stageAt('continental', c.calendarIndex);
    const results = Array.from({ length: 20 }, (_, i) => ({
      riderId: i === 8 ? 'player' : `r${i}`, name: `R${i}`, teamId: 'x', teamCode: 'X', nationality: 'DEN', position: i + 1,
      timeSec: 1000 + i, gapSec: i, avgWatts: 200, sprintPoints: 0, komPoints: 0, isPlayer: i === 8, isTeammate: false,
    })) as RaceResultEntry[];
    const objectives: CoachObjective[] = planStageObjectives(stage, c).map((o) => ({ ...o, completed: true }));
    return applyRaceCompletion(c, stage, results, objectives, 700);
  };

  it('is offered to a rider with his own job, who may say no and is not asked again', () => {
    const start = fresh();
    const signed = { ...applyContract(start, requestRole(start, firstOffer(start), 'breakaway').offer), managerTrust: 74 };
    const after = finishTenth(signed);
    expect(after.career.role).toBe('breakaway');
    expect(after.record.leaderOffered).toBe(true);
    const stayed = finishTenth(answerLeaderOffer(after.career, false));
    expect([stayed.career.role, stayed.record.leaderOffered]).toEqual(['breakaway', false]);

    const leader = answerLeaderOffer(after.career, true);
    expect(leader.role).toBe('leader');
    expect(leader.contract!.salaryPerRace).toBeGreaterThan(signed.contract!.salaryPerRace);
    // Losing the place brings the job and the fee from the contract back
    const lost = finishTenth({ ...leader, managerTrust: 10 }).career;
    expect([lost.role, lost.contract!.salaryPerRace]).toEqual(['breakaway', signed.contract!.salaryPerRace]);
  });
});
