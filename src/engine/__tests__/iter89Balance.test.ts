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
import { riderEnergyPct } from '../teamEnergy';

const DT = 1 / 20;
const FTP = 265;

interface Ride {
  event: number;
  isCalm?: boolean;
  /** Skill level of the player, 4 when left out. */
  level?: number;
  ftp?: number;
  length?: 'short' | 'long';
  fieldProgress?: number;
  order?: (sec: number) => TeamOrder;
  /** Player's watts as a share of FTP. */
  power: (sec: number, behindM: number) => number;
  untilSec: number;
}

function ride({ event, isCalm, level = 4, ftp = FTP, length = 'short', fieldProgress = 0, order, power, untilSec }: Ride, each?: (sec: number, riders: ReturnType<typeof buildStartList>, m: PelotonStepMetrics) => void) {
  const base = buildStageFromCalendarEvent(getSeasonCalendar('proteam')[event]);
  const stage = isCalm ? { ...base, crosswindSectors: undefined, windSpeedMs: 1 } : base;
  const career = createInitialCareer();
  career.teamId = 'tudor';
  career.calibration = buildCalibration(ftp, 800, 74);
  for (const key of Object.keys(career.abilities) as (keyof typeof career.abilities)[]) career.abilities[key] = level;
  for (const slot of Object.keys(career.equipped) as EquipmentItem['slot'][]) {
    const best = EQUIPMENT_CATALOG.filter((i) => i.slot === slot && i.tier <= 3).pop();
    if (best) career.equipped[slot] = best.id;
  }
  const spline = new CourseSpline(stage, getDistanceScaleFactor(length));
  const riders = buildStartList({ stage, career, spline, seed: 7919, wind: isCalm ? 'steady' : undefined });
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
      playerRawWatts: ftp * power(sec, m.pelotonDist - player.distanceM),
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
  it('makes the field stronger season by season, whatever the player has bought', () => {
    expect([1, 2, 3, 4, 5, 9].map(fieldProgressIn)).toEqual([0.1, 0.25, 0.4, 0.5, 0.6, 0.6]);
    const without = ride({ event: 0, isCalm: true, power: follow, untilSec: 300 }).m.pelotonDist;
    const withHalf = ride({ event: 0, isCalm: true, fieldProgress: 0.5, power: follow, untilSec: 300 }).m.pelotonDist;
    expect(withHalf).toBeGreaterThan(without + 30);
    // The player rides off the back in both, so only the field itself decides how far the bunch gets.
    // Not for long: where he drops through the bunch moves others aside, and such small things add up
    const alone = { event: 0, isCalm: true, fieldProgress: 0.4, power: () => 0.2, untilSec: 90 };
    const novice = ride({ ...alone, level: 1 }).m.pelotonDist;
    const star = ride({ ...alone, level: 8 }).m.pelotonDist;
    expect(Math.abs(star - novice)).toBeLessThan(15);
  }, 60_000);

  it('lets the energy of a helper decide how hard and how long he pulls', () => {
    // Dropped for long enough that he is a long way back: a bunch that sits up behind a break is easier to catch
    const pullSec = new Map<string, number>();
    const energy = new Map<string, { first: number; last: number }>();
    let hardest = 0;
    let hardestWhenTired = 0;
    ride({ event: 0, isCalm: true, power: (sec) => (sec < 60 ? 0.62 : sec < 125 ? 0.2 : 0.85), untilSec: 700 }, (_, riders) => {
      const player = riders.find((r) => r.isPlayer)!;
      for (const r of riders) {
        if (!r.isHelpingPlayer) continue;
        const now = riderEnergyPct(r);
        const wkg = r.powerW / r.weightKg;
        hardest = Math.max(hardest, wkg);
        if (now < 40) hardestWhenTired = Math.max(hardestWhenTired, wkg);
        energy.set(r.id, { first: energy.get(r.id)?.first ?? now, last: now });
        if (r.distanceM - player.distanceM < 10) pullSec.set(r.id, (pullSec.get(r.id) ?? 0) + DT);
      }
    });
    expect(pullSec.size).toBeGreaterThan(0);
    // A long pull is paid for: nobody rides in the wind for minutes and is still fresh
    for (const [id, sec] of pullSec) if (sec > 120) expect(energy.get(id)!.last).toBeLessThan(energy.get(id)!.first - 25);
    expect([...energy.values()].some((e) => e.last < 40)).toBe(true);
    expect(hardest).toBeLessThan(6.3);
    expect(hardestWhenTired).toBeLessThan(hardest * 0.9);
  });

  it('measures a helper by the FTP of the player, and lets him last longer in a long race', () => {
    const firstPull = (ftp: number, length: 'short' | 'long') => {
      let id = '';
      let sec = 0;
      let hardest = 0;
      ride({ event: 0, isCalm: true, ftp, length, power: (t) => (t < 60 ? 0.62 : t < 110 ? 0.2 : 0.8), untilSec: 330 }, (_, riders) => {
        const player = riders.find((r) => r.isPlayer)!;
        const helper = riders.find((r) => r.isHelpingPlayer);
        if (!helper || (id && helper.id !== id)) return;
        id = helper.id;
        if (helper.distanceM - player.distanceM < 10) sec += DT;
        hardest = Math.max(hardest, helper.powerW / helper.weightKg / (ftp / 74));
      });
      return { sec, hardest };
    };
    const [light, strong, long] = [firstPull(200, 'short'), firstPull(340, 'short'), firstPull(FTP, 'long')];
    for (const { sec } of [light, strong, long]) expect(sec).toBeGreaterThan(20);
    expect(Math.abs(light.hardest - strong.hardest)).toBeLessThan(0.15);
    for (const { hardest } of [light, strong, long]) expect(hardest).toBeLessThan(1.7);
    expect(long.sec).toBeGreaterThan(Math.max(light.sec, strong.sec) * 1.3);
  }, 180_000);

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
