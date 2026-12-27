import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageById, STAGES } from '../../data/stages';
import { LiveRiderSimState, TeamOrder } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { createPlayerGroups, readGroups } from '../groups';
import { MessageQueue } from '../messageQueue';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { findClimbs, paceState, planClimb, planTimeTrial, sustainableFtpPct } from '../pacing';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector } from '../raceDirector';
import { createNextActionInput, describeFinale, NextActionInput, pickNextAction } from '../raceHud';
import { RaceStoryRecorder } from '../raceTracker';
import { teammateJob } from '../teamEnergy';

const DT = 1 / 60;

function setUp(seed: number, openingBreak: boolean) {
  const career = createInitialCareer('Escapee', 'DEN');
  const stage = { ...buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]), preBreakaway: openingBreak };
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline, seed, plot: 'classic' });
  const player = riders.find((r) => r.isPlayer)!;
  const metrics: PelotonStepMetrics = {
    breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0,
  };
  const base = {
    riders, spline, stage, calibration: career.calibration, dtSec: DT,
    abilitiesMult: computeAbilityMultipliers(career.abilities),
    equipmentStats: computeEquipmentStats(career.equipped),
    playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0,
    linesCrossed: new Set<string>(), lineCrossCounts: {}, outMetrics: metrics,
  };
  let t = 0;
  const step = (watts: number, teamOrder: TeamOrder = 'sit_in') => {
    t += DT;
    stepPelotonSimulation({ ...base, elapsedSec: t, playerRawWatts: watts, teamOrder });
  };
  const director = getRaceDirector(riders)!;
  return { career, ftp: career.calibration.ftp, stage, riders, player, metrics, step, now: () => t, director };
}

/** Puts the player on the last wheel of the opening break. */
function inBreak(seed: number) {
  const race = setUp(seed, true);
  const rear = Math.min(...race.riders.filter((r) => r.isBreakawayRider).map((r) => r.distanceM));
  race.player.distanceM = rear - 3;
  race.player.lateralOffsetM = -0.3;
  race.step(race.ftp);
  return race;
}

describe('the player in the break', () => {
  it('is accepted, stops the own team and shares turns', () => {
    const { director, riders, player, step, ftp, now } = inBreak(3);
    expect(director.playerInBreak).toBe(true);
    expect(director.radio).toContain('Our team stops chasing');
    const cues = new Set<string | null>();
    let mateChased = false;
    while (now() < 110) {
      const front = Math.max(...riders.filter((r) => r.isBreakawayRider).map((r) => r.distanceM));
      const isPulling = director.playerCue === 'pull' && player.distanceM > front;
      const target = director.playerCue === 'pull' ? front + 2.5 : front - 9;
      const pct = isPulling ? 1 : Math.max(0.4, Math.min(1.5, 0.85 + (target - player.distanceM) * 0.09));
      step(ftp * pct, 'chase');
      cues.add(director.playerCue);
      if (riders.some((r) => r.isTeammate && r.isChasePulling)) mateChased = true;
    }
    expect(director.playerInBreak).toBe(true);
    expect(cues.has('sit_on')).toBe(true);
    expect(cues.has('pull')).toBe(true);
    expect(director.playerTurns).toBeGreaterThan(0);
    expect(director.cooperation).toBeGreaterThan(0.6);
    expect(mateChased).toBe(false);
  });

  it('loses patience with a player who only sits on', () => {
    const { director, riders, player, step, ftp, now } = inBreak(3);
    while (now() < 230 && director.playerSkips < 2) {
      const rear = Math.min(...riders.filter((r) => r.isBreakawayRider).map((r) => r.distanceM));
      step(ftp * Math.max(0.3, Math.min(1.5, 0.8 + (rear - 3 - player.distanceM) * 0.09)));
    }
    expect(director.playerSkips).toBe(2);
    expect(director.playerTurns).toBe(0);
    expect(director.cooperation).toBeLessThan(0.3);
  });

  it('forms when the player attacks', () => {
    const { director, player, step, ftp, now, metrics } = setUp(2, false);
    let jumpedAt = 0;
    while (now() < 150 && !director.playerInBreak) {
      if (!jumpedAt && now() > 30 && !director.moveActive) {
        jumpedAt = now();
        director.nextAttackSec = Infinity; // so it is really the player's own move
      }
      const hold = 0.68 - (player.distanceM - metrics.pelotonDist) * 0.03;
      step(ftp * (!jumpedAt ? Math.max(0.4, hold) : now() - jumpedAt < 14 ? 1.9 : 1.2));
    }
    expect(director.attacksLaunched).toBeGreaterThan(0);
    expect(director.playerInBreak).toBe(true);
  });
});

describe('team orders', () => {
  it('4 Attack sends one mate up the road, makes rivals chase and reports back when it is over', () => {
    const { director, riders, step, ftp, now } = setUp(5, false);
    while (now() < 12) step(ftp * 0.68);
    const before = director.ordersDone;
    step(ftp * 0.68, 'attack');
    const mate = riders[director.orderedMate];
    expect(mate.isTeammate).toBe(true);
    expect(mate.isStar).toBe(false);
    expect(director.radio).toContain('attacks for us');
    let sawAttack = false;
    let chaser: string | undefined;
    while (now() < 36) {
      step(ftp * 0.68, 'attack');
      if (teammateJob(mate, 'attack') === 'ATTACKING') sawAttack = true;
      chaser ??= director.chasingTeamCode;
    }
    expect(sawAttack).toBe(true);
    expect(chaser).toBeDefined();
    expect(chaser).not.toBe(mate.teamCode);
    // Only one man at a time, however long the order stands
    expect(riders.filter((r, i) => r.isTeammate && director.move[i] === 1).length).toBeLessThanOrEqual(1);
    while (now() < 420 && director.ordersDone === before) step(ftp * 0.68, 'attack');
    expect(director.ordersDone).toBe(before + 1);
  }, 30_000);

  it('sends a mate back for a player who has lost the bunch', () => {
    const { director, riders, player, step, ftp, now, metrics } = setUp(4, false);
    while (now() < 5) step(ftp * 0.68);
    player.distanceM = metrics.pelotonDist - 70;
    while (now() < 14) step(ftp * 0.8);
    expect(director.helper).toBeGreaterThanOrEqual(0);
    const helper = riders[director.helper];
    expect(teammateJob(helper, 'sit_in')).toBe('HELPING YOU');
    while (now() < 60 && director.helper >= 0) step(ftp * 0.95);
    expect(Math.abs(helper.distanceM - player.distanceM)).toBeLessThan(60);
  });
});

describe('pacing', () => {
  it('asks for less the longer the effort', () => {
    const shares = [60, 300, 1200, 3600, 7200].map(sustainableFtpPct);
    for (let i = 1; i < shares.length; i++) expect(shares[i]).toBeLessThanOrEqual(shares[i - 1]);
    expect(sustainableFtpPct(1200)).toBeGreaterThan(1);
  });

  it('finds the climbs of a stage and gives each a realistic target', () => {
    const hills = findClimbs(new CourseSpline(getStageById('ardennes-vejle-hills'), 1));
    expect(hills.length).toBeGreaterThanOrEqual(3);
    expect(hills[hills.length - 1].isToFinish).toBe(true);
    expect(findClimbs(new CourseSpline(getStageById('polder-crosswind'), 1))).toHaveLength(0);
    const plan = planClimb(hills[hills.length - 1], 252, 74, 8);
    expect(plan.lowW).toBeGreaterThan(240);
    expect(plan.highW).toBeLessThan(330);
    expect(plan.highW).toBeGreaterThan(plan.lowW);
    const tt = planTimeTrial(14000, 0, 252, 74, 8);
    expect(tt.durationSec).toBeGreaterThan(15 * 60);
    expect(tt.durationSec).toBeLessThan(30 * 60);
    expect(tt.lowW).toBeGreaterThan(235);
  });

  it('says under, on or over without flickering at the edge', () => {
    const target = { kind: 'tt' as const, lowW: 250, highW: 270, durationSec: 1200 };
    expect(paceState(230, target, 0, null)).toBe('UNDER');
    expect(paceState(260, target, 0, null)).toBe('ON PACE');
    expect(paceState(248, target, 0, 'ON PACE')).toBe('ON PACE');
    expect(paceState(248, target, 0, 'UNDER')).toBe('UNDER');
    expect(paceState(260, target, -0.1, null)).toBe('OVER');
  });
});

describe('race HUD texts', () => {
  const road = (...distances: number[]) =>
    distances.map((distanceM, i) => ({ distanceM, speedMs: 10, finished: false, isPlayer: i === 0 })) as LiveRiderSimState[];

  it('names groups by situation', () => {
    const out = createPlayerGroups();
    expect(describeFinale(readGroups(road(995, 1000, 990, 800), out))).toMatchObject({
      lead: 'FRONT GROUP (3) · YOU ARE IN IT', tone: 'good',
    });
    const chasing = readGroups(road(940, 1000, 998, 938, 800), out);
    expect(chasing).toMatchObject({ groupNumber: 2, groupSize: 2, frontSize: 2, aheadSize: 2, behindSize: 1 });
    expect(describeFinale(chasing)).toMatchObject({ lead: 'FRONT GROUP (2)', detail: 'you are 6s back' });
    expect(describeFinale(readGroups(road(1000, 900), out))?.lead).toBe('YOU ARE ALONE IN FRONT');
    // Eight metres off the wheel he is on his way out of the group
    expect(describeFinale(readGroups(road(992, 1000, 990), out))).toMatchObject({ lead: 'FRONT GROUP (3)', detail: 'hold the wheel', tone: 'neutral' });
  });

  it('shows one action at a time, the sprint first', () => {
    const idle: NextActionInput = { ...createNextActionInput(), pullLowW: 240, pullHighW: 260 };
    expect(pickNextAction(idle)).toBeNull();
    expect(pickNextAction({ ...idle, breakCue: 'pull', breakTurnSec: 12, isInGutter: true })).toMatchObject({
      text: 'YOUR TURN · PULL', detail: '240–260 W · 12s',
    });
    expect(pickNextAction({ ...idle, breakCue: 'pull', sprintCue: 'go' })?.text).toBe('GO!');
    expect(pickNextAction({ ...idle, openMove: { aheadM: 18, hasMate: false } })).toMatchObject({ text: 'GO WITH IT?', isUrgent: false });
    expect(pickNextAction({ ...idle, openMove: { aheadM: 18, hasMate: false }, isSurging: true })).toMatchObject({ text: 'CLOSE THE GAP', detail: '18 m' });
  });

  it('says caught only when the break is really back', () => {
    const { stage, career, player, riders } = setUp(1, false);
    const plan = Array.from({ length: 20 }, (_, k) => planStageObjectives(stage, { ...career, seasonNumber: k + 1 })).find((p) => p.some((o) => o.type === 'chase_breakaway'))!; // a season in which he asks for it
    const display = (objs: typeof plan, gap: number, isCaught: boolean) =>
      evaluateObjectives(objs, player, riders, false, null, null, {
        formed: true, currentGapSec: gap, minGapAfterFormedSec: gap, isCaught,
      });
    const close = display(plan, 8, false);
    const text = (objs: typeof plan) => objs.find((o) => o.type === 'chase_breakaway')!;
    expect(text(close)).toMatchObject({ completed: true, currentDisplay: 'Under 10s' });
    expect(text(display(close, 0, true)).currentDisplay).toBe('Caught!');
  });
});

describe('message queue', () => {
  it('shows messages one after the other, important ones first, and drops stale ones', () => {
    const q = new MessageQueue();
    q.push('first', 'radio', 0);
    expect(q.update(0)?.text).toBe('first');
    q.push('second', 'radio', 0.2);
    q.push('second', 'radio', 0.3);
    q.push('big', 'race', 0.5, 3);
    expect(q.update(0.6)?.text).toBe('big');
    expect(q.update(1.5)?.text).toBe('big');
    expect(q.update(2.6)?.text).toBe('second');
    expect(q.update(6.5)).toBeNull();
    q.push('later', 'radio', 7);
    expect(q.update(20)).toBeNull();
  });
});

describe('race story', () => {
  it('collects the numbers of a race', () => {
    const story = new RaceStoryRecorder(250, 3000);
    story.order('leadout', 1234);
    for (let i = 0; i < 60 * 240; i++) {
      const d = i * DT * 12.5;
      const left = 3000 - d;
      const isSurge = left < 640 && left > 600; // a surge does not count as the sprint
      story.tick(left < 200 || isSurge ? 800 : 220, d, left > 900 ? 12 : left > 150 ? 6 : 2, d < 500, DT);
    }
    const out = story.finish(2, { followed: 1, launched: 0, turns: 3 });
    expect(out.peak6sW).toBe(800);
    expect(out.best20mSec).toBe(240);
    expect(out.best20mW).toBeGreaterThan(220);
    expect(out.sprintOpenedAtM).toBeGreaterThan(190);
    expect(out.sprintOpenedAtM).toBeLessThanOrEqual(200);
    expect(out.sprintOpenedFromPlace).toBe(6);
    expect(out).toMatchObject({ placeAt1km: 12, placesGainedLastKm: 10, attacksFollowed: 1, breakTurnsTaken: 3 });
    expect(out.timeInBreakSec).toBe(40);
    expect(out.teamOrders).toEqual([{ order: 'leadout', atKm: 1.2 }]);
  });
});

describe('new stage profiles', () => {
  it('makes the polder a crosswind race with too little shelter at the back', () => {
    const stage = getStageById('polder-crosswind');
    expect(STAGES.filter((s) => s.windSpeedMs > 4).map((s) => s.id)).toEqual(['polder-crosswind', 'fjord-road']);
    const career = createInitialCareer();
    const spline = new CourseSpline(stage, 0.25);
    const riders = buildStartList({ stage, career, spline, seed: 5, plot: 'classic' });
    const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
    // The wind bites on the open sectors, so start the bunch on the first one
    for (const r of riders) r.distanceM += stage.crosswindSectors![0].fromKm * 1000 * 0.25;
    for (let i = 1; i < 60; i++) {
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec: DT, elapsedSec: i * DT,
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: 170,
        linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
      });
    }
    expect(metrics.crosswind).toBeGreaterThan(0.4);
    const mean = (list: LiveRiderSimState[]) => list.reduce((s, r) => s + r.draftFactor, 0) / list.length;
    const byPlace = [...riders].sort((a, b) => a.position - b.position);
    expect(mean(byPlace.slice(20, 40))).toBeLessThan(mean(byPlace.slice(6, 15)));
  });

  it('puts five cobbled sectors on the pavé classic', () => {
    const stage = getStageById('pave-classic');
    expect(stage.waypoints.filter((w) => w.surface === 'cobbles')).toHaveLength(5);
  });
});
