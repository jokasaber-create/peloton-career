import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { CoachObjective, LiveRiderSimState, TeamOrder } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { evaluateObjectives } from '../objectives';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector } from '../raceDirector';
import { kickLegs, shortReservePct } from '../teamEnergy';

const DT = 1 / 20;

function race(event: number, seed: number, scale: number) {
  const career = { ...createInitialCareer(), teamId: 'coloquick' };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[event]);
  const spline = new CourseSpline(stage, scale);
  const riders = buildStartList({ stage, career, spline, seed });
  const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
  const player = riders.find((r) => r.isPlayer)!;
  let t = 0;
  const step = (watts: number, teamOrder: TeamOrder = 'sit_in') => {
    t += DT;
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: DT, elapsedSec: t, teamOrder,
      abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: watts, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
    });
  };
  return { riders, player, metrics, step, spline, director: getRaceDirector(riders)!, ftp: career.calibration.ftp, now: () => t };
}

describe('the lead-out train', () => {
  /** Sits in, calls the train this far from the line, holds the wheel, and reports what the men have left at 450 m. */
  function callAt(toGoM: number, seed: number) {
    const r = race(3, seed, 0.5);
    const mates = r.riders.filter((m) => m.isTeammate && !m.isStar);
    const total = r.spline.totalLengthM;
    let calledSec = 0;
    let bestPull = 0;
    while (total - r.player.distanceM > 455 && r.now() < 1500) {
      const isCalled = total - r.player.distanceM < toGoM;
      if (isCalled && !calledSec) calledSec = r.now();
      const wheel = isCalled
        ? mates.filter((m) => m.leadoutPeelSide === undefined && m.distanceM > r.player.distanceM).sort((a, b) => a.distanceM - b.distanceM)[0]
        : undefined;
      const watts = wheel
        ? r.ftp * Math.max(0.4, Math.min(1.7, 0.75 + (wheel.distanceM - r.player.distanceM - 2.6) * 0.09 + (wheel.speedMs - r.player.speedMs) * 0.5))
        : r.ftp * Math.max(0.4, Math.min(1.3, 0.66 - (r.player.distanceM - r.metrics.pelotonDist - 3) * 0.03));
      r.step(watts, isCalled ? 'leadout' : 'sit_in');
      if (calledSec && r.now() - calledSec < 45) bestPull = Math.max(bestPull, ...mates.map((m) => m.powerW / m.weightKg));
    }
    return { left: mates.filter((m) => m.leadoutPeelSide === undefined).reduce((sum, m) => sum + shortReservePct(m), 0), done: mates.filter((m) => m.leadoutPeelSide !== undefined).length, bestPull };
  }

  it('goes the moment it is asked, and one that goes too early has nobody left for the sprint', () => {
    // Over a few days, as good and bad legs count too
    const over = (toGoM: number) => [2, 3, 4].map((seed) => callAt(toGoM, seed)).reduce((a, b) => ({ left: a.left + b.left, done: a.done + b.done, bestPull: Math.min(a.bestPull, b.bestPull) }));
    const late = over(1300);
    // As early as 3 means the train at all; before that it only brings the player up
    const early = over(3400);
    expect(early.bestPull).toBeGreaterThan(4.8);
    expect(late.left).toBeGreaterThan(early.left * 1.5);
    expect(early.done).toBeGreaterThan(late.done);
  }, 180_000);

  it('is paid with the short reserve, however good the long one is', () => {
    const man = { staminaPct: 100, wPrimeMaxJ: 20000, wPrimeJ: 20000 } as LiveRiderSimState;
    expect(kickLegs(man)).toBe(1);
    expect(kickLegs({ ...man, wPrimeJ: 2000 })).toBeLessThan(0.4);
    expect(shortReservePct({ ...man, wPrimeJ: 5000 })).toBe(25);
  });
});

describe('racing on the climbs', () => {
  it('has teams that set a hard pace for their climber, and attacks that open gaps', () => {
    let attacks = 0;
    let pressSec = 0;
    let bestLead = 0;
    const teams = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const r = race(1, seed, 0.5);
      const play = r.director.climbPlay;
      while (r.player.distanceM < r.spline.totalLengthM * 0.97 && r.now() < 1500) {
        r.step(r.ftp * Math.max(0.6, Math.min(1.1, 0.8 - (r.player.distanceM - r.metrics.pelotonDist) * 0.02 + Math.max(0, r.player.gradePct) * 0.03)));
        if (play.team && play.pullers.length > 0) teams.add(play.team);
        if (play.attacker >= 0) bestLead = Math.max(bestLead, r.riders[play.attacker].distanceM - r.metrics.pelotonDist);
      }
      attacks += play.attacks;
      pressSec += play.pressSec;
    }
    expect(attacks).toBeGreaterThanOrEqual(3);
    expect(pressSec).toBeGreaterThan(40);
    expect(teams.size).toBeGreaterThanOrEqual(1);
    expect(teams.has('coloquick')).toBe(false); // our own men wait for an order
    expect(bestLead).toBeGreaterThan(15);
  }, 180_000);
});

describe('catching the break as a job', () => {
  it('takes some work of the player himself, not only an order to the team', () => {
    const o = { id: 'x', kind: 'primary', type: 'chase_breakaway', title: '', description: '', targetValue: 10, workSec: 30, progress: 0, completed: false } as unknown as CoachObjective;
    const caught = { formed: true, currentGapSec: 0, minGapAfterFormedSec: 0, isCaught: true };
    const judge = (chaseWorkSec: number, playerInBreakSec = 0) => evaluateObjectives([o], {} as LiveRiderSimState, [], false, null, null, { ...caught, chaseWorkSec, playerInBreakSec })[0];
    expect(judge(8).completed).toBe(false);
    expect(judge(8).currentDisplay).toContain('8/30');
    expect(judge(31).completed).toBe(true);
    expect(judge(0, 60).completed).toBe(true);
  });
});
