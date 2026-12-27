import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { buildStartList } from '../startList';

describe('teammates who are told to sit in', () => {
  it('leave the points at an intermediate sprint to the others', () => {
    let rivalsWent = 0;
    const stage = getStageById('vineyard-rolling');
    const career = { ...createInitialCareer(), teamId: 'tudor', seasonTier: 'proteam' as const };
    const spline = new CourseSpline(stage, 0.28);
    const riders = buildStartList({ stage, career, spline, seed: 7 });
    const lineM = stage.lines.find((l) => l.type === 'sprint')!.distKm * 1000 * spline.scaleFactor;
    const player = riders.find((r) => r.isPlayer)!;
    // The whole bunch comes up to the line together
    riders.forEach((r, i) => {
      r.distanceM = lineM - 240 - i * 0.8;
      r.isBreakawayRider = false;
    });
    const outMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: lineM - 260, pelotonSpeedMs: 10, maxBreakDist: 0 } as never;
    for (let t = 0.05; t < 12; t += 0.05) {
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec: 0.05, elapsedSec: 60 + t, abilitiesMult: computeAbilityMultipliers(career.abilities),
        equipmentStats: computeEquipmentStats(career.equipped), playerCadenceRpm: 90, playerHrBpm: 150, playerLateralSteer: 0,
        playerRawWatts: career.calibration.ftp * 0.8, linesCrossed: new Set<string>(), lineCrossCounts: {}, teamOrder: 'sit_in', outMetrics, playerRole: 'free_role',
      });
      const going = riders.filter((r) => r !== player && r.distanceM < lineM && r.aiIntent === 'sprint');
      rivalsWent = Math.max(rivalsWent, going.filter((r) => !r.isTeammate).length);
      expect(going.filter((r) => r.isTeammate && !r.isBreakawayRider)).toHaveLength(0);
    }
    expect(rivalsWent).toBeGreaterThan(0);
  });
});
