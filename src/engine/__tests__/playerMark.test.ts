import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { isMarked } from '../playerMark';
import { getRaceDirector } from '../raceDirector';
import { buildStartList } from '../startList';

const DT = 1 / 20;

function setUp(seed: number, scale = 0.6) {
  const career = { ...createInitialCareer(), teamId: 'coloquick' };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
  const spline = new CourseSpline(stage, scale);
  const riders = buildStartList({ stage, career, spline, seed, plot: 'classic', wind: 'steady' });
  const player = riders.find((r) => r.isPlayer)!;
  const director = getRaceDirector(riders)!;
  const m: PelotonStepMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
  const radio: string[] = [];
  let t = 0;
  let seq = 0;
  const step = (pct: number) => {
    t += DT;
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: DT, elapsedSec: t, abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped), playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0,
      playerRawWatts: career.calibration.ftp * pct, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: m,
    });
    if (director.radioSeq !== seq) radio.push(director.radio);
    seq = director.radioSeq;
  };
  /** Rides in the front of the bunch. */
  const sitIn = () => step(Math.max(0.2, Math.min(1.2, 0.62 + (director.bunchFrontM - 5 - player.distanceM) * 0.05)));
  return { riders, player, director, radio, step, sitIn, now: () => t };
}

describe('what the others have seen of the player', () => {
  it('leaves a player who never attacks alone', () => {
    const race = setUp(7919);
    while (race.now() < 150) race.sitIn();
    expect(race.director.mark.weight).toBe(0);
    expect(isMarked(race.director.mark)).toBe(false);
  });

  it('puts one man on him by name after a strong attack, once he is back in the bunch', () => {
    const race = setUp(7919);
    while (race.now() < 40) race.sitIn();
    const until = race.now() + 45;
    while (race.now() < until) race.step(1.9);
    expect(race.director.mark.weight).toBeGreaterThan(0.5);
    // He sits up and drifts back
    while (race.now() < 400 && !isMarked(race.director.mark)) race.player.distanceM > race.director.bunchFrontM ? race.step(0.1) : race.sitIn();
    const { mark } = race.director;
    expect(isMarked(mark)).toBe(true);
    expect(race.riders[mark.man].isTeammate).toBeFalsy();
    expect(race.radio.filter((s) => s.includes('is told to follow you'))).toHaveLength(1);
  });

  it('stops the work in the break for a passenger, until he takes a turn', () => {
    const race = setUp(7919, 1);
    const { director, riders, player } = race;
    while (race.now() < 40) race.sitIn();
    while (race.now() < 200 && !(director.playerInBreak && director.breakCompany > 1)) race.step(director.playerInBreak ? 0.7 : 1.7);
    expect(director.playerInBreak).toBe(true);
    // On the last wheel, whatever they do
    const front = () => riders.filter((r) => r.isBreakawayRider && !r.finished).map((r) => r.distanceM);
    const sitOn = () => {
      const last = Math.min(...front());
      const want = last - 2.5 - player.distanceM;
      race.step(Math.max(0, Math.min(1.7, 0.75 + want * 0.12)));
    };
    while (race.now() < 700 && director.playerInBreak && !director.mark.isStrike) sitOn();
    expect(director.mark.isStrike).toBe(true);
    expect(race.radio.some((s) => s.includes('stop working'))).toBe(true);
    const until = race.now() + 120;
    while (race.now() < until && director.playerInBreak && director.mark.isStrike) race.step(Math.max(0.8, Math.min(1.5, 0.9 + (Math.max(...front()) + 1 - player.distanceM) * 0.1)));
    expect(director.mark.isStrike).toBe(false);
  });
});
