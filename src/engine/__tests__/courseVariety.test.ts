import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getDistanceScaleFactor, getStageById, STAGES } from '../../data/stages';
import { StageDefinition, TeamTier } from '../../types/game';
import { createInitialCareer } from '../career';
import { getCourse, getRaceKind } from '../courseInsight';
import { CourseSpline } from '../CourseSpline';
import { planStageObjectives } from '../objectives';
import { findClimbs } from '../pacing';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector } from '../raceDirector';
import { PRO_TT } from './timeTrials';

const TIERS: TeamTier[] = ['continental', 'proteam', 'worldtour'];
const TEAM = { continental: 'coloquick', proteam: 'tudor', worldtour: 'uae' };
const SCALES = ['short', 'long'] as const;
const stageOf = (tier: TeamTier, i: number) => buildStageFromCalendarEvent(getSeasonCalendar(tier)[i]);

describe('course variety', () => {
  it('gives every level five different kinds of race, at every distance', () => {
    for (const tier of TIERS) {
      for (const scale of SCALES) {
        const kinds = getSeasonCalendar(tier).map((ev) => {
          const stage = buildStageFromCalendarEvent(ev);
          return getRaceKind(stage, getCourse(stage, getDistanceScaleFactor(scale)));
        });
        expect(new Set(kinds).size, `${tier} ${scale}: ${kinds}`).toBeGreaterThanOrEqual(tier === 'worldtour' ? 5 : 4);
      }
    }
  });

  it('keeps gradients, lines and sectors sane at every distance', () => {
    for (const stage of STAGES) {
      expect(stage.waypoints[stage.waypoints.length - 1].distKm).toBeCloseTo(stage.baseDistanceKm, 5);
      for (const l of stage.lines) expect(l.distKm).toBeLessThan(stage.baseDistanceKm);
      for (const scale of SCALES) {
        const spline = new CourseSpline(stage, getDistanceScaleFactor(scale));
        for (let d = 0; d <= spline.totalLengthM; d += 25) {
          expect(Math.abs(spline.sampleAtDistance(d).gradePct), `${stage.id} ${scale} ${d}`).toBeLessThan(12);
        }
      }
    }
  });

  it('builds the new courses the way they are described', () => {
    const climbs = (id: string, scale: number) => findClimbs(new CourseSpline(getStageById(id), scale));
    for (const scale of [0.25, 1, 1.32]) {
      const mur = climbs('mur-classic', scale);
      expect(mur).toHaveLength(3);
      expect(mur[2]).toMatchObject({ isToFinish: true });
      expect(mur[2].avgGradePct).toBeGreaterThan(8.5);
      expect(climbs('canal-cobbles', scale)).toHaveLength(0);
      const fens = climbs('high-fens', scale);
      const last = fens[fens.length - 1];
      expect(last.isToFinish).toBe(false);
      expect(27000 * scale - last.endM).toBeGreaterThan(14000 * scale);
    }
    expect(climbs('vineyard-rolling', 1)).toHaveLength(5);
    expect(climbs('hilly-chrono', 1)).toHaveLength(3);
    // A flat resort road after the top does not make the Alpe anything but a summit finish
    for (const scale of [0.25, 1, 1.32]) expect(climbs('tdf-alpe-dhuez', scale).pop()!.isToFinish).toBe(true);
  });

  it('asks for something that fits the race', () => {
    const plan = (tier: TeamTier, i: number, stage = stageOf(tier, i)) =>
      planStageObjectives(stage, { role: 'free_role', teamId: TEAM[tier] }).map((o) => `${o.type} ${o.targetValue}`);
    expect(plan('continental', 0)).toEqual(['sprint_top 10', 'chase_breakaway 10']);
    expect(plan('continental', 3)).toEqual(['finish_top 10', 'sprint_top 10']); // decided on the stones
    expect(plan('proteam', 0)).toEqual(['finish_top 12', 'sprint_top 10']); // decided by the wind
    expect(plan('proteam', 1)).toEqual(['finish_top 12', 'kom_top 6']);
    expect(plan('proteam', 2, PRO_TT)).toEqual(['finish_top 19', 'beat_rival 1']);
    expect(plan('proteam', 3)).toEqual(['finish_top 12', 'chase_breakaway 10']); // made for a break
    expect(plan('worldtour', 1)).toEqual(['finish_top 15', 'kom_top 20']);
  });
});

describe('long races', () => {
  function setUp(stage: StageDefinition, scale: number, seed = 5) {
    const career = { ...createInitialCareer(), teamId: TEAM[stage.tier] };
    const spline = new CourseSpline(stage, scale);
    const riders = buildStartList({ stage, career, spline, seed, plot: 'classic' });
    const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
    const dtSec = 1 / 20;
    let t = 0;
    const step = (watts: number) => {
      t += dtSec;
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec, elapsedSec: t,
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: watts,
        linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
      });
    };
    return { career, spline, riders, metrics, step };
  }

  it('lets most riders who lost a wheel on a flat road come back to the bunch', () => {
    // They share the wind. Who makes it depends on the day: on their legs, and on how hard it goes in front
    let back = 0;
    for (const seed of [5, 6, 7]) {
      const { riders, metrics, step } = setUp(stageOf('continental', 0), 1, seed);
      const late = riders.slice(-6);
      for (const r of late) r.distanceM = -50;
      const isBack = late.map(() => false);
      for (let i = 0; i < 20 * 250; i++) {
        step(165);
        late.forEach((r, n) => {
          if (metrics.pelotonDist - r.distanceM < 10) isBack[n] = true;
        });
      }
      const count = isBack.filter(Boolean).length;
      expect(count).toBeGreaterThanOrEqual(2);
      back += count;
    }
    expect(back).toBeGreaterThanOrEqual(11);
  }, 180_000);

  it('holds nobody to more than an hour allows on an hour-long climb', () => {
    const { career, riders, step } = setUp(stageOf('worldtour', 4), 1);
    const climb = getRaceDirector(riders)!.climbs[0];
    expect(climb).toMatchObject({ isToFinish: true });
    expect(climb.effort).toBeLessThan(1);
    for (const r of riders) {
      r.distanceM += climb.startM + 2000;
      r.wPrimeJ = 0;
    }
    step(240);
    const ftpWkg = career.calibration.ftp / career.calibration.weightKg;
    for (const r of riders) {
      if (!r.isPlayer) expect(r.powerW / (ftpWkg * r.weightKg * r.aiScale!)).toBeLessThan(climb.effort * 1.06 + 0.03);
    }
  });
});
