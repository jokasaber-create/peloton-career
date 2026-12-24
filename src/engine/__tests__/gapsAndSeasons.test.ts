import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getTeamById } from '../../data/teamsAndRiders';
import { getWorkoutById } from '../../data/workouts';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, TeamTier } from '../../types/game';
import {
  applyContract,
  applyWorkoutCompletion,
  computeWorkoutRewards,
  createInitialCareer,
  generateContractOffers,
  getNextSeasonTier,
  getSeasonYear,
  getWorkoutPlannedSec,
  startNextSeason,
} from '../career';
import { CourseSpline } from '../CourseSpline';
import { GapClock } from '../gapClock';
import { GapTrend } from '../gapTrend';
import { generateStageObjectives, planStageObjectives } from '../objectives';
import { buildStartList, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { buildRaceResults } from '../raceResults';

const DT = 1 / 60;

/** Rides a whole Quick race with real gaps, holding the player near the bunch at `ftpPct`. */
function rideRace(tier: TeamTier, eventId: string, teamId: string, ftpPct: number) {
  const career = { ...createInitialCareer('Gap Test', 'DEN'), teamId };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar(tier).find((e) => e.id === eventId)!);
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline });
  const gapClock = new GapClock(riders, spline.totalLengthM);
  const player = riders.find((r) => r.isPlayer)!;
  const outMetrics: PelotonStepMetrics = {
    breakawayCount: 0,
    breakawayGapSec: 0,
    pelotonDist: 0,
    pelotonSpeedMs: 10,
    maxBreakDist: 0,
  };
  const abilitiesMult = computeAbilityMultipliers(career.abilities);
  const equipmentStats = computeEquipmentStats(career.equipped);
  const linesCrossed = new Set<string>();
  const lineCrossCounts: Record<string, number> = {};
  const trend = new GapTrend();
  let elapsedSec = 0;
  let maxRate = 0;
  let firstBreakGapSec = 0;
  while (!player.finished && elapsedSec < 3000) {
    elapsedSec += DT;
    stepPelotonSimulation({
      riders,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult,
      equipmentStats,
      freshness: 92,
      elapsedSec,
      dtSec: DT,
      playerRawWatts: career.calibration.ftp * ftpPct,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      linesCrossed,
      lineCrossCounts,
      outMetrics,
      gapClock,
    });
    if (firstBreakGapSec === 0 && outMetrics.isBreakEstablished) firstBreakGapSec = outMetrics.breakawayGapSec;
    if (outMetrics.breakawayCount === 0) trend.reset();
    else trend.sample(elapsedSec, outMetrics.pelotonDist, outMetrics.breakawayGapSec);
    maxRate = Math.max(maxRate, Math.abs(trend.closingSecPerKm() ?? 0));
  }
  const results = buildRaceResults({ riders, gapClock, elapsedSec, playerNationality: 'DEN', playerAvgWatts: 200 });
  return { riders, player, results, maxRate, firstBreakGapSec, linesCrossed };
}

describe('real time gaps', () => {
  /** Two riders on a bare road, moved by hand. */
  const duel = (leadStartM: number, chaserStartM: number) => {
    const career = createInitialCareer();
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    const list = buildStartList({ stage, career, spline: new CourseSpline(stage, 0.25) });
    const [chaser, lead] = list;
    lead.distanceM = leadStartM;
    chaser.distanceM = chaserStartM;
    lead.speedMs = chaser.speedMs = 10;
    const clock = new GapClock([chaser, lead], 1010);
    const move = (r: typeof lead, toM: number, fromSec: number, toSec: number) => {
      const fromM = r.distanceM;
      r.distanceM = toM;
      clock.record(r, fromM, fromSec, toSec);
    };
    return { lead, chaser, clock, move };
  };

  it('measures time since the lead passed the same point, not distance over current speed', () => {
    const { lead, clock, move } = duel(0, 0);
    move(lead, 500, 0, 100); // 5 m/s up the hill
    move(lead, 900, 100, 120); // 20 m/s down the other side
    expect(clock.lead.secondsSincePassage(250, 120)).toBeCloseTo(70, 6);
    expect(clock.lead.secondsSincePassage(262, 120)).toBeCloseTo(67.6, 6); // between two stored points
    expect(clock.lead.secondsSincePassage(700, 120)).toBeCloseTo(10, 6);
    expect(clock.lead.secondsSincePassage(890, 120)).toBeCloseTo(0.5, 6); // ahead of the last stored point
    expect(clock.lead.secondsSincePassage(900, 120)).toBe(0);
  });

  it('dates road behind a staggered start back in time and freezes the finish at the winner', () => {
    const { lead, chaser, clock, move } = duel(210, 10);
    expect(clock.lead.secondsSincePassage(10, 0)).toBeCloseTo(20, 6);
    move(chaser, 110, 0, 10);
    expect(clock.lead.secondsSincePassage(110, 10)).toBeCloseTo(20, 6);
    move(lead, 1010, 0, 80);
    expect(clock.lead.secondsSincePassage(1010, 95)).toBeCloseTo(15, 6);
  });

  it('keeps the break as its own reference when the player rides ahead of it', () => {
    const { chaser, clock, move } = duel(210, 10); // the chaser is the player
    move(chaser, 1000, 0, 50);
    expect(clock.lead.secondsSincePassage(200, 60)).toBeCloseTo(61, 6);
    expect(clock.rivalLead.secondsSincePassage(200, 60)).toBeCloseTo(61, 6);
  });

  it.each([
    ['continental', 'conti-1-skagen', 'coloquick', 0.72],
    ['continental', 'conti-3-kattegat-tt', 'coloquick', 0.95],
    ['worldtour', 'wt-3-tdf-1', 'uae', 1.0],
    ['continental', 'conti-2-ardennes', 'coloquick', 0.85],
  ] as const)(
    'gives consistent results and believable closing rates in %s %s',
    (tier, eventId, teamId, ftpPct) => {
      const { results, player, riders, maxRate } = rideRace(tier, eventId, teamId, ftpPct);
      expect(player.finished).toBe(true);
      expect(results).toHaveLength(riders.length);
      expect(results[0].gapSec).toBe(0);
      for (let i = 1; i < results.length; i++) {
        expect(results[i].position).toBe(i + 1);
        expect(results[i].timeSec).toBeGreaterThanOrEqual(results[i - 1].timeSec);
        expect(results[i].gapSec).toBeCloseTo(results[i].timeSec - results[0].timeSec, 9);
      }
      // The live gap of a finisher is the gap in the results
      expect(results.find((r) => r.isPlayer)!.gapSec).toBeCloseTo(player.gapToLeaderSec, 9);
      // Nobody is parked at the player's own time while still on the road
      const last = results[results.length - 1];
      if (!riders.find((r) => r.id === last.riderId)!.finished) {
        expect(last.timeSec).toBeGreaterThan(player.finishTimeSec);
      }
      expect(maxRate).toBeLessThan(150); // an attack on a 9 % slope gains about 130 s per km on a bunch at 12 km/h
      // Finish times are interpolated, so they do not sit on the 60 Hz grid
      expect(riders.some((r) => r.finished && Math.abs(r.finishTimeSec * 60 - Math.round(r.finishTimeSec * 60)) > 0.01)).toBe(true);
    },
    30_000
  );

  it('starts every race from a clean clock', () => {
    const first = rideRace('continental', 'conti-1-skagen', 'coloquick', 0.72);
    const second = rideRace('continental', 'conti-1-skagen', 'coloquick', 0.72);
    expect(first.firstBreakGapSec).toBeGreaterThan(3); // measured as the break is let go, not at the start
    expect(second.firstBreakGapSec).toBe(first.firstBreakGapSec);
    expect(second.results).toEqual(first.results);
  }, 30_000);
});

describe('tiers and contracts', () => {
  const sign = (c: CareerState) => applyContract(c, generateContractOffers(c)[0]);

  it('moves up one tier per season however high the reputation', () => {
    let career: CareerState = { ...sign(createInitialCareer()), reputation: 900 };
    expect(career.seasonTier).toBe('continental');
    for (const tier of ['proteam', 'worldtour', 'worldtour'] as const) {
      expect(getNextSeasonTier(career)).toBe(tier);
      career = startNextSeason(career);
      expect(career.contract).toBeNull();
      const offerTiers = generateContractOffers(career).map((o) => getTeamById(o.teamId).tier);
      expect(offerTiers[0]).toBe(tier);
      if (tier === 'proteam') expect(offerTiers).not.toContain('worldtour');
      const rank = { worldtour: 0, proteam: 1, continental: 2 };
      expect(offerTiers).toEqual([...offerTiers].sort((a, b) => rank[a] - rank[b]));
      career = sign(career);
      expect(career.seasonTier).toBe(tier);
    }
  });

  it('always leaves a signable offer, also right at the tier thresholds', () => {
    for (const [seasonTier, reputation] of [['continental', 0], ['proteam', 140], ['worldtour', 380], ['worldtour', 10]] as const) {
      const career: CareerState = { ...createInitialCareer(), seasonNumber: 3, seasonTier, reputation };
      const open = generateContractOffers(career).filter((o) => reputation >= o.minReputation);
      expect(open.length).toBeGreaterThan(0);
      if (reputation >= 140) expect(getTeamById(open[0].teamId).tier).toBe(seasonTier);
    }
  });

  it('refuses to switch teams once signed', () => {
    const signed = sign(createInitialCareer());
    const other = generateContractOffers(createInitialCareer()).find((o) => o.teamId !== signed.teamId)!;
    expect(applyContract(signed, other)).toBe(signed);
  });

  it('advances the year and age with the season', () => {
    const next = startNextSeason(createInitialCareer());
    expect(getSeasonYear(1)).toBe(2026);
    expect(getSeasonYear(next.seasonNumber)).toBe(2027);
    expect(next.age).toBe(20);
  });

  const load = (patch: Record<string, unknown>) => {
    const save: Record<string, unknown> = { ...createInitialCareer('Old Save', 'DEN'), calibrated: true, ...patch };
    if (patch.contract === undefined) delete save.contract;
    return careerStorage.importJson(JSON.stringify(save));
  };
  const oldContract = { ...generateContractOffers(createInitialCareer())[0] };

  it('keeps old mid-season saves racing with their team, with or without a contract', () => {
    const midSeason = { calendarIndex: 3, calendarResults: { a: { eventId: 'a', position: 4 } }, seasonTier: 'worldtour' };
    const kept = load({ ...midSeason, seasonNumber: 2, contract: oldContract });
    expect(kept.contract).toEqual(oldContract);
    expect(kept.seasonTier).toBe('worldtour');

    const repaired = load({ ...midSeason, teamId: 'uae', role: 'leader' });
    expect(repaired.contract).toMatchObject({ teamId: 'uae', role: 'leader', salaryPerRace: getTeamById('uae').baseSalary });
    expect(repaired.calendarIndex).toBe(3);

    const done = load({ ...midSeason, seasonCompleted: true, contract: null });
    expect(done.contract).not.toBeNull();
    expect(startNextSeason(done).seasonTier).toBe('worldtour');
  });

  it('asks old saves at the start of a season to sign, and offers their tier', () => {
    const wt = load({ seasonNumber: 2, seasonTier: 'worldtour', reputation: 562, contract: oldContract });
    expect(wt.contract).toBeNull();
    expect(getTeamById(generateContractOffers(wt)[0].teamId).tier).toBe('worldtour');
    expect(load({}).contract).toBeNull();
    expect(load({ contract: oldContract }).contract).toEqual(oldContract); // season 1, just signed
  });
});

describe('one source for objectives', () => {
  it('previews exactly what the race start list produces, for every event and role', () => {
    for (const [tier, teamId] of [['continental', 'coloquick'], ['proteam', 'tudor'], ['worldtour', 'uae']] as const) {
      for (const ev of getSeasonCalendar(tier)) {
        for (const role of ['free_role', 'leader'] as const) {
          const career = { ...createInitialCareer(), teamId, role };
          const stage = buildStageFromCalendarEvent(ev);
          const list = buildStartList({ stage, career, spline: new CourseSpline(stage, 0.25) });
          expect(planStageObjectives(stage, { role, teamId })).toEqual(generateStageObjectives(stage, role, teamId, list));
          for (const o of planStageObjectives(stage, career)) if (o.rivalId) expect(list.some((r) => r.id === o.rivalId)).toBe(true);
        }
      }
    }
  });

  it.each([
    ['proteam', 'pro-3-chrono', 'tudor', 'Niklas Larsen'],
    ['worldtour', 'wt-3-tdf-1', 'uae', 'Remco Evenepoel'],
    ['worldtour', 'wt-3-tdf-1', 'redbull-bora', 'Filippo Ganna'],
    ['continental', 'conti-3-kattegat-tt', 'coloquick', 'Martin Toft Madsen'],
  ] as const)('picks the strongest featured time trialist in %s %s for %s', (tier, eventId, teamId, rival) => {
    const stage = buildStageFromCalendarEvent(getSeasonCalendar(tier).find((e) => e.id === eventId)!);
    const objective = planStageObjectives(stage, { role: 'free_role', teamId }).find((o) => o.type === 'beat_rival')!;
    expect(objective.rivalName).toBe(rival);
  });
});

describe('unfinished workouts', () => {
  const career = { ...createInitialCareer(), freshness: 70, fitness: 60 };
  const workout = getWorkoutById('threshold-2x10');
  const planned = getWorkoutPlannedSec(workout);

  it('pays in proportion to the time ridden and still uses the training day', () => {
    const full = applyWorkoutCompletion(career, workout, 220, 100, planned);
    expect(full.log).toMatchObject({ skillXpGained: 46, freshnessDelta: -14 });
    expect(full.career).toMatchObject({ skillPoints: 3, fitness: 65, freshness: 56, trainingDaysLeft: 1 });

    const half = applyWorkoutCompletion(career, workout, 220, 100, planned / 2);
    expect(half.log).toMatchObject({ skillXpGained: 23, freshnessDelta: -7 });
    expect(half.career).toMatchObject({ skillPoints: 2, fitness: 63, freshness: 63, trainingDaysLeft: 1 });

    const none = applyWorkoutCompletion(career, workout, 220, 100, 1);
    expect(none.career).toMatchObject({ skillPoints: 0, fitness: 60, freshness: 70, trainingDaysLeft: 1 });
    expect(none.log.skillXpGained).toBe(0);
  });

  it('banks exactly what the finish button promised, level-up included', () => {
    const close = { ...career, skillXp: { ...career.skillXp, enduranceTank: 90 } };
    const promised = computeWorkoutRewards(close, workout, 90, planned * 0.4);
    const { career: next } = applyWorkoutCompletion(close, workout, 220, 90, planned * 0.4);
    expect(promised.leveledUp).toBe(true);
    expect(next.abilities.enduranceTank).toBe(close.abilities.enduranceTank + 1);
    expect(next.skillXp.enduranceTank).toBe(90 + promised.skillXp - 100);
    expect(next.skillPoints - close.skillPoints).toBe(promised.skillPoints);
    expect(next.fitness - close.fitness).toBe(promised.fitnessDelta);
    expect(next.freshness - close.freshness).toBe(promised.freshnessDelta);
  });
});
