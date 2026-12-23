import * as THREE from 'three';
import {
  CareerState,
  LiveRiderSimState,
  ProRider,
  RiderCalibration,
  StageDefinition,
  TeamOrder,
  TeamTier,
} from '../types/game';
import { getRidersByTeam, getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { CourseSample, CourseSpline } from './CourseSpline';
import { computeDraftFactor, stepRiderPhysics } from './physics';
import {
  AbilityMultipliers,
  applyEffectivePower,
  computeAbilityMultipliers,
  computeEquipmentStats,
  estimateHeartRate,
  stepStamina,
  stepWPrime,
} from './physiology';

export interface RaceFieldConfig {
  stage: StageDefinition;
  career: CareerState;
  spline: CourseSpline;
  seed?: number;
}

const _aiSample: CourseSample = {
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  grade: 0,
  gradePct: 0,
  surface: 'asphalt',
  curvature: 0,
  headingRad: 0,
  distanceM: 0,
};

const _sortedRiders: LiveRiderSimState[] = [];
let _leadoutSlots = new Int16Array(64);

function compareByDistDesc(a: LiveRiderSimState, b: LiveRiderSimState): number {
  return b.distanceM - a.distanceM;
}

function compareByRank(a: LiveRiderSimState, b: LiveRiderSimState): number {
  if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.distanceM - a.distanceM;
}

function laneHash(bib: number): number {
  const x = Math.sin(bib * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Selects real 2026 squads strictly matching the stage tier (8 Cont / 6 Pro / 8 WT = 36-48 riders).
 * In road races, the player starts mid-pack with rolling peloton speed so drafting engages from second 1!
 */
export function buildStartList(cfg: RaceFieldConfig): LiveRiderSimState[] {
  const { stage, career } = cfg;
  const rng = seededRandom(cfg.seed ?? 202607);
  const playerTeam = getTeamById(career.teamId ?? 'coloquick');

  const tierTeams = getTeamsByTier(stage.tier);
  const targetTeamCount = stage.tier === 'proteam' ? 6 : 7;
  const chosenTeamIds: string[] = [];

  if (stage.format === 'tt') {
    chosenTeamIds.push(...tierTeams.slice(0, targetTeamCount).map((t) => t.id));
  } else {
    chosenTeamIds.push(playerTeam.id);
    for (const t of tierTeams) {
      if (t.id !== playerTeam.id && chosenTeamIds.length < targetTeamCount) {
        chosenTeamIds.push(t.id);
      }
    }
  }

  const playerFtpWkg = career.calibration.ftp / career.calibration.weightKg;
  const tierBaseScale: Record<TeamTier, number> = {
    continental: 0.99, // Natural, competitive Top-10 battle in the draft!
    proteam: 1.07,     // Demands first upgrades + strong drafting
    worldtour: 1.15,   // Full WorldTour pace — superstars reach ~1.25+ on HC climbs
  };
  const baseScale = tierBaseScale[stage.tier];
  const eq = computeEquipmentStats(career.equipped);
  const riders: LiveRiderSimState[] = [];
  let bib = 1;

  const isTT = stage.format === 'tt';
  const startSpeed = isTT ? 7.5 : 9.6; // ~34.5 km/h rolling road start
  const playerStartDist = isTT ? 0 : 12.0; // Mid-pack! Surrounded by wheels ahead & behind

  const playerWPrime = career.calibration.wPrimeMax * computeAbilityMultipliers(career.abilities).wPrimeMaxMult;

  riders.push({
    id: 'player',
    name: career.riderName,
    teamId: playerTeam.id,
    teamCode: playerTeam.code,
    isPlayer: true,
    isTeammate: false,
    isStar: false,
    bibNumber: bib++,
    jerseyOverride: getTourJerseyForRider('player', career),
    role: career.role,
    ratings: { flat: 70, mountain: 70, hills: 70, sprint: 70, accel: 70, tt: 70, cobbles: 70, stamina: 70, recovery: 70 },
    weightKg: career.calibration.weightKg,
    distanceM: playerStartDist,
    prevDistanceM: playerStartDist,
    lateralOffsetM: 0,
    prevLateralOffsetM: 0,
    targetLateralM: 0,
    speedMs: startSpeed,
    powerW: Math.round(career.calibration.ftp * 0.8),
    cadenceRpm: 88,
    hrBpm: 108,
    wPrimeJ: playerWPrime,
    wPrimeMaxJ: playerWPrime,
    staminaPct: 100,
    powerCapped: false,
    draftFactor: isTT ? 0 : 0.4,
    draftWattsSaved: 0,
    gradePct: 0,
    surface: 'asphalt',
    effortState: 'seated',
    groupLabel: isTT ? 'Solo' : 'Peloton',
    finished: false,
    finishTimeSec: 0,
    sprintPoints: 0,
    komPoints: 0,
    crankAngleRad: 0,
    prevCrankAngleRad: 0,
    position: 18,
    gapToLeaderSec: 0,
    bikeColor: eq.frameColorHex,
    rimDepthMm: eq.rimDepthMm,
    helmetColor: eq.helmetColorHex,
    breakawayTimeSec: 0,
    splitsSec: {},
  });

  for (const tid of chosenTeamIds) {
    const team = getTeamById(tid);
    const squad: ProRider[] = getRidersByTeam(tid);
    const pick =
      tid === playerTeam.id && stage.format === 'road' ? squad.slice(0, 5) : squad.slice(0, 6);

    for (const pr of pick) {
      const ratingFactor = getTerrainRatingAverage(pr, stage);
      const riderScale = baseScale + (ratingFactor - 71) * 0.0085 + (rng() - 0.5) * 0.03;
      const aiWPrimeMax = 15000 + (pr.ratings.accel - 55) * 420;
      const startSlot = riders.length;
      const rowIdx = Math.floor(startSlot / 6); // 0..7
      const colIdx = (startSlot % 6) - 2.5;

      // Pack centered around playerStartDist (12m), spanning roughly 3m..24m
      const initDist = isTT ? 0 : Math.max(2, 23 - rowIdx * 2.9);
      const safeDist = !isTT && Math.abs(initDist - playerStartDist) < 1.1 && Math.abs(colIdx * 1.1) < 0.7
        ? initDist + 2.2
        : initDist;
      const initLat = isTT ? colIdx * 0.7 : Math.max(-2.9, Math.min(2.9, colIdx * 1.05 + (rng() - 0.5) * 0.35));
      const initCrank = rng() * Math.PI * 2;

      riders.push({
        id: pr.id,
        name: pr.name,
        teamId: team.id,
        teamCode: team.code,
        isPlayer: false,
        isTeammate: tid === playerTeam.id && stage.format === 'road',
        isStar: Boolean(pr.isStar),
        bibNumber: bib++,
        jerseyOverride: getTourJerseyForRider(pr.id, career),
        role: pr.role,
        ratings: pr.ratings,
        weightKg: pr.weightKg,
        distanceM: safeDist,
        prevDistanceM: safeDist,
        lateralOffsetM: initLat,
        prevLateralOffsetM: initLat,
        targetLateralM: initLat,
        speedMs: startSpeed,
        powerW: Math.round(playerFtpWkg * pr.weightKg * 0.78),
        cadenceRpm: 88,
        hrBpm: 110,
        wPrimeJ: aiWPrimeMax,
        wPrimeMaxJ: aiWPrimeMax,
        staminaPct: 100,
        draftFactor: isTT ? 0 : 0.35,
        draftWattsSaved: 0,
        gradePct: 0,
        surface: 'asphalt',
        effortState: 'seated',
        groupLabel: isTT ? 'Solo' : 'Peloton',
        finished: false,
        finishTimeSec: 0,
        sprintPoints: 0,
        komPoints: 0,
        crankAngleRad: initCrank,
        prevCrankAngleRad: initCrank,
        position: riders.length + 1,
        gapToLeaderSec: 0,
        bikeColor: team.kit.bike,
        rimDepthMm: team.tier === 'worldtour' ? 50 : team.tier === 'proteam' ? 40 : 28,
        helmetColor: team.kit.helmet,
        aiIntent: 'cruise',
        aiScale: Math.max(0.84, Math.min(1.32, riderScale)),
        aiFatigue: 0,
        splitsSec: {},
      });
    }
  }

  return riders;
}

function getTourJerseyForRider(
  riderId: string,
  career: CareerState
): 'none' | 'yellow' | 'green' | 'polka' {
  if (!career.miniTour?.active) return 'none';
  const entries = Object.values(career.miniTour.standings);
  if (entries.length === 0 || entries.every((e) => e.stagesDone === 0)) return 'none';

  const yellowLeader = [...entries].sort((a, b) => a.gcTimeSec - b.gcTimeSec)[0];
  if (yellowLeader?.riderId === riderId) return 'yellow';

  const greenLeader = [...entries].sort((a, b) => b.sprintPoints - a.sprintPoints)[0];
  if (greenLeader && greenLeader.sprintPoints > 0 && greenLeader.riderId === riderId) return 'green';

  const polkaLeader = [...entries].sort((a, b) => b.komPoints - a.komPoints)[0];
  if (polkaLeader && polkaLeader.komPoints > 0 && polkaLeader.riderId === riderId) return 'polka';

  return 'none';
}

function getTerrainRatingAverage(pr: ProRider, stage: StageDefinition): number {
  const s = pr.ratings;
  if (stage.format === 'tt') return s.tt * 0.72 + s.flat * 0.18 + s.stamina * 0.1;
  if (stage.biome === 'alpine') return s.mountain * 0.65 + s.stamina * 0.2 + s.hills * 0.15;
  if (stage.biome === 'hills') return s.hills * 0.55 + s.mountain * 0.2 + s.accel * 0.15 + s.stamina * 0.1;
  if (stage.biome === 'boulevard') return s.flat * 0.4 + s.sprint * 0.35 + s.cobbles * 0.15 + s.stamina * 0.1;
  return s.flat * 0.42 + s.cobbles * 0.32 + s.sprint * 0.16 + s.stamina * 0.1;
}

export interface PelotonStepMetrics {
  breakawayCount: number;
  breakawayGapSec: number;
  pelotonDist: number;
  pelotonSpeedMs: number;
  maxBreakDist: number;
}

export interface PelotonStepContext {
  riders: LiveRiderSimState[];
  spline: CourseSpline;
  stage: StageDefinition;
  calibration: RiderCalibration;
  abilitiesMult: AbilityMultipliers;
  equipmentStats: ReturnType<typeof computeEquipmentStats>;
  freshness: number;
  fitness?: number;
  elapsedSec: number;
  dtSec: number;
  playerRawWatts: number;
  playerCadenceRpm: number;
  playerHrBpm: number;
  playerLateralSteer: number; // -1..1
  teamOrder?: TeamOrder;
  linesCrossed: Set<string>;
  onLineCrossed?: (lineId: string, label: string, type: string, rider: LiveRiderSimState, rankAtLine: number) => void;
  lineCrossCounts: Record<string, number>;
  outMetrics?: PelotonStepMetrics;
}

export function stepPelotonSimulation(ctx: PelotonStepContext): void {
  const {
    riders,
    spline,
    stage,
    calibration,
    abilitiesMult,
    equipmentStats,
    freshness,
    elapsedSec,
    dtSec,
  } = ctx;

  const totalDist = spline.totalLengthM;
  const isTT = stage.format === 'tt';
  const playerFtpWkg = calibration.ftp / calibration.weightKg;
  const teamOrder: TeamOrder = ctx.teamOrder ?? 'sit_in';

  // Record previous positions & reuse preallocated ranking scratch array (zero GC!)
  let finishedCount = 0;
  let playerRef: LiveRiderSimState | null = null;
  _sortedRiders.length = riders.length;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    ri.prevDistanceM = ri.distanceM;
    ri.prevLateralOffsetM = ri.lateralOffsetM;
    ri.prevCrankAngleRad = ri.crankAngleRad;
    if (ri.finished) finishedCount++;
    if (ri.isPlayer) playerRef = ri;
    _sortedRiders[i] = ri;
  }

  _sortedRiders.sort(compareByDistDesc);
  const leaderDist = _sortedRiders[0]?.distanceM ?? 0;
  const pelotonAnchorIdx = Math.min(_sortedRiders.length - 1, Math.floor(_sortedRiders.length * 0.42));
  const pelotonDist = _sortedRiders[pelotonAnchorIdx]?.distanceM ?? leaderDist;
  const pelotonSpeedMs = _sortedRiders[pelotonAnchorIdx]?.speedMs ?? 10.0;

  let breakawayCountPre = 0;
  for (let i = 0; i < _sortedRiders.length; i++) {
    const r = _sortedRiders[i];
    if (isTT) {
      r.groupLabel = 'Solo';
    } else if (r.distanceM > pelotonDist + 55 && i < 7) {
      r.groupLabel = 'Breakaway';
      if (!r.isPlayer) breakawayCountPre++;
    } else if (r.distanceM > pelotonDist + 22 && i < 12) {
      r.groupLabel = 'Chase';
    } else if (r.distanceM < pelotonDist - 42) {
      r.groupLabel = 'Dropped';
    } else {
      r.groupLabel = 'Peloton';
    }
  }

  const raceProgress = Math.min(1, leaderDist / Math.max(1, totalDist));
  let upcomingLine: StageDefinition['lines'][number] | undefined;
  for (let lIdx = 0; lIdx < stage.lines.length; lIdx++) {
    const l = stage.lines[lIdx];
    const lineDistM = l.distKm * 1000 * spline.scaleFactor;
    if (
      (l.type === 'sprint' || l.type === 'kom') &&
      lineDistM > leaderDist - 50 &&
      lineDistM - leaderDist < 420
    ) {
      upcomingLine = l;
      break;
    }
  }

  if (_leadoutSlots.length < riders.length) {
    _leadoutSlots = new Int16Array(riders.length);
  }
  let nextLeadoutSlot = 0;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    if (ri.isTeammate && !ri.isStar && !ri.finished) {
      _leadoutSlots[i] = nextLeadoutSlot++;
    } else {
      _leadoutSlots[i] = -1;
    }
  }

  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.finished) {
      r.speedMs = Math.max(0, r.speedMs - 3.0 * dtSec);
      r.powerW = 0;
      r.cadenceRpm = Math.max(0, r.cadenceRpm - 40 * dtSec);
      continue;
    }

    const sample = spline.sampleAtDistanceInto(r.distanceM, _aiSample);
    r.gradePct = sample.gradePct;
    r.surface = sample.surface;

    const windRad = (stage.windDirectionDeg * Math.PI) / 180;
    const headwindMs = stage.windSpeedMs * Math.cos(sample.headingRad - windRad);

    const draftBonus = r.isPlayer ? abilitiesMult.draftBonusAdd : 0.02;
    r.draftFactor = computeDraftFactor(r.distanceM, r.lateralOffsetM, riders, r.id, draftBonus, isTT);

    let effectivePower = 0;
    let inTuck = false;

    if (r.isPlayer) {
      // Pull out around blockers at >= 1.25x FTP (sprint animation & boost remain aligned at > 1.35x FTP)
      const isSurging = ctx.playerRawWatts >= calibration.ftp * 1.25;

      // Manual steering always wins; on high-power sprint surge, disable draft magnetism and pull out around blockers!
      if (!isTT && ctx.playerLateralSteer === 0) {
        if (isSurging) {
          let blocker: LiveRiderSimState | null = null;
          let blockerDist = Infinity;
          let leftClear = 0;
          let rightClear = 0;
          for (let j = 0; j < riders.length; j++) {
            const o = riders[j];
            if (o.isPlayer) continue;
            const dx = o.distanceM - r.distanceM;
            const dy = o.lateralOffsetM - r.lateralOffsetM;
            if (dx >= 0.5 && dx <= 6.0 && Math.abs(dy) < 0.85 && dx < blockerDist) {
              blockerDist = dx;
              blocker = o;
            }
            if (dx >= -1.0 && dx <= 6.5) {
              if (dy > 0.2 && dy < 2.2) rightClear += 1;
              if (dy < -0.2 && dy > -2.2) leftClear += 1;
            }
          }
          if (blocker) {
            let passDir = 0;
            const canGoRight = blocker.lateralOffsetM + 1.35 <= 3.25;
            const canGoLeft = blocker.lateralOffsetM - 1.35 >= -3.25;
            if (canGoRight && canGoLeft) {
              passDir = rightClear <= leftClear ? 1 : -1;
            } else if (canGoRight) {
              passDir = 1;
            } else if (canGoLeft) {
              passDir = -1;
            }
            if (passDir !== 0) {
              const targetLane = Math.max(-3.25, Math.min(3.25, blocker.lateralOffsetM + passDir * 1.35));
              r.targetLateralM += (targetLane - r.targetLateralM) * Math.min(1, dtSec * 4.2);
            }
          }
        } else {
          // Natural wheel-following auto-draft assist when cruising inside the pack
          let bestTarget: LiveRiderSimState | null = null;
          let bestScore = Infinity;
          for (let j = 0; j < riders.length; j++) {
            const o = riders[j];
            if (o.isPlayer) continue;
            const dx = o.distanceM - r.distanceM;
            if (dx < 1.6 || dx > 12.0) continue;
            const dy = Math.abs(o.lateralOffsetM - r.lateralOffsetM);
            if (dy > 2.2) continue;
            const score = dx + dy * 2.5;
            if (score < bestScore) {
              bestScore = score;
              bestTarget = o;
            }
          }
          if (bestTarget) {
            r.targetLateralM += (bestTarget.lateralOffsetM - r.targetLateralM) * Math.min(1, dtSec * 2.0);
          }
        }
      } else {
        r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM + ctx.playerLateralSteer * 3.2 * dtSec));
      }

      r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM));
      r.lateralOffsetM = Math.max(
        -3.25,
        Math.min(3.25, r.lateralOffsetM + (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 4.5))
      );

      // Player always delivers true smart-trainer / input watts (zero artificial W' or stamina caps)
      const rawW = Math.max(0, ctx.playerRawWatts);
      r.powerCapped = false;

      effectivePower = applyEffectivePower(
        rawW,
        calibration.ftp,
        sample.gradePct,
        abilitiesMult,
        freshness,
        ctx.fitness ?? 62
      );
      r.powerW = Math.round(rawW);
      r.cadenceRpm =
        rawW < 15
          ? 0
          : ctx.playerCadenceRpm > 0
          ? ctx.playerCadenceRpm
          : Math.round(74 + Math.min(38, (rawW / Math.max(1, calibration.ftp)) * 22 - sample.gradePct * 1.2));
      r.hrBpm =
        ctx.playerHrBpm > 0
          ? ctx.playerHrBpm
          : estimateHeartRate(r.hrBpm, rawW, calibration.ftp, calibration.maxHr, dtSec);

      inTuck = sample.gradePct <= -4.5 && rawW < 140 && r.speedMs > 12;
      r.effortState = inTuck
        ? 'tuck'
        : rawW > calibration.ftp * 1.35
        ? 'sprint'
        : sample.gradePct > 5.5 && r.cadenceRpm > 0 && r.cadenceRpm < 76
        ? 'standing'
        : 'seated';

      if (r.groupLabel === 'Breakaway') {
        r.breakawayTimeSec = (r.breakawayTimeSec ?? 0) + dtSec;
      }
    } else {
      const aiScale = r.aiScale ?? 1.0;
      const baseAiFtp = playerFtpWkg * r.weightKg * aiScale;
      // Realistic steady peloton cruising tempo (draft lets players sit in comfortably at ~72-82% FTP)
      let targetPct = 0.80;
      let intent: LiveRiderSimState['aiIntent'] = 'cruise';

      const grade = sample.gradePct;
      const myDistToFinish = totalDist - r.distanceM;

      if (isTT) {
        targetPct = 0.96 + (r.ratings.tt - 70) * 0.005;
        if (myDistToFinish < 1200) targetPct += 0.08;
        if (grade > 4) targetPct += 0.04;
        intent = 'cruise';
      } else {
        // Real early breakaway: 3-4 aggressive riders launch to build 12-28s gap!
        const isBreakRider = !r.isStar && !r.isTeammate && r.role !== 'sprinter' && (r.bibNumber % 11 === 4 || r.bibNumber % 13 === 7);
        if (isBreakRider && raceProgress > 0.015 && raceProgress < 0.65 && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
          const gapAhead = r.distanceM - pelotonDist;
          if (gapAhead <= 80) {
            targetPct = 1.14;
          } else if (gapAhead >= 250) {
            targetPct = 0.94; // maintain an exciting catchable lead (~20s)
          } else {
            targetPct = 1.14 - ((gapAhead - 80) / 170) * 0.20;
          }
          intent = 'break';
        }

        if (grade >= 5.0) {
          const climbSkill = (r.ratings.mountain - 70) * 0.01;
          targetPct = 0.94 + climbSkill;
          if (r.isStar && grade >= 7.0 && raceProgress > 0.42 && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
            targetPct += 0.13;
            intent = 'attack';
          } else if (myDistToFinish < 1500 && r.wPrimeJ > r.wPrimeMaxJ * 0.15) {
            targetPct += 0.1;
            intent = 'attack';
          }
        }

        if (sample.surface === 'cobbles') {
          targetPct += (r.ratings.cobbles - 70) * 0.005 + 0.03;
        }

        if (upcomingLine) {
          const distToLine = upcomingLine.distKm * 1000 * spline.scaleFactor - r.distanceM;
          if (distToLine > 0 && distToLine < 260) {
            if (upcomingLine.type === 'sprint' && (r.role === 'sprinter' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.42;
              intent = 'sprint';
            } else if (upcomingLine.type === 'kom' && (r.role === 'climber' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.22;
              intent = 'attack';
            }
          }
        }

        if (myDistToFinish < 2800 && myDistToFinish >= 450) {
          if (r.role === 'domestique') {
            targetPct = Math.max(targetPct, 1.02);
            intent = 'leadout';
          } else if (r.role === 'sprinter' || r.role === 'leader') {
            targetPct = Math.max(targetPct, 0.94);
          }
        } else if (myDistToFinish < 450 && r.wPrimeJ > 600) {
          if (stage.biome === 'alpine') {
            targetPct = Math.max(targetPct, 1.16 + (r.ratings.accel - 65) * 0.008);
            intent = 'attack';
          } else {
            targetPct = Math.max(targetPct, 1.4 + (r.ratings.sprint - 68) * 0.02);
            intent = 'sprint';
          }
        }

        // PCM Tactical Team Radio orders for active teammates
        if (r.isTeammate) {
          if (teamOrder === 'chase' && !r.isStar && breakawayCountPre > 0) {
            targetPct = Math.max(targetPct, 1.05);
            intent = 'chase';
          } else if (teamOrder === 'leadout' && !r.isStar && playerRef && !isTT && myDistToFinish >= 450) {
            const slotIdx = _leadoutSlots[i];
            const slotDist = playerRef.distanceM + 2.4 + slotIdx * 2.3;
            const leadDelta = slotDist - r.distanceM;
            const leadPct =
              leadDelta > 3.0 ? 1.14 : leadDelta > 0 ? 1.07 : leadDelta > -3.0 ? 1.0 : 0.86;
            if (leadDelta <= -3.0 && intent !== 'sprint' && intent !== 'attack') {
              targetPct = leadPct;
            } else {
              targetPct = Math.max(targetPct, leadPct);
            }
            if (intent !== 'sprint' && intent !== 'attack') {
              intent = 'leadout';
            }
          }
        }

        // Gradual peloton chase once past 40% so breaks are realistically catchable!
        if (intent === 'cruise' && r.role === 'domestique' && raceProgress > 0.4 && leaderDist - pelotonDist > 90) {
          targetPct = Math.max(targetPct, 0.96);
          intent = 'chase';
        }

        // Keep non-break peloton cohesive with realistic gentle elastic spacing
        if (r.groupLabel === 'Peloton' && intent === 'cruise') {
          const offset = r.distanceM - pelotonDist;
          if (offset < -14) targetPct += 0.08;
          else if (offset > 16) targetPct -= 0.09;
        }
      }

      if (targetPct > 1.06 && r.wPrimeJ < 400) {
        targetPct = 0.96;
      }
      if (r.staminaPct < 30 && targetPct > 1.18) {
        targetPct = 1.08 + (targetPct - 1.08) * (0.65 + (r.staminaPct / 30) * 0.35);
      }

      const wave = Math.sin(elapsedSec * 0.35 + r.bibNumber * 1.7) * 0.025;
      const aiWatts = Math.max(60, baseAiFtp * (targetPct + wave));
      effectivePower = aiWatts;
      r.powerW = Math.round(aiWatts);
      r.aiIntent = intent;
      r.staminaPct = stepStamina(
        r.staminaPct,
        aiWatts,
        baseAiFtp,
        r.draftFactor,
        dtSec,
        0.92 + (r.ratings.stamina - 65) * 0.015,
        95
      );
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, aiWatts, baseAiFtp, dtSec, r.staminaPct < 30 ? 0.6 : 1.0);
      r.cadenceRpm = Math.round(80 + Math.min(34, (targetPct - 0.6) * 30 - grade * 1.1));
      r.hrBpm = estimateHeartRate(r.hrBpm, aiWatts, baseAiFtp, 194, dtSec);
      inTuck = grade <= -5.0 && r.speedMs > 13.5 && intent !== 'sprint';
      r.effortState = inTuck
        ? 'tuck'
        : intent === 'sprint'
        ? 'sprint'
        : grade > 6.0 && intent === 'attack'
        ? 'standing'
        : 'seated';

      if (!isTT) {
        // Organic seeded staggered lanes with smooth high-speed / steep-climb echelon narrowing
        const baseLane = laneHash(r.bibNumber) * 2 - 1; // -1..+1
        const weave = Math.sin(elapsedSec * 0.22 + r.bibNumber * 2.13) * 0.22;
        const speedNarrow = pelotonSpeedMs > 12.6 ? Math.max(0.38, 1 - (pelotonSpeedMs - 12.6) * 0.14) : 1.0;
        const climbNarrow = grade > 6.0 ? Math.max(0.45, 1 - (grade - 6.0) * 0.11) : 1.0;
        const widthScale = Math.min(speedNarrow, climbNarrow);

        let desiredLat = (baseLane + weave) * 2.9 * widthScale;
        const isLeadoutTrainRider =
          r.isTeammate && !r.isStar && teamOrder === 'leadout' && Boolean(playerRef) && myDistToFinish >= 450;
        if (isLeadoutTrainRider && playerRef) {
          desiredLat = playerRef.lateralOffsetM;
        } else if (r.isTeammate && teamOrder === 'chase' && intent === 'chase') {
          desiredLat = (baseLane * 0.9) * widthScale;
        } else if (intent === 'sprint' || intent === 'attack') {
          desiredLat = (baseLane >= 0 ? 1.55 : -1.55) * Math.max(0.7, widthScale) + Math.sin(elapsedSec * 0.4 + r.bibNumber) * 0.35;
        }
        for (let j = 0; j < riders.length; j++) {
          if (i === j) continue;
          const o = riders[j];
          const dx = Math.abs(o.distanceM - r.distanceM);
          const dy = r.lateralOffsetM - o.lateralOffsetM;
          if (dx < 2.2 && Math.abs(dy) < 0.85) {
            if (isLeadoutTrainRider && o.isTeammate && !o.isStar) {
              desiredLat += dy >= 0 ? 0.08 : -0.08;
            } else {
              desiredLat += dy >= 0 ? 0.52 : -0.52;
            }
          }
        }
        r.targetLateralM = Math.max(-3.05, Math.min(3.05, desiredLat));
        r.lateralOffsetM = Math.max(
          -3.05,
          Math.min(3.05, r.lateralOffsetM + (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 1.8))
        );
      }
    }

    const bikeWeight = r.isPlayer
      ? equipmentStats.bikeWeightKg
      : r.teamCode === 'UAD' || r.teamCode === 'TVL' || r.teamCode === 'RBH'
      ? 6.9
      : 7.5;
    const cdaDelta = r.isPlayer ? equipmentStats.totalCdaDelta : -0.008;
    const crr = r.isPlayer ? equipmentStats.crr : 0.0033;

    const phys = stepRiderPhysics({
      speedMs: r.speedMs,
      powerW: effectivePower,
      riderWeightKg: r.weightKg,
      bikeWeightKg: bikeWeight,
      grade: sample.grade,
      surface: sample.surface,
      altitudeM: sample.position.y,
      baseCda: isTT ? 0.245 : 0.295, // Realistic pro road/TT aerodynamics (400W flat solo ≈ 45 km/h)
      cdaMult: r.isPlayer ? abilitiesMult.cdaMult : 1.0,
      cdaDelta,
      crr,
      draftFactor: r.draftFactor,
      windHeadwindMs: headwindMs,
      inTuck,
      curvatureRadPerM: sample.curvature,
      dtSec,
    });

    // Subtle micro-drafting cohesion ONLY while cruising inside draft (never hold back attacks!)
    let nextSpeed = phys.speedMs;
    if (
      r.isPlayer &&
      !isTT &&
      r.draftFactor >= 0.25 &&
      ctx.playerRawWatts >= calibration.ftp * 0.68 &&
      ctx.playerRawWatts <= calibration.ftp * 1.02
    ) {
      const diff = pelotonSpeedMs - nextSpeed;
      if (diff > 0 && diff < 1.8) {
        nextSpeed += diff * Math.min(1, dtSec * 1.2);
      }
    }

    const prevDist = r.distanceM;
    r.speedMs = nextSpeed;
    r.draftWattsSaved = Math.round(phys.draftWattsSaved);
    r.distanceM += r.speedMs * dtSec;
    r.crankAngleRad = (r.crankAngleRad + (r.cadenceRpm / 60) * Math.PI * 2 * dtSec) % (Math.PI * 2);

    for (let li = 0; li < stage.lines.length; li++) {
      const line = stage.lines[li];
      const lineDist = line.distKm * 1000 * spline.scaleFactor;
      if (prevDist < lineDist && r.distanceM >= lineDist) {
        const key = `${r.id}:${line.id}`;
        if (!ctx.linesCrossed.has(key)) {
          ctx.linesCrossed.add(key);
          const rank = (ctx.lineCrossCounts[line.id] ?? 0) + 1;
          ctx.lineCrossCounts[line.id] = rank;
          if (line.type === 'split') {
            r.splitsSec = { ...(r.splitsSec ?? {}), [line.id]: elapsedSec };
          }
          const pts = line.points[rank - 1] ?? 0;
          if (line.type === 'sprint') r.sprintPoints += pts;
          if (line.type === 'kom') r.komPoints += pts;
          ctx.onLineCrossed?.(line.id, line.label, line.type, r, rank);
        }
      }
    }

    if (r.distanceM >= totalDist) {
      r.distanceM = totalDist;
      r.finished = true;
      r.finishTimeSec = elapsedSec;
      finishedCount++;
      if (stage.format === 'road') {
        const finPts = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1][finishedCount - 1] ?? 0;
        r.sprintPoints += finPts;
      }
    }
  }

  _sortedRiders.length = riders.length;
  for (let i = 0; i < riders.length; i++) _sortedRiders[i] = riders[i];
  _sortedRiders.sort(compareByRank);

  const lead = _sortedRiders[0];
  let breakawayCount = 0;
  let maxBreakDist = 0;
  const pelAnchor = _sortedRiders[Math.min(_sortedRiders.length - 1, Math.floor(_sortedRiders.length * 0.42))] ?? lead;

  for (let i = 0; i < _sortedRiders.length; i++) {
    const r = _sortedRiders[i];
    r.position = i + 1;
    if (i === 0) {
      r.gapToLeaderSec = 0;
    } else if (lead.finished && r.finished) {
      r.gapToLeaderSec = Math.max(0, r.finishTimeSec - lead.finishTimeSec);
    } else {
      const refSpeed = Math.max(4.5, r.speedMs * 0.65 + lead.speedMs * 0.35);
      r.gapToLeaderSec = Math.max(0, (lead.distanceM - r.distanceM) / refSpeed);
    }
    if (!isTT && r.groupLabel === 'Breakaway') {
      breakawayCount++;
      if (r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (ctx.outMetrics) {
    const pelDistOut = pelAnchor?.distanceM ?? 0;
    const refSpeed = Math.max(5, pelAnchor?.speedMs ?? 10);
    ctx.outMetrics.breakawayCount = breakawayCount;
    ctx.outMetrics.maxBreakDist = maxBreakDist;
    ctx.outMetrics.pelotonDist = pelDistOut;
    ctx.outMetrics.pelotonSpeedMs = refSpeed;
    ctx.outMetrics.breakawayGapSec =
      breakawayCount > 0 ? Math.max(0, (maxBreakDist - pelDistOut) / refSpeed) : 0;
  }
}
