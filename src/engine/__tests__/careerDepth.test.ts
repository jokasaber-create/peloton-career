import { describe, expect, it } from 'vitest';
import { ABILITY_META, EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getTeamById } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, CoachObjective, RaceResultEntry, SeasonHistoryEntry } from '../../types/game';
import {
  applyContract,
  applyRaceCompletion,
  applyOffDay,
  offDaysFor,
  applyWorkoutCompletion,
  createInitialCareer,
  generateContractOffers,
  racePrep,
  sponsorPay,
  startNextSeason,
} from '../career';
import { buildSeasonReview, closeSeason, goalReputation } from '../careerDepth';
import { formAfterWorkout, formEffectPct, recommendDay, workoutForStage } from '../condition';
import { compareSetups, estimateMinutes, referenceTimes } from '../courseInsight';
import { planStageObjectives } from '../objectives';
import { ACHIEVEMENTS, updatePersonalBests } from '../palmares';
import { CourseSpline } from '../CourseSpline';
import { buildStartList, selectStartListEntries } from '../startList';
import { getRaceDirector } from '../raceDirector';
import { WORKOUT_CATALOG } from '../../data/workouts';
import { buildRaceStory } from '../raceStory';
import { generateSeasonGoals, goalValue, isGoalMet } from '../seasonGoals';
import { PRO_TT, TOUR_TT } from './timeTrials';

const signed = (c: CareerState = createInitialCareer('Test Rider', 'DEN')) => applyContract(c, generateContractOffers(c)[0]);

/** With a team that leaves every day off to the rider: no team day or scouts of its own. */
const signedPlain = (c: CareerState = createInitialCareer('Test Rider', 'DEN')) => applyContract(c, generateContractOffers(c).find((o) => o.teamId === 'bhs-bornholm')!);

/** Races the next event with a made-up classification that puts the player in `position`. */
function race(career: CareerState, position: number, opts: { objectives?: number; gapSec?: number; watts?: number; max?: number } = {}) {
  const stage = buildStageFromCalendarEvent(getSeasonCalendar(career.seasonTier)[career.calendarIndex]);
  const order: Omit<RaceResultEntry, 'position' | 'timeSec' | 'gapSec'>[] = selectStartListEntries(stage, career.teamId).map(
    ({ rider, team }) => ({
      riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, nationality: 'PRO',
      avgWatts: 250, sprintPoints: 0, komPoints: 0, isPlayer: false, isTeammate: team.id === career.teamId,
    })
  );
  order.splice(position - 1, 0, {
    riderId: 'player', name: career.riderName, teamId: career.teamId!, teamCode: 'YOU', nationality: 'DEN',
    avgWatts: opts.watts ?? 220, sprintPoints: 0, komPoints: 0, isPlayer: true, isTeammate: false,
  });
  const gap = opts.gapSec ?? 1;
  const results = order.map((r, i) => ({ ...r, position: i + 1, timeSec: 1800 + i * gap, gapSec: i * gap }));
  const objectives: CoachObjective[] = planStageObjectives(stage, career).map((o, i) => ({ ...o, completed: i < (opts.objectives ?? 1) }));
  return { stage, results, ...applyRaceCompletion(career, stage, results, objectives, opts.max ?? 700, { avgSpeedKmh: 38, workKj: 500, avgDraftPct: 30 }) };
}

const season = (career: CareerState, position: number, objectives = 1) => {
  let c = career;
  for (let i = 0; i < 5; i++) c = race(c, position, { objectives }).career;
  return c;
};

describe('season goals', () => {
  it('are set at signing and fit the tier and role', () => {
    const c = signed();
    expect(c.seasonGoals).toHaveLength(3);
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      const team = { tier, shortName: 'Team' };
      const helper = generateSeasonGoals({ seasonNumber: 2, fitness: 70 }, team, 'free_role');
      const leader = generateSeasonGoals({ seasonNumber: 2, fitness: 70 }, team, 'leader');
      expect(helper.some((g) => g.kind === 'team_podiums')).toBe(true);
      expect(leader.some((g) => g.kind === 'wins' || g.kind === 'podiums')).toBe(true);
      expect(new Set([...helper, ...leader].map((g) => g.id)).size).toBeGreaterThanOrEqual(4);
    }
  });

  it('count this season only and treat an unranked rider as not there yet', () => {
    const c = signed();
    const [rank] = generateSeasonGoals({ seasonNumber: 2, fitness: 70 }, { tier: 'continental', shortName: 'T' }, 'free_role').filter((g) => g.kind === 'season_rank');
    expect(isGoalMet(rank, c)).toBe(false);
    const after = race(c, 4).career;
    expect(goalValue(rank, after)).toBe(4);
    expect(isGoalMet(rank, after)).toBe(true);
    expect(goalValue(after.seasonGoals[0], after)).toBe(1);
  });

  it('pay out once, enter the palmares and shape the next offers', () => {
    const done = season(signed(), 4);
    expect(done.seasonCompleted).toBe(true);
    const review = buildSeasonReview(done);
    expect(review.entry).toMatchObject({ races: 5, top10s: 5, wins: 0, goalsTotal: 3 });
    expect(review.entry.goalsMet).toBeGreaterThanOrEqual(2);

    const next = startNextSeason(done);
    expect(next.cash - done.cash).toBe(review.rewardCash);
    expect(next.reputation).toBe(review.entry.reputation);
    expect(next.seasonTier).toBe(review.nextTier);
    expect(next.seasonHistory).toHaveLength(1);
    expect(next.seasonGoals).toEqual([]);

    const entry = (goalsMet: number): SeasonHistoryEntry => ({ ...review.entry, goalsMet, goalsTotal: 3 });
    const fee = (met: number) => generateContractOffers({ ...next, seasonHistory: [entry(met)] })[0].salaryPerRace;
    expect(fee(3)).toBeGreaterThan(fee(2));
    expect(fee(2)).toBeGreaterThan(fee(0));
    expect(goalReputation({ ...next, seasonHistory: [] }).payMult).toBe(1);
  });
});

describe('palmares, rival and news', () => {
  it('stores first values quietly and announces beaten bests', () => {
    const ride = { timeSec: 1500, avgWatts: 220, maxWatts: 700, stageName: 'A', date: 'd' };
    const first = updatePersonalBests({}, ride);
    expect(first.beaten).toEqual([]);
    expect(Object.keys(first.bests).sort()).toEqual(['avg20W', 'avg5W', 'peakW']);
    const better = updatePersonalBests(first.bests, { ...ride, maxWatts: 760, timeSec: 400, avgWatts: 215 });
    expect(better.beaten).toEqual([{ key: 'peakW', value: 760, previous: 700 }]);
  });

  it('keeps one rival with a head-to-head that adds up', () => {
    const first = race(signed(), 6);
    expect(first.career.rival).toBeNull(); // one race is too little to judge by
    const one = race(first.career, 6);
    const rival = one.career.rival!;
    expect(rival.teamId).not.toBe(one.career.teamId);
    const done = season(signed(), 6);
    expect(done.rival!.riderId).toBe(rival.riderId);
    expect(done.rival!.wins + done.rival!.losses).toBeGreaterThanOrEqual(3);
    const promoted = race(race(signed(startNextSeason({ ...done, reputation: 200 })), 6).career, 6);
    expect(getTeamById(promoted.career.rival!.teamId).tier).toBe('proteam');
  });

  it('unlocks milestones once and reports them on the record', () => {
    const win = race(signed(), 1);
    expect(win.record.newAchievements).toEqual(['first-race', 'first-top10', 'first-podium', 'first-win']);
    expect(race(win.career, 1, { objectives: 0 }).record.newAchievements).toEqual([]);
    expect(win.career.history[0]).toEqual(win.record);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(12);
  });

  it('makes a trusted rider leader only with a top-10 finish', () => {
    const trusted = { ...signed(), managerTrust: 80 };
    expect(race(trusted, 18).record.promotedToLeader).toBe(false);
    expect(race(trusted, 9).record.promotedToLeader).toBe(true);
  });

  it('writes headlines from results, without quotes, and keeps the list short', () => {
    let c = race(signedPlain(), 1).career;
    expect(c.news.some((n) => n.headline === 'Rider wins Skagen Coastal GP')).toBe(true);
    c = applyOffDay(applyOffDay(c, 'recon'), 'team');
    expect(c.news[0].kind).toBe('preview');
    for (let s = 0; s < 4; s++) c = signed(startNextSeason(season({ ...c, calendarIndex: 0, calendarResults: {} }, 3)));
    expect(c.news.length).toBeLessThanOrEqual(30);
    expect(new Set(c.news.map((n) => n.id)).size).toBe(c.news.length);
    for (const n of c.news) expect(`${n.headline} ${n.body ?? ''}`).not.toMatch(/["“”]/);
  });
});

describe('condition advice', () => {
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[1]);
  const raced = { ...signed(), totals: { ...createInitialCareer().totals, races: 1 } };

  it('trains for the course, then goes to see it, and races when the days are used', () => {
    expect(recommendDay(raced, stage)).toMatchObject({ kind: 'workout', workout: { category: 'threshold' } });
    const trained = applyWorkoutCompletion(raced, workoutForStage(stage), 200, 100, 3600).career;
    expect(recommendDay(trained, stage)).toMatchObject({ kind: 'off', offDay: 'recon' });
    expect(recommendDay({ ...raced, trainingDaysLeft: 0 }, stage).kind).toBe('race');
    expect(recommendDay(signed(), stage).kind).toBe('race'); // first race of the career
  });

  it('never makes form cost anything', () => {
    for (let form = 0; form <= 100; form++) expect(formEffectPct(form)).toBeGreaterThanOrEqual(0);
    expect(formEffectPct(60)).toBe(0);
    expect(formEffectPct(80)).toBeCloseTo(1.5, 5);
    expect(formEffectPct(100)).toBeCloseTo(3, 5);
    for (const fitness of [40, 62, 95, 100]) {
      for (const w of WORKOUT_CATALOG) {
        const gain = formAfterWorkout({ ...raced, fitness }, w) - fitness;
        expect(gain).toBeLessThanOrEqual(6);
        expect(gain).toBeGreaterThanOrEqual(Math.min(3, 100 - fitness));
      }
    }
  });
});

describe('days off the bike', () => {
  it('load an older save with the value that is gone and a goal under its old name', () => {
    const c = signed();
    const old = { ...c, freshness: 31, recon: undefined, daysOff: undefined, seasonGoals: c.seasonGoals.map((g) => (g.kind === 'fitness' ? { ...g, title: 'Reach fitness 75' } : g)) };
    const loaded = careerStorage.importJson(JSON.stringify(old));
    expect(loaded.seasonGoals.map((g) => g.title)).toContain('Reach form 75');
    expect([loaded.recon, loaded.daysOff, 'freshness' in loaded]).toEqual([null, null, false]);
  });

  it('lose nothing in five races in a row, and meet the rider halfway in the new season', () => {
    let c = signed();
    for (let i = 0; i < 5; i++) {
      const next = race(c, 20).career;
      expect(next.fitness).toBe(c.fitness + 2);
      c = next;
    }
    expect(startNextSeason({ ...c, fitness: 90 }).fitness).toBe(75);
    expect(startNextSeason({ ...c, fitness: 50 }).fitness).toBe(55);
  });

  it('give each kind once before a race and take no form', () => {
    const c = signedPlain();
    const once = applyOffDay(c, 'sponsor');
    expect(once.fitness).toBe(c.fitness);
    expect(once.reputation).toBe(c.reputation + 4);
    expect(once.cash).toBe(c.cash + sponsorPay(c));
    expect(applyOffDay(once, 'sponsor')).toBe(once);
    const both = applyOffDay(once, 'team');
    expect(both.trainingDaysLeft).toBe(0);
    expect(applyOffDay(both, 'recon')).toBe(both);
    const after = race(both, 9).career;
    expect([after.recon, after.daysOff]).toEqual([null, null]);
    expect(applyOffDay(after, 'sponsor')).not.toBe(after);
  });

  it('keep recon and team day out of a time trial', () => {
    expect(offDaysFor(PRO_TT, 'tudor')).toEqual(['sponsor']);
  });

  it('bring the kind of day found on recon to the race, every time it is started', () => {
    const base = signedPlain();
    const event = getSeasonCalendar('continental')[0];
    const stage = buildStageFromCalendarEvent(event);
    const spline = new CourseSpline(stage, 0.25);
    for (const roll of [0.05, 0.4, 0.6, 0.95]) {
      const scouted = applyOffDay(base, 'recon', () => roll);
      const c = careerStorage.importJson(careerStorage.exportJson(scouted));
      expect(c.recon).toEqual(scouted.recon);
      for (const seed of [3, 71]) {
        const riders = buildStartList({ stage, career: c, spline, seed, ...racePrep(c, stage.id) });
        expect(getRaceDirector(riders)!.plot.kind).toBe(c.recon!.plot);
      }
      expect(racePrep(c, 'conti-2-ardennes')).toEqual({ plot: undefined, teamDay: false });
    }
    const team = applyOffDay(base, 'team');
    const field = (c: CareerState) => buildStartList({ stage, career: c, spline, seed: 3, ...racePrep(c, stage.id) });
    const [plain, ready] = [field(base), field(team)];
    expect(getRaceDirector(plain)!.extraChasers).toBe(0);
    expect(getRaceDirector(ready)!.extraChasers).toBe(1);
    plain.forEach((r, i) => expect(ready[i].wPrimeMaxJ / r.wPrimeMaxJ).toBeCloseTo(r.isTeammate ? 1.12 : 1, 5));
  });
});

describe('course insight and race story', () => {
  const stageOf = (id: string) => buildStageFromCalendarEvent(getSeasonCalendar('continental').find((e) => e.id === id)!);

  it.each([
    // Real finish times from playtests, seconds
    ['conti-1-skagen', 'long', 1158],
    ['conti-2-ardennes', 'long', 1550],
    ['wt-3-tdf-1', 'long', 717],
  ] as const)('estimates %s %s around the ridden time', (id, scale, sec) => {
    const { low, high } = estimateMinutes(id === TOUR_TT.id ? TOUR_TT : stageOf(id), scale, createInitialCareer());
    expect(low).toBeLessThanOrEqual(sec / 60 + 2);
    expect(high).toBeGreaterThanOrEqual(sec / 60 - 2);
    expect(high / low).toBeLessThan(1.35);
  });

  it('prefers light gear uphill and aero gear on the flat', () => {
    const base = createInitialCareer();
    const c = {
      ...base,
      aeroPreset: { ...base.equipped, frame: 'frame-aero-pro', wheels: 'wheels-aero-65' },
      climbingPreset: { ...base.equipped, frame: 'frame-climb-wt', wheels: 'wheels-climb-32' },
    };
    const wtStage = (id: string) => buildStageFromCalendarEvent(getSeasonCalendar('worldtour').find((e) => e.id === id)!);
    expect(compareSetups(TOUR_TT, 1, c).faster).toBe('aero');
    expect(compareSetups(wtStage('wt-5-tdf-3'), 1, c).faster).toBe('climbing');
    expect(compareSetups(stageOf('conti-1-skagen'), 1, base)).toEqual({ faster: 'same', seconds: 0 });
    const t0 = referenceTimes(c.calibration, base.equipped, c.abilities);
    const t1 = referenceTimes(c.calibration, c.aeroPreset, c.abilities);
    expect(t0.flatSec - t1.flatSec).toBeGreaterThan(15);
    expect(t0.climbSec).toBeGreaterThan(t1.climbSec);
  });

  it('tells a sprint and a lone win apart', () => {
    const c = signed();
    const sprint = race(c, 5, { gapSec: 0.1 });
    expect(buildRaceStory(sprint.stage, sprint.results, sprint.record, c.calibration).points[0].title).toBe('It came down to a sprint');
    const solo = race(c, 1, { gapSec: 40 });
    const story = buildRaceStory(solo.stage, solo.results, solo.record, c.calibration);
    expect(story.headline).toBe('You won');
    expect(story.summary).toContain('40 seconds');
    expect(story.points[0].title).toBe('You won alone');
  });
});

describe('older saves', () => {
  it('rebuild what they can from their history and get goals mid-season', () => {
    const mid = race(race(signed(), 2, { max: 810 }).career, 14).career as unknown as Record<string, unknown>;
    for (const k of ['seasonGoals', 'seasonStartReputation', 'seasonHistory', 'personalBests', 'achievements', 'totals', 'rival', 'news', 'seenTips']) delete mid[k];
    const c = careerStorage.importJson(JSON.stringify(mid));
    expect(c.seasonGoals).toHaveLength(3);
    expect(c.totals).toMatchObject({ races: 2, terrainTop10s: ['coastal'] });
    expect(c.personalBests.peakW?.value).toBe(810);
    expect(c.achievements['first-podium']).toBeDefined();
    expect(c.seasonStartReputation).toBe(0);
    expect(c.news).toEqual([]);
    expect(careerStorage.importJson(JSON.stringify(c))).toEqual(c); // stable once migrated
    expect(race(c, 3).career.calendarIndex).toBe(3);
  });
});

describe('economy over three seasons', () => {
  /** Money and skill points earned by finishing every race in `position` with `objectives` met. */
  const earn = (position: number, objectives: number) => {
    let c = signed();
    const out: { cash: number; sp: number }[] = [];
    for (let s = 0; s < 3; s++) {
      c = season(c, position, objectives);
      const closed = startNextSeason(c);
      out.push({ cash: closed.cash, sp: closed.skillPoints });
      c = signed(closed);
    }
    return out;
  };
  const allGear = EQUIPMENT_CATALOG.reduce((s, e) => s + e.price, 0);
  const allSkills = ABILITY_META.reduce((s, a) => s + a.costs.reduce((x, y) => x + y, 0), 0);
  const bestSet = EQUIPMENT_CATALOG.filter((e) => e.tier === 4).reduce((s, e) => s + e.price, 0);

  it('forces choices for a top-10 rider and still for a strong one early on', () => {
    const steady = earn(9, 1);
    expect(steady[0].cash).toBeGreaterThan(3300); // the two dearest parts of the second tier in the first season
    expect(steady[0].cash - createInitialCareer().cash).toBeLessThan(5400); // but not all four
    expect(steady[2].cash).toBeGreaterThan(bestSet * 0.5);
    expect(steady[2].cash).toBeLessThan(allGear);
    expect(steady[1].cash).toBeLessThan(bestSet);
    const strong = earn(2, 2);
    expect(strong[0].cash).toBeLessThan(bestSet);
    expect(strong[0].sp).toBeLessThan(allSkills * 0.5);
    expect(steady[2].sp).toBeLessThan(allSkills * 1.1);
  });

  it('tells which long goal and rank the end of the season brings', () => {
    const past = [1, 2, 3, 4, 5].map((seasonNumber) => ({ seasonNumber, teamId: 'uae', wins: 0, goalsMet: 0, goalsTotal: 0 }) as SeasonHistoryEntry);
    const career = { ...race(signed(), 5).career, seasonNumber: 6, teamId: 'uae', seasonHistory: past, reputation: 650, rankTold: 0 };
    const closed = closeSeason(career);
    expect(closed.legacy).toContain('loyal');
    expect(closed.rank).toBe(1);
    expect(closed.career.legacy.loyal.season).toBe(6);
  });
});
