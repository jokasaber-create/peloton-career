import { describe, expect, it } from 'vitest';
import {
  applyEffectivePower,
  buildCalibration,
  classifyRiderArchetype,
  computeAbilityMultipliers,
  computeEquipmentStats,
  stepWPrime,
} from '../physiology';
import { computeDraftFactor, stepRiderPhysics } from '../physics';
import { CourseSpline } from '../CourseSpline';
import { getStageById } from '../../data/stages';
import { buildStartList, stepPelotonSimulation } from '../pelotonAI';
import {
  applyRaceCompletion,
  applyWorkoutCompletion,
  createInitialCareer,
  generateContractOffers,
  negotiateContractOffer,
  startMiniTour,
  startNextSeason,
  upgradeAbility,
} from '../career';
import { evaluateObjectives, generateStageObjectives } from '../objectives';
import { getSeasonCalendar } from '../../data/seasonCalendar';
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
