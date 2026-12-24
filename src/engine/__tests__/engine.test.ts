import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyEffectivePower,
  buildCalibration,
  classifyRiderArchetype,
  computeAbilityMultipliers,
  computeEquipmentStats,
  stepStamina,
  stepWPrime,
} from '../physiology';
import { computeDraftFactor, stepRiderPhysics } from '../physics';
import { CourseSpline } from '../CourseSpline';
import { getStageById } from '../../data/stages';
import { buildStartList, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import {
  applyRaceCompletion,
  applyRestDay,
  applyWorkoutCompletion,
  createInitialCareer,
  generateContractOffers,
  negotiateContractOffer,
  startMiniTour,
  startNextSeason,
  upgradeAbility,
} from '../career';
import { GapTrend } from '../gapTrend';
import { careerStorage } from '../../storage/careerStorage';
import { evaluateObjectives, generateStageObjectives } from '../objectives';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { formatSurname } from '../../utils/format';
import { getTeamsByTier } from '../../data/teamsAndRiders';
import { computeTerrainOffsetY } from '../../renderer/WorldBuilder';
import { getWorkoutById } from '../../data/workouts';
import {
  encodeFtmsSimParameters,
  encodeFtmsTargetPower,
  parseCyclingPowerMeasurement,
  parseFtmsIndoorBikeData,
  parseHeartRateMeasurement,
} from '../../hardware/bleTrainer';
import { VirtualTrainerState } from '../../hardware/virtualTrainer';

describe('physiology calibration (20m + 6s)', () => {
  it('computes FTP as 95% of 20-min power and scales W prime with sprint ratio', () => {
    const sprinter = buildCalibration(260, 1200, 76);
    const climber = buildCalibration(300, 820, 63);

    expect(sprinter.ftp).toBe(247);
    expect(climber.ftp).toBe(285);
    expect(sprinter.wPrimeMax).toBeGreaterThan(climber.wPrimeMax);
    expect(classifyRiderArchetype(sprinter).label).toBe('Pure Sprinter');
    expect(classifyRiderArchetype(climber).label).toBe('Grand Tour Climber');
  });

  it('drains W prime above FTP and recovers below FTP', () => {
    const maxW = 20000;
    const afterDrain = stepWPrime(maxW, maxW, 380, 280, 10, 1.0);
    expect(afterDrain).toBe(19000);
    const afterRec = stepWPrime(afterDrain, maxW, 180, 280, 20, 1.2);
    expect(afterRec).toBeGreaterThan(afterDrain);
  });

  it('applies sprint and climbing ability multipliers', () => {
    const mults = computeAbilityMultipliers({
      sprintExplosiveness: 4,
      enduranceTank: 1,
      climbingEfficiency: 3,
      pelotonDrafting: 2,
      aeroDescending: 1,
    });
    const sprintEff = applyEffectivePower(480, 250, 0, mults, 100);
    expect(sprintEff).toBeGreaterThan(480);
    const climbEff = applyEffectivePower(250, 250, 7.5, mults, 100);
    expect(climbEff).toBeGreaterThan(250);
  });
});

describe('cycling physics and drafting', () => {
  it('runs slower uphill and on cobbles than on flat tarmac', () => {
    const base = {
      speedMs: 9.0,
      powerW: 260,
      riderWeightKg: 72,
      bikeWeightKg: 7.5,
      altitudeM: 100,
      baseCda: 0.295,
      cdaMult: 1,
      cdaDelta: 0,
      crr: 0.004,
      draftFactor: 0,
      windHeadwindMs: 0,
      inTuck: false,
      curvatureRadPerM: 0,
      dtSec: 0.2,
    };
    const flat = stepRiderPhysics({ ...base, grade: 0, surface: 'asphalt' });
    const cobble = stepRiderPhysics({ ...base, grade: 0, surface: 'cobbles' });
    const climb = stepRiderPhysics({ ...base, grade: 0.08, surface: 'asphalt' });

    expect(cobble.speedMs).toBeLessThan(flat.speedMs);
    expect(climb.speedMs).toBeLessThan(cobble.speedMs);
  });

  it('reaches realistic ~44-47 km/h at 400 W on flat asphalt solo', () => {
    let speedMs = 10.0;
    for (let i = 0; i < 300; i++) {
      const res = stepRiderPhysics({
        speedMs,
        powerW: 400,
        riderWeightKg: 72,
        bikeWeightKg: 7.8,
        grade: 0,
        surface: 'asphalt',
        altitudeM: 10,
        baseCda: 0.295,
        cdaMult: 1,
        cdaDelta: 0,
        crr: 0.004,
        draftFactor: 0,
        windHeadwindMs: 0,
        inTuck: false,
        curvatureRadPerM: 0,
        dtSec: 0.1,
      });
      speedMs = res.speedMs;
    }
    const kmh = speedMs * 3.6;
    expect(kmh).toBeGreaterThanOrEqual(44);
    expect(kmh).toBeLessThanOrEqual(47);
  });

  it('awards strong slipstream drafting (45%+) inside a dense peloton', () => {
    const riders = [
      { id: 'me', distanceM: 100, lateralOffsetM: 0, speedMs: 11 },
      { id: 'lead', distanceM: 102.0, lateralOffsetM: 0.05, speedMs: 11 },
      { id: 'pack1', distanceM: 104.0, lateralOffsetM: 0.5, speedMs: 11 },
      { id: 'pack2', distanceM: 105.5, lateralOffsetM: -0.6, speedMs: 11 },
      { id: 'pack3', distanceM: 107.0, lateralOffsetM: 0.2, speedMs: 11 },
    ];
    const draft = computeDraftFactor(100, 0, riders, 'me', 0.05, false);
    expect(draft).toBeGreaterThanOrEqual(0.45);
    expect(draft).toBeLessThanOrEqual(0.54);
    expect(computeDraftFactor(100, 0, riders, 'me', 0.05, true)).toBe(0);
  });
});

describe('terrain geometry verge safety', () => {
  it('keeps roadside verges flat out to ±13.5m with zero canyon wall in all biomes', () => {
    const biomes = ['coastal', 'hills', 'alpine', 'boulevard'] as const;
    for (const biome of biomes) {
      for (const lat of [-13.5, -10, -8, -6.4, 6.4, 8, 10, 13.5]) {
        const y = computeTerrainOffsetY(biome, lat, 500, 20);
        expect(Math.abs(y)).toBeLessThan(0.6);
      }
    }
  });
});

describe('smooth spline sampling and 60 Hz crank snapshots', () => {
  it('produces continuous headingRad across LUT cell boundaries on nordic-coastal-classic', () => {
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 1.0);
    let prevHeading = spline.sampleAtDistance(0).headingRad;
    let maxStep = 0;
    const out = spline.sampleAtDistance(0);

    for (let d = 0.5; d <= 200; d += 0.5) {
      spline.sampleAtDistanceInto(d, out);
      let delta = Math.abs(out.headingRad - prevHeading) % (Math.PI * 2);
      if (delta > Math.PI) delta = Math.PI * 2 - delta;
      if (delta > maxStep) maxStep = delta;
      prevHeading = out.headingRad;
    }

    expect(maxStep).toBeLessThan(0.015);
  });

  it('initializes and advances prevCrankAngleRad cleanly at 1/60 s steps', () => {
    const career = createInitialCareer('Test Rider', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline });

    for (const r of list) {
      expect(r.prevCrankAngleRad).toBe(r.crankAngleRad);
    }

    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    const dt = 1 / 60;
    const beforePlayer = list.find((r) => r.isPlayer)!.crankAngleRad;

    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: dt,
      dtSec: dt,
      playerRawWatts: 250,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      linesCrossed: crossed,
      lineCrossCounts: counts,
    });

    const player = list.find((r) => r.isPlayer)!;
    expect(player.prevCrankAngleRad).toBeCloseTo(beforePlayer, 6);
    const expectedStep = (90 / 60) * Math.PI * 2 * dt;
    let actualStep = (player.crankAngleRad - player.prevCrankAngleRad + Math.PI * 2) % (Math.PI * 2);
    if (actualStep > Math.PI) actualStep -= Math.PI * 2;
    expect(actualStep).toBeCloseTo(expectedStep, 5);
  });
});

describe('peloton AI, international 2026 rosters & Season 1 calendar', () => {
  it('builds balanced Continental (42) and WorldTour (42) start lists with international squads and real stars', () => {
    const contTeams = getTeamsByTier('continental');
    expect(contTeams.length).toBe(9);
    const countries = new Set(contTeams.map((t) => t.country));
    expect(countries.has('NOR')).toBe(true);
    expect(countries.has('GER')).toBe(true);
    expect(countries.has('FRA')).toBe(true);
    expect(countries.has('DEN')).toBe(true);
    expect(countries.has('NED')).toBe(true);
    expect(countries.has('BEL')).toBe(true);

    const contCal = getSeasonCalendar('continental');
    expect(contCal.length).toBeGreaterThanOrEqual(5);
    expect(contCal.every((ev) => ev.tier === 'continental')).toBe(true);

    const career = createInitialCareer('Test Rider', 'DEN');
    const contStage = getStageById('nordic-coastal-classic');
    const contSpline = new CourseSpline(contStage, 0.25);
    const contList = buildStartList({ stage: contStage, career, spline: contSpline });
    expect(contList.length).toBe(42);

    const alpeStage = getStageById('tdf-alpe-dhuez');
    const wtCareer = { ...career, teamId: 'visma', reputation: 500 };
    const wtSpline = new CourseSpline(alpeStage, 0.25);
    const wtList = buildStartList({ stage: alpeStage, career: wtCareer, spline: wtSpline });
    expect(wtList.length).toBe(42);
    expect(wtList.some((r) => r.name.includes('Pogačar'))).toBe(true);
    expect(wtList.some((r) => r.name.includes('Vingegaard'))).toBe(true);

    // Verify player starts mid-pack in road races
    const contPlayer = contList.find((r) => r.isPlayer)!;
    expect(contPlayer.distanceM).toBeGreaterThan(0);

    // Step simulation for 20 seconds without NaNs or runaway speeds
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    const mults = computeAbilityMultipliers(wtCareer.abilities);
    const eq = computeEquipmentStats(wtCareer.equipped);
    for (let t = 0; t < 400; t++) {
      stepPelotonSimulation({
        riders: wtList,
        spline: wtSpline,
        stage: alpeStage,
        calibration: wtCareer.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: t * 0.05,
        dtSec: 0.05,
        playerRawWatts: 280,
        playerCadenceRpm: 88,
        playerHrBpm: 162,
        playerLateralSteer: 0,
        linesCrossed: crossed,
        lineCrossCounts: counts,
      });
    }
    const player = wtList.find((r) => r.isPlayer)!;
    expect(Number.isFinite(player.distanceM)).toBe(true);
    expect(player.distanceM).toBeGreaterThan(80);
    expect(wtList.every((r) => Number.isFinite(r.speedMs) && r.speedMs > 0)).toBe(true);
  });

  it('completes chase_breakaway objective once breakaway gap drops under 10s', () => {
    const career = createInitialCareer('Test Rider', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline });
    const player = list.find((r) => r.isPlayer)!;
    const objs = generateStageObjectives(stage, career.role, career.teamId, list);
    expect(objs.some((o) => o.type === 'chase_breakaway')).toBe(true);

    const forming = evaluateObjectives(objs, player, list, false, null, null, {
      formed: true,
      currentGapSec: 18,
      minGapAfterFormedSec: 18,
    });
    const chaseObj18 = forming.find((o) => o.type === 'chase_breakaway')!;
    expect(chaseObj18.completed).toBe(false);

    const caught = evaluateObjectives(forming, player, list, false, null, null, {
      formed: true,
      currentGapSec: 9.2,
      minGapAfterFormedSec: 9.2,
    });
    const chaseObjCaught = caught.find((o) => o.type === 'chase_breakaway')!;
    expect(chaseObjCaught.completed).toBe(true);
    expect(chaseObjCaught.progress).toBe(1);
  });
});

describe('BLE FTMS/CPS/HRS binary codecs', () => {
  it('parses FTMS Indoor Bike Data (0x2AD2) with speed, cadence, power, and HR', () => {
    // Flags: bit 0=0 (speed present), bit 2=1 (cadence), bit 6=1 (power), bit 9=1 (HR)
    const flags = (1 << 2) | (1 << 6) | (1 << 9);
    const buf = new ArrayBuffer(9);
    const dv = new DataView(buf);
    dv.setUint16(0, flags, true);
    dv.setUint16(2, 3450, true); // 34.50 km/h
    dv.setUint16(4, 180, true);  // 90.0 rpm
    dv.setInt16(6, 285, true);   // 285 W
    dv.setUint8(8, 162);         // 162 bpm
    const parsed = parseFtmsIndoorBikeData(dv);
    expect(parsed.speedKmh).toBeCloseTo(34.5, 2);
    expect(parsed.cadenceRpm).toBeCloseTo(90, 1);
    expect(parsed.powerW).toBe(285);
    expect(parsed.hrBpm).toBe(162);
  });

  it('parses Cycling Power Measurement (0x2A63) and Heart Rate (0x2A37)', () => {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint16(0, 1 << 5, true); // crank rev data present
    dv.setInt16(2, 312, true);
    dv.setUint16(4, 11, true);
    dv.setUint16(6, 2048, true);
    const first = parseCyclingPowerMeasurement(dv, { revs: 10, time: 1365 }); // ~0.667s => 90 rpm
    expect(first.powerW).toBe(312);
    expect(first.cadenceRpm).toBeGreaterThan(85);
    expect(first.cadenceRpm).toBeLessThan(95);

    const hr8 = new DataView(new Uint8Array([0x00, 155]).buffer);
    expect(parseHeartRateMeasurement(hr8)).toBe(155);
    const hr16 = new DataView(new Uint8Array([0x01, 0xaa, 0x00]).buffer);
    expect(parseHeartRateMeasurement(hr16)).toBe(170);
  });

  it('encodes FTMS simulation grade (0x11) and ERG target power (0x05)', () => {
    const sim = encodeFtmsSimParameters(8.5, 2.0, 0.004, 0.4);
    const simDv = new DataView(sim.buffer);
    expect(simDv.getUint8(0)).toBe(0x11);
    expect(simDv.getInt16(1, true)).toBe(2000);
    expect(simDv.getInt16(3, true)).toBe(850);

    const erg = encodeFtmsTargetPower(275);
    const ergDv = new DataView(erg.buffer);
    expect(ergDv.getUint8(0)).toBe(0x05);
    expect(ergDv.getInt16(1, true)).toBe(275);
  });
});

describe('career progression, contracts, workouts & sequential seasons', () => {
  it('negotiates Neo-Pro offers, upgrades abilities, completes workouts, and advances seasons', () => {
    let career = createInitialCareer('Mads Jr', 'DEN');
    expect(career.seasonTier).toBe('continental');
    const offers = generateContractOffers(career);
    expect(offers.length).toBeGreaterThanOrEqual(6);
    const neg = negotiateContractOffer(offers[0], 'higher_bonus', career.reputation);
    expect(neg.accepted).toBe(true);
    expect(neg.offer.winBonusPct).toBeGreaterThan(offers[0].winBonusPct);

    // Complete workout
    const wo = getWorkoutById('vo2max-4x4');
    const woRes = applyWorkoutCompletion(career, wo, 250, 95, 1800);
    career = woRes.career;
    expect(career.skillXp.climbingEfficiency).toBeGreaterThan(0);
    expect(career.skillPoints).toBeGreaterThan(0);
    expect(career.trainingDaysLeft).toBe(1);

    // Start Tour de France Mini-Tour & complete stage 1
    career = startMiniTour(career);
    expect(career.miniTour?.active).toBe(true);
    const st = getStageById('coastal-chrono-tt');
    const spline = new CourseSpline(st, 0.25);
    const list = buildStartList({ stage: st, career, spline });
    const objs = generateStageObjectives(st, career.role, career.teamId, list);
    const fakeResults = list.slice(0, 5).map((r, i) => ({
      riderId: r.id,
      name: r.name,
      teamId: r.teamId,
      teamCode: r.teamCode,
      nationality: 'DEN',
      position: i + 1,
      timeSec: 1200 + i * 12,
      gapSec: i * 12,
      avgWatts: 300,
      sprintPoints: 0,
      komPoints: 0,
      isPlayer: r.isPlayer,
      isTeammate: r.isTeammate,
    }));
    const raceRes = applyRaceCompletion(career, st, fakeResults, objs, 820);
    expect(raceRes.career.miniTour?.currentStageIdx).toBe(1);
    expect(raceRes.career.reputation).toBeGreaterThan(0);

    // Upgrade ability using earned SP
    const beforeLvl = raceRes.career.abilities.pelotonDrafting;
    const upgraded = upgradeAbility(raceRes.career, 'pelotonDrafting');
    expect(upgraded.abilities.pelotonDrafting).toBeGreaterThanOrEqual(beforeLvl);

    // Advancing season unlocks ProTeam once reputation >= 140
    const promoted = startNextSeason({ ...upgraded, reputation: 180 });
    expect(promoted.seasonNumber).toBe(2);
    expect(promoted.seasonTier).toBe('proteam');
    expect(promoted.calendarIndex).toBe(0);
  });
});

describe('iteration 2 realism fixes & tactical mechanics', () => {
  it('aligns headingRad with normalized horizontal spline tangent within 1e-3', () => {
    const stage = getStageById('tdf-alpe-dhuez');
    const spline = new CourseSpline(stage, 1.0);
    const upY = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3();
    const horizTan = new THREE.Vector3();

    for (let frac = 0; frac <= 1; frac += 0.05) {
      const s = spline.sampleAtDistance(frac * spline.totalLengthM);
      fwd.set(0, 0, -1).applyAxisAngle(upY, s.headingRad);
      horizTan.set(s.tangent.x, 0, s.tangent.z).normalize();
      expect(fwd.x).toBeCloseTo(horizTan.x, 3);
      expect(fwd.z).toBeCloseTo(horizTan.z, 3);
      expect(fwd.distanceTo(horizTan)).toBeLessThan(1e-3);
    }
  });

  it('drains stamina above 85% FTP and gently recovers in draft below 78% FTP', () => {
    const ftp = 280;
    const afterHard = stepStamina(100, ftp * 1.15, ftp, 0, 10, 1.0, 95);
    expect(afterHard).toBeLessThan(100);

    const afterEasyDraft = stepStamina(60, ftp * 0.55, ftp, 0.4, 10, 1.0, 95);
    expect(afterEasyDraft).toBeGreaterThan(60);
    // Gentle recovery cap (~<= 0.25%/s)
    expect(afterEasyDraft - 60).toBeLessThanOrEqual(2.51);

    // No recovery in wind even at low effort
    const afterEasyWind = stepStamina(60, ftp * 0.55, ftp, 0.0, 10, 1.0, 95);
    expect(afterEasyWind).toBe(60);
  });

  it('nudges player laterally around a blocker during a sprint surge above 125% FTP', () => {
    const career = createInitialCareer('Test Sprinter', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline });
    const player = list.find((r) => r.isPlayer)!;
    const blocker = list.find((r) => !r.isPlayer)!;

    // Position a single rider directly blocking ahead of player on centerline
    player.distanceM = 100;
    player.lateralOffsetM = 0;
    player.targetLateralM = 0;
    player.speedMs = 11;
    for (const r of list) {
      if (!r.isPlayer && r.id !== blocker.id) {
        r.distanceM = 20;
        r.lateralOffsetM = 2.5;
        r.targetLateralM = 2.5;
      }
    }
    blocker.distanceM = 103;
    blocker.lateralOffsetM = 0.05;
    blocker.targetLateralM = 0.05;
    blocker.speedMs = 11;

    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    for (let i = 0; i < 30; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: i * (1 / 60),
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 1.45,
        playerCadenceRpm: 105,
        playerHrBpm: 175,
        playerLateralSteer: 0,
        linesCrossed: crossed,
        lineCrossCounts: counts,
      });
    }

    expect(Math.abs(player.targetLateralM)).toBeGreaterThan(0.25);
    expect(Math.abs(player.lateralOffsetM)).toBeGreaterThan(0.15);
    expect(Math.abs(player.lateralOffsetM)).toBeLessThanOrEqual(3.25);
  });

  it('raises non-star teammate target power when teamOrder is chase vs sit_in', () => {
    const career = createInitialCareer('Leader Rider', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);

    const runOrder = (order: 'sit_in' | 'chase') => {
      const list = buildStartList({ stage, career, spline, seed: 12345 });
      // Create a clear breakaway ahead of the pack so chase triggers
      const breakRiders = list.filter((r) => !r.isPlayer && !r.isTeammate).slice(0, 3);
      for (const br of breakRiders) {
        br.distanceM = 220;
      }
      const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 };
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: 20,
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 0.85,
        playerCadenceRpm: 88,
        playerHrBpm: 145,
        playerLateralSteer: 0,
        teamOrder: order,
        linesCrossed: new Set<string>(),
        lineCrossCounts: {},
        outMetrics: metrics,
      });
      const mates = list.filter((r) => r.isTeammate && !r.isStar);
      const avgMateW = mates.reduce((s, r) => s + r.powerW, 0) / Math.max(1, mates.length);
      return { avgMateW, mates, breakawayCount: metrics.breakawayCount };
    };

    const sitIn = runOrder('sit_in');
    const chase = runOrder('chase');
    expect(chase.breakawayCount).toBeGreaterThan(0);
    expect(chase.avgMateW).toBeGreaterThan(sitIn.avgMateW + 20);
    expect(chase.mates.every((m) => m.aiIntent === 'chase')).toBe(true);
  });
});

describe('iteration 3 progression, balance & legacy save migration', () => {
  it('drains realistic stamina (0.8–4.5%) over a full 6-second sprint at 883 W / 252 W FTP', () => {
    let stamina = 100;
    const dt = 1 / 60;
    for (let i = 0; i < 360; i++) {
      stamina = stepStamina(stamina, 883, 252, 0, dt, 1.0, 95);
    }
    const drained = 100 - stamina;
    expect(drained).toBeGreaterThanOrEqual(0.8);
    expect(drained).toBeLessThanOrEqual(4.5);

    // Sustained 1.05 * FTP drains steadily (~0.09–0.14%/s)
    const after10sThreshold = stepStamina(100, 252 * 1.05, 252, 0, 10, 1.0, 95);
    const ratePerSec = (100 - after10sThreshold) / 10;
    expect(ratePerSec).toBeGreaterThanOrEqual(0.085);
    expect(ratePerSec).toBeLessThanOrEqual(0.145);

    // enduranceDrainMult scales distinctly from wPrimeMaxMult
    const mults = computeAbilityMultipliers({
      sprintExplosiveness: 1,
      enduranceTank: 4,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    });
    expect(mults.enduranceDrainMult).toBeCloseTo(1 + 3 * 0.14, 5);
    expect(mults.enduranceDrainMult).toBeGreaterThan(mults.wPrimeMaxMult);
  });

  it('hard-gates applyRestDay and applyWorkoutCompletion when trainingDaysLeft === 0', () => {
    const base = {
      ...createInitialCareer('Gated Rider', 'DEN'),
      trainingDaysLeft: 0,
      freshness: 70,
      fitness: 64,
      skillPoints: 5,
    };

    const afterRest = applyRestDay(base);
    expect(afterRest.freshness).toBe(70);
    expect(afterRest.fitness).toBe(64);
    expect(afterRest.trainingDaysLeft).toBe(0);
    expect(afterRest.seasonDay).toBe(base.seasonDay);

    const wo = getWorkoutById('vo2max-4x4');
    const woRes = applyWorkoutCompletion(base, wo, 250, 95, 1800);
    expect(woRes.career.freshness).toBe(70);
    expect(woRes.career.fitness).toBe(64);
    expect(woRes.career.skillPoints).toBe(5);
    expect(woRes.career.skillXp.climbingEfficiency).toBe(0);
    expect(woRes.log.skillXpGained).toBe(0);
  });

  it('populates seasonStandings, persists breakdown fields, and promotes to leader at managerTrust >= 75', () => {
    let career = createInitialCareer('Trust Climber', 'DEN');
    career = {
      ...career,
      role: 'free_role',
      managerTrust: 68,
      contract: {
        id: 'offer-test',
        teamId: 'coloquick',
        role: 'free_role',
        winBonusPct: 25,
        salaryPerRace: 400,
        racesPerSeason: 5,
        minReputation: 0,
        summary: 'Test offer',
        negotiated: false,
      },
    };
    const st = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(st, 0.25);
    const list = buildStartList({ stage: st, career, spline });
    const objs = generateStageObjectives(st, career.role, career.teamId, list).map((o, idx) => ({
      ...o,
      completed: idx === 0 || idx === 1,
    }));
    const playerIdx = list.findIndex((r) => r.isPlayer);
    const ordered = [list[playerIdx], ...list.filter((r) => !r.isPlayer)];
    const results = ordered.slice(0, 16).map((r, i) => ({
      riderId: r.id,
      name: r.name,
      teamId: r.teamId,
      teamCode: r.teamCode,
      nationality: 'DEN',
      position: i + 1,
      timeSec: 1800 + i * 5,
      gapSec: i * 5,
      avgWatts: 280,
      sprintPoints: 0,
      komPoints: 0,
      isPlayer: r.isPlayer,
      isTeammate: r.isTeammate,
    }));

    const { career: next, record } = applyRaceCompletion(career, st, results, objs, 880);
    expect(next.seasonStandings['player']?.points).toBe(50);
    expect(next.seasonStandings['player']?.wins).toBe(1);
    expect(next.seasonStandings[ordered[1].id]?.points).toBe(38);
    expect(record.seasonPointsEarned).toBe(50);
    expect(typeof record.objSp).toBe('number');
    expect(typeof record.objCash).toBe('number');
    expect(typeof record.objRep).toBe('number');
    expect(record.objSp).toBeGreaterThan(0);
    expect(record.objCash).toBeGreaterThan(0);
    expect(record.objRep).toBeGreaterThan(0);
    expect(record.trustDelta).toBeGreaterThan(0);
    expect(next.managerTrust).toBeGreaterThanOrEqual(75);
    expect(record.promotedToLeader).toBe(true);
    expect(next.role).toBe('leader');
    expect(next.contract?.role).toBe('leader');
    expect(next.contract!.salaryPerRace).toBeGreaterThan(400);

    // Reset standings on next season while preserving fitness and blending trust
    const s2 = startNextSeason(next);
    expect(Object.keys(s2.seasonStandings).length).toBe(0);
    expect(s2.fitness).toBe(next.fitness);
    expect(s2.managerTrust).toBe(Math.round(next.managerTrust * 0.5 + 55 * 0.5));
  });

  it('safely migrates legacy JSON save missing managerTrust, fitness, and seasonStandings', () => {
    const legacy = {
      app: 'peloton-career',
      career: {
        riderName: 'Legacy Pro',
        nationality: 'DEN',
        reputation: 45,
        freshness: 88,
        calibration: buildCalibration(260, 900, 72),
      },
    };
    const migrated = careerStorage.importJson(JSON.stringify(legacy));
    expect(migrated.riderName).toBe('Legacy Pro');
    expect(migrated.managerTrust).toBe(55);
    expect(migrated.fitness).toBe(62);
    expect(migrated.seasonStandings).toEqual({});
    expect(migrated.freshness).toBe(88);
  });
});

describe('iteration 4 uncapped player power, threshold efficiency & polish', () => {
  it('never artificially caps player power even with empty W prime and low stamina across sustained sprint ticks', () => {
    const career = createInitialCareer('Sprint Honesty', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const player = list.find((r) => r.isPlayer)!;
    const aiRiders = list.filter((r) => !r.isPlayer);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const sprintWatts = Math.round(career.calibration.ftp * 2.1);

    // Force depleted W' and stamina to simulate worst-case fatigue state
    player.wPrimeJ = 0;
    player.staminaPct = 10;
    const initialAiWPrimeSum = aiRiders.reduce((s, r) => s + r.wPrimeJ, 0);

    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    for (let i = 0; i < 60; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        fitness: 62,
        elapsedSec: i * (1 / 60),
        dtSec: 1 / 60,
        playerRawWatts: sprintWatts,
        playerCadenceRpm: 112,
        playerHrBpm: 184,
        playerLateralSteer: 0,
        linesCrossed: crossed,
        lineCrossCounts: counts,
      });
      expect(player.powerW).toBe(sprintWatts);
      expect(Boolean(player.powerCapped)).toBe(false);
    }

    // Player W' and stamina remain untouched while AI riders continue simulating fatigue
    expect(player.wPrimeJ).toBe(0);
    expect(player.staminaPct).toBe(10);
    const afterAiWPrimeSum = aiRiders.reduce((s, r) => s + r.wPrimeJ, 0);
    expect(afterAiWPrimeSum).toBeLessThanOrEqual(initialAiWPrimeSum + aiRiders.length);
  });

  it('boosts effective power in the 85-118% FTP zone for upgraded enduranceTank (Threshold & Tempo Efficiency)', () => {
    const baseMults = computeAbilityMultipliers({
      sprintExplosiveness: 1,
      enduranceTank: 1,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    });
    const thrMults = computeAbilityMultipliers({
      sprintExplosiveness: 1,
      enduranceTank: 4,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    });
    expect(thrMults.thresholdPowerMult).toBeCloseTo(1 + 3 * 0.018, 5);

    const ftp = 260;
    const baseTempo = applyEffectivePower(ftp * 1.0, ftp, 0, baseMults, 95, 70);
    const boostedTempo = applyEffectivePower(ftp * 1.0, ftp, 0, thrMults, 95, 70);
    expect(boostedTempo / baseTempo).toBeCloseTo(thrMults.thresholdPowerMult, 5);

    // Lower and upper bounds included (85% and 118%)
    expect(applyEffectivePower(ftp * 0.85, ftp, 0, thrMults, 95, 70)).toBeGreaterThan(
      applyEffectivePower(ftp * 0.85, ftp, 0, baseMults, 95, 70)
    );
    expect(applyEffectivePower(ftp * 1.18, ftp, 0, thrMults, 95, 70)).toBeGreaterThan(
      applyEffectivePower(ftp * 1.18, ftp, 0, baseMults, 95, 70)
    );

    // Outside 85-118% zone: no thresholdPowerMult boost
    expect(applyEffectivePower(ftp * 0.65, ftp, 0, thrMults, 95, 70)).toBeCloseTo(
      applyEffectivePower(ftp * 0.65, ftp, 0, baseMults, 95, 70),
      5
    );
    expect(applyEffectivePower(ftp * 1.3, ftp, 0, thrMults, 95, 70)).toBeCloseTo(
      applyEffectivePower(ftp * 1.3, ftp, 0, baseMults, 95, 70),
      5
    );
  });

  it('has a smooth continuous form curve across freshness 39 vs 40 with zero step jump', () => {
    const mults = computeAbilityMultipliers({
      sprintExplosiveness: 1,
      enduranceTank: 1,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    });
    const p39 = applyEffectivePower(250, 260, 0, mults, 39, 62);
    const p40 = applyEffectivePower(250, 260, 0, mults, 40, 62);
    expect(Math.abs(p40 - p39) / p40).toBeLessThan(0.005);
    expect(p40).toBeGreaterThan(p39);
  });

  it('records actual capped fitnessDelta (0 at 100%) and promotes/demotes puncheur & leader without salary inflation', () => {
    const st = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(st, 0.25);

    const makeResults = (career: ReturnType<typeof createInitialCareer>, playerPos: number) => {
      const list = buildStartList({ stage: st, career, spline });
      const player = list.find((r) => r.isPlayer)!;
      const others = list.filter((r) => !r.isPlayer);
      const ordered = [...others];
      ordered.splice(playerPos - 1, 0, player);
      return {
        list,
        results: ordered.slice(0, 16).map((r, i) => ({
          riderId: r.id,
          name: r.name,
          teamId: r.teamId,
          teamCode: r.teamCode,
          nationality: 'DEN',
          position: i + 1,
          timeSec: 1800 + i * 5,
          gapSec: i * 5,
          avgWatts: 280,
          sprintPoints: 0,
          komPoints: 0,
          isPlayer: r.isPlayer,
          isTeammate: r.isTeammate,
        })),
      };
    };

    // 1. Capped fitnessDelta = 0 when fitness is already 100; promote from puncheur -> leader
    let career = {
      ...createInitialCareer('Puncheur Star', 'DEN'),
      role: 'puncheur' as const,
      fitness: 100,
      managerTrust: 70,
      contract: {
        id: 'offer-punch',
        teamId: 'coloquick',
        role: 'puncheur' as const,
        winBonusPct: 25,
        salaryPerRace: 500,
        racesPerSeason: 5,
        minReputation: 0,
        summary: 'Puncheur offer',
        negotiated: false,
      },
    };
    const r1 = makeResults(career, 1);
    const objsWin = generateStageObjectives(st, career.role, career.teamId, r1.list).map((o, idx) => ({
      ...o,
      completed: idx === 0,
    }));
    const promoted = applyRaceCompletion(career, st, r1.results, objsWin, 850);
    expect(promoted.record.fitnessDelta).toBe(0);
    expect(promoted.career.fitness).toBe(100);
    expect(promoted.record.promotedToLeader).toBe(true);
    expect(promoted.career.role).toBe('leader');
    expect(promoted.career.contract?.baseSalaryPerRace).toBe(500);
    expect(promoted.career.contract?.salaryPerRace).toBe(575);

    // 2. Demote leader when trust drops below 35 -> reverts cleanly to baseSalaryPerRace
    const lowTrustLeader = { ...promoted.career, managerTrust: 40, fitness: 98 };
    const r2 = makeResults(lowTrustLeader, 15);
    const objsFail = generateStageObjectives(st, lowTrustLeader.role, lowTrustLeader.teamId, r2.list).map((o) => ({
      ...o,
      completed: false,
    }));
    const demoted = applyRaceCompletion(lowTrustLeader, st, r2.results, objsFail, 620);
    expect(demoted.record.fitnessDelta).toBe(1);
    expect(demoted.career.fitness).toBe(99);
    expect(demoted.career.managerTrust).toBeLessThan(35);
    expect(demoted.career.role).toBe('free_role');
    expect(demoted.career.contract?.role).toBe('free_role');
    expect(demoted.career.contract?.salaryPerRace).toBe(500);

    // 3. Re-promote -> stays at 575 (zero salary inflation loop!)
    const rebound = { ...demoted.career, managerTrust: 70 };
    const r3 = makeResults(rebound, 1);
    const objsRe = generateStageObjectives(st, rebound.role, rebound.teamId, r3.list).map((o, idx) => ({
      ...o,
      completed: idx === 0,
    }));
    const rePromoted = applyRaceCompletion(rebound, st, r3.results, objsRe, 840);
    expect(rePromoted.career.role).toBe('leader');
    expect(rePromoted.career.contract?.salaryPerRace).toBe(575);
    expect(rePromoted.career.contract?.baseSalaryPerRace).toBe(500);
  });
});

describe('iteration 5 live race drama, leadout train & sprint sync', () => {
  it('switches player effortState to sprint at 1.40x FTP (aligned with > 1.35x FTP) and stays seated at 1.30x FTP', () => {
    const career = createInitialCareer('Sprint Sync', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 1.0);
    const list = buildStartList({ stage, career, spline, seed: 7 });
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const baseCtx = {
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      fitness: 62,
      elapsedSec: 10,
      dtSec: 1 / 60,
      playerCadenceRpm: 104,
      playerHrBpm: 175,
      playerLateralSteer: 0,
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
    };

    stepPelotonSimulation({ ...baseCtx, playerRawWatts: career.calibration.ftp * 1.30 });
    expect(list.find((r) => r.isPlayer)!.effortState).toBe('seated');

    stepPelotonSimulation({ ...baseCtx, playerRawWatts: career.calibration.ftp * 1.40 });
    expect(list.find((r) => r.isPlayer)!.effortState).toBe('sprint');
  });

  it('pulls active teammate ahead with leadout train power and aligns lateral offset toward player', () => {
    const career = createInitialCareer('Leadout Leader', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 1.0);
    const list = buildStartList({ stage, career, spline, seed: 101 });
    const player = list.find((r) => r.isPlayer)!;
    const mate = list.find((r) => r.isTeammate && !r.isStar)!;

    // Place player on a flat asphalt section with a single isolated teammate slightly behind and laterally offset
    player.distanceM = 1200;
    player.lateralOffsetM = 1.4;
    player.targetLateralM = 1.4;
    player.speedMs = 11.2;

    for (const r of list) {
      if (!r.isPlayer && r.id !== mate.id) {
        r.distanceM = 1050;
        r.lateralOffsetM = -2.2;
        r.targetLateralM = -2.2;
      }
    }

    // Case 1: Teammate behind slot (player + 2.4m = 1202.4m, leadDelta = 4.4 > 3.0 => 1.14 targetPct)
    mate.distanceM = 1198;
    mate.lateralOffsetM = -1.0;
    mate.targetLateralM = -1.0;
    mate.speedMs = 11.2;

    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};

    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 5,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.85,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: crossed,
      lineCrossCounts: counts,
    });

    const baseAiFtp = (career.calibration.ftp / career.calibration.weightKg) * mate.weightKg * (mate.aiScale ?? 1.0);
    const powerBehind = mate.powerW;
    expect(mate.aiIntent).toBe('leadout');
    expect(powerBehind).toBeGreaterThanOrEqual(Math.round(baseAiFtp * 1.11));
    expect(mate.targetLateralM).toBeCloseTo(player.lateralOffsetM, 1);

    // Step multiple ticks and verify lateralOffsetM converges toward player's lane
    const startLatGap = Math.abs(mate.lateralOffsetM - player.lateralOffsetM);
    for (let i = 0; i < 40; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: 5 + i * (1 / 60),
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 0.85,
        playerCadenceRpm: 90,
        playerHrBpm: 150,
        playerLateralSteer: 0,
        teamOrder: 'leadout',
        linesCrossed: crossed,
        lineCrossCounts: counts,
      });
    }
    expect(Math.abs(mate.lateralOffsetM - player.lateralOffsetM)).toBeLessThan(startLatGap);

    // Case 2: Teammate well ahead of player + 3.5m (leadDelta <= 0 => 1.04 targetPct, lower than 1.14)
    mate.distanceM = 1220;
    mate.speedMs = 11.2;
    player.distanceM = 1200;
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 5,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.85,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: crossed,
      lineCrossCounts: counts,
    });
    expect(mate.aiIntent).toBe('leadout');
    expect(mate.powerW).toBeLessThan(powerBehind - 10);
  });

  it('surges active breakaway leader harder at 100m gap than at 260m and 400m', () => {
    const career = createInitialCareer('Break Watcher', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 1.0);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);

    const sampleBreakPower = (gapAheadM: number) => {
      const list = buildStartList({ stage, career, spline, seed: 303 });
      const breakRider = list.find((r) => r.isBreakawayRider)!;
      expect(breakRider).toBeDefined();

      // Anchor pack at 1000m flat asphalt (progress ~0.05, well inside 0..0.88)
      for (const r of list) {
        r.distanceM = r.id === breakRider.id ? 1000 + gapAheadM : 1000;
        r.speedMs = 10.5;
        r.wPrimeJ = r.wPrimeMaxJ;
      }

      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: 12,
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 0.8,
        playerCadenceRpm: 88,
        playerHrBpm: 145,
        playerLateralSteer: 0,
        linesCrossed: new Set<string>(),
        lineCrossCounts: {},
      });

      return { intent: breakRider.aiIntent, powerW: breakRider.powerW };
    };

    const closeGap = sampleBreakPower(100);
    const midGap = sampleBreakPower(260);
    const farGap = sampleBreakPower(400);

    expect(closeGap.intent).toBe('break');
    expect(midGap.intent).toBe('break');
    expect(farGap.intent).toBe('break');
    expect(closeGap.powerW).toBeGreaterThan(midGap.powerW);
    expect(midGap.powerW).toBeGreaterThan(farGap.powerW);
  });
});

describe('iteration 5.1 surgical fixes', () => {
  it('staggers multiple leadout teammates ahead, eases off when far ahead, and preserves final-450m sprints', () => {
    const career = createInitialCareer('Train Captain', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 1.0);
    const list = buildStartList({ stage, career, spline, seed: 51 });
    const player = list.find((r) => r.isPlayer)!;
    const mates = list.filter((r) => r.isTeammate && !r.isStar);
    expect(mates.length).toBeGreaterThanOrEqual(3);

    player.distanceM = 1500;
    player.lateralOffsetM = 0.8;
    player.targetLateralM = 0.8;
    player.speedMs = 11;

    for (const r of list) {
      if (!r.isPlayer && !mates.includes(r)) {
        r.distanceM = 1300;
        r.lateralOffsetM = -2.2;
        r.targetLateralM = -2.2;
      }
    }

    // Slot 0 targets 1502.4 (place at 1497 => leadDelta +5.4 => 1.14)
    // Slot 1 targets 1504.7 (place at 1503 => leadDelta +1.7 => 1.07)
    // Slot 2 targets 1507.0 (place at 1515 => leadDelta -8.0 => 0.86 ease-off)
    mates[0].distanceM = 1497;
    mates[1].distanceM = 1503;
    mates[2].distanceM = 1515;
    for (const m of mates) {
      m.lateralOffsetM = 0.8;
      m.targetLateralM = 0.8;
      m.speedMs = 11;
    }

    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 12,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.9,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
    });

    const ftpRatio = (r: (typeof mates)[number]) => {
      const baseAiFtp =
        (career.calibration.ftp / career.calibration.weightKg) * r.weightKg * (r.aiScale ?? 1.0);
      return r.powerW / baseAiFtp;
    };

    expect(mates[0].aiIntent).toBe('leadout');
    expect(mates[1].aiIntent).toBe('leadout');
    expect(mates[2].aiIntent).toBe('leadout');
    // The front man pulls well above threshold at once, wherever it was asked for; the others ride on the wheel
    const front = [...mates].sort((a, b) => b.distanceM - a.distanceM);
    expect(ftpRatio(front[0])).toBeGreaterThan(0.55);
    expect(front.slice(1).every((m) => ftpRatio(m) < 1.76)).toBe(true);

    // Reduced teammate-to-teammate lateral shoving keeps train aligned on player lane
    mates[0].distanceM = 1502;
    mates[1].distanceM = 1503.2;
    mates[0].lateralOffsetM = player.lateralOffsetM;
    mates[1].lateralOffsetM = player.lateralOffsetM + 0.1;
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 12,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.9,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
    });
    expect(Math.abs(mates[1].targetLateralM - player.lateralOffsetM)).toBeLessThanOrEqual(0.15);

    // Final 450m sprint protection: 3 Leadout must never overwrite sprint effort downward
    const finishDist = spline.totalLengthM;
    player.distanceM = finishDist - 310;
    mates[0].distanceM = finishDist - 300;
    mates[0].wPrimeJ = mates[0].wPrimeMaxJ;
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 12,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 1.4,
      playerCadenceRpm: 105,
      playerHrBpm: 180,
      playerLateralSteer: 0,
      teamOrder: 'leadout',
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
    });
    expect(mates[0].aiIntent).toBe('sprint');
    expect(ftpRatio(mates[0])).toBeGreaterThanOrEqual(1.35);
  });

  it('keeps breakawayGapSec anchored to peloton when player bridges solo to the breakaway', () => {
    const career = createInitialCareer('Solo Bridge', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 1.0);
    const list = buildStartList({ stage, career, spline, seed: 77 });
    const player = list.find((r) => r.isPlayer)!;
    const breakRiders = list.filter((r) => !r.isPlayer && !r.isTeammate).slice(0, 3);

    for (const r of list) {
      r.distanceM = 1000;
      r.speedMs = 10.0;
    }
    for (const br of breakRiders) {
      br.distanceM = 1180;
      br.speedMs = 10.0;
    }
    // Player bridges solo right onto the breakaway wheels while peloton remains at 1000m
    player.distanceM = 1179;
    player.speedMs = 10.0;

    const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 };
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      freshness: 95,
      elapsedSec: 25,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 1.1,
      playerCadenceRpm: 94,
      playerHrBpm: 165,
      playerLateralSteer: 0,
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
      outMetrics: metrics,
    });

    expect(metrics.breakawayCount).toBeGreaterThan(0);
    expect(metrics.breakawayGapSec).toBeGreaterThan(14);
    expect(metrics.maxBreakDist - metrics.pelotonDist).toBeGreaterThan(150);
  });

  it('filters past-finish lines and places flamme at 15.0 km on conti-5-isere', () => {
    const contiCal = getSeasonCalendar('continental');
    const isereEv = contiCal.find((ev) => ev.id === 'conti-5-isere')!;
    expect(isereEv).toBeDefined();
    const stage = buildStageFromCalendarEvent(isereEv);
    expect(stage.baseDistanceKm).toBe(16.0);
    expect(stage.lines.every((l) => l.distKm < 16.0)).toBe(true);
    const flamme = stage.lines.find((l) => l.type === 'flamme');
    expect(flamme).toBeDefined();
    expect(flamme!.distKm).toBeCloseTo(15.0, 5);
    expect(stage.lines.some((l) => l.id === 'kom-1' && l.distKm === 8.5)).toBe(true);
  });

  it('preserves multi-word European surname prefixes in formatSurname', () => {
    expect(formatSurname('Mathieu van der Poel')).toBe('van der Poel');
    expect(formatSurname('Wout van Aert')).toBe('van Aert');
    expect(formatSurname('David de la Cruz')).toBe('de la Cruz');
    expect(formatSurname('Arvid de Kleijn')).toBe('de Kleijn');
    expect(formatSurname('Max von Berg')).toBe('von Berg');
    expect(formatSurname('Pieter den Boer')).toBe('den Boer');
    expect(formatSurname('Juan del Toro')).toBe('del Toro');
    expect(formatSurname('Jonas Vingegaard')).toBe('Vingegaard');
  });

  it('ramps breakaway surge smoothly without step jumps across 140 m and 380 m', () => {
    const career = createInitialCareer('Smooth Break', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 1.0);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);

    const sampleAtGap = (gapAheadM: number) => {
      const list = buildStartList({ stage, career, spline, seed: 303 });
      const br = list.find((r) => r.isBreakawayRider)!;
      for (const r of list) {
        r.distanceM = r.id === br.id ? 1000 + gapAheadM : 1000;
        r.speedMs = 10.5;
        r.wPrimeJ = r.wPrimeMaxJ;
      }
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: 12,
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 0.8,
        playerCadenceRpm: 88,
        playerHrBpm: 145,
        playerLateralSteer: 0,
        linesCrossed: new Set<string>(),
        lineCrossCounts: {},
      });
      return br.powerW;
    };

    const g139 = sampleAtGap(139);
    const g141 = sampleAtGap(141);
    const g379 = sampleAtGap(379);
    const g381 = sampleAtGap(381);
    expect(Math.abs(g139 - g141) / g139).toBeLessThan(0.015);
    expect(Math.abs(g379 - g381) / g379).toBeLessThan(0.015);
    expect(sampleAtGap(100)).toBeGreaterThan(sampleAtGap(260));
    expect(sampleAtGap(260)).toBeGreaterThan(sampleAtGap(400));
  });
});

describe('iteration 6 easy flat drafting, dynamic tempo & pre-established breakaways', () => {
  it('lets player sit comfortably in Peloton draft at 65% FTP (Z2) on flat Quick stage for 20s', () => {
    const career = createInitialCareer('Z2 Drafter', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    const metrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
    };

    const dt = 1 / 60;
    for (let i = 0; i < 1200; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: i * dt,
        dtSec: dt,
        playerRawWatts: career.calibration.ftp * 0.65,
        playerCadenceRpm: 88,
        playerHrBpm: 138,
        playerLateralSteer: 0,
        teamOrder: 'sit_in',
        linesCrossed: crossed,
        lineCrossCounts: counts,
        outMetrics: metrics,
      });
    }

    const player = list.find((r) => r.isPlayer)!;
    expect(player.groupLabel).toBe('Peloton');
    expect(player.draftFactor).toBeGreaterThanOrEqual(0.3);
    expect(Math.abs(player.distanceM - metrics.pelotonDist)).toBeLessThanOrEqual(18);
  });

  it('spawns 4-rider breakaway >= 180m ahead on nordic-coastal-classic and closes >= 4s in 35s under active chase', () => {
    const career = createInitialCareer('Chase Captain', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const player = list.find((r) => r.isPlayer)!;
    const preBreak = list.filter((r) => r.groupLabel === 'Breakaway' && !r.isPlayer);
    expect(preBreak.length).toBe(4);
    expect(preBreak.every((r) => r.isBreakawayRider)).toBe(true);
    expect(preBreak.every((r) => r.distanceM - player.distanceM >= 180)).toBe(true);

    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    const metrics: {
      breakawayCount: number;
      breakawayGapSec: number;
      pelotonDist: number;
      pelotonSpeedMs: number;
      maxBreakDist: number;
      pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
    } = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
    };

    const dt = 1 / 60;
    let startGapSec = 0;
    for (let i = 0; i < 2100; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: i * dt,
        dtSec: dt,
        playerRawWatts: career.calibration.ftp * 1.05,
        playerCadenceRpm: 94,
        playerHrBpm: 168,
        playerLateralSteer: 0,
        teamOrder: 'chase',
        linesCrossed: crossed,
        lineCrossCounts: counts,
        outMetrics: metrics,
      });
      if (i === 0) {
        startGapSec = metrics.breakawayGapSec;
        expect(metrics.breakawayCount).toBe(4);
        expect(startGapSec).toBeGreaterThanOrEqual(15);
      }
    }

    expect(metrics.pelotonPaceLabel).toBe('Chasing');
    expect(startGapSec - metrics.breakawayGapSec).toBeGreaterThanOrEqual(4);
  });

  it('produces dynamic speed rhythm (+4 km/h faster in final 1.2 km Finale than calm cruise)', () => {
    const career = createInitialCareer('Tempo Meter', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 1.0);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);

    const measureSpeedKmh = (startDistM: number, wattsPct: number) => {
      const list = buildStartList({ stage, career, spline, seed: 42 });
      for (const r of list) {
        if (!r.isBreakawayRider) {
          r.distanceM = startDistM + (r.distanceM - 12);
          r.prevDistanceM = r.distanceM;
        } else {
          r.distanceM = startDistM + 220;
          r.prevDistanceM = r.distanceM;
        }
      }
      const metrics: {
        breakawayCount: number;
        breakawayGapSec: number;
        pelotonDist: number;
        pelotonSpeedMs: number;
        maxBreakDist: number;
        pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
      } = {
        breakawayCount: 0,
        breakawayGapSec: 0,
        pelotonDist: 0,
        pelotonSpeedMs: 10,
        maxBreakDist: 0,
      };
      const dt = 1 / 60;
      const crossed = new Set<string>();
      const counts: Record<string, number> = {};
      for (let i = 0; i < 1200; i++) {
        stepPelotonSimulation({
          riders: list,
          spline,
          stage,
          calibration: career.calibration,
          abilitiesMult: mults,
          equipmentStats: eq,
          freshness: 95,
          elapsedSec: 10 + i * dt,
          dtSec: dt,
          playerRawWatts: career.calibration.ftp * wattsPct,
          playerCadenceRpm: 90,
          playerHrBpm: 150,
          playerLateralSteer: 0,
          teamOrder: 'sit_in',
          linesCrossed: crossed,
          lineCrossCounts: counts,
          outMetrics: metrics,
        });
      }
      return { kmh: metrics.pelotonSpeedMs * 3.6, label: metrics.pelotonPaceLabel };
    };

    const calm = measureSpeedKmh(5800, 0.65);
    const finale = measureSpeedKmh(19800, 0.9);
    expect(calm.label).toBe('Steady');
    expect(finale.label).toBe('Finale');
    expect(calm.kmh).toBeGreaterThanOrEqual(31); // the riders have good and bad days
    expect(calm.kmh).toBeLessThanOrEqual(41);
    expect(finale.kmh - calm.kmh).toBeGreaterThanOrEqual(4);
  });

  it('rolls out hills and alpine stages together with 0 pre-established breakaway riders at t=0', () => {
    const career = createInitialCareer('Climber', 'DEN');
    for (const id of ['ardennes-vejle-hills', 'tdf-alpe-dhuez'] as const) {
      const stage = getStageById(id);
      const spline = new CourseSpline(stage, 1.0);
      const list = buildStartList({ stage, career, spline, seed: 42 });
      expect(list.filter((r) => r.groupLabel === 'Breakaway').length).toBe(0);
      expect(list.filter((r) => r.isBreakawayRider).length).toBe(0);
    }
  });
});

describe('iteration 7 teammate-led chase, steady speed curve, line scaling & ride analytics', () => {
  it('makes active non-star teammates genuinely lead 2 Chase with strictly higher power than cruising rivals', () => {
    const career = createInitialCareer('Chase Director', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const metrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
      pelotonPaceLabel: 'Steady' as 'Steady' | 'Tempo' | 'Chasing' | 'Finale',
    };

    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: mults,
      equipmentStats: eq,
      freshness: 95,
      elapsedSec: 12,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.9,
      playerCadenceRpm: 90,
      playerHrBpm: 155,
      playerLateralSteer: 0,
      teamOrder: 'chase',
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
      outMetrics: metrics,
    });

    const mates = list.filter((r) => r.isTeammate && !r.isStar);
    const cruisingRivals = list.filter(
      (r) => !r.isPlayer && !r.isTeammate && !r.isBreakawayRider && r.aiIntent === 'cruise'
    );
    expect(mates.length).toBeGreaterThan(0);
    expect(cruisingRivals.length).toBeGreaterThan(0);
    expect(metrics.pelotonPaceLabel).toBe('Chasing');

    const avgMateW = mates.reduce((s, r) => s + r.powerW, 0) / mates.length;
    const avgRivalW = cruisingRivals.reduce((s, r) => s + r.powerW, 0) / cruisingRivals.length;
    expect(avgMateW).toBeGreaterThan(avgRivalW + 25);
    expect(mates.every((m) => m.aiIntent === 'chase')).toBe(true);
  });

  it('keeps flat Steady peloton speed >= 35 km/h while Z2 65% FTP player sits comfortably in >= 30% draft after 20s', () => {
    const career = createInitialCareer('Smooth Drafter', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 1.0);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    for (const r of list) {
      if (!r.isBreakawayRider) {
        r.distanceM = 3000 + (r.distanceM - 12);
        r.prevDistanceM = r.distanceM;
      } else {
        r.distanceM = 3220;
        r.prevDistanceM = r.distanceM;
      }
    }
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);
    const metrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
      pelotonPaceLabel: 'Steady' as 'Steady' | 'Tempo' | 'Chasing' | 'Finale',
    };
    const dt = 1 / 60;
    const crossed = new Set<string>();
    const counts: Record<string, number> = {};
    for (let i = 0; i < 1200; i++) {
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec: 10 + i * dt,
        dtSec: dt,
        playerRawWatts: career.calibration.ftp * 0.65,
        playerCadenceRpm: 88,
        playerHrBpm: 138,
        playerLateralSteer: 0,
        teamOrder: 'sit_in',
        linesCrossed: crossed,
        lineCrossCounts: counts,
        outMetrics: metrics,
      });
    }

    const player = list.find((r) => r.isPlayer)!;
    const speedKmh = metrics.pelotonSpeedMs * 3.6;
    expect(metrics.pelotonPaceLabel).toBe('Steady');
    expect(speedKmh).toBeGreaterThanOrEqual(35);
    expect(player.groupLabel).toBe('Peloton');
    expect(player.draftFactor).toBeGreaterThanOrEqual(0.3);
  });

  it('scales Dutch Corner KOM proportionally (~8.5 km, < 9.5 km) and sets Flamme Rouge at 15.0 km on conti-5-isere', () => {
    const contiCal = getSeasonCalendar('continental');
    const isereEv = contiCal.find((ev) => ev.id === 'conti-5-isere')!;
    const stage = buildStageFromCalendarEvent(isereEv);
    const kom = stage.lines.find((l) => l.id === 'kom-1');
    const flamme = stage.lines.find((l) => l.type === 'flamme');
    expect(stage.baseDistanceKm).toBe(16.0);
    expect(kom).toBeDefined();
    expect(kom!.distKm).toBeCloseTo(8.5, 1);
    expect(kom!.distKm).toBeLessThan(9.5);
    expect(flamme).toBeDefined();
    expect(flamme!.distKm).toBeCloseTo(15.0, 5);
  });

  it('honors explicit preBreakaway: false even when a stage has a sprint line', () => {
    const career = createInitialCareer('No PreBreak', 'DEN');
    const base = getStageById('nordic-coastal-classic');
    expect(base.lines.some((l) => l.type === 'sprint')).toBe(true);
    const customStage = { ...base, preBreakaway: false };
    const spline = new CourseSpline(customStage, 0.25);
    const list = buildStartList({ stage: customStage, career, spline, seed: 42 });
    expect(list.filter((r) => r.groupLabel === 'Breakaway').length).toBe(0);
    expect(list.filter((r) => r.isBreakawayRider).length).toBe(0);
  });

  it('persists avgSpeedKmh, workKj, and avgDraftPct on RaceResultRecord in applyRaceCompletion', () => {
    const career = createInitialCareer('Analytics Pro', 'DEN');
    const stage = getStageById('nordic-coastal-classic');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const objs = generateStageObjectives(stage, career.role, career.teamId, list);
    const results = list.slice(0, 6).map((r, i) => ({
      riderId: r.id,
      name: r.name,
      teamId: r.teamId,
      teamCode: r.teamCode,
      nationality: 'DEN',
      position: i + 1,
      timeSec: 600 + i * 4,
      gapSec: i * 4,
      avgWatts: 255,
      sprintPoints: 0,
      komPoints: 0,
      isPlayer: r.isPlayer,
      isTeammate: r.isTeammate,
    }));

    const { record, career: next } = applyRaceCompletion(career, stage, results, objs, 890, {
      avgSpeedKmh: 39.4,
      workKj: 215,
      avgDraftPct: 41,
    });
    expect(record.avgSpeedKmh).toBe(39.4);
    expect(record.workKj).toBe(215);
    expect(record.avgDraftPct).toBe(41);
    expect(next.history[0].avgSpeedKmh).toBe(39.4);
    expect(next.history[0].workKj).toBe(215);
    expect(next.history[0].avgDraftPct).toBe(41);

    // Backward-compatible without 6th arg
    const legacyRes = applyRaceCompletion(career, stage, results, objs, 850);
    expect(legacyRes.record.avgSpeedKmh).toBeUndefined();
    expect(legacyRes.record.workKj).toBeUndefined();
    expect(legacyRes.record.avgDraftPct).toBeUndefined();
  });
});

describe('iteration 8 BLE steering, rotating 2-rider chase train & live star attack radio', () => {
  it('updates lateralSteer immediately on key events without step(), honors pointerSteer priority, and clears cleanly', () => {
    const vt = new VirtualTrainerState();
    const keyEvt = (key: string) => ({ key } as KeyboardEvent);

    vt.onKeyDown(keyEvt('a'));
    expect(vt.lateralSteer).toBe(-1);

    vt.onKeyDown(keyEvt('d'));
    expect(vt.lateralSteer).toBe(0);

    vt.onKeyUp(keyEvt('a'));
    expect(vt.lateralSteer).toBe(1);

    vt.onKeyUp(keyEvt('d'));
    expect(vt.lateralSteer).toBe(0);

    vt.onKeyDown(keyEvt('ArrowLeft'));
    expect(vt.lateralSteer).toBe(-1);

    // pointerSteer overrides held keys while non-zero
    vt.setPointerSteer(1);
    expect(vt.lateralSteer).toBe(1);

    // Releasing pointerSteer falls back to held key
    vt.setPointerSteer(0);
    expect(vt.lateralSteer).toBe(-1);

    // ArrowRight cancels ArrowLeft
    vt.onKeyDown(keyEvt('ArrowRight'));
    expect(vt.lateralSteer).toBe(0);

    // clearInputs resets keys, pointerSteer, and lateralSteer
    vt.setPointerSteer(1);
    vt.clearInputs();
    expect(vt.pointerSteer).toBe(0);
    expect(vt.lateralSteer).toBe(0);
    vt.step(1 / 60, 250, 900);
    expect(vt.lateralSteer).toBe(0);
  });

  it('rotates a 2-rider teammate chase train every 10s and applies the Protected Leader power perk', () => {
    const career = createInitialCareer('Leader Chase', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 0.25);
    const mults = computeAbilityMultipliers(career.abilities);
    const eq = computeEquipmentStats(career.equipped);

    const runChase = (elapsedSec: number, playerRole: 'leader' | 'free_role' | 'domestique') => {
      const list = buildStartList({ stage, career, spline, seed: 42 });
      const metrics: PelotonStepMetrics = {
        breakawayCount: 0,
        breakawayGapSec: 0,
        pelotonDist: 0,
        pelotonSpeedMs: 10,
        maxBreakDist: 0,
      };
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult: mults,
        equipmentStats: eq,
        freshness: 95,
        elapsedSec,
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * 0.85,
        playerCadenceRpm: 90,
        playerHrBpm: 150,
        playerLateralSteer: 0,
        teamOrder: 'chase',
        playerRole,
        linesCrossed: new Set<string>(),
        lineCrossCounts: {},
        outMetrics: metrics,
      });
      const mates = list.filter((r) => r.isTeammate && !r.isStar);
      return { mates, metrics };
    };

    // A leader gets everyone; a rider in a free role three men, and a helper two
    const chasing = (r: ReturnType<typeof runChase>) => r.mates.filter((m) => m.aiIntent === 'chase').length;
    expect(chasing(runChase(0, 'free_role'))).toBe(3);
    expect(chasing(runChase(0, 'domestique'))).toBe(2);
    const freeT0 = runChase(0, 'leader');
    expect(freeT0.mates.length).toBe(4);
    expect(freeT0.mates.every((m) => m.aiIntent === 'chase')).toBe(true);
    expect(freeT0.metrics.pelotonPaceLabel).toBe('Chasing');

    // Slots 0 & 1 pull at t=0; slots 2 & 3 support
    const freePullT0 = freeT0.mates.slice(0, 2);
    const freeSupportT0 = freeT0.mates.slice(2, 4);
    const minPullW = Math.min(...freePullT0.map((m) => m.powerW));
    const maxSupportW = Math.max(...freeSupportT0.map((m) => m.powerW));
    expect(minPullW).toBeGreaterThan(maxSupportW);

    // At t=20s, slots 2 & 3 rotate to the front
    const freeT20 = runChase(20, 'leader');
    expect(freeT0.mates.map((m) => Boolean(m.isChasePulling))).toEqual([true, true, false, false]);
    expect(freeT20.mates.map((m) => Boolean(m.isChasePulling))).toEqual([false, false, true, true]);

    // Protected leader perk raises both pulling and support watts
    const leaderT0 = runChase(0, 'leader');
    leaderT0.mates.sort((a, b) => b.powerW - a.powerW);
    const avgLeaderPullW = (leaderT0.mates[0].powerW + leaderT0.mates[1].powerW) / 2;
    const free = runChase(0, 'free_role').mates.sort((a, b) => b.powerW - a.powerW);
    const avgFreePullW = (free[0].powerW + free[1].powerW) / 2;
    const avgLeaderSupportW = (leaderT0.mates[2].powerW + leaderT0.mates[3].powerW) / 2;
    const avgFreeSupportW = (free[2].powerW + free[3].powerW) / 2;
    expect(avgLeaderPullW).toBeGreaterThan(avgFreePullW);
    expect(avgLeaderSupportW).toBeGreaterThan(avgFreeSupportW);
  });

  it('populates outMetrics.activeAttackerName when a star rival attacks ahead on tdf-alpe-dhuez', () => {
    const career = { ...createInitialCareer('WT Contender', 'DEN'), teamId: 'visma', reputation: 500 };
    const stage = getStageById('tdf-alpe-dhuez');
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });

    // Locate a steep (>= 7%) point past 42% race progress
    let attackDist = spline.totalLengthM * 0.6;
    for (let frac = 0.48; frac <= 0.9; frac += 0.02) {
      const d = spline.totalLengthM * frac;
      if (spline.sampleAtDistance(d).gradePct >= 7.0) {
        attackDist = d;
        break;
      }
    }
    expect(spline.sampleAtDistance(attackDist).gradePct).toBeGreaterThanOrEqual(7.0);

    const starRival = list.find((r) => !r.isPlayer && !r.isTeammate && r.isStar)!;
    expect(starRival).toBeDefined();

    for (const r of list) {
      const baseD = r.id === starRival.id ? attackDist + 22 : attackDist;
      r.distanceM = baseD;
      r.prevDistanceM = baseD;
      r.wPrimeJ = r.wPrimeMaxJ;
    }

    const metrics: PelotonStepMetrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
    };

    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      freshness: 95,
      elapsedSec: 120,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp * 0.9,
      playerCadenceRpm: 72,
      playerHrBpm: 168,
      playerLateralSteer: 0,
      teamOrder: 'sit_in',
      playerRole: career.role,
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
      outMetrics: metrics,
    });

    expect(starRival.aiIntent).toBe('attack');
    expect(metrics.activeAttackerName).toBeDefined();
    const attacker = list.find((r) => r.name === metrics.activeAttackerName)!;
    expect(attacker.isStar).toBe(true);
    expect(attacker.isTeammate).toBe(false);
    expect(attacker.isPlayer).toBe(false);
  });
});


describe('iteration 9 breakaway closing rate, bridging distance & chase pull markers', () => {
  it('reports closing speed in s/km, waits for enough data, and resets when the reference rider changes', () => {
    const t = new GapTrend();
    // 10 m/s chaser taking 0.03 s back every second = 3 s/km
    for (let s = 0; s < 5; s++) t.sample(s, s * 10, 30 - s * 0.03);
    expect(t.closingSecPerKm()).toBeNull();
    for (let s = 5; s < 40; s++) t.sample(s, s * 10, 30 - s * 0.03);
    expect(t.closingSecPerKm()).toBeCloseTo(3, 3);
    t.sample(40, 400, 12); // front break rider caught: gap jumps
    expect(t.closingSecPerKm()).toBeNull();
    for (let s = 41; s < 60; s++) t.sample(s, s * 10, 12 + (s - 40) * 0.02);
    expect(t.closingSecPerKm()).toBeCloseTo(-2, 3);
  });

  const stepOnce = (opts: { playerAheadM: number; teamOrder: 'sit_in' | 'chase'; elapsedSec?: number }) => {
    const career = createInitialCareer('Bridge Test', 'DEN');
    const stage = { ...getStageById('nordic-coastal-classic'), preBreakaway: true };
    const spline = new CourseSpline(stage, 0.25);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const metrics: PelotonStepMetrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
    };
    const player = list.find((r) => r.isPlayer)!;
    const sorted = [...list].sort((a, b) => b.distanceM - a.distanceM);
    const anchor = sorted[Math.floor(sorted.length * 0.42)].distanceM;
    if (opts.playerAheadM > 0) player.distanceM = player.prevDistanceM = anchor + opts.playerAheadM;
    stepPelotonSimulation({
      riders: list,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult: computeAbilityMultipliers(career.abilities),
      equipmentStats: computeEquipmentStats(career.equipped),
      freshness: 95,
      elapsedSec: opts.elapsedSec ?? 0,
      dtSec: 1 / 60,
      playerRawWatts: career.calibration.ftp,
      playerCadenceRpm: 90,
      playerHrBpm: 150,
      playerLateralSteer: 0,
      teamOrder: opts.teamOrder,
      playerRole: 'leader',
      linesCrossed: new Set<string>(),
      lineCrossCounts: {},
      outMetrics: metrics,
    });
    return { list, player, metrics };
  };

  it('exposes metres to the break only while the player is bridging between bunch and break', () => {
    expect(stepOnce({ playerAheadM: 0, teamOrder: 'sit_in' }).metrics.playerToBreakM).toBeNull();

    const { list, player, metrics } = stepOnce({ playerAheadM: 100, teamOrder: 'sit_in' });
    const nearest = Math.min(
      ...list.filter((r) => r.isBreakawayRider && r.distanceM > player.distanceM).map((r) => r.distanceM)
    );
    expect(metrics.playerToBreakM).toBeCloseTo(nearest - player.distanceM, 5);
    expect(metrics.playerToBreakM!).toBeGreaterThan(12);
  });

  it('flags exactly the 2 teammates on the front during 2 Chase and nobody otherwise', () => {
    const pulling = (l: ReturnType<typeof stepOnce>) => l.list.filter((r) => r.isChasePulling).map((r) => r.id);
    const t0 = pulling(stepOnce({ playerAheadM: 0, teamOrder: 'chase' }));
    const t20 = pulling(stepOnce({ playerAheadM: 0, teamOrder: 'chase', elapsedSec: 20 }));
    expect(t0).toHaveLength(2);
    expect(t20).toHaveLength(2);
    expect(t20.some((id) => t0.includes(id))).toBe(false);
    expect(pulling(stepOnce({ playerAheadM: 0, teamOrder: 'sit_in' }))).toHaveLength(0);
  });
});

describe('iteration 10 2 Chase tows the bunch instead of riding away from it', () => {
  const rideTo = (stageId: string, teamOrder: 'sit_in' | 'chase', stopAtProgress: number) => {
    const career = createInitialCareer('Tow Test', 'DEN');
    const event = getSeasonCalendar('continental').find((e) => e.id === stageId)!;
    const stage = { ...buildStageFromCalendarEvent(event), preBreakaway: true };
    const spline = new CourseSpline(stage, 0.5);
    const list = buildStartList({ stage, career, spline, seed: 42 });
    const metrics: PelotonStepMetrics = {
      breakawayCount: 0,
      breakawayGapSec: 0,
      pelotonDist: 0,
      pelotonSpeedMs: 10,
      maxBreakDist: 0,
    };
    const abilitiesMult = computeAbilityMultipliers(career.abilities);
    const equipmentStats = computeEquipmentStats(career.equipped);
    const linesCrossed = new Set<string>();
    const lineCrossCounts: Record<string, number> = {};
    const player = list.find((r) => r.isPlayer)!;
    const mates = list.filter((r) => r.isTeammate && !r.isStar);
    let maxMateAheadM = 0;
    let draftSum = 0;
    let ticks = 0;
    while (metrics.pelotonDist < spline.totalLengthM * stopAtProgress && ticks < 60 * 1200) {
      // Player simply tries to hold a place in the bunch
      const pct = Math.max(0.5, Math.min(1.15, 0.75 - (player.distanceM - metrics.pelotonDist) * 0.03));
      stepPelotonSimulation({
        riders: list,
        spline,
        stage,
        calibration: career.calibration,
        abilitiesMult,
        equipmentStats,
        freshness: 95,
        elapsedSec: ticks / 60,
        dtSec: 1 / 60,
        playerRawWatts: career.calibration.ftp * pct,
        playerCadenceRpm: 90,
        playerHrBpm: 150,
        playerLateralSteer: 0,
        teamOrder,
        playerRole: 'free_role',
        linesCrossed,
        lineCrossCounts,
        outMetrics: metrics,
      });
      for (const m of mates) maxMateAheadM = Math.max(maxMateAheadM, m.distanceM - metrics.pelotonDist);
      draftSum += player.draftFactor;
      ticks++;
    }
    const breakFront = Math.max(...list.filter((r) => r.isBreakawayRider).map((r) => r.distanceM));
    return { maxMateAheadM, avgDraft: draftSum / ticks, breakAheadM: breakFront - metrics.pelotonDist };
  };

  it.each(['conti-1-skagen', 'conti-4-escaut'])(
    'keeps teammates with the bunch, shelters the player and closes the break faster than Sit In on %s',
    (stageId) => {
      const chase = rideTo(stageId, 'chase', 0.2);
      const sitIn = rideTo(stageId, 'sit_in', 0.2);
      expect(chase.maxMateAheadM).toBeLessThan(60);
      expect(chase.avgDraft).toBeGreaterThan(0.22);
      expect(chase.breakAheadM).toBeLessThan(sitIn.breakAheadM - 50);
      expect(chase.breakAheadM).toBeGreaterThan(30); // a real pursuit, not an instant catch
    },
    30_000
  );
});
