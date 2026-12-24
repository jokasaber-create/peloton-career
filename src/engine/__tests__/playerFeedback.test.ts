import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { WORKOUT_CATALOG } from '../../data/workouts';
import { RaceResultEntry, RaceResultRecord, RaceStory } from '../../types/game';
import { applyWorkoutCompletion, createInitialCareer } from '../career';
import { recommendDay } from '../condition';
import { CourseSpline } from '../CourseSpline';
import { ChaserHold, CueHold } from '../cueHold';
import { buildStartList, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import {
  createPowerTestMoment,
  POWER_TEST_PHASES,
  POWER_TEST_SEC,
  PowerTestRecorder,
  powerTestResult,
  readPowerTest,
  twentyMinFactor,
} from '../powerTest';
import { getRaceDirector, MOVE_NONE } from '../raceDirector';
import { createNextActionInput, isLooseOnRoad, locateRider, NextActionInput, pickNextAction, RoadSpot, spotPlayer } from '../raceHud';
import { buildRaceStory } from '../raceStory';
import { createSprintCoach, SprintCoachInput, updateSprintCoach } from '../sprintCoach';

const DT = 1 / 60;
const act = (input: Partial<NextActionInput>) => pickNextAction({ ...createNextActionInput(), ...input });

describe('power test', () => {
  const before = { power20m: 265, power6s: 960, weightKg: 74 };
  /** Rides the whole programme up to a moment: easy, 1010 W sprints, then `blockW` in the long block. */
  const ride = (untilSec: number, blockW: number, sprintW = 1010) => {
    const rec = new PowerTestRecorder();
    const moment = createPowerTestMoment();
    for (let i = 0; i < Math.round(untilSec * 60); i++) {
      const { phase } = readPowerTest(i * DT, moment);
      rec.tick(phase.kind === 'sprint' ? sprintW : phase.kind === 'steady' ? blockW : 140, phase.kind, DT);
    }
    return powerTestResult(rec, before);
  };
  const blockFrom = POWER_TEST_SEC - 1200;

  it('keeps the old 20 min power when the long block has barely begun', () => {
    const r = ride(blockFrom + 15, 320);
    expect(r.calibration).toMatchObject({ power20m: 265, power6s: 1010, ftp: 252 });
    expect(r.buttonText).toBe('Save sprint 1010 W, keep 20 min power');
    expect(ride(blockFrom + 479, 320).calibration!.power20m).toBe(265);
  });

  it('estimates carefully from 8 minutes on and measures over the full 20', () => {
    const eight = ride(blockFrom + 480.1, 300);
    expect(eight).toMatchObject({ twentyMin: 'estimated', calibration: { power20m: 285 } });
    expect(eight.buttonText).toBe('Save sprint 1010 W and estimated 20 min power 285 W');
    expect(twentyMinFactor(840)).toBeCloseTo(0.975, 3);
    expect(ride(POWER_TEST_SEC, 300)).toMatchObject({
      twentyMin: 'measured', calibration: { power20m: 300 }, buttonText: 'Save sprint 1010 W and 20 min power 300 W',
    });
  });

  it('saves nothing without a real sprint, and never a peak from a second or two', () => {
    expect(ride(60, 0)).toMatchObject({ calibration: null, buttonText: 'End test, nothing new to save' });
    expect(ride(200, 0, 200).calibration).toBeNull();
    expect(ride(122, 0).calibration?.power6s ?? 0).toBeLessThan(500);
  });

  it('counts down from five before both sprints and the long block, and only there', () => {
    const m = createPowerTestMoment();
    let endSec = 0;
    POWER_TEST_PHASES.forEach((p, i) => {
      endSec += p.durationSec;
      const next = POWER_TEST_PHASES[i + 1];
      const counted = [4.5, 3.5, 2.5, 1.5, 0.5].map((s) => readPowerTest(endSec - s, m).countdown);
      expect(counted).toEqual(next && next.kind !== 'easy' ? [5, 4, 3, 2, 1] : [null, null, null, null, null]);
      if (p.durationSec > 6) expect(readPowerTest(endSec - 5.5, m).countdown).toBeNull();
    });
    expect(readPowerTest(118, m)).toMatchObject({ selfPaced: true });
    expect(readPowerTest(60, m)).toMatchObject({ selfPaced: false });
    expect(POWER_TEST_PHASES.filter((p) => p.kind !== 'easy')).toHaveLength(3);
  });
});

describe('one watt target at a time', () => {
  it('leaves the watts to the climb target', () => {
    const all: Partial<NextActionInput> = { isPaced: true, breakTurnSec: 9, sitLowW: 200, sitHighW: 230, pullLowW: 250, pullHighW: 280, easeW: 180, soloW: { lowW: 240, highW: 260 } };
    for (const breakCue of ['sit_on', 'pull', 'swing_off', 'next', 'close', 'finale', 'solo'] as const) {
      expect(act({ ...all, breakCue })?.detail ?? '').not.toContain('W');
    }
    for (const spot of [{ kind: 'clear', bunchSec: 9 }, { kind: 'dropped' }] as const) expect(act({ ...all, spot })?.detail ?? '').not.toContain('W');
    expect(act({ ...all, isPaced: false, breakCue: 'sit_on' })?.detail).toContain('200–230 W');
  });

  it('does not keep an old cue with watts next to a new climb target', () => {
    const hold = new CueHold();
    const sit = act({ breakCue: 'sit_on', sitLowW: 200, sitHighW: 230 });
    expect(hold.update(sit, 0)).toBe(sit);
    expect(hold.update(null, 1, false)).toBe(sit);
    expect(hold.update(null, 1.2, true)).toBeNull();
  });
});

describe('cues stay long enough to read', () => {
  const sit = act({ breakCue: 'sit_on', breakTurnSec: 20 })!;
  const swing = act({ breakCue: 'swing_off' })!;
  const close = act({ breakCue: 'close', toWheelM: 20 })!;

  it('holds calm cues for 4 s with live numbers, and lets urgent ones through', () => {
    const hold = new CueHold();
    expect(hold.update(swing, 10)).toBe(swing);
    expect(hold.update(sit, 11)).toBe(swing);
    expect(hold.update(null, 12)).toBe(swing);
    expect(hold.update(sit, 14)).toBe(sit);
    const later = act({ breakCue: 'sit_on', breakTurnSec: 18 })!;
    expect(hold.update(later, 15)).toBe(later);
    expect(hold.update(swing, 17.9)).toBe(later);
    expect(hold.update(close, 17.95)).toBe(close);
    const go = act({ sprintCue: 'go' })!;
    expect(hold.update(go, 18)).toBe(go);
    const push = act({ sprintCue: 'keep_pushing' })!;
    expect(hold.update(push, 18.1)).toBe(push);
    const wind = act({ crosswindInM: 390 })!;
    expect(new CueHold().update(wind, 0)).toBe(wind);
    hold.update(swing, 30);
    expect(hold.update(wind, 30.2)).toBe(wind);
  });

  it('never changes calm cues more often than every 4 s, whatever comes in', () => {
    const hold = new CueHold();
    const cues = (['move_up', 'hold_wheel', 'find_wheel'] as const).map((sprintCue) => act({ sprintCue })!);
    let last = '';
    let lastAt = -Infinity;
    for (let t = 0; t < 60; t += 0.16) {
      const text = hold.update(cues[Math.floor(t / 0.7) % 3], t)!.text;
      if (text === last) continue;
      expect(t - lastAt).toBeGreaterThanOrEqual(4);
      last = text;
      lastAt = t;
    }
  });

  it('shows a chasing team for at least 15 s', () => {
    const chaser = new ChaserHold();
    const teams = ['VLD', 'BPC', null, 'GST'];
    let last: string | null = null;
    let lastAt = 0;
    for (let t = 0; t < 200; t += 0.16) {
      const shown = chaser.update(teams[Math.floor(t / 7) % 4], true, t);
      if (shown === last) continue;
      if (last !== null) expect(t - lastAt).toBeGreaterThanOrEqual(15);
      last = shown;
      lastAt = t;
    }
    expect(chaser.update('VLD', false, 201)).toBeNull();
  });

  it('gives a dropped rider no cues for the bunch sprint', () => {
    const input: SprintCoachInput = {
      elapsedSec: 0, finishM: 1400, intermediateM: Infinity, speedMs: 11, gradePct: 0, powerW: 200, ftp: 250,
      companyCount: 13, groupPlace: 12, hasWheelAhead: true,
    };
    const coach = createSprintCoach();
    expect(updateSprintCoach(coach, input)).toBe('move_up');
    expect(updateSprintCoach(coach, { ...input, elapsedSec: 0.2, isDropped: true })).toBeNull();
    expect(updateSprintCoach(coach, { ...input, elapsedSec: 90, finishM: 180, isDropped: true })).toBe('to_the_line');
    const hold = new CueHold();
    hold.update(act({ sprintCue: 'move_up' }), 0);
    expect(hold.update(null, 0.2, false, true)).toBeNull();
  });
});

describe('riding across to a break', () => {
  it('keeps the bridge cue until the break is reached or lost', () => {
    const at = (playerM: number, breakM: number, isBridging = true) =>
      act({ spot: locateRider({ playerM, speedMs: 10, bunchFrontM: 1000, bunchMiddleM: 980, groupHeadM: playerM, breakM, isBridging }) })?.text;
    expect(at(1025, 1140, false)).toBe('BRIDGE');
    expect(at(1025, 1200, false)).toBe('SIT UP');
    expect(at(1025, 1200)).toBe('BRIDGE');
    expect(at(1012, 1100)).toBe('BRIDGE');
    expect(at(1003, 1100)).toBeUndefined();
    expect(at(1025, 1400)).toBe('SIT UP');
  });

  function race(eventIdx: number, seed: number, preBreakaway?: boolean) {
    const career = createInitialCareer('Escapee', 'DEN');
    const base = buildStageFromCalendarEvent(getSeasonCalendar('continental')[eventIdx]);
    const stage = preBreakaway === undefined ? base : { ...base, preBreakaway };
    const spline = new CourseSpline(stage, 0.25);
    const riders = buildStartList({ stage, career, spline, seed });
    const player = riders.find((r) => r.isPlayer)!;
    const metrics: PelotonStepMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
    const director = getRaceDirector(riders)!;
    let t = 0;
    const step = (watts: number) => {
      t += DT;
      stepPelotonSimulation({
        riders, spline, stage, calibration: career.calibration, dtSec: DT, freshness: 95, elapsedSec: t, playerRawWatts: watts,
        abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
        playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
      });
    };
    return { career, riders, player, metrics, director, step, now: () => t };
  }

  it('is not an attack, neither on the radio nor in the count', () => {
    const { director, riders, player, step, now, career } = race(0, 2);
    const ftp = career.calibration.ftp;
    const said: string[] = [];
    let seq = 0;
    let wentAcross = false;
    while (now() < 170) {
      step(ftp * (director.phase === 'settled' && now() > 100 ? (now() % 60 < 10 ? 2 : 1.25) : 0.74));
      if (director.radioSeq !== seq) said.push(director.radio);
      seq = director.radioSeq;
      if (director.isPlayerBridging) {
        wentAcross = true;
        expect(riders.some((r) => r.isBreakawayRider && r.distanceM > player.distanceM) || director.playerInBreak).toBe(true);
      }
    }
    expect(wentAcross).toBe(true);
    expect(director.attacksLaunched).toBe(0);
    expect(said.join('|')).not.toContain('You attack');
  });

  it('stays on screen for a rider who obeys it at 125% of FTP', () => {
    const { director, riders, player, metrics, step, now, career } = race(0, 2);
    const ftp = career.calibration.ftp;
    const hold = new CueHold();
    while (director.phase !== 'settled') step(ftp * 0.74);
    // Set down between the bunch and the break, 80 m from its last man
    const gapM = () => Math.min(...riders.filter((r) => r.isBreakawayRider).map((r) => r.distanceM)) - player.distanceM;
    while (gapM() < 125) step(ftp * 0.74);
    player.distanceM += gapM() - 80;
    const endSec = now() + 60;
    let onBridge = false;
    let shown = 0;
    let wasBridging = false;
    while (now() < endSec && !director.playerInBreak && gapM() > 6 && gapM() < 200) {
      step(ftp * 1.25);
      if (player.distanceM - director.bunchFrontM < 21 && !onBridge) continue;
      if (director.isPlayerBridging) wasBridging = true;
      const spot: RoadSpot = isLooseOnRoad(director, riders, player)
        ? spotPlayer(director, riders, player, player.distanceM, metrics.pelotonDist, onBridge)
        : { kind: 'bunch' };
      if (onBridge && player.distanceM - director.bunchFrontM < 7) break; // the bunch is back
      onBridge = spot.kind === 'between' && spot.isBridgeOn;
      expect(hold.update(act({ spot }), now())).toMatchObject({ text: 'BRIDGE' });
      shown++;
    }
    expect(wasBridging).toBe(true);
    expect(shown).toBeGreaterThan(60 * 8);
    expect(director.attacksLaunched).toBe(0);
  });

  it('tells about a break, and the player in it, only after 5 s clear of the bunch', () => {
    let told = 0;
    for (const [event, seed] of [[0, 1], [1, 2], [4, 2]] as const) {
      const { director, riders, player, step, now, career } = race(event, seed, false);
      let seq = 0;
      let clearSec = 0;
      let playerClearSec = 0;
      let isTold = false;
      while (now() < 230) {
        const s = now() % 120;
        step(career.calibration.ftp * (s > 90 && s < 100 ? 2 : s >= 100 ? 1.25 : 0.74 + Math.max(0, player.gradePct) * 0.05));
        const isInFront = (i: number) => riders[i].isBreakawayRider || director.move[i] !== MOVE_NONE;
        const bunchM = Math.max(...riders.filter((r, i) => !r.isPlayer && !isInFront(i)).map((r) => r.distanceM));
        const front = riders.filter((r, i) => !r.isPlayer && (director.phase === 'settled' ? r.isBreakawayRider : director.move[i] === 1));
        clearSec = front.length > 0 && Math.max(...front.map((r) => r.distanceM)) > bunchM ? clearSec + DT : 0;
        const nearOrAhead = riders.filter((r, i) => !r.isPlayer && !isInFront(i) && r.distanceM > player.distanceM - 14).length;
        playerClearSec = nearOrAhead <= 2 ? playerClearSec + DT : 0;
        if (director.radioSeq === seq) continue;
        seq = director.radioSeq;
        if (director.radio.startsWith('BREAK ESTABLISHED')) {
          told++;
          isTold = true;
          expect(clearSec).toBeGreaterThanOrEqual(4.9);
          if (director.radio.includes('You are in it')) expect(playerClearSec).toBeGreaterThanOrEqual(4.9);
        }
        if (director.radio.startsWith('You are across')) expect(playerClearSec).toBeGreaterThanOrEqual(4.9);
        if (director.radio.startsWith('The break is caught')) {
          expect(isTold).toBe(true);
          isTold = false;
        }
      }
    }
    expect(told).toBeGreaterThanOrEqual(2); // a chase may bring one of them back
  }, 30_000);

  it('says nothing of a break that comes to nothing within seconds', () => {
    const { director, riders, player, metrics, step, now, career } = race(0, 1, true);
    for (const r of riders) r.isBreakawayRider = false;
    director.phase = 'attacks';
    director.isBreakAnnounced = false;
    const mover = riders.findIndex((r) => !r.isPlayer && !r.isTeammate && !r.isStar);
    while (now() < 10) step(career.calibration.ftp * 0.7);
    // The bunch lets a move go with the player "in it", but both still ride at its front
    riders[mover].isBreakawayRider = true;
    riders[mover].distanceM = director.bunchFrontM + 3;
    player.distanceM = director.bunchFrontM - 1;
    director.phase = 'settled';
    director.playerInBreak = true;
    director.settledSec = now() - 30;
    const seq = director.radioSeq;
    const until = now() + 4;
    const said: string[] = [];
    let last = seq;
    while (now() < until) {
      step(career.calibration.ftp * 0.7);
      riders[mover].distanceM = Math.min(riders[mover].distanceM, director.bunchFrontM + 3);
      if (director.radioSeq !== last) said.push(director.radio);
      last = director.radioSeq;
      expect(director.isPlayerBreakAnnounced).toBe(false);
    }
    expect(said.join('|')).not.toMatch(/ESTABLISHED|caught|across/);
    expect(metrics.pelotonDist).toBeGreaterThan(0);
  });
});

describe('results do not contradict the ride', () => {
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
  const calibration = createInitialCareer().calibration;
  const log: RaceStory = {
    peak6sW: 300, best20mW: 166, best20mSec: 480, sprintOpenedAtM: null, sprintOpenedFromPlace: null, placeAt1km: 24, placesGainedLastKm: -9,
    timeInBreakSec: 0, breakTurnsTaken: 0, attacksFollowed: 0, attacksLaunched: 0, teamOrders: [], timeChecks: [],
  };
  const tell = (place: number, gaps: number[], ride: Partial<RaceStory> = {}, avgDraftPct = 30) => {
    const results = gaps.map((gap, i) => ({
      riderId: `r${i}`, name: `Rider ${i}`, position: i + 1, timeSec: 480 + gap, isPlayer: i === place - 1, avgWatts: 166,
    })) as unknown as RaceResultEntry[];
    const record = { avgDraftPct, maxWatts: 700, distanceScale: 'quick' } as unknown as RaceResultRecord;
    const s = buildRaceStory(stage, results, record, calibration, { ...log, ...ride });
    return { s, text: s.points.map((p) => `${p.title}. ${p.text}`).join(' ') };
  };

  it('tells a dropped rider where contact was lost, without praise', () => {
    // The bunch had split on the way in: 11 in front, then ones and twos
    const gaps = [...Array.from({ length: 11 }, (_, i) => i * 0.1), ...Array.from({ length: 25 }, (_, i) => 6 + i * 1.7)];
    const { s, text } = tell(33, gaps, { contactLostAtM: 2100 });
    expect(s.points[0]).toMatchObject({ title: 'You lost contact' });
    expect(s.points[0].text).toContain('km 2.1');
    expect(text).not.toMatch(/used the bunch well|reached the line together/);
    const alone = tell(4, [0, 9, 20, 41, 60], { contactLostAtM: 1500 });
    expect(alone.s.points[0].text).toContain('41 seconds after the winner');
  });

  it('calls only riders within 3 s of the winner together', () => {
    const gaps = Array.from({ length: 30 }, (_, i) => i / 3); // one long string
    const late = tell(16, gaps, { placesGainedLastKm: 0 });
    expect(late.text).toContain('10 riders reached the line together. You came in 5 seconds after the winner.');
    expect(late.text).not.toContain('you were one of them');
    expect(tell(7, gaps, { placesGainedLastKm: 0 }).text).toContain('10 riders reached the line together, and you were one of them');
  });
});

describe('the hub before the first race', () => {
  it('stops offering training once it is done', () => {
    const career = createInitialCareer();
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    expect(recommendDay(career, stage).reason).toContain('Training first is fine too');
    for (const workout of WORKOUT_CATALOG) {
      const after = applyWorkoutCompletion(career, workout, 200, 100, 3600).career;
      expect(recommendDay(after, stage).reason).not.toContain('Training first');
    }
  });
});


