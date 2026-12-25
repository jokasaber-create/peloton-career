import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { CoachObjective } from '../../types/game';
import { createInitialCareer } from '../career';
import { isResultFocusedRace, spokenBriefing, spokenRadio, spokenReminder } from '../coachVoice';
import { CourseSpline } from '../CourseSpline';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeDraftFactor } from '../physics';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector } from '../raceDirector';

function makeBreakObj(target = 40): CoachObjective {
  return {
    id: 'obj-break',
    kind: 'primary',
    type: 'breakaway_time',
    title: `Ride ${target} s in front of the bunch`,
    description: 'Stay clear of the bunch.',
    targetValue: target,
    rewardSp: 12,
    rewardCash: 500,
    rewardRep: 30,
    progress: 0,
    completed: false,
    currentDisplay: `0 of ${target} s`,
  };
}

function makeObj(overrides: Partial<CoachObjective>): CoachObjective {
  return {
    id: 'obj-test',
    kind: 'primary',
    type: 'finish_top',
    title: 'Finish Top 6',
    description: 'Deliver a top 6.',
    targetValue: 6,
    rewardSp: 12,
    rewardCash: 500,
    rewardRep: 30,
    progress: 0,
    completed: false,
    currentDisplay: 'Target Top 6',
    ...overrides,
  };
}

describe('Iteration 69 — Phase 1 race physics, breakaway, smooth peloton & role voice', () => {
  it('reduces flat single-wheel draft to <= 0.36 and dense pack draft to <= 0.49 (while staying >= 0.45 with skill bonus)', () => {
    const soloWheel = [
      { id: 'me', distanceM: 100, lateralOffsetM: 0, speedMs: 11 },
      { id: 'lead', distanceM: 102.6, lateralOffsetM: 0, speedMs: 11 },
    ];
    expect(computeDraftFactor(100, 0, soloWheel, 'me', 0, false)).toBeLessThanOrEqual(0.36);

    const densePack = [
      { id: 'me', distanceM: 100, lateralOffsetM: 0, speedMs: 11 },
      { id: 'lead', distanceM: 102.0, lateralOffsetM: 0.05, speedMs: 11 },
      { id: 'pack1', distanceM: 104.0, lateralOffsetM: 0.5, speedMs: 11 },
      { id: 'pack2', distanceM: 105.5, lateralOffsetM: -0.6, speedMs: 11 },
      { id: 'pack3', distanceM: 107.0, lateralOffsetM: 0.2, speedMs: 11 },
    ];
    const packDraft = computeDraftFactor(100, 0, densePack, 'me', 0.05, false);
    expect(packDraft).toBeGreaterThanOrEqual(0.45);
    expect(packDraft).toBeLessThanOrEqual(0.49);
  });

  it('shows live Clear / +Xm to clear feedback on breakaway_time matching 14m threshold', () => {
    const playerClear = { position: 1, distanceM: 500, breakawayTimeSec: 12.4 } as never;
    const clearRes = evaluateObjectives([makeBreakObj(40)], playerClear, [playerClear], false, null, null, {
      formed: false,
      currentGapSec: 0,
      minGapAfterFormedSec: 0,
      behindBunchM: -15,
    });
    expect(clearRes[0].currentDisplay).toBe('12 of 40 s · Clear');

    const playerClose = { position: 1, distanceM: 492, breakawayTimeSec: 5.2 } as never;
    const closeRes = evaluateObjectives([makeBreakObj(40)], playerClose, [playerClose], false, null, null, {
      formed: false,
      currentGapSec: 0,
      minGapAfterFormedSec: 0,
      behindBunchM: -8,
    });
    expect(closeRes[0].currentDisplay).toBe('5 of 40 s (+6 m to clear)');
  });

  it('counts breakawayTimeSec when riding 15m ahead of bunchFrontM', () => {
    const career = { ...createInitialCareer(), teamId: 'coloquick' };
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    const spline = new CourseSpline(stage, 0.5);
    const riders = buildStartList({ stage, career, spline, seed: 7 });
    const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
    const player = riders.find((r) => r.isPlayer)!;
    const director = getRaceDirector(riders)!;
    const dt = 1 / 60;
    let t = 0;

    for (let i = 0; i < 60; i++) {
      t += dt;
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec: dt, elapsedSec: t, teamOrder: 'sit_in',
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: career.calibration.ftp,
        linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
      });
    }

    const before = player.breakawayTimeSec ?? 0;
    player.distanceM = director.bunchFrontM + 16;
    player.prevDistanceM = player.distanceM - 0.15;
    t += dt;
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: dt, elapsedSec: t, teamOrder: 'sit_in',
      abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: career.calibration.ftp * 1.1,
      linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
    });
    expect(player.breakawayTimeSec ?? 0).toBeGreaterThan(before);
  });

  it('bounds AI lateral velocity smoothly per 1/60s step', () => {
    const career = { ...createInitialCareer(), teamId: 'coloquick' };
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    const spline = new CourseSpline(stage, 0.5);
    const riders = buildStartList({ stage, career, spline, seed: 11 });
    const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
    const dt = 1 / 60;
    let t = 0;

    // Warm up one tick then record max lateral jump across all AI riders over 120 ticks.
    for (let k = 0; k < 120; k++) {
      const prevLat = riders.map((r) => r.lateralOffsetM);
      t += dt;
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec: dt, elapsedSec: t, teamOrder: 'sit_in',
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: career.calibration.ftp * 0.75,
        linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
      });
      if (k > 5) {
        for (let i = 0; i < riders.length; i++) {
          if (riders[i].isPlayer) continue;
          const jump = Math.abs(riders[i].lateralOffsetM - prevLat[i]);
          expect(jump).toBeLessThanOrEqual(0.85 * dt + 1e-6);
        }
      }
    }
  });

  it('never asks captains or result-focused riders to pull on the front', () => {
    const finishObj = makeObj({ type: 'finish_top', title: 'Finish Top 6', targetValue: 6 });
    const pullObj = makeObj({ id: 'obj-pull', kind: 'bonus', type: 'pull_front', title: 'Pull on the front for 45 s', targetValue: 45 });
    const sprintObj = makeObj({ type: 'sprint_top', title: 'Top 6 in the Sprint', targetValue: 6 });

    expect(isResultFocusedRace([finishObj, pullObj], 'leader')).toBe(true);
    expect(isResultFocusedRace([sprintObj], 'sprinter')).toBe(true);
    expect(isResultFocusedRace([pullObj], 'domestique')).toBe(false);

    const briefLeader = spokenBriefing([finishObj, pullObj], 'Alex', 0, 'leader');
    expect(briefLeader.toLowerCase()).toContain('leader');
    expect(briefLeader.toLowerCase()).not.toContain('pull on the front');

    expect(spokenReminder(pullObj, [finishObj, pullObj], 'leader')).toBeNull();
    expect(spokenReminder(pullObj, [sprintObj, pullObj], 'sprinter')).toBeNull();
    expect(spokenReminder(pullObj, [pullObj], 'domestique')).toContain('on the front');

    const softened = spokenRadio('They want you to take your turn', () => undefined, 0, false, false, true);
    expect(softened).toContain('save your legs');
    expect(spokenRadio('They want you to take your turn', () => undefined, 0, false, false, false)).toBe('They want you to pull through.');

    // jobObjectives never pairs pull_front bonus with finish_top / sprint_top / kom_top primary
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      const teamId = { continental: 'coloquick', proteam: 'tudor', worldtour: 'uae' }[tier];
      const cal = getSeasonCalendar(tier);
      for (const role of ['sprinter', 'climber', 'leader', 'free_role'] as const) {
        for (const ev of cal) {
          const objs = planStageObjectives(buildStageFromCalendarEvent(ev), { role, teamId });
          if (['finish_top', 'sprint_top', 'kom_top'].includes(objs[0].type)) {
            expect(objs[1]?.type).not.toBe('pull_front');
          }
        }
      }
    }
  });
});
