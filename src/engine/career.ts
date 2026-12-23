import {
  AbilityKey,
  CareerState,
  CoachObjective,
  ContractOffer,
  EquippedLoadout,
  MiniTourState,
  RaceResultEntry,
  RaceResultRecord,
  RiderCalibration,
  RiderRole,
  StageDefinition,
  TeamTier,
  WorkoutDefinition,
  WorkoutLogRecord,
} from '../types/game';
import { getTeamById, getTeamsByTier, TEAMS_2026 } from '../data/teamsAndRiders';
import { ABILITY_META, getEquipmentById } from '../data/equipmentAndSkills';
import { TDF_MINI_TOUR_STAGES } from '../data/stages';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { buildCalibration } from './physiology';

export const TIER_THRESHOLDS: Record<TeamTier, number> = {
  continental: 0,
  proteam: 140,
  worldtour: 380,
};

export function createInitialCareer(riderName = 'Alex Mercer', nationality = 'DEN'): CareerState {
  const starterLoadout: EquippedLoadout = {
    frame: 'frame-alu-starter',
    wheels: 'wheels-alloy-25',
    helmet: 'helmet-standard',
    drivetrain: 'drive-mech',
  };

  return {
    version: 1,
    riderName,
    nationality,
    age: 19,
    seasonDay: 1,
    seasonNumber: 1,
    seasonTier: 'continental',
    calendarIndex: 0,
    trainingDaysLeft: 2,
    calendarResults: {},
    seasonCompleted: false,
    calibrated: false,
    calibration: buildCalibration(265, 920, 74),
    teamId: 'coloquick',
    contract: null,
    role: 'free_role',
    reputation: 0,
    skillPoints: 0,
    cash: 600,
    freshness: 92,
    fitness: 62,
    managerTrust: 55,
    seasonStandings: {},
    abilities: {
      sprintExplosiveness: 1,
      enduranceTank: 1,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    },
    skillXp: {
      sprintExplosiveness: 0,
      enduranceTank: 0,
      climbingEfficiency: 0,
      pelotonDrafting: 0,
      aeroDescending: 0,
    },
    ownedEquipment: [
      'frame-alu-starter',
      'wheels-alloy-25',
      'helmet-standard',
      'drive-mech',
    ],
    equipped: { ...starterLoadout },
    climbingPreset: { ...starterLoadout },
    aeroPreset: { ...starterLoadout },
    activePreset: 'aero',
    trainerDifficulty: 65,
    distanceScale: 'standard',
    miniTour: null,
    history: [],
    workoutLogs: [],
    wins: 0,
    podiums: 0,
    top10s: 0,
  };
}

export function getUnlockedTier(reputation: number): TeamTier {
  if (reputation >= TIER_THRESHOLDS.worldtour) return 'worldtour';
  if (reputation >= TIER_THRESHOLDS.proteam) return 'proteam';
  return 'continental';
}

export function generateContractOffers(career: CareerState): ContractOffer[] {
  const offers: ContractOffer[] = [];
  const tiers: TeamTier[] = ['continental'];
  if (career.reputation >= 120) tiers.push('proteam');
  if (career.reputation >= 340) tiers.push('worldtour');

  for (const tier of tiers) {
    const teams = getTeamsByTier(tier);
    // Offer a diverse mix of Danish, Norwegian, German, Dutch, Belgian, and French Continental teams
    const pickIds =
      tier === 'continental'
        ? ['coloquick', 'coop-repsol', 'rembe-radnet', 'groupama-conti', 'visma-dev', 'bhs-bornholm']
        : teams.slice(0, 4).map((t) => t.id);

    for (const id of pickIds) {
      const team = teams.find((t) => t.id === id) ?? getTeamById(id);
      if (!team) continue;
      const eligible = career.reputation >= team.minReputation;
      const role: RiderRole =
        !eligible
          ? 'domestique'
          : tier === 'continental' && career.reputation > 90
          ? 'leader'
          : tier === 'proteam' && career.reputation > 260
          ? 'puncheur'
          : 'free_role';
      offers.push({
        id: `offer-${team.id}-s${career.seasonNumber}`,
        teamId: team.id,
        role,
        winBonusPct: role === 'leader' ? 35 : role === 'free_role' ? 25 : 15,
        salaryPerRace: team.baseSalary + (role === 'leader' ? 140 : 0),
        racesPerSeason: 5,
        minReputation: team.minReputation,
        summary: eligible
          ? `${team.shortName} (${team.country}) offers a ${role.replace('_', ' ')} slot on ${team.bikeBrand} bikes.`
          : `Requires ${team.minReputation} UCI Reputation to unlock this seat.`,
        negotiated: false,
      });
    }
  }
  return offers;
}

/**
 * Simple realistic negotiation counter-offer: push for a higher role or bonus.
 */
export function negotiateContractOffer(
  offer: ContractOffer,
  demand: 'higher_bonus' | 'leader_role',
  reputation: number,
  managerTrust = 55
): { offer: ContractOffer; accepted: boolean; message: string } {
  const team = getTeamById(offer.teamId);
  const margin = reputation - team.minReputation;

  if (demand === 'higher_bonus') {
    if (offer.negotiatedBonus) {
      return { offer, accepted: false, message: 'Bonus terms are already closed on this offer.' };
    }
    if (margin >= 15 || team.tier === 'continental') {
      return {
        offer: {
          ...offer,
          winBonusPct: offer.winBonusPct + 12,
          salaryPerRace: Math.round(offer.salaryPerRace * 1.12),
          negotiatedBonus: true,
          negotiated: Boolean(offer.negotiatedRole),
          acceptedCounter: true,
        },
        accepted: true,
        message: `${team.shortName} accepted! +12% win bonus and higher race fee.`,
      };
    }
    return {
      offer: {
        ...offer,
        negotiatedBonus: true,
        negotiated: Boolean(offer.negotiatedRole),
        acceptedCounter: false,
      },
      accepted: false,
      message: `${team.shortName} held firm: earn more reputation before demanding extra cash.`,
    };
  }

  // Leader role demand
  if (offer.negotiatedRole) {
    return { offer, accepted: false, message: 'Team leadership terms are already closed on this offer.' };
  }
  if (margin >= 50 || (team.tier === 'continental' && (reputation >= 60 || managerTrust >= 70))) {
    return {
      offer: {
        ...offer,
        role: 'leader',
        winBonusPct: Math.max(offer.winBonusPct, 32),
        negotiatedRole: true,
        negotiated: Boolean(offer.negotiatedBonus),
        acceptedCounter: true,
      },
      accepted: true,
      message: `${team.shortName} promoted you to Protected Leader!`,
    };
  }
  return {
    offer: {
      ...offer,
      negotiatedRole: true,
      negotiated: Boolean(offer.negotiatedBonus),
      acceptedCounter: false,
    },
    accepted: false,
    message: `${team.shortName} wants to see more results before handing you team leadership.`,
  };
}

export function applyContract(career: CareerState, offer: ContractOffer): CareerState {
  const isFreshSeason =
    (career.calendarIndex ?? 0) === 0 &&
    Object.keys(career.calendarResults ?? {}).length === 0;
  return {
    ...career,
    teamId: offer.teamId,
    role: offer.role,
    contract: offer,
    seasonTier: isFreshSeason ? getTeamById(offer.teamId).tier : career.seasonTier,
  };
}

export function applyCalibration(career: CareerState, cal: RiderCalibration): CareerState {
  return {
    ...career,
    calibrated: true,
    calibration: cal,
  };
}

export function purchaseEquipment(career: CareerState, itemId: string): CareerState {
  if (career.ownedEquipment.includes(itemId)) return equipItem(career, itemId);
  const item = getEquipmentById(itemId);
  if (career.cash < item.price) return career;
  const next: CareerState = {
    ...career,
    cash: career.cash - item.price,
    ownedEquipment: [...career.ownedEquipment, itemId],
  };
  return equipItem(next, itemId);
}

export function equipItem(career: CareerState, itemId: string): CareerState {
  if (!career.ownedEquipment.includes(itemId)) return career;
  const item = getEquipmentById(itemId);
  const equipped = { ...career.equipped, [item.slot]: itemId };
  return {
    ...career,
    equipped,
    aeroPreset: career.activePreset === 'aero' ? { ...equipped } : career.aeroPreset,
    climbingPreset: career.activePreset === 'climbing' ? { ...equipped } : career.climbingPreset,
  };
}

export function switchLoadoutPreset(career: CareerState, preset: 'aero' | 'climbing'): CareerState {
  const target = preset === 'aero' ? career.aeroPreset : career.climbingPreset;
  return {
    ...career,
    activePreset: preset,
    equipped: { ...target },
  };
}

export function upgradeAbility(career: CareerState, key: AbilityKey): CareerState {
  const meta = ABILITY_META.find((a) => a.key === key);
  if (!meta) return career;
  const lvl = career.abilities[key];
  if (lvl >= 5) return career;
  const cost = meta.costs[lvl - 1];
  if (career.skillPoints < cost) return career;
  return {
    ...career,
    skillPoints: career.skillPoints - cost,
    abilities: { ...career.abilities, [key]: lvl + 1 },
  };
}

export function applyRestDay(career: CareerState): CareerState {
  if ((career.trainingDaysLeft ?? 0) <= 0) return career;
  return {
    ...career,
    seasonDay: career.seasonDay + 1,
    trainingDaysLeft: Math.max(0, (career.trainingDaysLeft ?? 0) - 1),
    freshness: Math.min(100, career.freshness + 22),
    fitness: Math.max(40, (career.fitness ?? 62) - 1),
  };
}

export function applyWorkoutCompletion(
  career: CareerState,
  workout: WorkoutDefinition,
  avgWatts: number,
  compliancePct: number,
  durationSec: number
): { career: CareerState; log: WorkoutLogRecord; leveledUp: boolean } {
  if ((career.trainingDaysLeft ?? 0) <= 0) {
    return {
      career,
      leveledUp: false,
      log: {
        id: `wo-${Date.now()}`,
        date: new Date().toISOString(),
        workoutId: workout.id,
        workoutName: workout.name,
        targetSkill: workout.targetSkill,
        avgWatts: Math.round(avgWatts),
        compliancePct: Math.round(compliancePct),
        skillXpGained: 0,
        freshnessDelta: 0,
        durationSec: Math.round(durationSec),
      },
    };
  }

  const earnedXp = Math.max(8, Math.round(workout.skillXp * Math.max(0.4, compliancePct / 100)));
  const currentXp = career.skillXp[workout.targetSkill] + earnedXp;
  let nextLevel = career.abilities[workout.targetSkill];
  let remXp = currentXp;
  let leveledUp = false;
  let bonusSp = Math.max(2, Math.round((compliancePct / 100) * 6));

  if (remXp >= 100 && nextLevel < 5) {
    remXp -= 100;
    nextLevel += 1;
    leveledUp = true;
    bonusSp += 4;
  }

  const fitnessGain = workout.category === 'recovery' ? 2 : 5;
  const nextFitness = Math.min(100, (career.fitness ?? 62) + fitnessGain);

  const log: WorkoutLogRecord = {
    id: `wo-${Date.now()}`,
    date: new Date().toISOString(),
    workoutId: workout.id,
    workoutName: workout.name,
    targetSkill: workout.targetSkill,
    avgWatts: Math.round(avgWatts),
    compliancePct: Math.round(compliancePct),
    skillXpGained: earnedXp,
    freshnessDelta: workout.freshnessDelta,
    durationSec: Math.round(durationSec),
  };

  return {
    log,
    leveledUp,
    career: {
      ...career,
      seasonDay: career.seasonDay + 1,
      trainingDaysLeft: Math.max(0, (career.trainingDaysLeft ?? 0) - 1),
      freshness: Math.max(25, Math.min(100, career.freshness + workout.freshnessDelta)),
      fitness: nextFitness,
      skillPoints: career.skillPoints + bonusSp,
      abilities: { ...career.abilities, [workout.targetSkill]: nextLevel },
      skillXp: { ...career.skillXp, [workout.targetSkill]: remXp },
      workoutLogs: [log, ...career.workoutLogs].slice(0, 40),
    },
  };
}

export function computeRaceRewards(
  stage: StageDefinition,
  position: number,
  objectives: CoachObjective[],
  career: CareerState
): { sp: number; cash: number; rep: number; objSp: number; objCash: number; objRep: number } {
  const tierMult = stage.tier === 'worldtour' ? 2.6 : stage.tier === 'proteam' ? 1.65 : 1.0;

  // Base result reward scaled steeply for Top 10 / Podium / Win
  let baseSp = 6;
  let baseRep = 12;
  let prize = 140;

  if (position === 1) {
    baseSp = 22;
    baseRep = 65;
    prize = 1600;
  } else if (position <= 3) {
    baseSp = 17;
    baseRep = 48;
    prize = 980;
  } else if (position <= 5) {
    baseSp = 14;
    baseRep = 34;
    prize = 680;
  } else if (position <= 10) {
    baseSp = 11;
    baseRep = 24;
    prize = 420;
  } else if (position <= 20) {
    baseSp = 8;
    baseRep = 16;
    prize = 220;
  }

  const salary = career.contract?.salaryPerRace ?? getTeamById(career.teamId).baseSalary;
  const winBonus = position === 1 ? Math.round((prize * (career.contract?.winBonusPct ?? 15)) / 100) : 0;

  let objSp = 0;
  let objCash = 0;
  let objRep = 0;
  for (const o of objectives) {
    if (o.completed) {
      objSp += o.rewardSp;
      objCash += o.rewardCash;
      objRep += o.rewardRep;
    }
  }

  return {
    sp: Math.round(baseSp * tierMult) + objSp,
    cash: salary + Math.round(prize * tierMult) + winBonus + objCash,
    rep: Math.round(baseRep * tierMult) + objRep,
    objSp,
    objCash,
    objRep,
  };
}

const SEASON_POINTS_TABLE = [50, 38, 30, 24, 20, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2];

export function startMiniTour(career: CareerState, stageIds: string[] = TDF_MINI_TOUR_STAGES): CareerState {
  const miniTour: MiniTourState = {
    active: true,
    name: 'Tour de France — Mini Edition',
    stageIds: [...stageIds],
    currentStageIdx: 0,
    standings: {},
  };
  return { ...career, miniTour };
}

export function applyRaceCompletion(
  career: CareerState,
  stage: StageDefinition,
  results: RaceResultEntry[],
  objectives: CoachObjective[],
  maxWatts: number,
  rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number }
): { career: CareerState; record: RaceResultRecord } {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const rewards = computeRaceRewards(stage, player.position, objectives, career);

  // Update Mini-Tour standings if active
  let nextMiniTour = career.miniTour;
  let jerseyEarned: 'yellow' | 'green' | 'polka' | undefined;

  if (nextMiniTour?.active && nextMiniTour.stageIds[nextMiniTour.currentStageIdx] === stage.id) {
    const standings = { ...nextMiniTour.standings };
    for (const r of results) {
      const prev = standings[r.riderId];
      standings[r.riderId] = {
        riderId: r.riderId,
        name: r.name,
        teamId: r.teamId,
        teamCode: r.teamCode,
        isPlayer: r.isPlayer,
        gcTimeSec: (prev?.gcTimeSec ?? 0) + r.timeSec,
        sprintPoints: (prev?.sprintPoints ?? 0) + r.sprintPoints,
        komPoints: (prev?.komPoints ?? 0) + r.komPoints,
        stagesDone: (prev?.stagesDone ?? 0) + 1,
      };
    }

    const list = Object.values(standings);
    const yellow = [...list].sort((a, b) => a.gcTimeSec - b.gcTimeSec)[0];
    const green = [...list].sort((a, b) => b.sprintPoints - a.sprintPoints)[0];
    const polka = [...list].sort((a, b) => b.komPoints - a.komPoints)[0];
    if (yellow?.isPlayer) jerseyEarned = 'yellow';
    else if (green?.isPlayer && green.sprintPoints > 0) jerseyEarned = 'green';
    else if (polka?.isPlayer && polka.komPoints > 0) jerseyEarned = 'polka';

    const doneTour = nextMiniTour.currentStageIdx + 1 >= nextMiniTour.stageIds.length;
    nextMiniTour = {
      ...nextMiniTour,
      standings,
      currentStageIdx: doneTour ? nextMiniTour.currentStageIdx : nextMiniTour.currentStageIdx + 1,
      active: !doneTour,
    };
  }

  // Update Season UCI Standings (top 15 finishers)
  const nextStandings = { ...(career.seasonStandings ?? {}) };
  let seasonPointsEarned = 0;
  const sortedResults = [...results].sort((a, b) => a.position - b.position);
  for (let i = 0; i < Math.min(15, sortedResults.length); i++) {
    const r = sortedResults[i];
    const pts = SEASON_POINTS_TABLE[r.position - 1] ?? 0;
    if (pts <= 0) continue;
    if (r.isPlayer) seasonPointsEarned = pts;
    const prev = nextStandings[r.riderId];
    nextStandings[r.riderId] = {
      riderId: r.riderId,
      name: r.name,
      teamCode: r.teamCode,
      points: (prev?.points ?? 0) + pts,
      wins: (prev?.wins ?? 0) + (r.position === 1 ? 1 : 0),
      isPlayer: Boolean(r.isPlayer || prev?.isPlayer),
    };
  }

  // Manager Trust & Mid-Season Leadership Promotion / Demotion
  const prevTrust = career.managerTrust ?? 55;
  const completedObjCount = objectives.filter((o) => o.completed).length;
  const missedPrimary = objectives.some((o) => o.kind === 'primary' && !o.completed);
  const podiumTrustBonus = player.position <= 3 ? 6 : 0;
  const rawTrustDelta = completedObjCount * 12 + (missedPrimary ? -8 : 0) + podiumTrustBonus;
  const nextTrust = Math.max(0, Math.min(100, prevTrust + rawTrustDelta));
  const trustDelta = nextTrust - prevTrust;

  let nextRole: RiderRole = career.role;
  let nextContract = career.contract;
  let promotedToLeader = false;
  if (
    nextTrust >= 75 &&
    (career.role === 'free_role' || career.role === 'domestique' || career.role === 'puncheur')
  ) {
    nextRole = 'leader';
    promotedToLeader = true;
    if (nextContract) {
      const baseSalary = nextContract.baseSalaryPerRace ?? nextContract.salaryPerRace;
      nextContract = {
        ...nextContract,
        role: 'leader',
        baseSalaryPerRace: baseSalary,
        salaryPerRace: Math.round(baseSalary * 1.15),
      };
    }
  } else if (nextTrust < 35 && career.role === 'leader') {
    nextRole = 'free_role';
    if (nextContract) {
      const revertedSalary =
        nextContract.baseSalaryPerRace ?? Math.round(nextContract.salaryPerRace / 1.15);
      nextContract = {
        ...nextContract,
        role: 'free_role',
        salaryPerRace: revertedSalary,
      };
    }
  }

  // Race fitness gain & freshness cost
  const freshnessCost = stage.biome === 'alpine' ? 18 : 13;
  const nextFreshness = Math.max(30, career.freshness - freshnessCost);
  const freshnessDelta = nextFreshness - career.freshness;
  const prevFitness = career.fitness ?? 62;
  const nextFitness = Math.min(100, prevFitness + 3);
  const fitnessDelta = nextFitness - prevFitness;

  const record: RaceResultRecord = {
    id: `race-${Date.now()}`,
    date: new Date().toISOString(),
    stageId: stage.id,
    stageName: stage.name,
    tier: stage.tier,
    distanceScale: career.distanceScale,
    position: player.position,
    totalRiders: results.length,
    timeSec: Math.round(player.timeSec),
    gapSec: Math.round(player.gapSec),
    avgWatts: Math.round(player.avgWatts),
    maxWatts: Math.round(maxWatts),
    earnedSp: rewards.sp,
    earnedCash: rewards.cash,
    earnedRep: rewards.rep,
    objectivesCompleted: objectives.filter((o) => o.completed).map((o) => o.title),
    jerseyEarned,
    objSp: rewards.objSp,
    objCash: rewards.objCash,
    objRep: rewards.objRep,
    trustDelta,
    seasonPointsEarned,
    freshnessDelta,
    fitnessDelta,
    promotedToLeader,
    ...(rideSummary
      ? {
          avgSpeedKmh: rideSummary.avgSpeedKmh,
          workKj: rideSummary.workKj,
          avgDraftPct: rideSummary.avgDraftPct,
        }
      : {}),
  };

  const cal = getSeasonCalendar(career.seasonTier ?? 'continental');
  const activeEv = cal[career.calendarIndex ?? 0];
  let nextCalIdx = career.calendarIndex ?? 0;
  let nextCalResults = { ...(career.calendarResults ?? {}) };
  let nextSeasonDone = career.seasonCompleted ?? false;

  if (activeEv && activeEv.id === stage.id) {
    nextCalResults[activeEv.id] = {
      eventId: activeEv.id,
      position: player.position,
      completedAt: new Date().toISOString(),
      objectivesCompleted: record.objectivesCompleted,
    };
    if (nextCalIdx + 1 >= cal.length) {
      nextSeasonDone = true;
    } else {
      nextCalIdx += 1;
    }
  }

  return {
    record,
    career: {
      ...career,
      seasonDay: career.seasonDay + 1,
      calendarIndex: nextCalIdx,
      trainingDaysLeft: 2,
      calendarResults: nextCalResults,
      seasonCompleted: nextSeasonDone,
      role: nextRole,
      contract: nextContract,
      freshness: nextFreshness,
      fitness: nextFitness,
      managerTrust: nextTrust,
      seasonStandings: nextStandings,
      reputation: career.reputation + rewards.rep,
      skillPoints: career.skillPoints + rewards.sp,
      cash: career.cash + rewards.cash,
      wins: career.wins + (player.position === 1 ? 1 : 0),
      podiums: career.podiums + (player.position <= 3 ? 1 : 0),
      top10s: career.top10s + (player.position <= 10 ? 1 : 0),
      miniTour: nextMiniTour,
      history: [record, ...career.history].slice(0, 50),
    },
  };
}

export function startNextSeason(career: CareerState): CareerState {
  const nextTier = getUnlockedTier(career.reputation);
  return {
    ...career,
    seasonNumber: career.seasonNumber + 1,
    seasonTier: nextTier,
    calendarIndex: 0,
    trainingDaysLeft: 2,
    calendarResults: {},
    seasonCompleted: false,
    seasonStandings: {},
    freshness: 96,
    fitness: career.fitness ?? 62,
    managerTrust: Math.round((career.managerTrust ?? 55) * 0.5 + 55 * 0.5),
    age: career.age + 1,
  };
}

export function getNextTierProgress(reputation: number): {
  currentTier: TeamTier;
  nextTier: TeamTier | null;
  currentReq: number;
  nextReq: number;
  pct: number;
} {
  if (reputation >= TIER_THRESHOLDS.worldtour) {
    return { currentTier: 'worldtour', nextTier: null, currentReq: TIER_THRESHOLDS.worldtour, nextReq: TIER_THRESHOLDS.worldtour, pct: 100 };
  }
  if (reputation >= TIER_THRESHOLDS.proteam) {
    const pct = Math.round(
      ((reputation - TIER_THRESHOLDS.proteam) / (TIER_THRESHOLDS.worldtour - TIER_THRESHOLDS.proteam)) * 100
    );
    return { currentTier: 'proteam', nextTier: 'worldtour', currentReq: TIER_THRESHOLDS.proteam, nextReq: TIER_THRESHOLDS.worldtour, pct };
  }
  const pct = Math.round((reputation / TIER_THRESHOLDS.proteam) * 100);
  return { currentTier: 'continental', nextTier: 'proteam', currentReq: 0, nextReq: TIER_THRESHOLDS.proteam, pct };
}
