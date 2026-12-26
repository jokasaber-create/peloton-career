import { describe, expect, it } from 'vitest';
import { EQUIPMENT_CATALOG } from '../../data/equipmentAndSkills';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getDistanceScaleFactor } from '../../data/stages';
import { EquipmentItem, TeamOrder } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildCalibration, computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { buildStartList, fieldProgressIn } from '../startList';

const DT = 1 / 20;
const FTP = 265;

interface Ride {
  event: number;
  isCalm?: boolean;
  fieldProgress?: number;
  order?: (sec: number) => TeamOrder;
  /** Player's watts as a share of FTP. */
  power: (sec: number, behindM: number) => number;
  untilSec: number;
}

function ride({ event, isCalm, fieldProgress = 0, order, power, untilSec }: Ride, each?: (sec: number, riders: ReturnType<typeof buildStartList>, m: PelotonStepMetrics) => void) {
  const base = buildStageFromCalendarEvent(getSeasonCalendar('proteam')[event]);
  const stage = isCalm ? { ...base, crosswindSectors: undefined, windSpeedMs: 1 } : base;
  const career = createInitialCareer();
  career.teamId = 'tudor';
  career.calibration = buildCalibration(FTP, 800, 74);
  for (const key of Object.keys(career.abilities) as (keyof typeof career.abilities)[]) career.abilities[key] = 4;
  for (const slot of Object.keys(career.equipped) as EquipmentItem['slot'][]) {
    const best = EQUIPMENT_CATALOG.filter((i) => i.slot === slot && i.tier <= 3).pop();
    if (best) career.equipped[slot] = best.id;
  }
  const spline = new CourseSpline(stage, getDistanceScaleFactor('short'));
  const riders = buildStartList({ stage, career, spline, seed: 7919 });
  const player = riders.find((r) => r.isPlayer)!;
  const m: PelotonStepMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
  const linesCrossed = new Set<string>();
  for (let sec = DT; sec < untilSec && !player.finished; sec += DT) {
    stepPelotonSimulation({
      riders, spline, stage, linesCrossed, fieldProgress,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      elapsedSec: sec, dtSec: DT,
      playerRawWatts: FTP * power(sec, m.pelotonDist - player.distanceM),
      playerCadenceRpm: 95, playerHrBpm: 150, playerLateralSteer: 0,
      teamOrder: order?.(sec) ?? 'sit_in', playerRole: 'free_role',
      lineCrossCounts: {}, outMetrics: m,
    });
    each?.(sec, riders, m);
  }
  return { riders, player, m };
}

const follow = (_: number, behindM: number) => Math.max(0.3, Math.min(1.3, 0.62 + behindM * 0.03));

describe('Iteration 89 — balance from the pro season notes', () => {
  it('lets the field share at most half of the upgrades, season by season', () => {
    expect([1, 2, 3, 8].map(fieldProgressIn)).toEqual([0.25, 0.4, 0.5, 0.5]);
    const without = ride({ event: 0, isCalm: true, power: follow, untilSec: 300 }).m.pelotonDist;
    const withHalf = ride({ event: 0, isCalm: true, fieldProgress: 0.5, power: follow, untilSec: 300 }).m.pelotonDist;
    expect(withHalf).toBeGreaterThan(without + 30);
  });

  it('ends the help after one honest pull per mate, never at sprint power', () => {
    const pullSec = new Map<string, number>();
    let hardest = 0;
    ride({ event: 0, isCalm: true, power: (sec) => (sec < 60 ? 0.62 : sec < 110 ? 0.2 : 0.85), untilSec: 700 }, (_, riders) => {
      const player = riders.find((r) => r.isPlayer)!;
      for (const r of riders) {
        if (!r.isHelpingPlayer) continue;
        hardest = Math.max(hardest, r.powerW / r.weightKg);
        if (r.distanceM - player.distanceM < 10) pullSec.set(r.id, (pullSec.get(r.id) ?? 0) + DT);
      }
    });
    expect(pullSec.size).toBeGreaterThan(0);
    for (const sec of pullSec.values()) expect(sec).toBeLessThanOrEqual(101);
    expect(hardest).toBeLessThan(6.3);
  });

  it('keeps the bunch in one piece when it chases on a calm flat road', () => {
    const { riders, m } = ride({ event: 0, isCalm: true, order: (sec) => (sec > 60 ? 'chase' : 'sit_in'), power: follow, untilSec: 240 });
    expect(riders.filter((r) => !r.isBreakawayRider && r.distanceM < m.pelotonDist - 45)).toHaveLength(0);
  });

  it('lets riders hold their line in a calm bunch', () => {
    const last = new Map<string, number>();
    let turns = 0;
    let samples = 0;
    ride({ event: 0, isCalm: true, power: follow, untilSec: 200 }, (sec, riders) => {
      if (sec < 40) return;
      for (const r of riders) {
        if (r.isPlayer) continue;
        const speed = r.lateralSpeedMs ?? 0;
        const before = last.get(r.id) ?? 0;
        if (Math.abs(speed) > 0.05 && Math.sign(speed) !== Math.sign(before)) {
          if (before !== 0) turns++;
          last.set(r.id, speed);
        }
        samples++;
      }
    });
    const riderMinutes = (samples * DT) / 60;
    expect(turns / riderMinutes).toBeLessThan(6);
  });
});
