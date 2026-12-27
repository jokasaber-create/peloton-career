import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector, offBackLimitM } from '../raceDirector';
import { isInTrain, RivalTrain, trainLane } from '../rivalTrains';

const DT = 1 / 20;

function race(event: number, seed: number, scale = 0.5) {
  const career = { ...createInitialCareer(), teamId: 'coloquick' };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[event]);
  const spline = new CourseSpline(stage, scale);
  const riders = buildStartList({ stage, career, spline, seed });
  const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
  const player = riders.find((r) => r.isPlayer)!;
  const ftp = career.calibration.ftp;
  const abilitiesMult = computeAbilityMultipliers(career.abilities);
  const equipmentStats = computeEquipmentStats(career.equipped);
  const linesCrossed = new Set<string>();
  let t = 0;
  /** One step with the player sitting in the bunch. */
  const step = () => {
    t += DT;
    const watts = ftp * Math.max(0.4, Math.min(1.3, 0.66 + Math.max(0, player.gradePct) * 0.07 - (player.distanceM - metrics.pelotonDist) * 0.03));
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: DT, elapsedSec: t, abilitiesMult, equipmentStats,
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: watts, linesCrossed, lineCrossCounts: {}, outMetrics: metrics,
    });
  };
  return { riders, metrics, step, total: spline.totalLengthM, director: getRaceDirector(riders)!, now: () => t };
}

describe('the run-in to a flat finish', () => {
  it('keeps the bunch together to the sprint, with rival teams lined up in front of it', () => {
    let inBunch = 0;
    let lined = 0;
    let samples = 0;
    let trains = 0;
    const seeds = [7919, 15838, 23757, 31676, 39595];
    for (const seed of seeds) {
      const r = race(0, seed);
      const radio = new Set<string>();
      let n = 0;
      while (r.total - r.metrics.pelotonDist > 500 && r.now() < 1500) {
        r.step();
        if (/lines up its train/.test(r.director.radio)) radio.add(r.director.radio);
        const toGo = r.total - r.metrics.pelotonDist;
        if (++n % 40 !== 0 || toGo > 1200) continue;
        samples++;
        const t = r.director.rivalTrains;
        for (let k = 0; k < t.count; k++) {
          const s = r.riders[t.trains[k].sprinter];
          if (!isInTrain(t, t.trains[k].sprinter, r.total - s.distanceM)) continue;
          if (r.riders.some((m) => m.teamId === s.teamId && m !== s && m.distanceM - s.distanceM > 1 && m.distanceM - s.distanceM < 4 && Math.abs(m.lateralOffsetM - s.lateralOffsetM) < 0.8)) lined++;
        }
      }
      expect(radio.size).toBeLessThanOrEqual(1);
      trains += r.director.rivalTrains.count;
      inBunch += r.riders.filter((x) => x.distanceM > r.metrics.pelotonDist - 42).length;
    }
    expect(inBunch / seeds.length).toBeGreaterThan(34);
    expect(trains).toBeGreaterThanOrEqual(seeds.length * 2);
    expect(lined / samples).toBeGreaterThan(1);
  }, 180_000);

  it('leaves the player and his own train their piece of road', () => {
    for (const lane of [-1.8, 0, 1.8])
      for (let own = -3; own <= 3; own += 0.25) {
        const got = trainLane({ lane } as RivalTrain, own);
        expect(Math.abs(got - own)).toBeGreaterThanOrEqual(1.29);
        expect(Math.abs(got)).toBeLessThanOrEqual(3.05);
      }
    expect(trainLane({ lane: 1.8 } as RivalTrain, null)).toBe(1.8);
  });
});

describe('a break in the hills', () => {
  it('can still be up the road in the second half of the race', () => {
    let away = 0;
    let steps = 0;
    for (const seed of [23757, 39595, 47514, 95028]) {
      const r = race(1, seed);
      while (r.metrics.pelotonDist < r.total * 0.9 && r.now() < 2000) {
        r.step();
        if (r.metrics.pelotonDist < r.total / 2) continue;
        steps++;
        if (r.director.phase === 'settled') away++;
      }
    }
    expect(away / steps).toBeGreaterThan(0.1);
  }, 180_000);
});

describe('gaps on a descent', () => {
  it('counts seconds going down and metres everywhere else', () => {
    expect(offBackLimitM(42, 0, 12)).toBe(42);
    expect(offBackLimitM(42, 6, 5)).toBe(42);
    expect(offBackLimitM(42, -5, 20)).toBe(90);
    expect(offBackLimitM(42, -5, 8)).toBe(42);
  });
});
