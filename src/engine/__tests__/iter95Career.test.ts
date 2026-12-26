import { describe, expect, it } from 'vitest';
import { CareerState, ContractOffer, RiderRole, TeamTier } from '../../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { FREE_RIDE_CATALOG } from '../../data/workouts';
import { getTeamsByTier } from '../../data/teamsAndRiders';
import { getDistanceScaleFactor, STAGES } from '../../data/stages';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { CourseSpline } from '../CourseSpline';
import { routeInfo } from '../trainingRoutes';
import * as Career from '../career';
import { getCourse, getRaceKind, planRider, racePlan, raceSummary } from '../courseInsight';
import { planStageObjectives } from '../objectives';
import { requestRole, roleStance } from '../roles';

const ROLES: RiderRole[] = ['domestique', 'free_role', 'breakaway', 'sprinter', 'climber', 'leader'];
const base = Career.createInitialCareer('Test Rider', 'DEN');

describe('the first race of a career', () => {
  it('is ridden for a place in the sprint or at the finish, whatever the role', () => {
    for (const team of getTeamsByTier('continental'))
      for (const role of ROLES) {
        const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental', 0)[0]);
        const [main, bonus] = planStageObjectives(stage, { ...base, teamId: team.id, role });
        expect(['finish_top', 'sprint_top']).toContain(main.type);
        expect(['breakaway_time', 'join_attack', 'pull_front', 'chase_breakaway']).not.toContain(bonus.type);
      }
  });

  it('never plans a quiet day in the bunch for a rider who has to be in front', () => {
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental', 0)[0]);
    const course = getCourse(stage, 0.4);
    const job = { type: 'breakaway_time' as const, targetValue: 90 };
    expect(raceSummary(getRaceKind(stage, course), job)).toContain('up the road');
    const text = racePlan(stage, course, planRider(base), 200, job).map((p) => p.what).join(' ');
    expect(text).toContain('90 s');
    expect(text).not.toMatch(/feel easy|key \d/);
  });

  it('forgives a missed job after a top 5, and still pays for one that was done', () => {
    const missed = [{ kind: 'primary' as const, completed: false }];
    expect(Career.trustForRace(missed, 5)).toBe(0);
    expect(Career.trustForRace(missed, 5, 'leader')).toBe(0);
    expect(Career.trustForRace(missed, 6)).toBeLessThan(0);
    expect(Career.trustForRace([{ kind: 'primary', completed: true }], 5)).toBeGreaterThan(0);
  });
});

describe('good trainers', () => {
  it('give 50% more skill and skill points on Free Rides, as the text says', () => {
    const ride = FREE_RIDE_CATALOG.find((w) => w.id === 'free-ride-hill-hunter')!; // needs climbing, so the challenge stays open;
    const at = (teamId: string) => Career.computeFreeRideRewards({ ...base, teamId }, ride, 10, 0, 1000);
    expect(at('coloquick').skillPoints).toBe(2);
    expect(at('visma-dev').skillPoints).toBe(3);
    expect(at('visma-dev').skillXp).toBe(Math.round(at('coloquick').skillXp * 1.5));
    expect(Career.freeRideSpCap({ teamId: 'visma-dev' })).toBe(Career.FREE_RIDE_SP_BLOCK_CAP * 1.5);
    const live = Career.freeRideLive({ ...base, teamId: 'visma-dev' }, ride, 2, 0, 600);
    expect(live.kmToNextPoint).toBeCloseTo(10 / 3 - 2, 5);
  });
});

describe('offers to a proven leader', () => {
  const proven = (tier: TeamTier, reputation: number, teamId: string): CareerState => ({
    ...base, seasonNumber: 4, seasonTier: tier, reputation, teamId,
    seasonHistory: [{ seasonNumber: 3, year: 2028, tier, teamId, role: 'leader', rank: 1, points: 200, races: 5, wins: 3, podiums: 4, top10s: 5, goalsMet: 3, goalsTotal: 3, reputation, reputationGained: 100 }],
  });

  it('set a captaincy against more money', () => {
    for (const [tier, reputation, teamId] of [['proteam', 300, 'tudor'], ['worldtour', 700, 'visma']] as const) {
      const c = proven(tier, reputation, teamId);
      const ids = new Set(getTeamsByTier(tier).map((t) => t.id));
      const offers = Career.generateContractOffers(c).filter((o) => ids.has(o.teamId) && reputation >= o.minReputation);
      const leading = offers.filter((o) => o.role === 'leader');
      expect(leading.length).toBeGreaterThanOrEqual(2);
      expect(leading.length).toBeLessThanOrEqual(3);
      expect(leading.some((o) => o.teamId === teamId)).toBe(true);
      const rich = offers.filter((o) => o.hasCaptain) as ContractOffer[];
      expect(rich).toHaveLength(1);
      expect(rich[0].role).toBe('domestique');
      expect(rich[0].salaryPerRace).toBeGreaterThan(Math.max(...leading.map((o) => o.salaryPerRace)));
      // Money or the captaincy, never both
      expect(roleStance(c, rich[0], 'leader').stance).toBe('unlikely');
      expect(requestRole(c, rich[0], 'leader').accepted).toBe(false);
      expect(requestRole(c, rich[0], 'free_role').offer.salaryPerRace).toBeLessThan(rich[0].salaryPerRace);
    }
  });
});

describe('climbing on the pages', () => {
  it('is what the road really climbs, so every page can show the same number', () => {
    for (const s of STAGES) {
      const p = new CourseSpline(s, 1).sampleElevationProfile(600);
      const climbed = p.reduce((sum, q, i) => sum + (i > 0 ? Math.max(0, q.elevM - p[i - 1].elevM) : 0), 0);
      expect(Math.abs(climbed - s.elevationGainM)).toBeLessThan(1.5);
    }
    const skagen = getSeasonCalendar('continental', 0)[0];
    const factor = getDistanceScaleFactor('long');
    const route = routeInfo(TRAINING_ROUTES.find((r) => r.id === skagen.baseStageId)!, 'long');
    expect(route.climbM).toBe(Math.round(buildStageFromCalendarEvent(skagen).elevationGainM * factor));
  });
});

describe('the calendar', () => {
  it('never uses a course twice in a season, and keeps its ids', () => {
    for (const tier of ['continental', 'proteam', 'worldtour'] as const)
      for (const v of [0, 1]) {
        const events = getSeasonCalendar(tier, v);
        expect(new Set(events.map((e) => e.baseStageId)).size).toBe(events.length);
        expect(events.map((e) => e.id)).toEqual(getSeasonCalendar(tier, 0).map((e) => e.id));
      }
  });
});
