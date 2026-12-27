import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { LiveRiderSimState, PlotKind, TeamOrder } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector } from '../raceDirector';
import { energyState, leadoutLegs, riderEnergyPct, settleReserve, teammateJob } from '../teamEnergy';

const DT = 1 / 60;

function setUp(seed: number, openingBreak = false, plot?: PlotKind) {
  const career = createInitialCareer('Tactician', 'DEN');
  const event = getSeasonCalendar('continental').find((e) => e.id === 'conti-1-skagen')!;
  const stage = { ...buildStageFromCalendarEvent(event), preBreakaway: openingBreak };
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline, seed, plot });
  const player = riders.find((r) => r.isPlayer)!;
  const metrics: PelotonStepMetrics = {
    breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0,
  };
  const base = {
    riders, spline, stage, calibration: career.calibration, dtSec: DT,
    abilitiesMult: computeAbilityMultipliers(career.abilities),
    equipmentStats: computeEquipmentStats(career.equipped),
    playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0,
    linesCrossed: new Set<string>(), lineCrossCounts: {}, outMetrics: metrics,
  };
  let t = 0;
  const step = (watts: number, teamOrder: TeamOrder = 'sit_in') => {
    t += DT;
    stepPelotonSimulation({ ...base, elapsedSec: t, playerRawWatts: watts, teamOrder });
  };
  const mates = riders.filter((r) => r.isTeammate && !r.isStar);
  return { career, stage, spline, riders, player, metrics, mates, step, now: () => t, director: getRaceDirector(riders)! };
}

function rideUntilSettled(seed: number, plot?: PlotKind) {
  const race = setUp(seed, false, plot);
  const radio: string[] = [];
  let seq = 0;
  let firstAttackSec = 0;
  let settledGapSec = 0;
  // The radio waits until the riders in front are really clear
  while ((race.director.phase === 'attacks' || !race.director.isBreakAnnounced) && race.now() < 240) {
    race.step(race.career.calibration.ftp * 0.68);
    if (race.director.attackCount > 0 && !firstAttackSec) firstAttackSec = race.now();
    if (race.director.phase === 'settled' && !settledGapSec) settledGapSec = race.metrics.breakawayGapSec;
    if (race.director.radioSeq !== seq) {
      seq = race.director.radioSeq;
      radio.push(race.director.radio);
    }
  }
  return { ...race, radio, firstAttackSec, settledGapSec };
}

describe('race dynamics', () => {
  it.each([[5, 'classic'], [7, 'big_break']] as Array<[number, PlotKind]>)('lets a suitable break go after teams have attacked in turn (seed %i, %s)', (seed, plot) => {
    const { director, riders, spline, metrics, radio, firstAttackSec, settledGapSec, step, career, now } = rideUntilSettled(seed, plot);
    expect(director.phase).toBe('settled');
    expect(firstAttackSec).toBeLessThan(90);
    expect(director.attackCount).toBeGreaterThanOrEqual(2);
    expect(director.attackingTeams.size).toBeGreaterThanOrEqual(3);
    const progress = metrics.pelotonDist / spline.totalLengthM;
    expect(progress).toBeGreaterThan(0.12);
    expect(progress).toBeLessThan(0.32);
    const group = riders.filter((r) => r.isBreakawayRider);
    expect(group.length).toBeGreaterThanOrEqual(2);
    expect(group.length).toBeLessThanOrEqual(6);
    expect(group.some((r) => r.isStar)).toBe(false);
    expect(new Set(group.map((r) => r.teamId)).size).toBeGreaterThan(1);
    expect(radio[radio.length - 1]).toContain('BREAK ESTABLISHED');

    // Then it settles: the gap grows, and nobody whose team is in front works behind it
    const gapAtStart = settledGapSec;
    const until = now() + 40;
    while (now() < until) step(career.calibration.ftp * 0.68);
    expect(metrics.breakawayGapSec).toBeGreaterThan(gapAtStart + 3);
    expect(metrics.pelotonPaceLabel).toBe('Steady');
    expect(director.teamInFront[director.controlTeamIdx]).toBe(false);
    expect(director.controlTeamIdx).not.toBe(director.playerTeamIdx);
  });

  it('is repeatable for a seed, different between seeds and keeps nothing from the last race', () => {
    const story = (seed: number) => rideUntilSettled(seed).radio.join('|');
    const first = story(1);
    expect(story(4)).not.toBe(first);
    expect(story(1)).toBe(first);
  });

  it('starts only a minority of flat races with the break already away', () => {
    const career = createInitialCareer();
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    const spline = new CourseSpline(stage, 0.25);
    let opening = 0;
    for (let seed = 1; seed <= 100; seed++) {
      if (buildStartList({ stage, career, spline, seed }).some((r) => r.isBreakawayRider)) opening++;
    }
    expect(opening).toBeGreaterThan(3);
    expect(opening).toBeLessThan(30);
  });

  it('only asks for the break to be brought back when there is one', () => {
    const { stage, career, player, riders } = setUp(1);
    const objs = Array.from({ length: 20 }, (_, k) => planStageObjectives(stage, { ...career, seasonNumber: k + 1 })).find((p) => p.some((o) => o.type === 'chase_breakaway'))!; // a season in which he asks for it
    const status = (finished: boolean, ctx: { formed: boolean; gap: number; ridden?: number }) =>
      evaluateObjectives(objs, player, riders, finished, null, null, {
        formed: ctx.formed, currentGapSec: ctx.gap, minGapAfterFormedSec: ctx.formed ? ctx.gap : 999, playerInBreakSec: ctx.ridden,
      }).find((o) => o.type === 'chase_breakaway')!.completed;
    expect(status(false, { formed: false, gap: 5 })).toBe(false); // a passing attack
    expect(status(true, { formed: false, gap: 0 })).toBe(true);
    expect(status(true, { formed: true, gap: 25 })).toBe(false);
    expect(status(false, { formed: true, gap: 25, ridden: 61 })).toBe(true);
  });
});

describe('teammate energy', () => {
  const drain = (r: LiveRiderSimState, staminaPct: number, wPrimeShare: number) => {
    r.staminaPct = staminaPct;
    r.staminaCapPct = staminaPct;
    r.wPrimeJ = r.wPrimeMaxJ * wPrimeShare;
  };

  it('is spent by chasing and only partly comes back', () => {
    const { mates, step, career, director } = setUp(3, true);
    director.chaseWill = 0;
    const mean = () => mates.reduce((s, m) => s + riderEnergyPct(m), 0) / mates.length;
    const w = career.calibration.ftp * 0.75;
    for (let i = 0; i < 60 * 60; i++) step(w, 'chase');
    const chased = mean();
    expect(chased).toBeLessThan(90);

    const rider = mates[0];
    drain(rider, 100, 1);
    rider.staminaPct = 60;
    settleReserve(rider, 100, 1);
    rider.staminaPct = 100; // all the rest in the world
    settleReserve(rider, 60, 1);
    expect(rider.staminaPct).toBeGreaterThan(60);
    expect(rider.staminaPct).toBeLessThan(90);
  });

  it('puts the freshest riders on the front in 2 Chase and leaves empty ones out', () => {
    const { mates, step } = setUp(3, true);
    drain(mates[0], 5, 0.05);
    mates[0].isSpent = true;
    drain(mates[1], 45, 0.5);
    for (let i = 0; i < 5; i++) step(200, 'chase');
    expect(mates.map((m) => m.isChasePulling)).toEqual([false, false, true, true]);
    expect(teammateJob(mates[0], 'chase')).toBe('RESTING');
    expect(teammateJob(mates[2], 'chase')).toBe('PULLING');
  });

  it('decides how good a lead-out is and names it for the panel', () => {
    expect(leadoutLegs(90)).toBe(1);
    expect(leadoutLegs(50)).toBeLessThan(0.5);
    expect(leadoutLegs(30)).toBe(0);
    expect([90, 60, 30, 10].map(energyState)).toEqual(['FRESH', 'OK', 'TIRED', 'EMPTY']);
  });
});
