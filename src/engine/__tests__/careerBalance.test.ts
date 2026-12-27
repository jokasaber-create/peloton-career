import { describe, expect, it } from 'vitest';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { STAGES } from '../../data/stages';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, CoachObjective, RaceResultEntry, RaceStory } from '../../types/game';
import { formatGap, wholeGapSec } from '../../utils/format';
import { getTeamById } from '../../data/teamsAndRiders';
import * as Career from '../career';
import { buildSeasonReview } from '../careerDepth';
import { recommendDay } from '../condition';
import { getCourse, getRaceKind, lateClimbOf, planRider, RACE_KIND_TEXT, racePlan, raceSummary, referenceTimes } from '../courseInsight';
import { CourseSpline } from '../CourseSpline';
import { planStageObjectives } from '../objectives';
import { findClimbs, planClimb, planTimeTrial } from '../pacing';
import { selectStartListEntries } from '../startList';
import { buildRaceStory } from '../raceStory';
import { isOneSided } from '../rival';
import { isGoalMet, isGoalSecure } from '../seasonGoals';
import { raceStakes } from '../stakes';
import { PRO_TT } from './timeTrials';

const sign = (c: CareerState = Career.createInitialCareer('Test Rider', 'DEN')) => Career.applyContract(c, Career.generateContractOffers(c)[0]);
const nextStage = (c: CareerState) => buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier)[c.calendarIndex]);

/** Mulberry32, so every run of the model rides the same races. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One race with a field ordered by its ratings and some luck, the player in the given place. */
function race(c: CareerState, position: number, seed = 1, timeOf = (i: number) => 1800 + i) {
  const stage = nextStage(c);
  const next = random(seed);
  const rating = stage.format === 'tt' ? 'tt' : stage.biome === 'alpine' ? 'mountain' : stage.biome === 'hills' ? 'hills' : 'sprint';
  const order = selectStartListEntries(stage, c.teamId)
    .map((e) => ({ e, v: e.rider.ratings[rating] + next() * 14 }))
    .sort((a, b) => b.v - a.v)
    .map(({ e }) => ({ riderId: e.rider.id, name: e.rider.name, teamId: e.team.id, teamCode: e.team.code, isPlayer: false, isTeammate: e.isTeammate }));
  order.splice(position - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'YOU', isPlayer: true, isTeammate: false });
  const results: RaceResultEntry[] = order.map((r, i) => ({
    ...r, nationality: 'X', avgWatts: 210, sprintPoints: 0, komPoints: 0, position: i + 1, timeSec: timeOf(i), gapSec: timeOf(i) - timeOf(0),
  }));
  // A rider this far up usually gets this much of what the coach asks for
  const bonusWithin = { kom_top: 5, chase_breakaway: 15 } as Record<string, number>;
  const objectives: CoachObjective[] = planStageObjectives(stage, c).map((o) => ({
    ...o,
    completed: o.type === 'beat_rival' && o.kind === 'primary' ? position < results.find((r) => r.riderId === o.rivalId)!.position
      : o.type === 'best_teammate' ? position < Math.min(...results.filter((r) => r.isTeammate).map((r) => r.position))
      : position <= (o.kind === 'primary' && (o.type.endsWith('_top') || o.type === 'place_at') ? o.targetValue : bonusWithin[o.type] ?? (o.kind === 'primary' ? 10 : 20)),
  }));
  return { stage, results, ...Career.applyRaceCompletion(c, stage, results, objectives, 800) };
}

const LEVELS = {
  weak: [[27, 22, 30, 24, 19], [25, 28, 21, 18, 31], [24, 26, 20, 29, 23]],
  decent: [[12, 9, 8, 14, 10], [9, 13, 7, 11, 10], [10, 8, 15, 9, 12]],
  strong: [[6, 3, 4, 1, 7], [5, 1, 4, 8, 3], [4, 6, 1, 3, 5]],
  dominant: [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1]],
};

/** Three seasons, prepared the way the game suggests and with nothing bought. */
function model(level: keyof typeof LEVELS) {
  let c = Career.createInitialCareer('Test Rider', 'DEN');
  return LEVELS[level].map((places, s) => {
    c = sign(c);
    const start = c;
    let leaderAfter = 0;
    let stayedOpen = true;
    places.forEach((place, i) => {
      while (c.trainingDaysLeft > 0) {
        const advice = recommendDay(c, nextStage(c));
        if (advice.kind === 'race') break;
        c =
          advice.kind === 'off'
            ? Career.applyOffDay(c, advice.offDay)
            : Career.applyWorkoutCompletion(c, advice.workout, 200, 92, Career.getWorkoutPlannedSec(advice.workout)).career;
      }
      const r = race(c, place, s * 100 + i);
      c = r.career;
      if (r.record.promotedToLeader) leaderAfter = i + 1;
      if (i < 4 && c.seasonGoals.every((g) => isGoalSecure(g, c))) stayedOpen = false;
    });
    const { entry } = buildSeasonReview(c);
    const end = c;
    c = Career.startNextSeason(c);
    return {
      tier: start.seasonTier, next: c.seasonTier, rep: c.reputation, cash: c.cash - start.cash, sp: c.skillPoints - start.skillPoints,
      fitness: end.fitness, trust: end.managerTrust, leaderAfter, goals: `${entry.goalsMet}/${entry.goalsTotal}`, stayedOpen,
    };
  });
}

describe('three seasons, four riders', () => {
  const table = { weak: model('weak'), decent: model('decent'), strong: model('strong'), dominant: model('dominant') };
  if (process.env.SEASON_TABLE) for (const [k, rows] of Object.entries(table)) for (const r of rows) console.log(k, JSON.stringify(r));

  it('lets a good season just reach the next level, and a weak one not', () => {
    expect(table.weak[0].next).toBe('continental');
    expect(table.weak[0].rep).toBeLessThan(80);
    expect(table.decent.map((s) => s.next)).toEqual(['proteam', 'worldtour', 'worldtour']);
    expect(table.decent[0].rep).toBeLessThan(170);
    expect(table.decent[1].rep).toBeLessThan(430);
    // Even winning everything does not skip the ProTeam years
    expect(table.dominant[0].rep).toBeLessThan(Career.TIER_THRESHOLDS.worldtour);
  });

  it('takes at least three good races to become leader, with every new team', () => {
    for (const s of [...table.strong, ...table.dominant]) expect(s.leaderAfter === 0 || s.leaderAfter >= 3).toBe(true);
    expect(table.dominant[0].leaderAfter).toBeGreaterThan(0);
    expect(table.weak.every((s) => s.leaderAfter === 0)).toBe(true);
  });

  it('keeps a goal open to the last race', () => {
    for (const rows of Object.values(table)) for (const s of rows) expect(s.stayedOpen).toBe(true);
    expect(table.decent[0].goals).not.toBe('3/3');
  });

  it('pays for a few choices, not for everything', () => {
    const secondTier = EQUIPMENT_CATALOG.filter((e) => e.tier === 2).reduce((s, e) => s + e.price, 0);
    expect(table.decent[0].cash).toBeGreaterThan(1800 + 1500);
    expect(table.decent[0].cash).toBeLessThan(secondTier);
    expect(table.dominant[0].cash).toBeGreaterThan(table.decent[0].cash * 1.5);
    expect(table.dominant[0].cash).toBeLessThan(11000);
    expect(table.decent[0].sp).toBeGreaterThan(35);
    // Nobody has to rest any more, so there is a workout before every race
    expect(table.dominant[0].sp).toBeLessThan(115);
    const all = EQUIPMENT_CATALOG.reduce((s, e) => s + e.price, 0);
    expect(table.dominant.reduce((s, r) => s + r.cash, 0)).toBeLessThan(all);
  });

  it('asks for training to reach the form goal', () => {
    let lazy = sign();
    for (let i = 0; i < 5; i++) lazy = race(lazy, 10, i).career;
    const goal = lazy.seasonGoals.find((g) => g.kind === 'fitness')!;
    expect(isGoalMet(goal, lazy)).toBe(false);
    expect(table.decent[0].fitness).toBeGreaterThanOrEqual(goal.target);
  });
});

describe('goals and stakes during the season', () => {
  it('adds one harder goal with the promotion, and never holds it against the rider', () => {
    let c: CareerState = { ...sign(), managerTrust: 74 };
    c = race(c, 4).career;
    expect(c.role).toBe('leader');
    expect(c.seasonGoals).toHaveLength(4);
    const extra = c.seasonGoals[3];
    expect(extra).toMatchObject({ kind: 'podiums', target: 1, isExtra: true });
    expect(isGoalMet(extra, c)).toBe(false);
    for (let i = 0; i < 4; i++) c = race(c, 4, i).career;
    expect(buildSeasonReview(c).entry.goalsTotal).toBe(3);
  });

  it('says what a race can settle only when it can', () => {
    const c = sign();
    expect(raceStakes(c, nextStage(c))).toBeNull();
    const close: CareerState = { ...c, reputation: 110 };
    expect(raceStakes(close, nextStage(close))).toBe('A top 10 here opens ProTeam contracts for next season.');
    expect(race(close, 10).career.reputation).toBeGreaterThanOrEqual(120);
    const trusted: CareerState = { ...c, managerTrust: 71 };
    expect(raceStakes(trusted, nextStage(trusted))).toContain('protected leader');
    let two = race(race(c, 8).career, 9).career;
    two = { ...two, managerTrust: 55, reputation: 0 };
    expect(raceStakes(two, nextStage(two))).toContain('secures the season goal');
  });
});

describe('rival', () => {
  it('gives way to a closer rider when the duel is one-sided, and tells it in facts', () => {
    let c = race(race(sign(), 5, 1).career, 5, 2).career;
    const far = selectStartListEntries(nextStage(c), c.teamId).filter((e) => !e.isTeammate).map((e) => e.rider)
      .sort((a, b) => a.ratings.sprint + a.ratings.tt - b.ratings.sprint - b.ratings.tt)[0];
    c = { ...c, rival: { riderId: far.id, name: far.name, teamId: far.teamId, sinceSeason: 1, wins: 4, losses: 0, lastMeeting: null } };
    expect(isOneSided(c.rival!)).toBe(true);
    const after = race(c, 5, 3).career;
    expect(after.rival!.riderId).not.toBe(far.id);
    expect(after.rival!.wins + after.rival!.losses).toBe(1);
    const news = after.news.find((n) => n.kind === 'rival')!;
    expect(news.headline).toContain('new rival');
    expect(news.body).toContain('4–0');
    expect(isOneSided({ wins: 5, losses: 2 })).toBe(false);
  });

  it('follows the rider up a level, to a team there', () => {
    let c = sign();
    for (let i = 0; i < 5; i++) c = race(c, 6, i).career;
    expect(c.rival).not.toBeNull();
    const up = sign(Career.startNextSeason({ ...c, reputation: 200 }));
    expect(up.seasonTier).toBe('proteam');
    expect(up.rival).toMatchObject({ riderId: c.rival!.riderId, wins: c.rival!.wins, losses: c.rival!.losses });
    expect(getTeamById(up.rival!.teamId).tier).toBe('proteam');
    // Older saves that carried the rival along without a new team drop him on loading
    expect(careerStorage.importJson(JSON.stringify({ ...up, rival: c.rival })).rival).toBeNull();
  });
});

describe('garage', () => {
  const base = Career.createInitialCareer();
  const ref = (parts: Partial<CareerState['equipped']>) => referenceTimes(base.calibration, { ...base.equipped, ...parts }, base.abilities);

  it('makes climbing parts win uphill and aero parts on the flat', () => {
    const pairs = [
      [{ wheels: 'wheels-climb-32' }, { wheels: 'wheels-aero-65' }],
      [{ frame: 'frame-climb-wt' }, { frame: 'frame-aero-pro' }],
      [{ frame: 'frame-climb-wt', wheels: 'wheels-climb-32', helmet: 'helmet-race' }, { frame: 'frame-aero-pro', wheels: 'wheels-aero-65', helmet: 'helmet-tt-pro' }],
    ];
    for (const [climb, aero] of pairs) {
      expect(ref(climb).climbSec).toBeLessThan(ref(aero).climbSec - 1);
      expect(ref(aero).flatSec).toBeLessThan(ref(climb).flatSec - 1);
    }
  });

  it('fits owned parts to either setup and new parts wherever a starter part is', () => {
    let c = Career.purchaseEquipment({ ...base, cash: 9000 }, 'wheels-carbon-45');
    expect([c.aeroPreset.wheels, c.climbingPreset.wheels, c.equipped.wheels]).toEqual(Array(3).fill('wheels-carbon-45'));
    c = Career.purchaseEquipment(c, 'wheels-climb-32');
    expect(c.aeroPreset.wheels).toBe('wheels-climb-32'); // the setup on the bike
    expect(c.climbingPreset.wheels).toBe('wheels-carbon-45');
    c = Career.fitToSetup(Career.fitToSetup(c, 'wheels-climb-32', 'climbing'), 'wheels-carbon-45', 'aero');
    expect(c.climbingPreset.wheels).toBe('wheels-climb-32');
    expect(c.equipped).toEqual(c.aeroPreset);
    expect(c.equipped.wheels).toBe('wheels-carbon-45');
    expect(Career.fitToSetup(c, 'wheels-aero-65', 'aero')).toBe(c);
  });
});

describe('briefing', () => {
  const stageOf = (tier: 'continental' | 'proteam' | 'worldtour', id: string) => buildStageFromCalendarEvent(getSeasonCalendar(tier).find((e) => e.id === id)!);
  const rider = planRider(Career.createInitialCareer());

  it('gives the power targets the race display shows', () => {
    for (const scale of [0.28, 0.56]) {
      const tt = PRO_TT;
      const s = new CourseSpline(tt, scale);
      const rise = s.sampleAtDistance(s.totalLengthM).position.y - s.sampleAtDistance(0).position.y;
      const t = planTimeTrial(s.totalLengthM, (rise / s.totalLengthM) * 100, rider.ftp, rider.weightKg, rider.bikeKg);
      expect(racePlan(tt, getCourse(tt, scale), rider, null)[1].what).toContain(`${t.lowW} to ${t.highW} W`);

      const hills = stageOf('continental', 'conti-2-ardennes');
      const plan = racePlan(hills, getCourse(hills, scale), rider, null).map((p) => p.what).join(' ');
      for (const climb of findClimbs(new CourseSpline(hills, scale))) {
        const c = planClimb(climb, rider.ftp, rider.weightKg, rider.bikeKg);
        expect(plan).toContain(`${c.lowW} to ${c.highW} W`);
      }
    }
  });

  it('knows a crosswind race and a cobbled race from the course', () => {
    const kind = (tier: 'continental' | 'proteam' | 'worldtour', id: string, scale = 1) => getRaceKind(stageOf(tier, id), getCourse(stageOf(tier, id), scale));
    for (const scale of [0.28, 0.56]) {
      expect(kind('proteam', 'pro-1-nordic', scale)).toBe('crosswind');
      expect(kind('worldtour', 'wt-1-classic', scale)).toBe('pave');
      expect(kind('continental', 'conti-1-skagen', scale)).toBe('bunch_sprint');
      expect(kind('worldtour', 'wt-4-tdf-2', scale)).toBe('bunch_sprint');
    }
    for (const k of ['crosswind', 'pave'] as const) expect(RACE_KIND_TEXT[k].summary).not.toMatch(/arrives together/);
  });
});

describe('results tell what happened', () => {
  const log: RaceStory = {
    peak6sW: 700, best20mW: 240, best20mSec: 1200, sprintOpenedAtM: 200, sprintOpenedFromPlace: 1, placeAt1km: 1, placesGainedLastKm: 0,
    timeInBreakSec: 300, breakTurnsTaken: 7, attacksFollowed: 0, attacksLaunched: 1, teamOrders: [], timeChecks: [],
  };
  const text = (s: ReturnType<typeof buildRaceStory>) => s.points.map((p) => `${p.title}. ${p.text}`).join(' ');

  it('does not talk about turns and wheels to a rider who won alone', () => {
    const c = sign();
    const r = race(c, 1, 1, (i) => (i === 0 ? 1800.4 : 1821.6 + i * 0.1));
    const story = buildRaceStory(r.stage, r.results, { ...r.record, avgDraftPct: 8 }, c.calibration, { ...log, soloFromM: 6888 });
    expect(story.points[0].title).toBe('You won alone');
    expect(story.points[0].text).toContain('km 6.9, near Harbor Sprint');
    expect(text(story)).not.toMatch(/turn|wheel|sprint held/i);
  });

  it('tells a dropped rider so, and where when it is known', () => {
    const c = sign();
    const r = race(c, 31, 1, (i) => 1800 + i * 0.2 + (i >= 30 ? 95 : 0));
    const record = { ...r.record, avgDraftPct: 31 };
    const story = buildRaceStory(r.stage, r.results, record, c.calibration, { ...log, timeInBreakSec: 0, attacksLaunched: 0 });
    expect(story.points[0].title).toBe('You lost contact');
    expect(text(story)).not.toContain('used the bunch well');
    expect(story.points[0].text).not.toContain('km');
    const known = buildRaceStory(r.stage, r.results, record, c.calibration, { ...log, contactLostAtM: 2576 });
    expect(known.points[0].text).toContain('km 2.6, near Dune Cobbles I');
  });

  it('rounds a gap the same way in the news, the story, the table and the record', () => {
    const c = sign();
    const times = (i: number) => (i === 0 ? 1800.4 : 1821.6 + i);
    const r = race(c, 1, 1, times);
    const gap = wholeGapSec(r.results[1].timeSec, r.results[0].timeSec);
    expect(gap).toBe(23);
    expect(r.career.news.find((n) => n.headline.includes('wins'))!.body).toContain('23 seconds');
    expect(buildRaceStory(r.stage, r.results, r.record, c.calibration).summary).toContain('23 seconds');
    expect(formatGap(gap)).toBe('+23s');
    expect(race(c, 2, 1, times).record.gapSec).toBe(23);
  });
});

describe('players from before', () => {
  it('keep reputation, money, skills and an unlocked level', () => {
    const old = { ...sign(), reputation: 603, cash: 15012, skillPoints: 222, managerTrust: 92, role: 'leader', seasonPlaces: undefined };
    const c = careerStorage.importJson(JSON.stringify(old));
    expect(c).toMatchObject({ reputation: 603, cash: 15012, skillPoints: 222, managerTrust: 92, role: 'leader', seasonPlaces: {} });
    expect(Career.getNextSeasonTier(c)).toBe('proteam');
    expect(race(c, 12).career.reputation).toBeGreaterThan(603);
  });

  it('warns of late climbs before a bunch sprint, on the one course that has them', () => {
    const late = STAGES.filter((s) => lateClimbOf(getRaceKind(s, getCourse(s, 1)), getCourse(s, 1)));
    expect(late.map((s) => s.id)).toEqual(['riviera-capes']);
    const course = getCourse(late[0], 0.56);
    expect(raceSummary('bunch_sprint', undefined, course)).toMatch(/climb close to the end/);
    const plan = racePlan(late[0], course, { ftp: 250, weightKg: 72, bikeKg: 7.5 }, 220);
    expect(plan.some((p) => p.what.includes('The last climb starts here'))).toBe(true);
    expect(plan.some((p) => /feel easy/.test(p.what))).toBe(false);
  });
});
