import {
  CareerState,
  LiveRiderSimState,
  ProRider,
  RiderCalibration,
  StageDefinition,
  TeamTier,
} from '../types/game';
import { getRidersByTeam, getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { CourseSpline } from './CourseSpline';
import { computeDraftFactor, stepRiderPhysics } from './physics';
import {
  AbilityMultipliers,
  applyEffectivePower,
  computeAbilityMultipliers,
  computeEquipmentStats,
  estimateHeartRate,
  stepWPrime,
} from './physiology';

export interface RaceFieldConfig {
  stage: StageDefinition;
  career: CareerState;
  spline: CourseSpline;
  seed?: number;
}

/** Deterministic pseudo-random helper so fields behave consistently in tests. */
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Selects real 2026 squads for the stage tier and builds the starting grid (36-48 riders).
 * Includes player's real team (replacing one domestique so squads stay balanced at 6 riders).
 */
export function buildStartList(cfg: RaceFieldConfig): LiveRiderSimState[] {
  const { stage, career } = cfg;
  const rng = seededRandom(cfg.seed ?? 202607);
  const playerTeam = getTeamById(career.teamId ?? 'coloquick');

  // Choose teams for this stage tier (6 teams for Cont/Pro, 8 for WorldTour)
  const tierTeams = getTeamsByTier(stage.tier);
  const targetTeamCount = stage.tier === 'worldtour' ? 8 : 6;
  const chosenTeamIds: string[] = [];

  if (stage.format === 'tt') {
    // Still populate top rivals for live timing comparisons
    chosenTeamIds.push(...tierTeams.slice(0, targetTeamCount).map((t) => t.id));
  } else {
    chosenTeamIds.push(playerTeam.id);
    for (const t of tierTeams) {
      if (t.id !== playerTeam.id && chosenTeamIds.length < targetTeamCount) {
        chosenTeamIds.push(t.id);
      }
    }
    // If player is in a lower tier invited to a higher race, ensure player is in!
    if (chosenTeamIds.length < targetTeamCount) {
      for (const fallback of getTeamsByTier('proteam')) {
        if (!chosenTeamIds.includes(fallback.id) && chosenTeamIds.length < targetTeamCount) {
          chosenTeamIds.push(fallback.id);
        }
      }
    }
  }

  // Baseline difficulty scaled strictly to the player's calibrated 20m FTP & 6s sprint
  const playerFtpWkg = career.calibration.ftp / career.calibration.weightKg;
  const tierBaseScale: Record<TeamTier, number> = {
    continental: 1.02, // Tough neo-pro battle for Top 10!
    proteam: 1.11,     // Demands first upgrades + strong drafting
    worldtour: 1.20,   // Full WorldTour pace — superstars reach ~1.28+ on HC climbs
  };
  const baseScale = tierBaseScale[stage.tier];

  const eq = computeEquipmentStats(career.equipped);
  const riders: LiveRiderSimState[] = [];
  let bib = 1;

  // Player rider
  const playerState: LiveRiderSimState = {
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
    ratings: {
      flat: 70,
      mountain: 70,
      hills: 70,
      sprint: 70,
      accel: 70,
      tt: 70,
      cobbles: 70,
      stamina: 70,
      recovery: 70,
    },
    weightKg: career.calibration.weightKg,
    distanceM: 0,
    lateralOffsetM: 0,
    targetLateralM: 0,
    speedMs: stage.format === 'tt' ? 1.5 : 4.0,
    powerW: 0,
    cadenceRpm: 0,
    hrBpm: 92,
    wPrimeJ: career.calibration.wPrimeMax * computeAbilityMultipliers(career.abilities).wPrimeMaxMult,
    wPrimeMaxJ: career.calibration.wPrimeMax * computeAbilityMultipliers(career.abilities).wPrimeMaxMult,
    draftFactor: 0,
    draftWattsSaved: 0,
    gradePct: 0,
    surface: 'asphalt',
    effortState: 'seated',
    groupLabel: stage.format === 'tt' ? 'Solo' : 'Peloton',
    finished: false,
    finishTimeSec: 0,
    sprintPoints: 0,
    komPoints: 0,
    crankAngleRad: 0,
    position: 1,
    gapToLeaderSec: 0,
    bikeColor: eq.frameColorHex,
    rimDepthMm: eq.rimDepthMm,
    helmetColor: eq.helmetColorHex,
    breakawayTimeSec: 0,
    splitsSec: {},
  };

  riders.push(playerState);

  for (const tid of chosenTeamIds) {
    const team = getTeamById(tid);
    const squad: ProRider[] = getRidersByTeam(tid);
    // Replace 6th rider on player's team in road races so total stays crisp
    const pick =
      tid === playerTeam.id && stage.format === 'road' ? squad.slice(0, 5) : squad.slice(0, 6);

    for (const pr of pick) {
      // Scale rider W/kg relative to player's calibrated FTP & PCM ratings (50..85)
      const ratingFactor = getTerrainRatingAverage(pr, stage);
      // 70 rating ~ baseScale, 85 rating ~ baseScale + 0.12
      const riderScale = baseScale + (ratingFactor - 71) * 0.0085 + (rng() - 0.5) * 0.03;

      const aiWPrimeMax = 15000 + (pr.ratings.accel - 55) * 420;
      const startRow = riders.length;
      const rowIdx = Math.floor(startRow / 6);
      const colIdx = (startRow % 6) - 2.5;

      // In TT format, AI riders are staggered conceptually via virtual distance starting together on spline
      const initDist = stage.format === 'tt' ? 0 : Math.max(0, 12 - rowIdx * 2.4);
      const initLat = stage.format === 'tt' ? (colIdx * 0.7) : colIdx * 1.05;

      // Avoid clipping directly on player
      const safeDist = initDist === 0 ? 1.5 : initDist;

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
        distanceM: stage.format === 'tt' ? 0 : safeDist,
        lateralOffsetM: initLat,
        targetLateralM: initLat,
        speedMs: stage.format === 'tt' ? 1.5 : 4.0,
        powerW: Math.round(playerFtpWkg * pr.weightKg * 0.7),
        cadenceRpm: 88,
        hrBpm: 95,
        wPrimeJ: aiWPrimeMax,
        wPrimeMaxJ: aiWPrimeMax,
        draftFactor: 0,
        draftWattsSaved: 0,
        gradePct: 0,
        surface: 'asphalt',
        effortState: 'seated',
        groupLabel: stage.format === 'tt' ? 'Solo' : 'Peloton',
        finished: false,
        finishTimeSec: 0,
        sprintPoints: 0,
        komPoints: 0,
        crankAngleRad: rng() * Math.PI * 2,
        position: riders.length + 1,
        gapToLeaderSec: 0,
        bikeColor: team.kit.bike,
        rimDepthMm: team.tier === 'worldtour' ? 50 : team.tier === 'proteam' ? 40 : 28,
        helmetColor: team.kit.helmet,
        aiIntent: pr.role === 'domestique' ? 'cruise' : 'cruise',
        aiScale: Math.max(0.84, Math.min(1.36, riderScale)),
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

export interface PelotonStepContext {
  riders: LiveRiderSimState[];
  spline: CourseSpline;
  stage: StageDefinition;
  calibration: RiderCalibration;
  abilitiesMult: AbilityMultipliers;
  equipmentStats: ReturnType<typeof computeEquipmentStats>;
  freshness: number;
  elapsedSec: number;
  dtSec: number;
  playerRawWatts: number;
  playerCadenceRpm: number;
  playerHrBpm: number;
  playerLateralSteer: number; // -1..1
  linesCrossed: Set<string>;
  onLineCrossed?: (lineId: string, label: string, type: string, rider: LiveRiderSimState, rankAtLine: number) => void;
  lineCrossCounts: Record<string, number>;
}

/**
 * Advances every rider in the peloton one deterministic physics & AI step.
 */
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

  // Sort copy for group detection & peloton center calculation
  const sortedByDist = [...riders].sort((a, b) => b.distanceM - a.distanceM);
  const leaderDist = sortedByDist[0]?.distanceM ?? 0;

  // Find median peloton reference distance (around P12-P20)
  const pelotonAnchorIdx = Math.min(sortedByDist.length - 1, Math.floor(sortedByDist.length * 0.38));
  const pelotonDist = sortedByDist[pelotonAnchorIdx]?.distanceM ?? leaderDist;

  // Assign dynamic group labels
  for (let i = 0; i < sortedByDist.length; i++) {
    const r = sortedByDist[i];
    if (isTT) {
      r.groupLabel = 'Solo';
    } else if (r.distanceM > pelotonDist + 65 && i < 8) {
      r.groupLabel = 'Breakaway';
    } else if (r.distanceM > pelotonDist + 24 && i < 14) {
      r.groupLabel = 'Chase';
    } else if (r.distanceM < pelotonDist - 45) {
      r.groupLabel = 'Dropped';
    } else {
      r.groupLabel = 'Peloton';
    }
  }

  // Decide breakaway candidates in early road race
  const raceProgress = Math.min(1, leaderDist / Math.max(1, totalDist));
  const distToFinish = Math.max(0, totalDist - leaderDist);

  // Track whether anyone is contesting upcoming intermediate sprint/KOM
  const upcomingLine = stage.lines.find(
    (l) => (l.type === 'sprint' || l.type === 'kom') && l.distKm * 1000 * spline.scaleFactor > leaderDist - 60 && l.distKm * 1000 * spline.scaleFactor - leaderDist < 420
  );

  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.finished) {
      r.speedMs = Math.max(0, r.speedMs - 3.0 * dtSec);
      r.powerW = 0;
      r.cadenceRpm = Math.max(0, r.cadenceRpm - 40 * dtSec);
      continue;
    }

    const sample = spline.sampleAtDistance(r.distanceM);
    r.gradePct = sample.gradePct;
    r.surface = sample.surface;

    // Wind projection against course heading
    const windRad = (stage.windDirectionDeg * Math.PI) / 180;
    const headwindMs = stage.windSpeedMs * Math.cos(sample.headingRad - windRad);

    // Slipstream draft factor
    const draftBonus = r.isPlayer ? abilitiesMult.draftBonusAdd : 0.015;
    r.draftFactor = computeDraftFactor(r.distanceM, r.lateralOffsetM, riders, r.id, draftBonus, isTT);

    let effectivePower = 0;
    let inTuck = false;

    if (r.isPlayer) {
      const targetLat = r.targetLateralM + ctx.playerLateralSteer * 3.0 * dtSec;
      r.targetLateralM = Math.max(-3.6, Math.min(3.6, targetLat));
      // Smoothly move to target lateral position
      r.lateralOffsetM += (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 4.2);

      // Apply W' gating for above-FTP player effort (gentle realism so empty tank slows sprint)
      let rawW = Math.max(0, ctx.playerRawWatts);
      if (rawW > calibration.ftp * 1.15 && r.wPrimeJ <= 200) {
        rawW = Math.min(rawW, calibration.ftp * 1.04);
      }

      effectivePower = applyEffectivePower(
        rawW,
        calibration.ftp,
        sample.gradePct,
        abilitiesMult,
        freshness
      );
      r.powerW = Math.round(ctx.playerRawWatts);
      r.cadenceRpm = rawW < 15 ? 0 : ctx.playerCadenceRpm > 0 ? ctx.playerCadenceRpm : Math.round(72 + Math.min(40, (rawW / Math.max(1, calibration.ftp)) * 22 - sample.gradePct * 1.4));
      r.hrBpm = ctx.playerHrBpm > 0 ? ctx.playerHrBpm : estimateHeartRate(r.hrBpm, rawW, calibration.ftp, calibration.maxHr, dtSec);
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, rawW, calibration.ftp, dtSec, abilitiesMult.wPrimeRecoveryMult);

      inTuck = sample.gradePct <= -4.5 && rawW < 140 && r.speedMs > 12;
      r.effortState = inTuck
        ? 'tuck'
        : rawW > calibration.ftp * 1.55
        ? 'sprint'
        : sample.gradePct > 5.5 && r.cadenceRpm > 0 && r.cadenceRpm < 76
        ? 'standing'
        : 'seated';

      if (r.groupLabel === 'Breakaway') {
        r.breakawayTimeSec = (r.breakawayTimeSec ?? 0) + dtSec;
      }
    } else {
      // Tactical AI rider decision
      const aiScale = r.aiScale ?? 1.0;
      const baseAiFtp = playerFtpWkg * r.weightKg * aiScale;
      let targetPct = 0.86;
      let intent: LiveRiderSimState['aiIntent'] = 'cruise';

      const grade = sample.gradePct;
      const myDistToFinish = totalDist - r.distanceM;

      if (isTT) {
        targetPct = 0.99 + (r.ratings.tt - 70) * 0.0055;
        if (myDistToFinish < 1200) targetPct += 0.08;
        if (grade > 4) targetPct += 0.05;
        intent = 'cruise';
      } else {
        // Early breakaway selection (first 38% of stage, non-stars / puncheurs)
        const isEarlyBreakCandidate = !r.isStar && r.role !== 'sprinter' && r.bibNumber % 7 === 3;
        if (isEarlyBreakCandidate && raceProgress > 0.04 && raceProgress < 0.62 && r.wPrimeJ > r.wPrimeMaxJ * 0.35) {
          targetPct = 1.02;
          intent = 'break';
        }

        // Steep climb pacing & star attacks
        if (grade >= 5.5) {
          const climbSkill = (r.ratings.mountain - 70) * 0.011;
          targetPct = 0.94 + climbSkill;
          if (r.isStar && grade >= 7.2 && raceProgress > 0.45 && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
            targetPct += 0.14;
            intent = 'attack';
          } else if (myDistToFinish < 1500 && r.wPrimeJ > r.wPrimeMaxJ * 0.15) {
            targetPct += 0.12;
            intent = 'attack';
          }
        }

        // Cobbles effort
        if (sample.surface === 'cobbles') {
          targetPct += (r.ratings.cobbles - 70) * 0.006 + 0.04;
        }

        // Intermediate Sprint / KOM contest
        if (upcomingLine) {
          const distToLine = upcomingLine.distKm * 1000 * spline.scaleFactor - r.distanceM;
          if (distToLine > 0 && distToLine < 260) {
            if (upcomingLine.type === 'sprint' && r.role === 'sprinter' && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
              targetPct = 1.48;
              intent = 'sprint';
            } else if (upcomingLine.type === 'kom' && (r.role === 'climber' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.24;
              intent = 'attack';
            }
          }
        }

        // Finale: leadout trains (3 km -> 450 m) and full sprint (< 450 m)
        if (myDistToFinish < 3000 && myDistToFinish >= 450) {
          if (r.role === 'domestique') {
            targetPct = Math.max(targetPct, 1.07);
            intent = 'leadout';
          } else if (r.role === 'sprinter' || r.role === 'leader') {
            targetPct = Math.max(targetPct, 0.99);
          }
        } else if (myDistToFinish < 450 && r.wPrimeJ > 600) {
          if (stage.biome === 'alpine') {
            const kick = 1.18 + (r.ratings.accel - 65) * 0.009;
            targetPct = Math.max(targetPct, kick);
            intent = 'attack';
          } else {
            const sprintMult = 1.45 + (r.ratings.sprint - 68) * 0.022;
            targetPct = Math.max(targetPct, sprintMult);
            intent = 'sprint';
          }
        }

        // Peloton elastic chasing when a breakaway is out too far late in race
        if (intent === 'cruise' && r.role === 'domestique' && distToFinish < 4500 && leaderDist - pelotonDist > 85) {
          targetPct = Math.max(targetPct, 1.04);
          intent = 'chase';
        }

        // Smooth rubber-banding if AI falls behind in flat peloton (keeps pack realistic without teleporting)
        if (r.groupLabel === 'Peloton' && intent === 'cruise') {
          const offset = r.distanceM - pelotonDist;
          if (offset < -16) targetPct += 0.07;
          else if (offset > 18) targetPct -= 0.1;
        }
      }

      // Slight fatigue damping when AI drains W'
      if (targetPct > 1.05 && r.wPrimeJ < 400) {
        targetPct = 0.97;
      }

      // Subtle cadence oscillation so riders feel alive
      const wave = Math.sin(elapsedSec * 0.35 + r.bibNumber * 1.7) * 0.03;
      const aiWatts = Math.max(60, baseAiFtp * (targetPct + wave));
      effectivePower = aiWatts;
      r.powerW = Math.round(aiWatts);
      r.aiIntent = intent;
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, aiWatts, baseAiFtp, dtSec, 1.0);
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

      // Smooth lateral lane steering (draft behind teammates/leaders, spread across road)
      if (!isTT) {
        const laneSeed = ((r.bibNumber * 19) % 13) - 6; // -6..+6
        let desiredLat = (laneSeed / 6) * 3.1;
        if (intent === 'sprint' || intent === 'attack') {
          desiredLat = (laneSeed >= 0 ? 1.8 : -1.8) + Math.sin(elapsedSec * 0.4 + r.bibNumber) * 0.4;
        }
        // Gentle lateral repulsion from immediate neighbors to avoid clipping
        for (let j = 0; j < riders.length; j++) {
          if (i === j) continue;
          const o = riders[j];
          const dx = Math.abs(o.distanceM - r.distanceM);
          const dy = r.lateralOffsetM - o.lateralOffsetM;
          if (dx < 2.2 && Math.abs(dy) < 0.82) {
            desiredLat += (dy >= 0 ? 0.55 : -0.55);
          }
        }
        r.targetLateralM = Math.max(-3.5, Math.min(3.5, desiredLat));
        r.lateralOffsetM += (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 1.8);
      }
    }

    const bikeWeight = r.isPlayer ? equipmentStats.bikeWeightKg : r.teamCode === 'UAD' || r.teamCode === 'TVL' || r.teamCode === 'RBH' ? 6.9 : 7.5;
    const cdaDelta = r.isPlayer ? equipmentStats.totalCdaDelta : -0.01;
    const crr = r.isPlayer ? equipmentStats.crr : 0.0034;

    const phys = stepRiderPhysics({
      speedMs: r.speedMs,
      powerW: effectivePower,
      riderWeightKg: r.weightKg,
      bikeWeightKg: bikeWeight,
      grade: sample.grade,
      surface: sample.surface,
      altitudeM: sample.position.y,
      baseCda: isTT ? 0.255 : 0.315,
      cdaMult: r.isPlayer ? abilitiesMult.cdaMult : 1.0,
      cdaDelta,
      crr,
      draftFactor: r.draftFactor,
      windHeadwindMs: headwindMs,
      inTuck,
      curvatureRadPerM: sample.curvature,
      dtSec,
    });

    const prevDist = r.distanceM;
    r.speedMs = phys.speedMs;
    r.draftWattsSaved = Math.round(phys.draftWattsSaved);
    r.distanceM += r.speedMs * dtSec;

    // Advance crank angle strictly from cadence RPM (1 rev = 2*PI rad)
    r.crankAngleRad = (r.crankAngleRad + (r.cadenceRpm / 60) * Math.PI * 2 * dtSec) % (Math.PI * 2);

    // Check intermediate Sprint / KOM / Split lines
    for (const line of stage.lines) {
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

    // Check Finish
    if (r.distanceM >= totalDist) {
      r.distanceM = totalDist;
      r.finished = true;
      r.finishTimeSec = elapsedSec;
      // Award finish sprint points on flat/boulevard/hills stages
      const finishedCount = riders.filter((x) => x.finished).length;
      if (stage.format === 'road') {
        const finPts = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1][finishedCount - 1] ?? 0;
        r.sprintPoints += finPts;
      }
    }
  }

  // Recompute race positions and time gaps
  const ranked = [...riders].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distanceM - a.distanceM;
  });

  const lead = ranked[0];
  for (let i = 0; i < ranked.length; i++) {
    const r = ranked[i];
    r.position = i + 1;
    if (i === 0) {
      r.gapToLeaderSec = 0;
    } else if (lead.finished && r.finished) {
      r.gapToLeaderSec = Math.max(0, r.finishTimeSec - lead.finishTimeSec);
    } else {
      const refSpeed = Math.max(4.5, r.speedMs * 0.65 + lead.speedMs * 0.35);
      r.gapToLeaderSec = Math.max(0, (lead.distanceM - r.distanceM) / refSpeed);
    }
  }
}
