import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { buildStartList } from '../startList';
import { getRaceDirector } from '../raceDirector';
import { dayForm, drawPlot, PlotKind, RECON_TEXT } from '../racePlot';
import { stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { LiveRiderSimState } from '../../types/game';

const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const stageAt = (i: number) => buildStageFromCalendarEvent(getSeasonCalendar('continental')[i]);

describe('no two races alike', () => {
  it('draws many kinds of day, and none of them most of the time', () => {
    for (const event of [0, 1, 4]) {
      const count: Record<string, number> = {};
      const rng = random(77 + event);
      for (let i = 0; i < 2000; i++) {
        const p = drawPlot(stageAt(event), rng);
        count[p.kind] = (count[p.kind] ?? 0) + 1;
        expect(p.settleAt).toBeGreaterThan(0.02);
        expect(p.settleAt).toBeLessThan(0.6);
        expect(p.breakMax).toBeGreaterThanOrEqual(p.breakMin);
      }
      expect(Object.keys(count).length).toBeGreaterThanOrEqual(7);
      expect(Math.max(...Object.values(count))).toBeLessThan(2000 * 0.35);
    }
  });

  it('gives riders good and bad days without changing who they are', () => {
    const rng = random(5);
    const days = Array.from({ length: 4000 }, () => dayForm(rng, false));
    const mean = days.reduce((a, b) => a + b, 0) / days.length;
    expect(mean).toBeCloseTo(1, 2);
    expect(Math.min(...days)).toBeGreaterThan(0.9);
    expect(Math.max(...days)).toBeLessThan(1.1);
  });

  it('is the same race again for the same seed, and another one for the next', () => {
    const race = (seed: number) => {
      const stage = stageAt(1);
      const riders = buildStartList({ stage, career: { ...createInitialCareer(), teamId: 'coloquick' }, spline: new CourseSpline(stage, 0.25), seed });
      return { scales: riders.map((r) => r.aiScale), settleAt: getRaceDirector(riders)!.settleAt };
    };
    expect(race(11)).toEqual(race(11));
    expect(race(12)).not.toEqual(race(11));
  });

  it('has a recon line for every kind, and no climbing plan on a flat road', () => {
    const rng = random(9);
    for (let i = 0; i < 3000; i++) {
      const p = drawPlot(stageAt(0), rng);
      expect(RECON_TEXT[p.kind]).toBeTruthy();
      expect(p.isPacedToTheTop).toBe(false);
    }
  });

  it('puts a favourite in the break on a marked day, and drops riders only behind the player in a hard hour', () => {
    const race = (plot: PlotKind, watch: (riders: LiveRiderSimState[]) => void) => {
      const stage = stageAt(0);
      const career = { ...createInitialCareer(), teamId: 'coloquick' };
      const spline = new CourseSpline(stage, 0.28);
      const riders = buildStartList({ stage, career, spline, seed: 7919, plot });
      const outMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
      const player = riders.find((r) => r.isPlayer)!;
      for (let t = 0.05; t < 380; t += 0.05) {
        const missM = outMetrics.pelotonDist - player.distanceM;
        stepPelotonSimulation({
          riders, spline, stage, calibration: career.calibration, dtSec: 0.05, elapsedSec: t, abilitiesMult: computeAbilityMultipliers(career.abilities),
          equipmentStats: computeEquipmentStats(career.equipped), playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0,
          playerRawWatts: career.calibration.ftp * Math.max(0.2, Math.min(1.1, 0.6 + missM * 0.06)), linesCrossed: new Set(), lineCrossCounts: {}, outMetrics,
        });
        watch(riders);
      }
      return getRaceDirector(riders)!;
    };
    let named = -1;
    const marked = race('marked_break', (riders) => { named = Math.max(named, getRaceDirector(riders)!.day.markedMan); });
    expect(marked.hadBreak).toBe(true);
    expect(named).toBeGreaterThanOrEqual(0);

    const seen = new Set<number>();
    const hard = race('hard_middle', (riders) => {
      const player = riders.find((r) => r.isPlayer)!;
      getRaceDirector(riders)!.day.isShed.forEach((x, i) => {
        if (!x || seen.has(i)) return;
        seen.add(i);
        expect(riders[i].distanceM).toBeLessThan(player.distanceM);
      });
    });
    expect(hard.day.shedCount).toBeGreaterThan(3);
    expect(hard.day.isShed[hard.playerIdx]).toBe(0);
  }, 30000);
});
