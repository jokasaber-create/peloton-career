import { describe, expect, it } from 'vitest';
import { getStageById } from '../../data/stages';
import { LiveRiderSimState } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector, RaceDirector } from '../raceDirector';
import { createNextActionInput, pickNextAction } from '../raceHud';
import { buildStartList } from '../startList';

const DT = 1 / 20;

/** A race on the polder with a player who rides on the wheel of the man in this place while he can. */
function ride(seed: number, place: number, watch: (d: RaceDirector, player: LiveRiderSimState, riders: LiveRiderSimState[], m: PelotonStepMetrics, t: number) => boolean) {
  const stage = getStageById('polder-crosswind');
  const career = createInitialCareer();
  const spline = new CourseSpline(stage, 0.28);
  const riders = buildStartList({ stage, career, spline, seed, plot: 'classic' });
  const player = riders.find((r) => r.isPlayer)!;
  const d = getRaceDirector(riders)!;
  const m = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
  const ctx = {
    riders, spline, stage, calibration: career.calibration, dtSec: DT, abilitiesMult: computeAbilityMultipliers(career.abilities),
    equipmentStats: computeEquipmentStats(career.equipped), playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0,
    linesCrossed: new Set<string>(), lineCrossCounts: {}, outMetrics: m,
  };
  for (let t = DT; t < 260; t += DT) {
    const others = riders.filter((r) => !r.isPlayer).sort((a, b) => b.distanceM - a.distanceM);
    const missM = others[place].distanceM - player.distanceM;
    stepPelotonSimulation({ ...ctx, elapsedSec: t, playerRawWatts: career.calibration.ftp * Math.max(0.2, Math.min(1.05, 0.75 + missM * 0.05)) });
    if (watch(d, player, riders, m, t)) return;
  }
}

describe('the second echelon', () => {
  it('takes in the riders who find no room in the first, and gives them shelter', () => {
    let formed = 0;
    let gutterSec = 0;
    let insideSec = 0;
    let largest = 0;
    ride(3, 22, (d, player, riders, m) => {
      if (!d.second.isOn) return false;
      formed++;
      const men = d.second.isMember.reduce((a, b) => a + b, 0);
      largest = Math.max(largest, men);
      if (d.second.isMember[riders.indexOf(player)]) {
        insideSec += DT;
        if (m.isPlayerInGutter) gutterSec += DT;
      }
      return false;
    });
    expect(formed).toBeGreaterThan(0);
    expect(largest).toBeGreaterThanOrEqual(6);
    expect(insideSec).toBeGreaterThan(30);
    expect(gutterSec).toBeLessThan(insideSec * 0.1);
  });

  it('does not form without a side wind', () => {
    const stage = getStageById('nordic-coastal-classic');
    const career = createInitialCareer();
    const riders = buildStartList({ stage, career, spline: new CourseSpline(stage, 0.28), seed: 4 });
    expect(getRaceDirector(riders)!.second.isOn).toBe(false);
  });

  it('says how far back it is, and praises a turn at most once in a while', () => {
    const said: string[] = [];
    let seq = 0;
    ride(3, 22, (d) => {
      if (d.radioSeq !== seq) said.push(d.radio);
      seq = d.radioSeq;
      return false;
    });
    expect(said.filter((s) => s.startsWith('Second echelon, ')).length).toBeGreaterThan(0);
    expect(said.filter((s) => s.startsWith('Good turn')).length).toBeLessThan(6);
  });
});

describe('the cue in the second echelon', () => {
  it('asks for work instead of a chase after the group ahead', () => {
    const cue = pickNextAction({ ...createNextActionInput(), secondEchelonSec: 4.2, spot: { kind: 'dropped' }, groupAheadSec: 4, groupAheadSize: 16 });
    expect(cue?.text).toBe('SHARE THE WORK');
    expect(cue?.detail).toContain('4');
  });
});
