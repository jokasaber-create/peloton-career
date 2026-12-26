import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { createRoom, lookAround, sidewaysMs, wayRound, WHEEL_GAP_M } from '../roadSpace';
import { buildStartList } from '../startList';

const field = (...men: [number, number, number][]) => ({
  dist: Float64Array.from(men, (m) => m[0]),
  lat: Float64Array.from(men, (m) => m[1]),
  speed: Float64Array.from(men, (m) => m[2]),
});
const look = (...men: [number, number, number][]) => {
  const f = field(...men);
  const room = createRoom();
  lookAround(room, 0, men.length, f.dist, f.lat, f.speed);
  return room;
};

describe('room on the road', () => {
  it('keeps two riders side by side apart, and lets go of a free side', () => {
    const room = look([100, 0, 10], [100.5, 0.6, 10]);
    expect(sidewaysMs(room, 0.8)).toBeLessThan(0.2);
    expect(sidewaysMs(room, -0.8)).toBe(-0.8);
    // Too close already: both give way, whatever they wanted
    expect(sidewaysMs(look([100, 0, 10], [100.5, 0.2, 10]), 0.8)).toBeLessThan(0);
  });

  it('holds a rider on the wheel in his own lane only', () => {
    expect(look([100, 0, 12], [100 + WHEEL_GAP_M, 0.1, 10]).wheelMs).toBeCloseTo(10);
    expect(look([100, 0, 12], [104, 0.1, 10]).wheelMs).toBeGreaterThan(11);
    expect(look([100, 0, 12], [102, 0.8, 10]).wheelMs).toBe(Infinity);
    // Somebody who has finished is no longer in the way
    expect(look([100, 0, 12], [102, 0, -1]).wheelMs).toBe(Infinity);
  });

  it('finds the nearest free lane, and none when the road is full', () => {
    const ask = (men: [number, number, number][]) => {
      const f = field(...men);
      return wayRound(0, men.map((m) => ({ finished: false, speedMs: m[2] })) as never, f.dist, f.lat, 1, 3.05);
    };
    expect(ask([[100, 0, 10], [102, 0, 9], [102, 0.6, 9]])).toBeLessThan(0);
    expect(ask([[100, 0, 10], ...[-3, -2, -1, 0, 1, 2, 3].flatMap((x): [number, number, number][] => [[102, x, 9], [102, x + 0.5, 9]])])).toBeNull();
  });

  it('leaves hardly two riders in the same place in a race, without anybody jumping sideways', () => {
    const career = createInitialCareer();
    career.teamId = 'tudor';
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('proteam')[2]);
    const spline = new CourseSpline(stage, 0.28);
    const riders = buildStartList({ stage, career, spline, seed: 7919 });
    const player = riders.find((r) => r.isPlayer)!;
    const outMetrics: PelotonStepMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
    const dtSec = 1 / 20;
    let pairs = 0;
    let looks = 0;
    let fastest = 0;
    for (let k = 1; k * dtSec < 240; k++) {
      stepPelotonSimulation({
        riders, spline, stage, outMetrics, dtSec, elapsedSec: k * dtSec, calibration: career.calibration, linesCrossed: new Set(), lineCrossCounts: {},
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerRawWatts: career.calibration.ftp * Math.max(0.3, Math.min(1.3, 0.62 + (outMetrics.pelotonDist - player.distanceM) * 0.03)),
        playerCadenceRpm: 95, playerHrBpm: 150, playerLateralSteer: 0,
      });
      if (k * dtSec < 40 || k % 20) continue;
      looks++;
      for (let a = 0; a < riders.length; a++) {
        fastest = Math.max(fastest, Math.abs(riders[a].lateralOffsetM - riders[a].prevLateralOffsetM) / dtSec);
        for (let b = a + 1; b < riders.length; b++)
          if (Math.abs(riders[a].distanceM - riders[b].distanceM) < 1.7 && Math.abs(riders[a].lateralOffsetM - riders[b].lateralOffsetM) < 0.4) pairs++;
      }
    }
    expect(pairs / looks).toBeLessThan(2.5);
    expect(fastest).toBeLessThan(1.4);
  });
});
