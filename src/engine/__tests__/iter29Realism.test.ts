import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { getIntervalTargetFtpPct, getWorkoutById, WORKOUT_CATALOG } from '../../data/workouts';
import { applyCalibration, createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepContext, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeDraftFactor, stepRiderPhysics } from '../physics';
import { buildCalibration, computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { StageDefinition } from '../../types/game';

function makeTestCareer() {
  return applyCalibration(createInitialCareer('Tester', 'DEN'), buildCalibration(295, 950, 72));
}

function makeTurnStage(sign: 1 | -1): StageDefinition {
  const base = getStageById('nordic-coastal-classic');
  return {
    ...base,
    id: `turn-test-${sign}`,
    baseDistanceKm: 1.0,
    waypoints: [
      { distKm: 0, x: 0, y: 0, z: 0, surface: 'asphalt' },
      { distKm: 0.2, x: 0, y: 0, z: -200, surface: 'asphalt' },
      { distKm: 0.35, x: sign * 120, y: 0, z: -240, surface: 'asphalt' },
      { distKm: 0.5, x: sign * 240, y: 0, z: -240, surface: 'asphalt' },
    ],
  };
}

describe('Iteration 29 cycling realism & Zwift workout mechanics', () => {
  it('computes signed CourseSpline curvature (+ right turn, - left turn)', () => {
    const rightSpline = new CourseSpline(makeTurnStage(1), 1.0);
    const leftSpline = new CourseSpline(makeTurnStage(-1), 1.0);
    const sRight = rightSpline.sampleAtDistance(rightSpline.totalLengthM * 0.45);
    const sLeft = leftSpline.sampleAtDistance(leftSpline.totalLengthM * 0.45);
    expect(sRight.curvature).toBeGreaterThan(0.001);
    expect(sLeft.curvature).toBeLessThan(-0.001);
  });

  it('clamps corner speed equally on left/right turns, harder on cobbles, and lowers uphill coasting floor', () => {
    const baseInput = {
      speedMs: 18,
      powerW: 250,
      riderWeightKg: 72,
      bikeWeightKg: 7.5,
      grade: 0,
      surface: 'asphalt' as const,
      altitudeM: 0,
      baseCda: 0.3,
      cdaMult: 1,
      cdaDelta: 0,
      crr: 0.0035,
      draftFactor: 0,
      windHeadwindMs: 0,
      inTuck: false,
      dtSec: 0.5,
    };
    const rightTurn = stepRiderPhysics({ ...baseInput, curvatureRadPerM: 0.04 });
    const leftTurn = stepRiderPhysics({ ...baseInput, curvatureRadPerM: -0.04 });
    const cobbleTurn = stepRiderPhysics({ ...baseInput, curvatureRadPerM: -0.04, surface: 'cobbles' });
    expect(leftTurn.speedMs).toBeCloseTo(rightTurn.speedMs, 5);
    expect(leftTurn.speedMs).toBeLessThan(18);
    expect(cobbleTurn.speedMs).toBeLessThanOrEqual(leftTurn.speedMs);

    // Zero power on steep climb slows below old 1.4 m/s floor
    let v = 1.5;
    for (let i = 0; i < 60; i++) {
      v = stepRiderPhysics({
        ...baseInput,
        speedMs: v,
        powerW: 0,
        grade: 0.09,
        curvatureRadPerM: 0,
        dtSec: 0.1,
      }).speedMs;
    }
    expect(v).toBeLessThan(1.0);
    expect(v).toBeGreaterThanOrEqual(0.25);
  });

  it('shifts slipstream wake toward the leeward side in crosswinds', () => {
    const riders = [
      { id: 'lead', distanceM: 100, lateralOffsetM: 0, speedMs: 11 },
      { id: 'me', distanceM: 97.4, lateralOffsetM: 0, speedMs: 11 },
    ];
    // Wind pushing wake left (-1.1m): sitting dead behind gets much less draft than sitting leeward at -1.1m
    const deadBehind = computeDraftFactor(97.4, 0, riders, 'me', 0, false, -1.1);
    const leewardPocket = computeDraftFactor(97.4, -1.1, riders, 'me', 0, false, -1.1);
    expect(leewardPocket).toBeGreaterThan(deadBehind);
    expect(leewardPocket).toBeGreaterThan(0.3);
    expect(deadBehind).toBeLessThan(0.28);
  });

  it('triggers true player supertuck only when descending steep enough, coasting, and fast', () => {
    const stage: StageDefinition = {
      ...getStageById('nordic-coastal-classic'),
      id: 'descent-test',
      baseDistanceKm: 2.0,
      waypoints: [
        { distKm: 0, x: 0, y: 120, z: 0, surface: 'asphalt' },
        { distKm: 1.0, x: 0, y: 60, z: -1000, surface: 'asphalt' },
        { distKm: 2.0, x: 0, y: 0, z: -2000, surface: 'asphalt' },
      ],
    };
    const spline = new CourseSpline(stage, 1.0);
    const career = makeTestCareer();
    const riders = buildStartList({ stage, career, spline, seed: 42 });
    const player = riders.find((r) => r.isPlayer)!;
    player.distanceM = 400;
    player.speedMs = 16.5;

    const ctx: PelotonStepContext = {
      riders,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      elapsedSec: 10,
      dtSec: 1 / 60,
      playerRawWatts: 10,
      playerCadenceRpm: 0,
      playerHrBpm: 0,
      playerLateralSteer: 0,
      linesCrossed: new Set(),
      lineCrossCounts: {},
    };
    stepPelotonSimulation(ctx);
    expect(player.effortState).toBe('tuck');

    // Pedaling hard (> 8% FTP) breaks supertuck
    ctx.playerRawWatts = 120;
    stepPelotonSimulation(ctx);
    expect(player.effortState).not.toBe('tuck');
  });

  it('fans riders diagonally into leeward echelons matching HUD wind arrow direction', () => {
    const stage: StageDefinition = {
      ...getStageById('nordic-coastal-classic'),
      id: 'echelon-test',
      baseDistanceKm: 3.0,
      preBreakaway: false,
      windDirectionDeg: 90, // HUD arrow points LEFT (270 deg) for heading -Z: wind pushes leeward LEFT (-lat)
      windSpeedMs: 11,
      crosswindSectors: [{ fromKm: 0, toKm: 3, label: 'Sea Wall' }],
      waypoints: [
        { distKm: 0, x: 0, y: 0, z: 0, surface: 'asphalt' },
        { distKm: 1.5, x: 0, y: 0, z: -1500, surface: 'asphalt' },
        { distKm: 3.0, x: 0, y: 0, z: -3000, surface: 'asphalt' },
      ],
    };
    const spline = new CourseSpline(stage, 1.0);
    const career = makeTestCareer();
    const riders = buildStartList({ stage, career, spline, seed: 7 });
    const metrics: PelotonStepMetrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 11,
      maxBreakDist: 0,
    };
    const ctx: PelotonStepContext = {
      riders,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      elapsedSec: 1,
      dtSec: 1 / 60,
      playerRawWatts: 250,
      playerCadenceRpm: 90,
      playerHrBpm: 0,
      playerLateralSteer: 0,
      linesCrossed: new Set(),
      lineCrossCounts: {},
      outMetrics: metrics,
    };
    // Nobody slides through his neighbour, so the fan takes a few seconds to open
    for (let i = 0; i < 300; i++) {
      ctx.elapsedSec = 1 + i / 60;
      stepPelotonSimulation(ctx);
    }
    const line1 = riders.find((r) => !r.isPlayer && r.linePlace === 1);
    const line10 = riders.find((r) => !r.isPlayer && r.linePlace === 10);
    expect(metrics.crosswind ?? 0).toBeGreaterThan(0.35);
    expect(line1).toBeDefined();
    expect(line10).toBeDefined();
    // Leader hugs windward RIGHT curb (+lat) while #10 steps leeward toward LEFT (-lat)
    expect(line1!.lateralOffsetM).toBeGreaterThan(line10!.lateralOffsetM);
    expect(Math.abs(line10!.lateralOffsetM - line1!.lateralOffsetM)).toBeGreaterThan(0.5);
  });

  it('holds the leadout teammate wheel at 1.3x FTP and pulls out only when launching at >= 1.45x FTP', () => {
    const stage: StageDefinition = {
      ...getStageById('nordic-coastal-classic'),
      id: 'leadout-hold-test',
      baseDistanceKm: 3.0,
      windSpeedMs: 0,
      crosswindSectors: undefined,
      waypoints: [
        { distKm: 0, x: 0, y: 0, z: 0, surface: 'asphalt' },
        { distKm: 3.0, x: 0, y: 0, z: -3000, surface: 'asphalt' },
      ],
    };
    const spline = new CourseSpline(stage, 1.0);
    const career = makeTestCareer();
    const riders = buildStartList({ stage, career, spline, seed: 11 });
    const player = riders.find((r) => r.isPlayer)!;
    const mate = riders.find((r) => r.isTeammate && !r.isPlayer && !r.isStar)!;

    // Place player inside final 1800m run-in right behind a fresh, unpeeled leadout teammate
    const runInDist = spline.totalLengthM - 900;
    for (const r of riders) {
      r.distanceM = runInDist - 60;
      r.lateralOffsetM = -2.5;
      r.targetLateralM = -2.5;
    }
    player.distanceM = runInDist;
    player.lateralOffsetM = 0;
    player.targetLateralM = 0;
    player.speedMs = 13;
    mate.distanceM = runInDist + 2.5;
    mate.lateralOffsetM = 0;
    mate.targetLateralM = 0;
    mate.speedMs = 13;
    mate.isSpent = false;
    mate.isBreakawayRider = false;
    mate.leadoutPeelSide = undefined;

    const ctx: PelotonStepContext = {
      riders,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      elapsedSec: 20,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 1.3,
      playerCadenceRpm: 95,
      playerHrBpm: 0,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: new Set(),
      lineCrossCounts: {},
    };
    for (let i = 0; i < 20; i++) {
      ctx.elapsedSec = 20 + i / 60;
      stepPelotonSimulation(ctx);
    }
    expect(Math.abs(player.lateralOffsetM - mate.lateralOffsetM)).toBeLessThan(0.25);

    // Launching at >= 1.45x FTP pulls out around the leadout wheel
    ctx.playerRawWatts = career.calibration.ftp * 1.5;
    // He moves sideways at no more than 1.25 m/s, so it takes a moment
    for (let i = 0; i < 45; i++) {
      player.distanceM = mate.distanceM - 2.5;
      ctx.elapsedSec = 21 + i / 60;
      stepPelotonSimulation(ctx);
    }
    expect(Math.abs(player.lateralOffsetM - mate.lateralOffsetM)).toBeGreaterThan(0.45);
  });

  it('supports ramped intervals, free-ride sprint bursts, and new structured workouts', () => {
    const sprint = getWorkoutById('sprint-micro-bursts');
    expect(sprint.description).toContain('15-second');
    expect(sprint.intervals.filter((iv) => iv.mode === 'free').length).toBe(5);
    expect(getIntervalTargetFtpPct(sprint.intervals[0], 0)).toBeCloseTo(0.5, 4);
    expect(getIntervalTargetFtpPct(sprint.intervals[0], 0.5)).toBeCloseTo(0.56, 4);
    expect(getIntervalTargetFtpPct(sprint.intervals[0], 1)).toBeCloseTo(0.62, 4);

    const ids = WORKOUT_CATALOG.map((w) => w.id);
    expect(ids).toContain('over-unders-3x6');
    expect(ids).toContain('sweet-spot-2x12');
    expect(getWorkoutById('vo2max-4x4').description).toContain('110% to 116%');
  });
});
