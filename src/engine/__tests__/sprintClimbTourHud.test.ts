import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageById } from '../../data/stages';
import { CareerState, LiveRiderSimState, MiniTourState, TeamOrder, TeamTier } from '../../types/game';
import { getHudLayout, isUnderHud, pickPhoneLines, PLAYER_ZONE, ROAD_LINES_STYLE } from '../../utils/hudLayout';
import { applyRaceCompletion, createInitialCareer, rankTourGc, startMiniTour, startNextSeason } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { buildCalibration, computeAbilityMultipliers, computeEquipmentStats } from '../physiology';

const DT = 1 / 60;
const TEAM: Record<TeamTier, string> = { continental: 'coloquick', proteam: 'tudor', worldtour: 'uae' };

function setUpRace(tier: TeamTier, eventId: string, power6s = 920) {
  const career = {
    ...createInitialCareer('Finisher', 'DEN'),
    teamId: TEAM[tier],
    calibration: buildCalibration(265, power6s, 74),
  };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar(tier).find((e) => e.id === eventId)!);
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline, seed: 42 });
  const player = riders.find((r) => r.isPlayer)!;
  const metrics: PelotonStepMetrics = {
    breakawayCount: 0,
    breakawayGapSec: 0,
    pelotonDist: player.distanceM,
    pelotonSpeedMs: 10,
    maxBreakDist: 0,
  };
  const base = {
    riders,
    spline,
    stage,
    calibration: career.calibration,
    abilitiesMult: computeAbilityMultipliers(career.abilities),
    equipmentStats: computeEquipmentStats(career.equipped),
    dtSec: DT,
    playerCadenceRpm: 90,
    playerHrBpm: 150,
    playerLateralSteer: 0,
    linesCrossed: new Set<string>(),
    lineCrossCounts: {},
    outMetrics: metrics,
  };
  let t = 0;
  const step = (watts: number, teamOrder: TeamOrder = 'sit_in') => {
    t += DT;
    stepPelotonSimulation({ ...base, elapsedSec: t, playerRawWatts: watts, teamOrder });
  };
  return { career, spline, riders, player, metrics, step, now: () => t };
}

describe('bunch sprint', () => {
  /** Drops the whole bunch 1500 m from the line and rides the finish; the player sprints as told. */
  function finish(opts: {
    watts: (remM: number, sinceJumpSec: number) => number;
    jumpAtM: number;
    order?: TeamOrder;
    tier?: TeamTier;
    eventId?: string;
    power6s?: number;
  }) {
    const race = setUpRace(opts.tier ?? 'continental', opts.eventId ?? 'conti-1-skagen', opts.power6s);
    const { riders, player, spline, metrics, step, now, career } = race;
    const total = spline.totalLengthM;
    const packM = player.distanceM;
    for (const r of riders) {
      if (r.isBreakawayRider) r.distanceM = packM - 4;
      r.isBreakawayRider = false;
      r.distanceM += total - 1500 - packM;
      r.speedMs = 12;
    }
    metrics.pelotonDist = player.distanceM;
    let jumpedAt = 0;
    let maxAiWatts = 0;
    let topSpeedKmh = 0;
    while (!player.finished && now() < 300) {
      const rem = total - player.distanceM;
      if (rem < opts.jumpAtM && !jumpedAt) jumpedAt = now();
      const offWheel = player.distanceM - metrics.pelotonDist - 8;
      // Behind a train the rider holds the wheel in front of him, as he is told to
      const wheel = opts.order === 'leadout'
        ? riders.filter((r) => r.isTeammate && r.leadoutPeelSide === undefined && r.distanceM > player.distanceM).sort((a, b) => a.distanceM - b.distanceM)[0]
        : undefined;
      const hold = career.calibration.ftp * (wheel
        ? Math.max(0.5, Math.min(1.5, 0.75 + (wheel.distanceM - player.distanceM - 2.6) * 0.09 + (wheel.speedMs - player.speedMs) * 0.5))
        : Math.max(0.5, Math.min(1.5, 0.85 - offWheel * 0.05)));
      step(jumpedAt ? opts.watts(rem, now() - jumpedAt) : hold, opts.order);
      for (const r of riders) {
        if (r.isPlayer || r.finished) continue;
        maxAiWatts = Math.max(maxAiWatts, r.powerW);
        topSpeedKmh = Math.max(topSpeedKmh, r.speedMs * 3.6);
      }
    }
    return { place: player.position, maxAiWatts, topSpeedKmh, riders };
  }
  const steady = (w: number) => () => w;
  /** 6 s at peak, then the fade a real rider has. */
  const allOut = (_rem: number, sec: number) => 920 * (sec < 6 ? 0.97 : 0.4 + 0.57 * Math.exp(-(sec - 6) / 10));

  it('makes 400 W a mid-pack finish while a timed all-out sprint off the leadout fights for the win', () => {
    const weak = finish({ watts: steady(400), jumpAtM: 400 });
    expect(weak.place).toBeGreaterThan(10);
    expect(weak.topSpeedKmh).toBeGreaterThan(55);
    expect(weak.topSpeedKmh).toBeLessThan(66);

    const finishes = [180, 220, 260].map((m) => finish({ watts: allOut, jumpAtM: m, order: 'leadout' }));
    expect(Math.min(...finishes.map((f) => f.place))).toBeLessThanOrEqual(3);

    // The lead-out men swing off after their pull instead of taking the places
    const train = finishes[1].riders.filter((r) => r.isTeammate && !r.isStar);
    expect(train.filter((r) => r.leadoutPeelSide !== undefined).length).toBeGreaterThan(1);
    expect(train.filter((r) => r.position <= 6).length).toBeLessThanOrEqual(1);
  }, 180_000);

  it('rewards 3 Leadout for the same effort', () => {
    const jumps = [400, 350, 300];
    const sum = (order: TeamOrder) =>
      jumps.reduce((total, jumpAtM) => total + finish({ watts: steady(600), jumpAtM, order }).place, 0);
    expect(sum('leadout')).toBeLessThan(sum('sit_in'));
  }, 180_000);

  it('scales rival sprint watts with the player 6 s power, sprint rating and tier', () => {
    const strong = finish({ watts: steady(500), jumpAtM: 400 });
    const modest = finish({ watts: steady(500), jumpAtM: 400, power6s: 650 });
    expect(modest.maxAiWatts / strong.maxAiWatts).toBeCloseTo(650 / 920, 1);
    expect(strong.maxAiWatts).toBeGreaterThan(800);
    const wt = finish({ watts: steady(500), jumpAtM: 400, tier: 'worldtour', eventId: 'wt-1-classic' });
    expect(wt.maxAiWatts).toBeGreaterThan(strong.maxAiWatts * 1.15);
  }, 180_000);

  it('opens sprints at different moments and fades after the peak', () => {
    const { riders } = finish({ watts: steady(300), jumpAtM: 400 });
    const launches = riders.filter((r) => r.sprintLaunchSec !== undefined).map((r) => r.sprintLaunchSec!);
    expect(launches.length).toBeGreaterThan(20);
    expect(Math.max(...launches) - Math.min(...launches)).toBeGreaterThan(4);
  });
});

describe('Continental climbing', () => {
  /** Mean share of FTP the sheltered bunch rides at on the first road of roughly this gradient. */
  function packEffort(tier: TeamTier, eventId: string, gradePct: number) {
    const { riders, spline, player, career, step } = setUpRace(tier, eventId);
    let atM = 0;
    for (let d = 100; d < spline.totalLengthM - 1000 && !atM; d += 2) {
      if (Math.abs(spline.sampleAtDistance(d).gradePct - gradePct) < 0.12) atM = d;
    }
    expect(atM).toBeGreaterThan(0);
    const shift = atM - player.distanceM;
    for (const r of riders) r.distanceM += shift;
    step(200);
    const ftpWkg = career.calibration.ftp / 74;
    const ai = riders.filter((r: LiveRiderSimState) => !r.isPlayer && !r.isBreakawayRider);
    return ai.reduce((s, r) => s + r.powerW / (ftpWkg * r.weightKg * r.aiScale!), 0) / ai.length;
  }

  it('hardens smoothly from a false flat to a real climb', () => {
    const efforts = [1.2, 2.5, 3.5, 5.2].map((g) => packEffort('continental', 'conti-5-isere', g));
    for (let i = 1; i < efforts.length; i++) expect(efforts[i]).toBeGreaterThan(efforts[i - 1]);
    expect(efforts[0]).toBeLessThan(0.75); // still an easy bunch before the road tilts up
    expect(efforts[3]).toBeGreaterThan(0.85);
    expect(Math.max(...efforts.slice(1).map((e, i) => e - efforts[i]))).toBeLessThan(0.2);
  });

  it('leaves ProTeam false flats as they were', () => {
    expect(packEffort('worldtour', 'wt-5-tdf-3', 3.5)).toBeLessThan(0.8);
  });

  it('keeps a rider at FTP in the race for the podium places instead of alone in front', () => {
    const { riders, player, step, now } = setUpRace('continental', 'conti-5-isere');
    let maxSoloM = 0;
    while (!player.finished && now() < 1500) {
      step(252);
      let nextM = 0;
      for (const r of riders) if (!r.isPlayer && r.distanceM > nextM) nextM = r.distanceM;
      maxSoloM = Math.max(maxSoloM, player.distanceM - nextM);
    }
    expect(player.position).toBeGreaterThan(1);
    expect(player.position).toBeLessThanOrEqual(24);
    expect(maxSoloM).toBeLessThan(120);
  }, 180_000);
});

describe('Tour GC', () => {
  const entry = (riderId: string, gcTimeSec: number, stagesDone: number) => ({
    riderId, name: riderId, teamId: 'uae', teamCode: 'UAD', isPlayer: riderId === 'player',
    gcTimeSec, sprintPoints: 0, komPoints: 0, stagesDone,
  });

  it('leaves out riders who missed a stage', () => {
    const tour = {
      standings: { a: entry('a', 280, 1), b: entry('b', 900, 2), player: entry('player', 1100, 2) },
    } as unknown as MiniTourState;
    expect(rankTourGc(tour).map((e) => e.riderId)).toEqual(['b', 'player']);
  });

  it('keeps a finished tour through its last stage and drops it with the next race or season', () => {
    const race = (career: CareerState, stageId: string) => {
      const stage = { ...getStageById('coastal-chrono-tt'), id: stageId };
      const results = buildStartList({ stage, career, spline: new CourseSpline(stage, 0.25) })
        .slice(0, 6)
        .map((r, i) => ({
          riderId: r.id, name: r.name, teamId: r.teamId, teamCode: r.teamCode, nationality: 'DEN',
          position: i + 1, timeSec: 600 + i, gapSec: i, avgWatts: 250, sprintPoints: 0, komPoints: 0,
          isPlayer: r.isPlayer, isTeammate: r.isTeammate,
        }));
      return applyRaceCompletion(career, stage, results, [], 800).career;
    };
    let career = startMiniTour(createInitialCareer(), ['s1', 's2']);
    career = race(race(career, 's1'), 's2');
    expect(career.miniTour?.active).toBe(false);
    expect(rankTourGc(career.miniTour!)[0].stagesDone).toBe(2);
    expect(race(career, 'another-race').miniTour).toBeNull();
    expect(startNextSeason(career).miniTour).toBeNull();
  });
});

describe('race HUD layout', () => {
  it('scales up for big screens only and flags narrow ones', () => {
    expect(getHudLayout(1280, 720)).toMatchObject({ scale: 1, narrow: false });
    expect(getHudLayout(1920, 1080)).toMatchObject({ scale: 1.35, narrow: false });
    expect(getHudLayout(820, 1180)).toMatchObject({ scale: 1, narrow: true });
    expect(getHudLayout(1920, 760).scale).toBeLessThan(1.1); // no room to grow in height
  });

  it('knows a phone, and on it shows the two most useful lines so the player stays in view', () => {
    expect([[390, 844], [844, 390], [820, 1180], [1100, 650], [1920, 1080]].map(([w, h]) => getHudLayout(w, h).phone)).toEqual(['upright', 'side', null, null, null]);
    const none = { action: false, message: false, pace: false, countdown: false, situation: false, bridge: false, break: false };
    expect([...pickPhoneLines({ ...none, situation: true, message: true })]).toEqual(['message', 'situation']);
    expect([...pickPhoneLines({ action: true, message: true, pace: true, countdown: true, situation: true, bridge: true, break: true })]).toEqual(['action', 'message']);
    expect(pickPhoneLines(none).size).toBe(0);
    // On its side the lines start where the player's zone ends, behind the 2% edge of the dock
    expect(parseFloat(ROAD_LINES_STYLE.paddingLeft) / 100 + 0.02).toBeCloseTo(PLAYER_ZONE.side.right);
  });

  it('hides nameplates that would touch a panel, more so when scaled', () => {
    const panels = new Float32Array([16, 16, 336, 300]);
    expect(isUnderHud(200, 200, 1, panels)).toBe(true);
    expect(isUnderHud(410, 200, 1, panels)).toBe(false);
    expect(isUnderHud(410, 200, 1.35, panels)).toBe(true);
  });
});
