import { frameColor } from './upgrades';
import { asRider, joinsChase, protegeReserve } from './protege';
import { SignatureMoment, SignatureState, stepSignature } from './signature';
import * as THREE from 'three';
import {
  CareerState,
  LiveRiderSimState,
  Protege,
  ProRider,
  RiderCalibration,
  RiderRole,
  StageDefinition,
  Team,
  TeamOrder,
  TeamTier,
} from '../types/game';
import { getPaveSectors } from '../data/stages';
import { getRidersByTeam, getTeamById, getTeamsByTier, TEAMS_2026 } from '../data/teamsAndRiders';
import { CourseSample, CourseSpline } from './CourseSpline';
import { rankTourGc } from './career';
import { GapClock } from './gapClock';
import { planCoursePacing, sustainableFtpPct, terrainShiftPct } from './pacing';
import { computeFieldDraft, stepRiderPhysics } from './physics';
import { dayForm, PlotKind } from './racePlot';
import { climbExtra, stepClimbPlay } from './climbPlay';
import { createPunch, punchAccel, punchShelter, stepPunch } from './playerPunch';
import {
  AbilityMultipliers,
  applyEffectivePower,
  computeAbilityMultipliers,
  computeEquipmentStats,
  estimateHeartRate,
  stepStamina,
  stepWPrime,
} from './physiology';
import {
  attachRaceDirector,
  directRace,
  getRaceDirector,
  MOVE_ATTACK,
  MOVE_NONE,
  MOVE_SIT_UP,
  offBackLimitM,
  RaceDirector,
  say,
  surname,
} from './raceDirector';
import { hasTrain, isInTrain, stepRivalTrains, trainLane } from './rivalTrains';
import { seasonLeaderId } from './seasonGoals';
import { sprintGoDistanceM } from './sprintCoach';
import { createTourPlay } from './tourPlay';
import { CHASE_DUTY_COST, energyState, LEADOUT_DUTY_COST, kickLegs, leadoutLegs, riderEnergyPct, settleReserve, workingLegs } from './teamEnergy';

export interface RaceFieldConfig {
  stage: StageDefinition;
  career: CareerState;
  spline: CourseSpline;
  seed?: number;
  /** Settles the kind of day, for tests. */
  plot?: PlotKind;
  /** The team rode together before this race: one more man answers 2 Chase, and all have a bigger punch reserve. */
  teamDay?: boolean;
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
let _breakSlots = new Int16Array(64);
/** Positions of the field as flat arrays, kept in step with the riders through the tick. */
let _distM = new Float64Array(64);
let _latM = new Float64Array(64);
/** Closer to the line than this a jump gives speed but no shelter. */
const PUNCH_SHELTER_TO_GO_M = 900;
/** In the last metres of a race nobody rides through a wheel in front of him: he has to come round it first. */
const BOXED_TO_GO_M = 300;
/** With fewer men than this ahead of him there is room at the front. */
const BOXED_MIN_AHEAD = 6;
const BOXED_AHEAD_M = 25;
const BOXED_SIDE_M = 0.45;
const BOXED_REACH_M = 3;
/** Wheel to wheel, and how much faster he may close in per metre of room that is left. */
const BOXED_CONTACT_M = 1.6;
const BOXED_CLOSING = 2.5;
/** There is always a little room to squeeze by. */
const BOXED_SQUEEZE_MS = 0.9;
const BOXED_BRAKE_MS2 = 2;

/** The speed a rider can have with this wheel in front of him. Infinity when it is not in his way. */
export function boxedSpeedMs(aheadM: number, sideM: number, wheelMs: number): number {
  if (aheadM < 0.3 || aheadM > BOXED_REACH_M || Math.abs(sideM) > BOXED_SIDE_M) return Infinity;
  return wheelMs + BOXED_SQUEEZE_MS + Math.max(0, aheadM - BOXED_CONTACT_M) * BOXED_CLOSING;
}
const _train: number[] = [];
let _passDir = 0;
let _passBlockerId: string | null = null;
let _draftTargetId: string | null = null;

/** Points at the finish line of a road stage, by finishing position. */
const FINISH_POINTS = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

const _teamTierMap = new Map<string, TeamTier>();
for (let i = 0; i < TEAMS_2026.length; i++) {
  _teamTierMap.set(TEAMS_2026[i].id, TEAMS_2026[i].tier);
}

/** Share of flat races that start with the break already up the road. */
const OPENING_BREAK_CHANCE = 0.15;

/** `preBreakaway` settles it for a stage; otherwise the race seed does, on flat stages only. */
function hasOpeningBreak(stage: StageDefinition, roll: number): boolean {
  if (stage.format === 'tt') return false;
  if (stage.preBreakaway !== undefined) return stage.preBreakaway;
  return (stage.biome === 'coastal' || stage.biome === 'boulevard') && roll < OPENING_BREAK_CHANCE;
}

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

/** Gives every rider the same fields from the start, which keeps the race loop fast. */
const UNSET_RIDER_FIELDS: Partial<LiveRiderSimState> = {
  jerseyOverride: 'none', powerCapped: false, aiIntent: undefined, aiScale: undefined, aiFatigue: undefined, isBreakawayRider: undefined,
  staminaCapPct: undefined, isSpent: undefined, sprintLaunchSec: undefined, leadoutPeelSide: undefined, leadoutLegs: undefined,
  isChasePulling: undefined, isHelpingPlayer: undefined, breakawayTimeSec: undefined, splitsSec: undefined, ttPacePct: undefined, linePlace: 1,
};

export interface StartListEntry {
  team: Team;
  rider: ProRider;
  isTeammate: boolean;
}

/** Everyone the player will line up against. Shared by the race and by screens that preview it. */
export function selectStartListEntries(stage: StageDefinition, playerTeamId: string | null, protege: Protege | null = null): StartListEntry[] {
  const playerTeam = getTeamById(playerTeamId ?? 'coloquick');
  const tierTeams = getTeamsByTier(stage.tier);
  const targetTeamCount = stage.tier === 'proteam' ? 6 : 7;
  const teams: Team[] = [];

  if (stage.format === 'tt') {
    teams.push(...tierTeams.slice(0, targetTeamCount));
  } else {
    teams.push(playerTeam);
    for (const t of tierTeams) {
      if (t.id !== playerTeam.id && teams.length < targetTeamCount) teams.push(t);
    }
  }

  const entries: StartListEntry[] = [];
  for (const team of teams) {
    const isTeammate = team.id === playerTeam.id && stage.format === 'road';
    const squad = getRidersByTeam(team.id).slice(0, isTeammate ? 5 : 6);
    if (isTeammate && protege && squad.length > 0) squad[squad.length - 1] = asRider(protege, squad[squad.length - 1]);
    for (const rider of squad) entries.push({ team, rider, isTeammate });
  }
  return entries;
}

/** On a long climbing course a rider with a big engine rides away from a Continental field that keeps up with him on a short one. */
const LONG_CLIMB_SCALE = 0.04;

/**
 * Selects real 2026 squads strictly matching the stage tier (8 Cont / 6 Pro / 8 WT = 36-48 riders).
 * In road races, the player starts mid-pack with rolling peloton speed so drafting engages from second 1!
 */
export function buildStartList(cfg: RaceFieldConfig): LiveRiderSimState[] {
  const { stage, career } = cfg;
  const rng = seededRandom(cfg.seed ?? 202607);
  // Its own stream, so a good day does not depend on who else is on the start list
  const formRng = seededRandom((cfg.seed ?? 202607) * 3571 + 29);
  for (let k = 0; k < 4; k++) formRng();
  const playerTeam = getTeamById(career.teamId ?? 'coloquick');

  const playerFtpWkg = fieldFtpWkg(career.calibration.ftp / career.calibration.weightKg);
  const tierBaseScale: Record<TeamTier, number> = {
    continental: 0.99, // Natural, competitive Top-10 battle in the draft!
    proteam: 1.07,     // Demands first upgrades + strong drafting
    worldtour: 1.15,   // Full WorldTour pace — superstars reach ~1.25+ on HC climbs
  };
  const isClimbing = stage.format !== 'tt' && (stage.biome === 'hills' || stage.biome === 'alpine');
  const baseScale = tierBaseScale[stage.tier] + (stage.tier === 'continental' && isClimbing ? LONG_CLIMB_SCALE * Math.max(0, Math.min(1, (cfg.spline.totalLengthM - 7000) / 13000)) : 0);
  const eq = computeEquipmentStats(career.equipped);
  const riders: LiveRiderSimState[] = [];
  const addRider = (r: LiveRiderSimState) => riders.push({ ...UNSET_RIDER_FIELDS, ...r });
  let bib = 1;

  const isTT = stage.format === 'tt';
  const startSpeed = isTT ? 7.5 : 9.6; // ~34.5 km/h rolling road start
  const playerStartDist = isTT ? 0 : 12.0; // Mid-pack! Surrounded by wheels ahead & behind

  const coursePlan = planCoursePacing(stage, cfg.spline, career.calibration, eq.bikeWeightKg);
  const ttBasePct = coursePlan.key && isTT ? sustainableFtpPct(coursePlan.key.durationSec) : 1;

  const playerWPrime = career.calibration.wPrimeMax * computeAbilityMultipliers(career.abilities).wPrimeMaxMult;

  addRider({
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
    bikeColor: frameColor(career, eq.frameColorHex),
    rimDepthMm: eq.rimDepthMm,
    helmetColor: eq.helmetColorHex,
    breakawayTimeSec: 0,
    splitsSec: {},
  });

  for (const { team, rider: pr, isTeammate } of selectStartListEntries(stage, playerTeam.id, career.protege)) {
    const ratingFactor = getTerrainRatingAverage(pr, stage);
    const riderScale = baseScale + (ratingFactor - 71) * 0.0085 + (rng() - 0.5) * 0.03;
    const aiWPrimeMax = (15000 + (pr.ratings.accel - 55) * 420) * (cfg.teamDay && isTeammate ? TEAM_DAY_RESERVE : 1) * (career.protege?.id === pr.id ? protegeReserve(career.protege) : 1);
    const startSlot = riders.length;
    const rowIdx = Math.floor(startSlot / 6); // 0..7
    const colIdx = (startSlot % 6) - 2.5;

    // Pack centered around playerStartDist (12m), spanning roughly 3m..24m
    const initDist = isTT ? 0 : Math.max(2, 23 - rowIdx * 2.9);
    const safeDist = !isTT && Math.abs(initDist - playerStartDist) < 1.1 && Math.abs(colIdx * 1.1) < 0.7
      ? initDist + 2.2
      : initDist;
    const initLat = isTT ? (startSlot % 2 === 0 ? 1.5 : -1.5) : Math.max(-2.9, Math.min(2.9, colIdx * 1.05 + (rng() - 0.5) * 0.35));
    const initCrank = rng() * Math.PI * 2;

    addRider({
      id: pr.id,
      name: pr.name,
      teamId: team.id,
      teamCode: team.code,
      isPlayer: false,
      isTeammate,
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
      aiScale: Math.max(0.82, Math.min(1.34, riderScale * (isTT ? 1 : dayForm(formRng, Boolean(pr.isStar))))),
      aiFatigue: 0,
      isBreakawayRider: false,
      splitsSec: {},
      ttPacePct: isTT ? ttBasePct * (TT_PAR_PCT[stage.tier] + ttSpecialism(pr.ratings.tt, stage.tier) + (rng() - 0.5) * TT_DAY_FORM) : undefined,
    });
  }

  // Drawn apart from the rest, so the start list of a seed stays what it was
  if (isTT) dealTtPacing(riders, cfg.seed ?? 202607);

  if (!isTT) {
    const raceRng = seededRandom((cfg.seed ?? 202607) * 7919 + 13);
    for (let k = 0; k < 4; k++) raceRng(); // neighbouring seeds start out alike
    const openingBreak = hasOpeningBreak(stage, raceRng());
    const preferred = riders.filter(
      (r) => !r.isPlayer && !r.isTeammate && !r.isStar && r.role !== 'sprinter'
    );
    const fallback = riders.filter((r) => !r.isPlayer && !r.isTeammate && !r.isStar);
    const breakSelected: LiveRiderSimState[] = [];
    const seenTeams = new Set<string>();

    // Prefer 4 riders from distinct rival teams first for realistic breakaway representation
    for (const cand of preferred) {
      if (breakSelected.length >= 4) break;
      if (!seenTeams.has(cand.teamId)) {
        seenTeams.add(cand.teamId);
        breakSelected.push(cand);
      }
    }
    for (const cand of preferred) {
      if (breakSelected.length >= 4) break;
      if (!breakSelected.includes(cand)) {
        breakSelected.push(cand);
      }
    }
    for (const cand of fallback) {
      if (breakSelected.length >= 4) break;
      if (!breakSelected.includes(cand)) {
        breakSelected.push(cand);
      }
    }

    const breakLeadM = Math.min(360, Math.max(210, cfg.spline.totalLengthM * 0.045));
    if (openingBreak) {
      for (let k = 0; k < breakSelected.length; k++) {
        const br = breakSelected[k];
        br.isBreakawayRider = true;
        const bDist = playerStartDist + breakLeadM - k * 2.2;
        const bLat = -0.35 + (k % 2) * 0.3;
        br.distanceM = bDist;
        br.prevDistanceM = bDist;
        br.lateralOffsetM = bLat;
        br.prevLateralOffsetM = bLat;
        br.targetLateralM = bLat;
        br.speedMs = 9.9;
        br.groupLabel = 'Breakaway';
        br.aiIntent = 'break';
        br.draftFactor = k === 0 ? 0 : 0.36;
      }
    }

    if (openingBreak && breakSelected.length > 0) {
      const ranked = [...riders].sort(compareByDistDesc);
      const leadDist = ranked[0]?.distanceM ?? 0;
      const leadSpeed = Math.max(5, ranked[0]?.speedMs ?? startSpeed);
      for (let i = 0; i < ranked.length; i++) {
        ranked[i].position = i + 1;
        ranked[i].gapToLeaderSec =
          i === 0
            ? 0
            : Math.max(0, (leadDist - ranked[i].distanceM) / Math.max(4.5, ranked[i].speedMs * 0.65 + leadSpeed * 0.35));
      }
    }
    const director = attachRaceDirector(riders, stage, openingBreak, raceRng, cfg.spline.totalLengthM, cfg.plot, stage.isTourStage && career.miniTour?.active ? createTourPlay(riders, rankTourGc(career.miniTour)) : null, career.rival?.riderId);
    director.extraChasers = (cfg.teamDay ? 1 : 0) + (joinsChase(career.protege) ? 1 : 0);
    for (const { climb, target } of coursePlan.climbs) {
      director.climbs.push({ startM: climb.startM, endM: climb.endM, effort: climb.isToFinish ? sustainableFtpPct(target.durationSec) : 1 + (sustainableFtpPct(target.durationSec) - 1) * EARLY_CLIMB_SHARE, isToFinish: climb.isToFinish });
    }
  }

  return riders;
}

/** Tour jerseys come first; whoever has none may wear the season leader's. */
export function getTourJerseyForRider(
  riderId: string,
  career: CareerState
): 'none' | 'yellow' | 'green' | 'polka' | 'leader' {
  const without = seasonLeaderId(career) === riderId ? 'leader' : 'none';
  if (!career.miniTour?.active) return without;
  const entries = rankTourGc(career.miniTour);
  if (entries.length === 0 || entries[0].stagesDone === 0) return without;

  if (entries[0].riderId === riderId) return 'yellow';

  const greenLeader = [...entries].sort((a, b) => b.sprintPoints - a.sprintPoints)[0];
  if (greenLeader && greenLeader.sprintPoints > 0 && greenLeader.riderId === riderId) return 'green';

  const polkaLeader = [...entries].sort((a, b) => b.komPoints - a.komPoints)[0];
  if (polkaLeader && polkaLeader.komPoints > 0 && polkaLeader.riderId === riderId) return 'polka';

  return without;
}

function getTerrainRatingAverage(pr: ProRider, stage: StageDefinition): number {
  const s = pr.ratings;
  if (stage.format === 'tt') return s.tt * 0.72 + s.flat * 0.18 + s.stamina * 0.1;
  if (stage.biome === 'alpine') return s.mountain * 0.65 + s.stamina * 0.2 + s.hills * 0.15;
  if (stage.biome === 'hills') return s.hills * 0.55 + s.mountain * 0.2 + s.accel * 0.15 + s.stamina * 0.1;
  if (stage.biome === 'boulevard') return s.flat * 0.4 + s.sprint * 0.35 + s.cobbles * 0.15 + s.stamina * 0.1;
  return s.flat * 0.42 + s.cobbles * 0.32 + s.sprint * 0.16 + s.stamina * 0.1;
}

/**
 * Time trials: every AI rider plans the same way the player's target is planned, for the time the course
 * takes. Specialists come out on top through
 * their rating; good and bad days do the rest.
 */
const TT_PAR_PCT: Record<TeamTier, number> = { continental: 1.02, proteam: 1.045, worldtour: 0.96 };
const TT_DAY_FORM = 0.07;
/** Uneven pacing: this much harder over the first part, and what that costs over the rest, so the finish time stays the same. */
const TT_FAST_PCT = 0.025;
const TT_FAST_SHARE = 0.4;
const TT_PAY_PCT = (TT_FAST_PCT * TT_FAST_SHARE) / (1 - TT_FAST_SHARE);

/** A third of the rivals start fast (1), a third save themselves (-1) and a third ride evenly (0). */
function dealTtPacing(riders: LiveRiderSimState[], seed: number) {
  const rng = seededRandom(seed * 7 + 41);
  for (const r of riders) if (!r.isPlayer) r.ttPacing = (Math.floor(rng() * 3) - 1) as -1 | 0 | 1;
}

export function ttPacingMult(pacing: -1 | 0 | 1, progress: number): number {
  return 1 + pacing * (progress < TT_FAST_SHARE ? TT_FAST_PCT : -TT_PAY_PCT);
}

/** In the small Continental field, riders without a time trial position lose a lot and nobody is out of reach. */
function ttSpecialism(tt: number, tier: TeamTier): number {
  if (tier !== 'continental') return 0;
  return Math.min(0, tt - 69) * 0.014 - Math.max(0, tt - 72) * 0.008;
}

/** Metres ahead of the bunch before the player counts as bridging, and metres from the break that count as joined. */
const BRIDGE_CLEAR_M = 25;
const BRIDGE_JOINED_M = 12;

/** "2 Chase": where the front teammate sits ahead of the bunch's midpoint, and spacing down the line. */
const CHASE_FRONT_M = 20;
const CHASE_SLOT_SPACING_M = 2.4;
const CHASE_TEMPO_FLOOR = 0.97;
const CHASE_TEMPO_BOOST = 0.075;
const CHASE_TEMPO_BOOST_LEADER = 0.095;
/** Extra FTP fraction the break finds under an ordered chase, phased in as the bunch gets within 200 m. */
const BREAK_CHASE_RESPONSE = 0.10;

/**
 * Climbing pace, as a share of what the length of the climb allows (the same plan the player's
 * target comes from). The bunch eases into it between a false flat and a proper climb, and it hardens
 * through the race so only the best climbers are left late on.
 */
const CLIMB_RAMP_FULL_PCT = 5;
/** The field follows the player's own level, but not all the way: a rider with a big engine has to notice it. */
const FIELD_PAR_WKG = 3.4;
const FIELD_FOLLOWS = 0.93;
const fieldFtpWkg = (wkg: number) => (wkg <= FIELD_PAR_WKG ? wkg : FIELD_PAR_WKG + (wkg - FIELD_PAR_WKG) * FIELD_FOLLOWS);
/**
 * What each level makes of its climbers. Continental ratings lie close together, so there every point counts;
 * higher up the ratings themselves already spread the field.
 */
interface ClimbField {
  /** False flats up to this gradient are still ridden as flat road. */
  rampFromPct: number;
  /** Pace of a rider with the reference rating on a mountain and on a short hill. */
  alpinePct: number;
  hillsPct: number;
  refRating: number;
  skillPct: number;
  /** Extra for each point above this rating: the best climbers are a class of their own. */
  topAbove: number;
  topPct: number;
  /** Below this rating riders stop fighting on the last climb. */
  giveUpBelow: number;
}
const CLIMB_FIELD: Record<TeamTier, ClimbField> = {
  continental: { rampFromPct: 1.5, alpinePct: 0.96, hillsPct: 0.94, refRating: 70, skillPct: 0.011, topAbove: 69, topPct: 0.004, giveUpBelow: 69 },
  proteam: { rampFromPct: 2.5, alpinePct: 0.985, hillsPct: 1.0, refRating: 75, skillPct: 0.01, topAbove: 76, topPct: 0.007, giveUpBelow: 66 },
  worldtour: { rampFromPct: 2.5, alpinePct: 0.915, hillsPct: 0.97, refRating: 74, skillPct: 0.003, topAbove: 82, topPct: 0.01, giveUpBelow: 68 },
};
/** With the finish still far away nobody rides a climb as if it were the last. */
const EARLY_CLIMB_SHARE = 0.3;
const CLIMB_STAR_KICK = 0.03;
/** On the last climb those who cannot climb stop fighting for a place that is already gone. */
const CLIMB_GIVE_UP_PCT = 0.035;
const CLIMB_GIVE_UP_MAX = 0.16;
const CLIMB_LATE_PCT = 0.05;
/** The best climbers ride as a group around the rider in this place on the road, until the finale. */
const CLIMB_GROUP_PLACE = 4;
const CLIMB_GROUP_REACH_M = 60;
const CLIMB_GROUP_UNTIL = 0.65;
/** Extra bunch tempo in hill races when the player rides clear, full at this many metres. */
const HILL_CHASE_BOOST = 0.28;
/** The same on flat roads: a rider who simply rides off the front pulls the bunch along behind. */
const FLAT_CHASE_BOOST: Record<TeamTier, number> = { continental: 0.3, proteam: 0.2, worldtour: 0.2 };
const HILL_CHASE_FULL_M = 45;

/**
 * On a long flat race small gaps would add up until the bunch has crumbled. Riders without a job close them
 * again, and those who drift off the front without attacking wait. Off on short races, in full from the second.
 */
const HOLD_TOGETHER_FROM_M = 8000;
const HOLD_TOGETHER_FULL_M = 16000;
const HOLD_TOGETHER_BACK_M = 8;
const HOLD_TOGETHER_FRONT_M = 14;
const HOLD_TOGETHER_CLOSE_PCT = 1.04;

/** With the last climb behind them and a flat road to come, whoever is in front works together to stay there. */
const LATE_CLIMB_AHEAD_M = 12;
const LATE_CLIMB_TEMPO = 1.04;

/** On the run-in to a flat finish nobody without a job lets the wheel in front go while there is something left. */
const RUN_IN_HOLD_FROM_M = 4;
const RUN_IN_HOLD_TO_M = 60;
const RUN_IN_HOLD_MAX_PCT = 1.06;
const RUN_IN_HOLD_RESERVE = 0.12;

/**
 * With a break up the road that has been let go, the climbs before the last one are ridden to a plan: the break
 * commits, and the bunch saves its legs until a team has reason to work.
 */
const BREAK_CLIMB_PCT: Record<TeamTier, number> = { continental: 0.1, proteam: 0.09, worldtour: 0.06 };
const BUNCH_CLIMB_EASE = 0.1;
const BUNCH_CLIMB_EASE_CONTROLLED = 0.06;
const BUNCH_CLIMB_EASE_UNTIL = 0.68;
const BUNCH_DESCENT_EASE = 0.25;
const CLIMB_WAIT_FROM_M = 8;
const CLIMB_WAIT_PCT = 0.1;

/** Rival trains: what the front man gives, from the first pull to the last kilometre. */
const RIVAL_TRAIN_PCT = 1.12;
const RIVAL_TRAIN_LATE_PCT = 1.3;
const RIVAL_TRAIN_GAP_M = 2.3;

/** Bunch sprints: riders wind it up from here and open their own sprint a few seconds from the line. */
const SPRINT_WINDUP_M = 450;
const INTERMEDIATE_WINDUP_M = 260;
const SPRINT_WINDUP_SEC = 32;
/** On an uphill finish 450 m takes far too long to sprint, so the kick also waits for this. */
const FINISH_KICK_SEC = 45;
const SPRINT_LAUNCH_MIN_SEC = 7;
const SPRINT_LAUNCH_SPREAD_SEC = 7;
/** Share of a rider's peak spent on holding position once the wind-up is at full pace. */
const SPRINT_WINDUP_SHARE = 0.54;
/** Rating at which an AI rider's peak equals the player's own 6 s W/kg. */
const SPRINT_PAR_RATING = 75;
/** Sprinters who see the player jump early open up to this much sooner themselves. */
const SPRINT_REACT_SEC = 4;
const SPRINT_PEAK_SEC = 5;
/** "3 Leadout" finale: the train fights for position, then opens the sprint for the player. */
const LEADOUT_RUN_IN_M = 1800;
const LEADOUT_LAUNCH_SEC = 15;
/** Fresh men open the sprint this much earlier, so the player starts from real speed. */
const LEADOUT_FRESH_LAUNCH_SEC = 12;
const LEADOUT_RUN_IN_BOOST = 0.27;
/** What the man on the front of the train gives from the moment he is asked, far out and on the run-in. */
const TRAIN_PULL_PCT = 1.7;
const TRAIN_PULL_LATE_PCT = 1.9;
/** In the wind at this pace the short reserve goes this much faster than the watts alone say. */
const TRAIN_WIND_COST = 1.1;
const TRAIN_LAST_PCT = 1.6;
/** With this much of it left he swings off, and the next man takes over. */
const TRAIN_EMPTY = 0.1;
/** The bunch has to ride this hard to stay on the wheels. */
const TRAIN_BUNCH_TEMPO = 1.18;
/** Mates who answer a call to chase: a leader gets the whole team, a helper has to do most of it himself. */
const CHASE_CREW: Partial<Record<RiderRole, number>> = { sprinter: 3, climber: 3, free_role: 3, domestique: 2, breakaway: 2 };
const CHASE_CREW_ALL = 9;
/** Punch reserve of the teammates after a day with the team. */
const TEAM_DAY_RESERVE = 1.12;

/** Whether the coach holds men back from 2 Chase for this job. */
export const hasSmallChaseCrew = (role: RiderRole) => CHASE_CREW[role] !== undefined;
/** Share of his own peak sprint a lead-out man reaches, fresh and empty. */
const LEADOUT_FRESH_SHARE = 0.88;
const LEADOUT_EMPTY_SHARE = 0.66;
const LEADOUT_TRAIN_REACH_M = 14;
/** The last man swings off this far before the player's jump, each man ahead of him this much sooner. */
const LEADOUT_PEEL_LEAD_M = -35;
/** Tired men swing off up to this much sooner still, and leave the player in the wind. */
const LEADOUT_TIRED_PEEL_M = 160;
const LEADOUT_PEEL_STEP_M = 30;
/** Teammates only sacrifice their own finish for a player who is this close. */
const LEADOUT_SERVE_REACH_M = 60;
const LEADOUT_SIT_UP_PCT = 0.1;
/** The train stops accelerating this far ahead of the bunch's midpoint: it leads the sprint, it does not attack. */
const LEADOUT_CLEAR_M = 15;
/** Fresh legs hold the front of the bunch, this much further up. */
const LEADOUT_FRESH_CLEAR_M = 12;
/** Share of the usual effort to bring the player forward that is left in empty legs. */
const LEADOUT_TIRED_PUSH = 0.15;
/** Extra shelter behind a train with fresh legs: several men in line instead of one. */
const LEADOUT_SHELTER = 0.10;
/** A fast train strings the bunch out: this much is taken off the run at the sprint of those behind it. */
const LEADOUT_HOLDS_BUNCH = 0.12;
const SPRINTER_MOVE_UP = 0.3;
const TOWED_SPRINT_GAIN = 0.16;
const SPRINT_FADE_TAU_SEC = 12;
/** Riders do not empty the tank for an intermediate sprint. */
const INTERMEDIATE_EFFORT = 0.85;
/** Continental riders without a sprint roll in behind the ones who have one. */
const NO_SPRINTER_EFFORT = 0.88;
/** Riders without a sprint to ride for roll over the line in the bunch. */
const PASSENGER_EFFORT = 0.74;
const PASSENGER_PCT = 1.12;
const PASSENGER_BELOW: Record<TeamTier, number> = { continental: 69, proteam: 73, worldtour: 75 };
/** Sprinters come fresher off their own train, which must not make the sprint harder to win. */
const TRAIN_SPRINT_SHARE = 1;
const SPRINT_SIT_UP_MIN_SEC = 26;
const SPRINT_SIT_UP_MAX_SEC = 45;
const SPRINT_TIER_MULT: Record<TeamTier, number> = { continental: 1.16, proteam: 1.14, worldtour: 1.09 };

/**
 * Peak sprint watts, scaled from the player's 6 s W/kg. The best Continental sprinters (72-73) nearly match
 * the player; ratings carry most of the step up to ProTeam and WorldTour.
 */
function sprintPeakWatts(r: LiveRiderSimState, player6sWkg: number, tier: TeamTier, gradePct: number): number {
  // Uphill kicks reward punch over pure top speed
  const skill = gradePct > 4 ? (r.ratings.sprint + r.ratings.hills) / 2 : r.ratings.sprint;
  const share = Math.max(0.65, 1 + (skill - SPRINT_PAR_RATING) * 0.022);
  return player6sWkg * r.weightKg * share * SPRINT_TIER_MULT[tier];
}

/** Share of the peak still available `sec` after opening the sprint: a short jump, a peak, then a fade. */
function sprintPowerShare(sec: number): number {
  if (sec < 1) return 0.7 + 0.3 * sec;
  if (sec < SPRINT_PEAK_SEC) return 1;
  return 0.5 + 0.5 * Math.exp(-(sec - SPRINT_PEAK_SEC) / SPRINT_FADE_TAU_SEC);
}

export interface PelotonStepMetrics {
  breakawayCount: number;
  /** Seconds since the front of the break passed the point where the bunch is now. */
  breakawayGapSec: number;
  pelotonDist: number;
  pelotonSpeedMs: number;
  maxBreakDist: number;
  pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
  activeAttackerName?: string;
  /** Metres from the player to the nearest breakaway rider ahead; null unless the player is bridging across. */
  playerToBreakM?: number | null;
  /** The same bridge in seconds, to the front of the break. */
  playerToBreakSec?: number | null;
  /** A break has been let go and is still up the road, as opposed to a passing attack. */
  isBreakEstablished?: boolean;
  /** The player is riding in that break. */
  isPlayerInBreak?: boolean;
  /** Team doing the work at the front of the bunch. */
  chasingTeamCode?: string;
  /** Crosswind strength, 0-1, and whether the player is too far back in the line to find shelter from it. */
  crosswind?: number;
  isPlayerInGutter?: boolean;
  /** How far the line is stretched where the player rides, 0-1. */
  playerStretch?: number;
}

const _signatureMoment: SignatureMoment = { distanceM: 0, toGoM: 0, watts: 0, ftp: 1, isTimeTrial: false, isInBreak: false, leadM: 0 };

export interface PelotonStepContext {
  riders: LiveRiderSimState[];
  spline: CourseSpline;
  stage: StageDefinition;
  calibration: RiderCalibration;
  abilitiesMult: AbilityMultipliers;
  equipmentStats: ReturnType<typeof computeEquipmentStats>;
  fitness?: number;
  elapsedSec: number;
  dtSec: number;
  playerRawWatts: number;
  playerCadenceRpm: number;
  playerHrBpm: number;
  playerLateralSteer: number; // -1..1
  teamOrder?: TeamOrder;
  playerRole?: RiderRole;
  linesCrossed: Set<string>;
  onLineCrossed?: (lineId: string, label: string, type: string, rider: LiveRiderSimState, rankAtLine: number) => void;
  lineCrossCounts: Record<string, number>;
  outMetrics?: PelotonStepMetrics;
  /** What the player is best at, one per race and owned by the caller. */
  signature?: SignatureState;
  /** Owned by the caller, one per race. Without it gaps fall back to distance over current speed. */
  gapClock?: GapClock;
}

/** The finale is the last 2.5 km, or less on short races so they get a middle part too. */
function finaleLengthM(totalDistM: number): number {
  return Math.min(2500, Math.max(1500, totalDistM * 0.3));
}

function teamWorkLoss(director: RaceDirector | undefined, teamId: string, elapsedSec: number): number {
  if (!director) return 0;
  const team = director.teamIds.indexOf(teamId);
  if (team < 0) return 0;
  const fullSec = Math.max(1, elapsedSec * WORK_FULL_SHARE);
  return (
    TEAM_WORK_MAX_LOSS * Math.min(1, director.teamWorkSec[team] / fullSec) +
    (director.teamInFront[team] ? 0 : BUNCH_WORK_MAX_LOSS * Math.min(1, director.hardChaseSec / fullSec)) -
    (team === director.playerTeamIdx ? 0 : FREE_RIDE_MAX_GAIN * Math.min(1, director.ownChaseSec / fullSec))
  );
}

function isOnDuty(riderIdx: number): boolean {
  return riderIdx >= 0 && _leadoutSlots[riderIdx] >= 0;
}

/** Crosswind: from this side wind on, in m/s, only so many riders fit in the first echelon. */
const ECHELON_FROM_MS = 4;
const ECHELON_FULL_MS = 9;
const ECHELON_SIZE = 16;
const ECHELON_SHELTER_LOSS = 0.8;
/** Even inside the echelon a wheel gives less than on a calm road. */
const ECHELON_WHEEL_LOSS = 0.25;
const SHELTERED_EXPOSURE = 0.25;
const GUTTER_FROM = 0.35;
/** A hole this long ends the line: whoever comes after it can start an echelon of his own. */
const ECHELON_GAP_M = 13;
/** The first echelon rides this hard on an open sector, and riders in the gutter cannot answer it. */
const ECHELON_TEMPO = 1.08;
/** Once the field has split, the riders in front do not let the others back in. */
const SPLIT_TEMPO = 0.94;

/**
 * Cobbles: on a race built around them the sectors are ridden hard and a wheel gives less shelter, because nobody
 * dares to sit close. Those who are poor on stones lose the wheels, and in the second half nobody waits for them.
 */
const PAVE_MIN_SECTORS = 3;
const PAVE_SHELTER_LOSS = 0.35;
const PAVE_TEMPO = 1.0;
const PAVE_TEMPO_LATE = 0.1;
const PAVE_SKILL_PCT = 0.012;
const PAVE_SKILL_REF: Record<TeamTier, number> = { continental: 68, proteam: 74, worldtour: 80 };
const PAVE_SPLIT_TEMPO = 1.0;
const PAVE_SPLIT_FROM = 0.5;
const _paveCache = new WeakMap<StageDefinition, { fromKm: number; toKm: number }[] | null>();

/** The sectors of a cobbled race, without a paved finish straight. Null when cobbles do not decide the race. */
export function paveRaceSectors(stage: StageDefinition): { fromKm: number; toKm: number }[] | null {
  let out = _paveCache.get(stage);
  if (out === undefined) {
    const endKm = stage.waypoints[stage.waypoints.length - 1].distKm;
    const all = stage.format === 'tt' ? [] : getPaveSectors(stage).filter((x) => x.toKm < endKm - 0.2);
    out = all.length >= PAVE_MIN_SECTORS ? all : null;
    _paveCache.set(stage, out);
  }
  return out;
}

function isOnPave(sectors: { fromKm: number; toKm: number }[], distM: number, scaleFactor: number): boolean {
  const km = distM / (1000 * scaleFactor);
  for (let i = 0; i < sectors.length; i++) if (km >= sectors[i].fromKm && km < sectors[i].toKm) return true;
  return false;
}
const GUTTER_PCT = 0.87;

function crosswindStrength(windMs: number, relativeRad: number): number {
  return Math.max(0, Math.min(1, (windMs * Math.abs(Math.sin(relativeRad)) - ECHELON_FROM_MS) / (ECHELON_FULL_MS - ECHELON_FROM_MS)));
}

/** How open the road is at this point: fully on a crosswind sector, sheltered by houses and trees elsewhere. */
function windExposure(stage: StageDefinition, distM: number, scaleFactor: number): number {
  const sectors = stage.crosswindSectors;
  if (!sectors) return 0;
  const km = distM / (1000 * scaleFactor);
  for (let i = 0; i < sectors.length; i++) if (km >= sectors[i].fromKm && km < sectors[i].toKm) return 1;
  return SHELTERED_EXPOSURE;
}

/** Place on the road of the rider who stands for the bunch. Echelons split the field, and the first one is the race. */
function bunchAnchorIndex(riders: LiveRiderSimState[], stage: StageDefinition): number {
  const middle = Math.min(riders.length - 1, Math.floor(riders.length * 0.42));
  if (!stage.crosswindSectors && (stage.tier === 'continental' || !paveRaceSectors(stage))) return middle;
  let inFront = 0;
  for (let i = 0; i < riders.length; i++) if (riders[i].isBreakawayRider) inFront++;
  return Math.min(middle, inFront + 8);
}

/** A team that has chased hard all day has nobody left to help its sprinter, and the bunch behind it suffers too. */
const TEAM_WORK_MAX_LOSS = 0.04;
const BUNCH_WORK_MAX_LOSS = 0.08;
/** And it arrives fresher when the player's team has done the towing. */
const FREE_RIDE_MAX_GAIN = 0.08;
/** Hard chasing, as a share of the race, that costs all of it. */
const WORK_FULL_SHARE = 0.3;

/** Break pace: share of FTP on the front, before the gap, a chase and tired legs change it. */
const BREAK_FRONT_PCT = 0.9;
/**
 * A break without the player works harder on flat roads, or the bunch would ride it down by accident. Not on
 * Continental, where the harder race cost a rider with an ordinary sprint too many places.
 */
const BREAK_AI_PCT: Record<TeamTier, number> = { continental: 0, proteam: 0.085, worldtour: 0.067 };
/** As above on a race of 8 km, up to this much more on a full-length one, where there is more time to be caught. */
const BREAK_AI_LONG_GAIN = 1;
/** Just after being let go, and again when it smells the finish. */
const BREAK_START_BOOST = 0.25;
const BREAK_START_SEC = 170;
const BREAK_FINALE_BOOST = 0.19;
/** With the player in the break: how much willing or unwilling company changes its pace. */
const BREAK_COOPERATION_PCT = 0.16;
/** On longer courses a break that works together also commits more, or the bunch would simply ride it down. */
const BREAK_LONG_RACE_PCT = 0.05;

const COHESION_MAX_GRADE_PCT = 2.5;

// A place in the bunch has a price. All of it ends before the finale, which is balanced on its own
const PLACE_UNTIL_M = 2000;
/** Everybody gets up to speed after the start. */
const PLACE_AFTER_SEC = 40;
const PLACE_MAX_GRADE_PCT = 3;
/** When the bunch picks up speed the line stretches: from this place back the wheels go further apart. */
const ELASTIC_FROM_PLACE = 14;
const ELASTIC_FULL_PLACES = 14;
const ELASTIC_LOSS = 0.25;
const ELASTIC_MIN_GRADE_PCT = -1.5;
/** Holding on at the back asks for a little more than easy pedalling, but never more than a steady 66 % of FTP. */
const ELASTIC_PRESS_PCT = 0.05;
const ELASTIC_HOLD_LOSS = 0.35;
const ELASTIC_FROM_MS = 0.35;
const ELASTIC_SPAN_MS = 0.9;
/** Coming past the others means riding beside their wheels, not behind them. */
const PASS_LOSS = 0.5;
const PASS_FROM_MS = 0.4;
const PASS_SPAN_MS = 1;

/** An attack: a real jump out of the saddle, a hard stretch to open the gap, then a pace that hurts but can be held. */
const ATTACK_JUMP_SEC = 5;
const ATTACK_JUMP_PCT = 2.5;
const ATTACK_CLEAR_SEC = 17;
const ATTACK_HOLD_PCT = 1.44;
/** Uphill nobody gets shelter behind, so the same gap costs less and the effort must last to the top. */
const ATTACK_CLIMB_EASE = 0.14;
const ATTACK_FADE_PER_SEC = 0.0062;
const ATTACK_FADE_MAX = 0.3;

/** The mate who paces the player back: how hard he picks up speed, and what he can ride for that long. */
const HELPER_PUSH_MS2 = 0.5;
const HELPER_MAX_PCT = 1.55;
/** How gently he matches speed, so the player rolls onto the wheel instead of past it. */
const HELPER_MATCH_MS2 = 0.13;
const HELPER_BRAKE_MS2 = 0.4;
/** Pacing one man back is steady work, not a chase at the front of the bunch. */
const HELPER_DUTY_COST = 0.95;
/** This far behind the bunch a rider is on his own and looks for others to share the wind with. */
const OFF_BACK_M = 22;
const OFF_BACK_WHEEL_M = 2.1;
/** What the man in the wind gives while the bunch is still in sight. */
const OFF_BACK_PULL_PCT = 1.32;
const OFF_BACK_SIGHT_M = 180;
/** Riding this far ahead of the player keeps him in the best shelter. */
const HELPER_LEAD_M = 3;

/** Share of his FTP a man in a line needs to reach `wantMs` and hold it, within what his short reserve allows. */
function linePct(r: LiveRiderSimState, wantMs: number, headwindMs: number, grade: number, ftpW: number, maxPct = 1.75): number {
  const kg = r.weightKg + 8;
  const airMs = wantMs + headwindMs;
  const holdN = 0.5 * 1.2 * 0.295 * (1 - r.draftFactor) * airMs * Math.abs(airMs) + kg * 9.81 * (0.004 + grade);
  const needW = ((holdN + kg * Math.max(-0.8, Math.min(0.7, (wantMs - r.speedMs) * 0.8))) * wantMs) / 0.97;
  return Math.max(0.35, Math.min(r.wPrimeJ > r.wPrimeMaxJ * 0.2 ? maxPct : 1.02, needW / Math.max(1, ftpW)));
}

/** Run-in to a flat finish: how near the line, and how close behind the player, the rival sits. */
const RIVAL_WHEEL_FROM_M = 2000;
const RIVAL_WHEEL_GAP_M = 2.4;
const RIVAL_WHEEL_REACH_M = 25;
/** What he can give to answer a jump, and the gap at which he lets the player go. */
const RIVAL_JUMP_PCT = 2.8;
const RIVAL_LOST_M = 30;

/** From here on 3 means the lead-out train. */
export const escortUntilM = (totalDistM: number) => Math.min(3500, totalDistM * 0.35);
const ESCORT_MAX_SEC = 60;
export const ESCORT_PLACE = 6;
const ESCORT_GAIN_MS = 1.1;
const ESCORT_REACH_M = 60;
const ESCORT_WHEEL_M = 2.6;
const ESCORT_MIN_RESERVE = 0.35;
/** He gives up with this much of his short reserve left. */
const ESCORT_EMPTY = 0.08;

/** The mate who could bring the player up now, -1 for none: good legs, and near enough to be there soon. */
export function findEscort(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent || r.isHelpingPlayer || r.isChasePulling || d.move[i] !== MOVE_NONE) continue;
    const offM = Math.abs(r.distanceM - player.distanceM);
    if (offM > ESCORT_REACH_M || r.wPrimeJ < r.wPrimeMaxJ * ESCORT_MIN_RESERVE) continue;
    const energy = riderEnergyPct(r);
    if (energyState(energy) === 'TIRED' || energyState(energy) === 'EMPTY') continue;
    const score = energy - offM;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/** 3 early in the race. One call is one job: `escortsDone` goes up when it is over, also when nobody could come. */
function stepEscort(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState, isAsked: boolean, isFinale: boolean, nowSec: number) {
  const isNew = isAsked && !d.isEscortAsked;
  d.isEscortAsked = isAsked;
  const isUpThere = (player.linePlace ?? 1) <= ESCORT_PLACE && player.groupLabel !== 'Dropped';
  if (d.escort >= 0) {
    const m = riders[d.escort];
    const isAble = !m.isSpent && !m.finished && !m.isHelpingPlayer && m.wPrimeJ > m.wPrimeMaxJ * ESCORT_EMPTY && d.move[d.escort] === MOVE_NONE;
    if (isAsked && !isUpThere && isAble && nowSec < d.escortUntilSec && player.groupLabel !== 'Dropped') return;
    d.escort = -1;
    d.escortsDone++;
    const name = surname(m.name);
    if (isAsked) say(d, nowSec, isUpThere ? `You are up there. Good work by ${name}` : `${name} cannot do more for you`, true);
    else if (isFinale) say(d, nowSec, `${name} has done his part. From here 3 is the lead-out`, true);
    return;
  }
  if (!isNew) return;
  const best = isUpThere || player.groupLabel === 'Dropped' ? -1 : findEscort(d, riders, player);
  if (best < 0) {
    d.escortsDone++;
    say(
      d,
      nowSec,
      isUpThere ? 'You are well placed already'
        : player.groupLabel === 'Dropped' ? 'Get back to the bunch first, then a teammate can bring you up'
        : 'Nobody is near enough to bring you up',
      true
    );
    return;
  }
  d.escort = best;
  d.escortUntilSec = nowSec + ESCORT_MAX_SEC;
  d.escortSide = player.lateralOffsetM >= 0 ? 1 : -1;
  say(d, nowSec, `${surname(riders[best].name)} brings you up. Take his wheel`, true);
}

/** Behind somebody who goes just as fast there is nothing to pay: that is a wheel, not the wind. */
function hasWheelMovingUp(riders: LiveRiderSimState[], self: number): boolean {
  const r = riders[self];
  for (let j = 0; j < riders.length; j++) {
    const dx = _distM[j] - r.distanceM;
    if (dx > 0.9 && dx < 6 && Math.abs(_latM[j] - r.lateralOffsetM) < 1.2 && riders[j].speedMs > r.speedMs - 0.3) return true;
  }
  return false;
}

/** He looks for the wheel in front of him, he does not wait for a player who is behind. */
function canTakeWheel(rival: LiveRiderSimState, player: LiveRiderSimState, move: number): boolean {
  const behindM = player.distanceM - rival.distanceM;
  return !rival.finished && !rival.isSpent && !rival.isBreakawayRider && move === MOVE_NONE && behindM > -3 && behindM < RIVAL_WHEEL_REACH_M;
}

/** Still in the train: a mate without another job who has not done his pull yet. */
function isTrainMan(m: LiveRiderSimState, director: RaceDirector | undefined, i: number): boolean {
  return (
    m.isTeammate === true && !m.isStar && !m.finished && !m.isBreakawayRider && !m.isSpent && !m.isHelpingPlayer &&
    m.leadoutPeelSide === undefined && (!director || director.move[i] === MOVE_NONE)
  );
}

/**
 * Speed for the helper `leadM` ahead of the player. Far ahead he rolls slowly; the closer the player comes, the nearer
 * his speed is to the player's, so that both ride equally fast when the wheel is there to take.
 */
export function helperSpeedMs(leadM: number, playerMs: number, bunchMs: number): number {
  const slackM = leadM - HELPER_LEAD_M;
  if (slackM > 1.5) return Math.max(playerMs * 0.7, playerMs - Math.min(4, Math.sqrt(2 * HELPER_MATCH_MS2 * (slackM - 1.5))));
  // On the wheel: go a little faster than the player as long as he stays there, more when he comes past
  const pullMs = playerMs - slackM * 0.35;
  return Math.max(playerMs - 0.7, Math.min(pullMs, Math.max(playerMs + 1.6, bunchMs)));
}

/** This far behind the middle of the bunch a rider has lost it. */
const OUT_OF_BUNCH_M = 42;

/** From this length on, fully at the second one, the bunch rides an easier first part and saves itself for the end. */
const LONG_RACE_FROM_M = 12000;
const LONG_RACE_FULL_M = 16000;
/** Taken off the bunch tempo of a long race while nothing happens. Gone by the time the race opens up. */
const LONG_RACE_EASE = 0.06;
const LONG_RACE_EASE_UNTIL = 0.65;
const LONG_RACE_EASE_GONE = 0.8;

/**
 * What a long race takes off the bunch tempo. Only quiet riding on roads that are close to flat gets easier:
 * the faster the race already asks the bunch to go, the less is left of it.
 */
export function longRaceEase(totalM: number, progress: number, tempo: number, gradePct: number): number {
  const length = Math.max(0, Math.min(1, (totalM - LONG_RACE_FROM_M) / (LONG_RACE_FULL_M - LONG_RACE_FROM_M)));
  const early = Math.max(0, Math.min(1, (LONG_RACE_EASE_GONE - progress) / (LONG_RACE_EASE_GONE - LONG_RACE_EASE_UNTIL)));
  const quiet = Math.max(0, Math.min(1, (1.02 - tempo) / 0.08));
  const flat = Math.max(0, Math.min(1, (4 - gradePct) / 2));
  return LONG_RACE_EASE * length * early * quiet * flat;
}

/** This far ahead of the first rider in the bunch, the player has got away. */
const CLEAR_OF_BUNCH_M = 14;
/** Up to this far behind him, the player is one of those setting the pace. */
const ON_THE_FRONT_M = 4;
/** With less shelter than this he takes the wind himself. */
const IN_THE_WIND_DRAFT = 0.15;

function climbAt(director: RaceDirector | undefined, distM: number): RaceDirector['climbs'][number] | null {
  if (!director) return null;
  for (let i = 0; i < director.climbs.length; i++) {
    const c = director.climbs[i];
    if (distM >= c.startM - 20 && distM < c.endM) return c;
  }
  return null;
}

export function stepPelotonSimulation(ctx: PelotonStepContext): void {
  const {
    riders,
    spline,
    stage,
    calibration,
    abilitiesMult,
    equipmentStats,
    elapsedSec,
    dtSec,
    gapClock,
  } = ctx;
  const tickStartSec = elapsedSec - dtSec;

  const totalDist = spline.totalLengthM;
  const isTT = stage.format === 'tt';
  const playerFtpWkg = fieldFtpWkg(calibration.ftp / calibration.weightKg);
  const player6sWkg = calibration.power6s / calibration.weightKg;
  const givenOrder: TeamOrder = ctx.teamOrder ?? 'sit_in';

  // Record previous positions & reuse preallocated ranking scratch array (zero GC!)
  let playerRef: LiveRiderSimState | null = null;
  _sortedRiders.length = riders.length;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    ri.prevDistanceM = ri.distanceM;
    ri.prevLateralOffsetM = ri.lateralOffsetM;
    ri.prevCrankAngleRad = ri.crankAngleRad;
    if (ri.isPlayer) playerRef = ri;
    _sortedRiders[i] = ri;
  }

  _sortedRiders.sort(compareByDistDesc);
  const leaderDist = _sortedRiders[0]?.distanceM ?? 0;
  const pelotonAnchorIdx = bunchAnchorIndex(riders, stage);
  const pelotonDist = _sortedRiders[pelotonAnchorIdx]?.distanceM ?? leaderDist;
  const pelotonSpeedMs = _sortedRiders[pelotonAnchorIdx]?.speedMs ?? 10.0;
  const climbGroupDist = _sortedRiders[Math.min(_sortedRiders.length - 1, CLIMB_GROUP_PLACE)]?.distanceM ?? leaderDist;

  let breakawayCountPre = 0;
  let maxBreakDistPre = 0;
  for (let i = 0; i < _sortedRiders.length; i++) {
    const r = _sortedRiders[i];
    if (isTT) {
      r.groupLabel = 'Solo';
    } else if (r.distanceM > pelotonDist + 55 && i < 8) {
      r.groupLabel = 'Breakaway';
      if (!r.isPlayer) {
        breakawayCountPre++;
        if (r.distanceM > maxBreakDistPre) maxBreakDistPre = r.distanceM;
      }
    } else if (r.distanceM > pelotonDist + 22 && i < 12) {
      r.groupLabel = 'Chase';
    } else if (r.distanceM < pelotonDist - offBackLimitM(OUT_OF_BUNCH_M, r.gradePct, pelotonSpeedMs)) {
      r.groupLabel = 'Dropped';
    } else {
      r.groupLabel = 'Peloton';
    }
  }

  const preRefSpeed = _sortedRiders[pelotonAnchorIdx]?.finished
    ? Math.max(9.5, pelotonSpeedMs)
    : Math.max(5, pelotonSpeedMs);
  const breakawayGapSecPre =
    breakawayCountPre > 0
      ? gapClock
        ? gapClock.rivalLead.secondsSincePassage(pelotonDist, tickStartSec)
        : Math.max(0, (maxBreakDistPre - pelotonDist) / preRefSpeed)
      : 0;
  const raceProgress = Math.min(1, leaderDist / Math.max(1, totalDist));
  const director = isTT ? undefined : getRaceDirector(riders);
  if (director) {
    // The anchor of the bunch is another man from tick to tick, so its speed is smoothed first
    if (director.bunchNowMs < 0) director.bunchNowMs = pelotonSpeedMs;
    director.bunchNowMs += (pelotonSpeedMs - director.bunchNowMs) * Math.min(1, dtSec / 0.5);
    if (director.bunchSlowMs < 0) director.bunchSlowMs = pelotonSpeedMs;
    director.bunchSlowMs += (pelotonSpeedMs - director.bunchSlowMs) * Math.min(1, dtSec / 10);
    // Speed that comes from a road going down, or from the start, is no change of pace
    const isDown = (_sortedRiders[pelotonAnchorIdx]?.gradePct ?? 0) < ELASTIC_MIN_GRADE_PCT;
    const stretch = isDown || elapsedSec < PLACE_AFTER_SEC ? 0 : Math.max(0, Math.min(1, (director.bunchNowMs - director.bunchSlowMs - ELASTIC_FROM_MS) / ELASTIC_SPAN_MS));
    director.elastic += (stretch - director.elastic) * Math.min(1, dtSec / (stretch > director.elastic ? 0.8 : 3));
  }
  const isEscortOrder = director !== undefined && playerRef !== null && givenOrder === 'leadout' && totalDist - playerRef.distanceM > escortUntilM(totalDist);
  // For everybody else in the race a man who brings the player up is no order at all. A job that is still on ends before the train goes
  const raceOrder: TeamOrder = isEscortOrder || (director && director.escort >= 0 && givenOrder === 'leadout') ? 'sit_in' : givenOrder;
  if (director) {
    // With the player up the road the chase is timed on whoever leads, the player included
    const chaseGapSec =
      director.playerInBreak && playerRef
        ? gapClock
          ? gapClock.lead.secondsSincePassage(pelotonDist, tickStartSec)
          : Math.max(0, (Math.max(maxBreakDistPre, playerRef.distanceM) - pelotonDist) / preRefSpeed)
        : breakawayGapSecPre;
    directRace(director, riders, playerRef, elapsedSec, pelotonDist, totalDist, chaseGapSec, raceOrder, calibration.ftp, dtSec, pelotonSpeedMs);
  }
  if (director && playerRef) stepEscort(director, riders, playerRef, isEscortOrder && !director.playerInBreak, givenOrder === 'leadout' && !isEscortOrder, elapsedSec);
  // With the player up the road there is nothing to chase or lead out: the team sits on
  const teamOrder: TeamOrder = director?.playerInBreak ? 'sit_in' : raceOrder;
  const playerIsAway = director !== undefined && (director.playerInBreak || director.playerInMove);

  // Dynamic Peloton Tempo Director (zero-GC scalar math)
  let pelotonTempoMult =
    0.89 +
    Math.sin(elapsedSec * 0.045) * 0.065 +
    0.12 * Math.pow(Math.max(0, Math.sin(elapsedSec * 0.028 - 0.6)), 4);

  if (director && director.tempo !== null) {
    // Keep a hint of the natural rhythm on top of what the race situation asks for
    pelotonTempoMult = director.tempo + (pelotonTempoMult - 0.89) * 0.25;
  }

  let upcomingLine: StageDefinition['lines'][number] | undefined;
  // On a short race the run-in to an intermediate sprint must not swallow the whole middle part
  const lineRampM = Math.min(750, Math.max(300, totalDist * 0.06));
  let distToNextActiveLine = Infinity;
  let justCrossedLine = false;
  for (let lIdx = 0; lIdx < stage.lines.length; lIdx++) {
    const l = stage.lines[lIdx];
    if (l.type !== 'sprint' && l.type !== 'kom') continue;
    const lineDistM = l.distKm * 1000 * spline.scaleFactor;
    if (!upcomingLine && lineDistM > leaderDist - 50 && lineDistM - leaderDist < 420) {
      upcomingLine = l;
    }
    const deltaAhead = lineDistM - pelotonDist;
    if (deltaAhead > 0 && deltaAhead < lineRampM && deltaAhead < distToNextActiveLine) {
      distToNextActiveLine = deltaAhead;
    } else if (deltaAhead <= 0 && deltaAhead >= -180) {
      justCrossedLine = true;
    }
  }
  if (!isTT) {
    if (distToNextActiveLine < lineRampM) {
      const rampT = 1 - distToNextActiveLine / lineRampM;
      pelotonTempoMult = Math.max(pelotonTempoMult, 0.92 + rampT * 0.24);
    } else if (justCrossedLine) {
      pelotonTempoMult = Math.min(pelotonTempoMult, 0.82);
    }
  }

  const isPlayerOrderedChase = !isTT && teamOrder === 'chase' && breakawayCountPre > 0;
  const isChasing = isPlayerOrderedChase || (director !== undefined && director.isChasing);
  if (isPlayerOrderedChase) {
    if (director) director.ownChaseSec += dtSec;
    // The bunch follows the pace our teammates set, so the boost lasts only while they have legs left
    let bestLegs = 0;
    let secondLegs = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent) continue;
      if (r.distanceM < pelotonDist - 42 || (director && director.chaseCrew.length > 0 && !director.chaseCrew.includes(i))) continue;
      const legs = workingLegs(riderEnergyPct(r));
      if (legs > bestLegs) {
        secondLegs = bestLegs;
        bestLegs = legs;
      } else if (legs > secondLegs) {
        secondLegs = legs;
      }
    }
    const strength = (bestLegs + secondLegs) / 2;
    if (strength > 0) {
      const boost = ctx.playerRole === 'leader' ? CHASE_TEMPO_BOOST_LEADER : CHASE_TEMPO_BOOST;
      pelotonTempoMult = Math.max(pelotonTempoMult, CHASE_TEMPO_FLOOR + boost * strength - 0.05 * (1 - strength));
    }
  }

  const distToFinish = totalDist - pelotonDist;
  const finaleM = finaleLengthM(totalDist);
  const isFinale = !isTT && distToFinish < finaleM;
  if (isFinale) {
    const finT = Math.max(0, Math.min(1, 1 - distToFinish / finaleM));
    // With the break still away, a badly organised bunch looks at each other instead of riding flat out
    const hesitation = director && director.phase === 'settled' && !isPlayerOrderedChase ? Math.max(0, -director.chaseWill, director.plot.kind === 'nobody_chases' ? 1.6 : 0) : 0;
    pelotonTempoMult = Math.max(pelotonTempoMult, 1.02 - hesitation * 0.05 + finT * 0.16 * (1 - hesitation * 0.5));
  }

  if (!isTT && !isFinale && !isChasing && !playerIsAway) {
    pelotonTempoMult -= longRaceEase(totalDist, raceProgress, pelotonTempoMult, _sortedRiders[pelotonAnchorIdx]?.gradePct ?? 0);
  }

  // On Continental the hard sectors wore out the sprint trains and made a weak sprint win too often
  const pave = stage.tier === 'continental' ? null : paveRaceSectors(stage);
  const isOnOpenRoad = stage.crosswindSectors !== undefined && windExposure(stage, pelotonDist, spline.scaleFactor) === 1;
  if (isOnOpenRoad) pelotonTempoMult = Math.max(pelotonTempoMult, ECHELON_TEMPO);
  else if (pave !== null) {
    if (isOnPave(pave, pelotonDist, spline.scaleFactor)) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_TEMPO + PAVE_TEMPO_LATE * raceProgress);
    else if (raceProgress > PAVE_SPLIT_FROM) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_SPLIT_TEMPO);
  } else if (stage.crosswindSectors && pelotonDist > stage.crosswindSectors[0].fromKm * 1000 * spline.scaleFactor) {
    pelotonTempoMult = Math.max(pelotonTempoMult, SPLIT_TEMPO);
  }

  if (!isTT && !isFinale && !isChasing && totalDist < 12000 && stage.tier === 'continental') {
    pelotonTempoMult -= 0.04;
  }
  if (
    !isTT &&
    !justCrossedLine &&
    stage.tier === 'continental' &&
    ((!stage.profile && (stage.biome === 'boulevard' || stage.biome === 'coastal')) || stage.id === 'canal-cobbles')
  ) {
    pelotonTempoMult = Math.max(pelotonTempoMult, 0.87);
  }

  if (
    !isTT &&
    playerRef &&
    !playerIsAway &&
    playerRef.distanceM > pelotonDist + 5 &&
    ctx.playerRawWatts >= calibration.ftp * 0.88
  ) {
    pelotonTempoMult += 0.05;
  }

  // The train of the player, front man first. Whoever is furthest up goes to the front, and later comers join at the back
  _train.length = 0;
  let trainGapM = 0;
  if (teamOrder === 'leadout' && playerRef && !isTT && totalDist - playerRef.distanceM >= SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      if (isTrainMan(riders[i], director, i) && Math.abs(riders[i].distanceM - playerRef.distanceM) < LEADOUT_SERVE_REACH_M) _train.push(i);
    }
    _train.sort((a, b) => riders[b].distanceM - riders[a].distanceM);
    if (_train.length > 0 && director) {
      // He keeps the front until he swings off, whoever may be level with him for a moment
      const k = _train.indexOf(director.trainLead);
      if (k > 0 && riders[director.trainLead].distanceM > playerRef.distanceM - 6) _train.unshift(..._train.splice(k, 1));
      director.trainLead = _train[0];
    }
    let nearestM = Infinity;
    for (const i of _train) {
      const aheadM = riders[i].distanceM - playerRef.distanceM;
      if (aheadM > 0.5) nearestM = Math.min(nearestM, aheadM);
    }
    trainGapM = nearestM < Infinity ? nearestM - 2.4 : 0;
    if (_train.length > 0 && trainGapM < 5 && riders[_train[0]].distanceM > pelotonDist - 2) pelotonTempoMult = Math.max(pelotonTempoMult, TRAIN_BUNCH_TEMPO);
  } else if (teamOrder !== 'leadout' && playerRef && totalDist - playerRef.distanceM > LEADOUT_RUN_IN_M) {
    // A man who pulled too early can work again once he has got his breath back
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      if (m.leadoutPeelSide !== undefined && m.wPrimeJ > m.wPrimeMaxJ * 0.6) m.leadoutPeelSide = undefined;
    }
  }

  const climbGroupChasing = playerRef !== null && playerRef.distanceM > climbGroupDist + 20;
  const isHills = stage.biome === 'alpine' || stage.biome === 'hills';
  const climbField = CLIMB_FIELD[stage.tier];
  const lastTopM = stage.profile === 'late_climb' && director && director.climbs.length > 0 ? director.climbs[director.climbs.length - 1].endM : 0;
  const holdTogether =
    isHills || isTT || stage.crosswindSectors !== undefined || pave !== null
      ? 0
      : Math.max(0, Math.min(1, (totalDist - HOLD_TOGETHER_FROM_M) / (HOLD_TOGETHER_FULL_M - HOLD_TOGETHER_FROM_M)));
  if (!isTT && playerRef && !playerIsAway && playerRef.distanceM > pelotonDist + 15) {
    // Nobody is simply let go, and on a climb the best stop waiting for each other
    pelotonTempoMult += (isHills ? HILL_CHASE_BOOST : FLAT_CHASE_BOOST[stage.tier]) * Math.min(1, (playerRef.distanceM - pelotonDist - 15) / HILL_CHASE_FULL_M);
  }

  const pelotonPaceLabel: NonNullable<PelotonStepMetrics['pelotonPaceLabel']> = isFinale
    ? 'Finale'
    : isChasing
    ? 'Chasing'
    : pelotonTempoMult >= 0.96
    ? 'Tempo'
    : 'Steady';

  if (_leadoutSlots.length < riders.length) {
    _leadoutSlots = new Int16Array(riders.length);
  }
  if (_breakSlots.length < riders.length) {
    _breakSlots = new Int16Array(riders.length);
    _distM = new Float64Array(riders.length);
    _latM = new Float64Array(riders.length);
  }
  for (let i = 0; i < riders.length; i++) {
    _distM[i] = riders[i].distanceM;
    _latM[i] = riders[i].lateralOffsetM;
  }
  // Place of every rider in his own line, starting over after each hole
  for (let k = 0, place = 0; k < _sortedRiders.length; k++) {
    place = k > 0 && _sortedRiders[k - 1].distanceM - _sortedRiders[k].distanceM > ECHELON_GAP_M ? 1 : place + 1;
    _sortedRiders[k].linePlace = place;
  }
  if (director && !isTT) {
    stepClimbPlay(
      director.climbPlay, riders, _sortedRiders, director.climbs,
      { isHillRace: isHills || stage.profile !== undefined, isMountain: stage.biome === 'alpine', nowSec: elapsedSec, dtSec, totalDistM: totalDist, isBusy: director.moveActive },
      (text) => say(director, elapsedSec, text, true)
    );
    if (!isPlayerOrderedChase) director.chaseCrew.length = 0;
    else if (director.chaseCrew.length === 0) {
      const crew = ((ctx.playerRole && CHASE_CREW[ctx.playerRole]) || CHASE_CREW_ALL) + director.extraChasers;
      const able: number[] = [];
      for (let i = 0; i < riders.length; i++) {
        const m = riders[i];
        if (m.isTeammate && !m.isStar && !m.isBreakawayRider && !m.isSpent && !m.finished) able.push(i);
      }
      able.sort((a, b) => riderEnergyPct(riders[b]) - riderEnergyPct(riders[a]));
      director.chaseCrew.push(...able.slice(0, crew));
    }
  }
  // With the player up the road the last chase is hard enough without them
  const trains = director && director.isFlat && !playerIsAway && stage.profile !== 'late_climb' && stage.crosswindSectors === undefined ? director.rivalTrains : null;
  const ownTrainLaneM = teamOrder === 'leadout' && playerRef ? playerRef.lateralOffsetM : null;
  if (trains && director && distToFinish < finaleM + 300) {
    const news = stepRivalTrains(trains, riders, director.move, totalDist - director.bunchFrontM, director.bunchFrontM, pelotonDist, ownTrainLaneM, director.rng);
    if (news !== null) say(director, elapsedSec, news);
  }
  // The rival picks the player's wheel for the run-in, unless he has a train of his own
  const isRivalOnWheel =
    director !== undefined && director.isFlat && director.rivalWantsWheel && playerRef !== null && !playerIsAway &&
    distToFinish < RIVAL_WHEEL_FROM_M && totalDist - playerRef.distanceM > SPRINT_WINDUP_M &&
    canTakeWheel(riders[director.rivalIdx], playerRef, director.move[director.rivalIdx]) && !(trains && hasTrain(trains, director.rivalIdx));
  // Or he answers an attack, and then he goes as deep as it takes to hold on
  const isRivalFollowing =
    director !== undefined && playerRef !== null && elapsedSec < director.rivalFollowUntilSec &&
    !riders[director.rivalIdx].isBreakawayRider && !riders[director.rivalIdx].finished && playerRef.distanceM - riders[director.rivalIdx].distanceM < RIVAL_LOST_M;
  if (isRivalOnWheel && director && playerRef && !director.isRivalWheelTold) {
    const behindM = playerRef.distanceM - riders[director.rivalIdx].distanceM;
    if (behindM > 1 && behindM < 5) {
      director.isRivalWheelTold = true;
      say(director, elapsedSec, `${surname(riders[director.rivalIdx].name)} is on your wheel`, true);
    }
  }
  const breakLead = director ? director.breakLead : -1;
  let nextLeadoutSlot = 0;
  let breakSlotCount = 0;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    if (
      ri.isTeammate &&
      !ri.isStar &&
      !ri.finished &&
      !ri.isBreakawayRider &&
      !ri.isSpent &&
      !ri.isHelpingPlayer &&
      (!director || director.move[i] === MOVE_NONE) &&
      (!isPlayerOrderedChase || !director || director.chaseCrew.includes(i))
    ) {
      _leadoutSlots[i] = nextLeadoutSlot++;
    } else {
      _leadoutSlots[i] = -1;
    }
    if (ri.isBreakawayRider && !ri.finished && ri.distanceM >= pelotonDist + 20) {
      _breakSlots[i] = breakSlotCount++;
    } else {
      _breakSlots[i] = -1;
    }
  }
  const chaseCount = nextLeadoutSlot;
  // Turns of 10 s in 2 Chase, taken by the two with most left. Even legs rotate in start-list order.
  const chaseTurn = Math.floor(elapsedSec / 10);
  let chaseLeadA = -1;
  let chaseLeadB = -1;
  if (isPlayerOrderedChase && chaseCount > 0) {
    if (director && director.mateTurn === chaseTurn && isOnDuty(director.matePullA) && (chaseCount < 2 || isOnDuty(director.matePullB))) {
      chaseLeadA = _leadoutSlots[director.matePullA];
      chaseLeadB = chaseCount < 2 ? chaseLeadA : _leadoutSlots[director.matePullB];
    } else {
      let idxA = -1;
      let idxB = -1;
      let scoreA = -Infinity;
      let scoreB = -Infinity;
      for (let i = 0; i < riders.length; i++) {
        if (_leadoutSlots[i] < 0) continue;
        const turnsAway = (_leadoutSlots[i] - (chaseTurn % chaseCount) + chaseCount) % chaseCount;
        const isBehind = riders[i].distanceM < pelotonDist - 42;
        const score = Math.round(riderEnergyPct(riders[i]) / 8) * 10 - turnsAway - (isBehind ? 1000 : 0);
        if (score > scoreA) {
          idxB = idxA;
          scoreB = scoreA;
          idxA = i;
          scoreA = score;
        } else if (score > scoreB) {
          idxB = i;
          scoreB = score;
        }
      }
      chaseLeadA = _leadoutSlots[idxA];
      chaseLeadB = idxB >= 0 ? _leadoutSlots[idxB] : chaseLeadA;
      if (director) {
        director.mateTurn = chaseTurn;
        director.matePullA = idxA;
        director.matePullB = idxB;
      }
    }
  }
  for (let i = 0; i < riders.length; i++) {
    const slot = _leadoutSlots[i];
    riders[i].isChasePulling = slot >= 0 && (slot === chaseLeadA || slot === chaseLeadB);
  }
  /** From this lead on the break saves its legs; longer races allow bigger gaps. */
  const breakEaseM = 380 * Math.max(1, Math.min(3, totalDist / 9000));
  const rotLead = breakSlotCount > 0 ? Math.floor(elapsedSec / 12) % breakSlotCount : 0;
  let rotLeadDist = 0;
  if (breakLead >= 0) {
    rotLeadDist = riders[breakLead].distanceM;
  } else if (breakSlotCount > 0) {
    for (let i = 0; i < riders.length; i++) {
      if (_breakSlots[i] === rotLead) {
        rotLeadDist = riders[i].distanceM;
        break;
      }
    }
  }

  // How fast the train in front of the player still is, 0-1. It counts until its last man swings off
  let trainLegs = 0;
  if (teamOrder === 'leadout' && playerRef && totalDist - playerRef.distanceM < SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      const aheadM = m.distanceM - playerRef.distanceM;
      if (_leadoutSlots[i] < 0 || m.leadoutPeelSide !== undefined || aheadM < 0.5 || aheadM > LEADOUT_TRAIN_REACH_M) continue;
      trainLegs = Math.max(trainLegs, m.leadoutLegs ?? 0);
    }
  }

  const playerHasJumped =
    playerRef !== null && ctx.playerRawWatts > calibration.ftp * 2.2 && playerRef.distanceM > pelotonDist - 5;

  let attackerName: string | undefined;
  let attackerDist = -Infinity;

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
    const signedCross = Math.sin(sample.headingRad - windRad);
    const leewardDir = signedCross >= 0 ? 1 : -1;

    const exposure = stage.crosswindSectors !== undefined ? windExposure(stage, r.distanceM, spline.scaleFactor) : 0;
    const cross =
      exposure > 0 && !isTT
        ? crosswindStrength(stage.windSpeedMs, sample.headingRad - windRad) * exposure
        : 0;
    const crosswindShiftM = !isTT && cross > 0 ? Math.sign(signedCross) * Math.min(0.85, cross * 0.85) : 0;

    const draftBonus = r.isPlayer ? abilitiesMult.draftBonusAdd : 0.02;
    r.draftFactor = isTT ? 0 : computeFieldDraft(i, riders.length, _distM, _latM, draftBonus, crosswindShiftM);
    let inGutter = false;
    let isInSideWind = false;
    if (stage.crosswindSectors !== undefined && !isTT) {
      inGutter = cross > GUTTER_FROM && (r.linePlace ?? 1) > ECHELON_SIZE;
      isInSideWind = cross > GUTTER_FROM;
      r.draftFactor *= 1 - ((r.linePlace ?? 1) > ECHELON_SIZE ? ECHELON_SHELTER_LOSS : ECHELON_WHEEL_LOSS) * cross;
      if (r.isPlayer && ctx.outMetrics) {
        ctx.outMetrics.crosswind = cross;
        ctx.outMetrics.isPlayerInGutter = inGutter;
      }
    }

    const isOnStones = pave !== null && isOnPave(pave, r.distanceM, spline.scaleFactor);
    if (isOnStones) r.draftFactor *= 1 - PAVE_SHELTER_LOSS;
    let stretched = 0;
    if (director && elapsedSec > PLACE_AFTER_SEC && r.groupLabel === 'Peloton' && distToFinish > PLACE_UNTIL_M && Math.abs(sample.gradePct) < PLACE_MAX_GRADE_PCT) {
      stretched = director.elastic * Math.max(0, Math.min(1, ((r.linePlace ?? 1) - ELASTIC_FROM_PLACE) / ELASTIC_FULL_PLACES));
      r.draftFactor *= 1 - ELASTIC_LOSS * stretched;
      if (r.isPlayer) {
        const passing = Math.min(1, (r.speedMs - director.bunchNowMs - PASS_FROM_MS) / PASS_SPAN_MS);
        if (passing > 0 && !hasWheelMovingUp(riders, i)) r.draftFactor *= 1 - PASS_LOSS * passing;
      }
    }
    if (r.isPlayer && ctx.outMetrics) ctx.outMetrics.playerStretch = stretched;

    let effectivePower = 0;
    let inTuck = false;

    if (r.isPlayer) {
      if (elapsedSec < 0.05 || ctx.playerRawWatts < calibration.ftp * 1.15 || ctx.playerLateralSteer !== 0) {
        _passDir = 0;
        _passBlockerId = null;
      }
      if (elapsedSec < 0.05 || ctx.playerLateralSteer !== 0) {
        _draftTargetId = null;
      }
      // Pull out around blockers at >= 1.25x FTP (sprint animation & boost remain aligned at > 1.35x FTP)
      const isSurging = ctx.playerRawWatts >= calibration.ftp * 1.25;
      const inLeadoutZone = teamOrder === 'leadout' && totalDist - r.distanceM < LEADOUT_RUN_IN_M;

      // Manual steering always wins; on high-power sprint surge, pull out around blockers with hysteresis (holding leadout wheel unless >= 1.45x FTP)
      if (!isTT && ctx.playerLateralSteer === 0) {
        if (isSurging) {
          _draftTargetId = null;
          let leadoutMate: LiveRiderSimState | null = null;
          const guide = director && director.escort >= 0 ? riders[director.escort] : null;
          if (guide && ctx.playerRawWatts < calibration.ftp * 1.45 && guide.distanceM - r.distanceM > 0.8 && guide.distanceM - r.distanceM < 8) {
            leadoutMate = guide;
          } else if (inLeadoutZone && ctx.playerRawWatts < calibration.ftp * 1.45) {
            let bestLeadDist = Infinity;
            for (let j = 0; j < riders.length; j++) {
              const o = riders[j];
              if (_leadoutSlots[j] < 0 || o.leadoutPeelSide !== undefined) continue;
              const dx = o.distanceM - r.distanceM;
              const dy = Math.abs(o.lateralOffsetM - r.lateralOffsetM);
              if (dx >= 0.8 && dx <= 6.5 && dy < 1.1 && dx < bestLeadDist) {
                bestLeadDist = dx;
                leadoutMate = o;
              }
            }
          }
          if (leadoutMate) {
            _passDir = 0;
            _passBlockerId = null;
            r.targetLateralM += (leadoutMate.lateralOffsetM - r.targetLateralM) * Math.min(1, dtSec * 2.5);
          } else {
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
              const canGoRight = blocker.lateralOffsetM + 1.35 <= 3.25;
              const canGoLeft = blocker.lateralOffsetM - 1.35 >= -3.25;
              let passDir = 0;
              if (_passBlockerId === blocker.id && _passDir !== 0 && ((_passDir > 0 && canGoRight) || (_passDir < 0 && canGoLeft))) {
                passDir = _passDir;
              } else if (canGoRight && canGoLeft) {
                passDir = rightClear <= leftClear ? 1 : -1;
              } else if (canGoRight) {
                passDir = 1;
              } else if (canGoLeft) {
                passDir = -1;
              }
              _passBlockerId = blocker.id;
              _passDir = passDir;
              if (passDir !== 0) {
                const targetLane = Math.max(-3.25, Math.min(3.25, blocker.lateralOffsetM + passDir * 1.35));
                r.targetLateralM += (targetLane - r.targetLateralM) * Math.min(1, dtSec * 3.0);
              }
            } else {
              _passBlockerId = null;
            }
          }
        } else {
          // Natural wheel-following auto-draft assist with hysteresis to prevent wheel ping-ponging
          let bestTarget: LiveRiderSimState | null = null;
          let bestScore = Infinity;
          for (let j = 0; j < riders.length; j++) {
            const o = riders[j];
            if (o.isPlayer) continue;
            const dx = o.distanceM - r.distanceM;
            if (dx < 1.0 || dx > 12.0) continue; // stay in line behind a wheel that is a little close, too
            const dy = Math.abs(o.lateralOffsetM - r.lateralOffsetM);
            if (director && j === director.escort && dx < 8) {
              bestTarget = o;
              break;
            }
            if (dy > 2.5) continue;
            const stickBonus = o.id === _draftTargetId ? -1.6 : 0;
            const score = dx + dy * 2.5 + Math.max(0, 1.6 - dx) * 4 + stickBonus;
            if (score < bestScore) {
              bestScore = score;
              bestTarget = o;
            }
          }
          _draftTargetId = bestTarget ? bestTarget.id : null;
          if (bestTarget) {
            const followRate = pelotonPaceLabel !== 'Steady' ? 1.65 : 1.25;
            const draftGoalLat = Math.max(-3.15, Math.min(3.15, bestTarget.lateralOffsetM + crosswindShiftM));
            r.targetLateralM += (draftGoalLat - r.targetLateralM) * Math.min(1, dtSec * followRate);
          }
        }
      } else {
        r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM + ctx.playerLateralSteer * 3.2 * dtSec));
      }

      r.targetLateralM = Math.max(-3.25, Math.min(3.25, r.targetLateralM));
      const playerLatDelta =
        ctx.playerLateralSteer === 0
          ? Math.max(-1.25 * dtSec, Math.min(1.25 * dtSec, (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 2.8)))
          : (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 4.5);
      r.lateralOffsetM = Math.max(-3.25, Math.min(3.25, r.lateralOffsetM + playerLatDelta));

      if (teamOrder === 'leadout' && totalDist - r.distanceM < LEADOUT_RUN_IN_M) {
        for (let j = 0; j < riders.length; j++) {
          const m = riders[j];
          if (_leadoutSlots[j] < 0 || m.leadoutPeelSide !== undefined || m.leadoutLegs === undefined) continue;
          const dx = m.distanceM - r.distanceM;
          if (dx < 1 || dx > 6 || Math.abs(m.lateralOffsetM - r.lateralOffsetM) > 1) continue;
          r.draftFactor = Math.min(0.50, r.draftFactor + LEADOUT_SHELTER * m.leadoutLegs);
          break;
        }
      }

      // Player always delivers true smart-trainer / input watts (zero artificial W' or stamina caps)
      const rawW = Math.max(0, ctx.playerRawWatts);
      r.powerCapped = false;

      let signatureMult = 1;
      if (ctx.signature) {
        let leadM = Infinity;
        if (ctx.signature.type === 'rouleur') for (let j = 0; j < riders.length; j++) if (riders[j] !== r) leadM = Math.min(leadM, r.distanceM - riders[j].distanceM);
        _signatureMoment.distanceM = r.distanceM;
        _signatureMoment.toGoM = totalDist - r.distanceM;
        _signatureMoment.watts = rawW;
        _signatureMoment.ftp = calibration.ftp;
        _signatureMoment.isTimeTrial = isTT;
        _signatureMoment.isInBreak = director?.playerInBreak ?? false;
        _signatureMoment.leadM = leadM;
        signatureMult = stepSignature(ctx.signature, _signatureMoment, dtSec);
      }

      effectivePower = applyEffectivePower(
        rawW,
        calibration.ftp,
        sample.gradePct,
        abilitiesMult,
        ctx.fitness ?? 62,
        signatureMult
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

      inTuck = sample.gradePct <= -3.5 && rawW < Math.max(20, calibration.ftp * 0.08) && r.speedMs >= 15.0;
      r.effortState = inTuck
        ? 'tuck'
        : rawW > calibration.ftp * 1.35
        ? 'sprint'
        : sample.gradePct > 5.5 && r.cadenceRpm > 0 && r.cadenceRpm < 76
        ? 'standing'
        : 'seated';

      if (director && director.bunchFrontM > 0) {
        const aheadM = r.distanceM - director.bunchFrontM;
        if (aheadM >= CLEAR_OF_BUNCH_M) {
          r.breakawayTimeSec = (r.breakawayTimeSec ?? 0) + dtSec;
          r.breakawayDistM = (r.breakawayDistM ?? 0) + r.speedMs * dtSec;
        }
        else if (aheadM >= -ON_THE_FRONT_M && r.draftFactor < IN_THE_WIND_DRAFT) r.frontTimeSec = (r.frontTimeSec ?? 0) + dtSec;
      }
    } else {
      const aiScale = r.aiScale ?? 1.0;
      const baseAiFtp = playerFtpWkg * r.weightKg * aiScale;
      const frontBasePct = 0.91 * pelotonTempoMult;
      // Sheltered AI riders modulate effort so the pack cruises cleanly at Z2/low Z3 in the draft
      let plannedPct = isTT ? Math.max(1, r.ttPacePct ?? 1) : 1;
      let targetPct =
        !isTT && r.draftFactor >= 0.14
          ? frontBasePct * (1 - r.draftFactor * 0.50)
          : frontBasePct;
      let intent: LiveRiderSimState['aiIntent'] = 'cruise';
      let isBreakActive = false;
      let sprintLineM = Infinity; // metres to the line this rider is sprinting for
      let sprintEffort = 1;
      // "3 Leadout": metres this teammate is short of (+) or past (-) the slot ahead of the player
      let trainDeltaM = Infinity;
      let onDuty = false; // working in the wind for the team

      const grade = sample.gradePct;
      const myDistToFinish = totalDist - r.distanceM;
      const isTrainRider = trains !== null && isInTrain(trains, i, myDistToFinish);

      if (isTT) {
        targetPct = (r.ttPacePct ?? 1) * (1 + terrainShiftPct(grade)) * ttPacingMult(r.ttPacing ?? 0, r.distanceM / totalDist);
        if (myDistToFinish < 300) targetPct += 0.06;
        intent = 'cruise';
      } else {
        // Rotating 4-rider breakaway paceline (or organic mid-stage launch on hills/alpine stages)
        if (r.isBreakawayRider && myDistToFinish > SPRINT_WINDUP_M) {
          const gapAhead = r.distanceM - pelotonDist;
          if (gapAhead >= 20) {
            isBreakActive = true;
            intent = 'break';
            const gapBias =
              gapAhead <= 140
                ? 1.0
                : gapAhead >= breakEaseM
                ? 0.88
                : 1.0 - ((gapAhead - 140) / (breakEaseM - 140)) * 0.12;
            const legs = workingLegs(riderEnergyPct(r));
            const fatigueBias = 0.88 + 0.12 * legs;
            const sinceSettledSec = director ? elapsedSec - director.settledSec : Infinity;
            const phaseBoost =
              sinceSettledSec < BREAK_START_SEC
                ? BREAK_START_BOOST * (1 - sinceSettledSec / BREAK_START_SEC)
                : BREAK_FINALE_BOOST * Math.max(0, Math.min(1, (raceProgress - 0.7) / 0.15)) * legs;
            const chaseResponse = isPlayerOrderedChase
              ? BREAK_CHASE_RESPONSE * Math.max(0, Math.min(1, (200 - gapAhead) / 80))
              : 0;
            const aiBreakPct =
              director?.playerInBreak || isHills
                ? 0
                : BREAK_AI_PCT[stage.tier] * (1 + BREAK_AI_LONG_GAIN * Math.max(0, Math.min(1, (totalDist - 8000) / 12000)));
            const frontPct = (BREAK_FRONT_PCT + aiBreakPct + chaseResponse) * gapBias * fatigueBias + phaseBoost;
            const mySlot = _breakSlots[i];
            if (director && breakLead >= 0 && playerRef) {
              // The player is one of us: ride at the pace we agree on, and give a willing companion time to close up
              const isAttack = director.breakAttacker >= 0;
              const behindM = rotLeadDist - playerRef.distanceM;
              const waitPct = !isAttack && director.cooperation >= 0.4 && behindM > 14 && behindM < 45 ? 0.07 : 0;
              const commitPct =
                director.cooperation >= 0.5 ? BREAK_LONG_RACE_PCT * Math.max(0, Math.min(1, (totalDist - 6000) / 5000)) : 0;
              const pacePct = Math.max(0.7, frontPct + (director.cooperation - 0.7) * BREAK_COOPERATION_PCT + commitPct - waitPct);
              director.breakPacePct = pacePct * aiScale;
              if (i === director.breakAttacker) {
                const leftSec = director.breakAttackUntilSec - elapsedSec;
                targetPct = leftSec > director.breakAttackSec - 6 ? 1.7 : 1.2;
                intent = 'attack';
              } else if (i === breakLead) {
                targetPct = pacePct;
              } else {
                let rank = 1;
                for (let j = 0; j < riders.length; j++) {
                  if (j === i || j === breakLead || _breakSlots[j] < 0) continue;
                  const older = director.lastPullSec[j] - director.lastPullSec[i];
                  if (older < 0 || (older === 0 && j < i)) rank++;
                }
                const slotDelta = riders[breakLead].distanceM - rank * 2.2 - r.distanceM;
                const slotAdj = Math.max(-0.3, Math.min(isAttack ? 0.3 : 0.18, slotDelta * 0.045));
                targetPct = Math.max(0.45, pacePct * (1 - r.draftFactor * 0.42) + slotAdj);
              }
            } else if (mySlot === rotLead) {
              targetPct = frontPct;
            } else {
              const relSlot = (mySlot - rotLead + breakSlotCount) % breakSlotCount;
              const slotTargetDist = rotLeadDist - relSlot * 2.2;
              const slotDelta = slotTargetDist - r.distanceM;
              const slotAdj = Math.max(-0.22, Math.min(0.18, slotDelta * 0.045));
              targetPct = Math.max(0.5, frontPct * (1 - r.draftFactor * 0.42) + slotAdj);
            }
          }
        }

        // Riders who cannot climb roll over an uphill finish instead of sprinting for a place in the thirties
        const hasGivenUp = isHills && grade > 4 && (r.ratings.mountain + r.ratings.hills) / 2 < climbField.giveUpBelow - 2;
        if (isHills && grade > climbField.rampFromPct && (!isBreakActive || grade >= CLIMB_RAMP_FULL_PCT)) {
          const skill = stage.biome === 'alpine' ? r.ratings.mountain : (r.ratings.mountain + r.ratings.hills) / 2;
          const climb = climbAt(director, r.distanceM);
          if (climb) plannedPct = climb.effort;
          const climbPct = (climb?.effort ?? 1) *
            ((stage.biome === 'alpine' ? climbField.alpinePct : climbField.hillsPct) +
            (skill - climbField.refRating) * climbField.skillPct +
            Math.max(0, skill - climbField.topAbove) * climbField.topPct +
            (climb?.isToFinish ? -Math.min(CLIMB_GIVE_UP_MAX, Math.max(0, climbField.giveUpBelow - skill) * CLIMB_GIVE_UP_PCT) * Math.max(0, Math.min(1, (raceProgress - 0.3) / 0.3)) : 0) +
            CLIMB_LATE_PCT * raceProgress);
          const t = Math.min(1, (grade - climbField.rampFromPct) / (CLIMB_RAMP_FULL_PCT - climbField.rampFromPct));
          let groupPct = 0;
          const toGroupM = climbGroupDist - r.distanceM;
          const extraPct = director ? climbExtra(director.climbPlay, riders, i, elapsedSec) : 0;
          if (extraPct < 0.1 && Math.abs(toGroupM) < CLIMB_GROUP_REACH_M && raceProgress < (director?.plot.groupUntil ?? CLIMB_GROUP_UNTIL)) {
            // Wait for company when clear of it, dig in to stay with it while there is something left
            const canDig = r.wPrimeJ > r.wPrimeMaxJ * 0.15;
            groupPct = Math.max(
              climbGroupChasing ? -0.02 : -0.1,
              Math.min(canDig ? 0.03 : 0, toGroupM * 0.005 + (climbGroupChasing ? 0.03 : 0))
            );
          }
          let planPct = 0;
          if (director && director.phase === 'settled' && !director.playerInBreak && !climb?.isToFinish) {
            if (r.isBreakawayRider) planPct = BREAK_CLIMB_PCT[stage.tier];
            else if (extraPct < 0.1 && (!director.isControlling || raceProgress < BUNCH_CLIMB_EASE_UNTIL)) {
              // The best climbers do not ride away from the others for nothing either
              const aheadM = r.distanceM - pelotonDist - CLIMB_WAIT_FROM_M;
              planPct = -(director.isControlling ? BUNCH_CLIMB_EASE_CONTROLLED : BUNCH_CLIMB_EASE) - Math.max(0, Math.min(CLIMB_WAIT_PCT, aheadM * 0.006));
            }
          }
          targetPct += (climbPct + groupPct + planPct - targetPct) * t * t * (3 - 2 * t);
          if (extraPct !== 0 && !isBreakActive && grade > climbField.rampFromPct + 0.5) {
            if (director && director.climbPlay.pullers.includes(i) && director.climbPlay.captain >= 0) {
              // A helper rides at the pace of his captain, which is more than he can hold
              const captain = riders[director.climbPlay.captain];
              const holdM = climbGroupDist + 5 - r.distanceM;
              const capSkill = stage.biome === 'alpine' ? captain.ratings.mountain : (captain.ratings.mountain + captain.ratings.hills) / 2;
              targetPct = Math.max(targetPct, targetPct + (capSkill - skill) * climbField.skillPct + director.climbPlay.press + Math.max(-0.12, Math.min(0.16, holdM * 0.02)));
              intent = 'chase';
            } else {
              targetPct += extraPct;
              if (extraPct > 0.1) intent = 'attack';
            }
          }
        } else if (isHills && grade < -2 && director && director.phase === 'settled' && !director.playerInBreak && !director.isControlling && !r.isBreakawayRider) {
          // Nobody takes risks downhill for a break that has been let go
          targetPct -= BUNCH_DESCENT_EASE;
        } else if (grade >= 5.0) {
          targetPct = 0.94 + (r.ratings.mountain - 70) * 0.01;
          const extraPct = director && !isBreakActive ? climbExtra(director.climbPlay, riders, i, elapsedSec) : 0;
          targetPct += extraPct;
          if (extraPct > 0.1) intent = 'attack';
        }

        if (grade >= 5.0) {
          if (r.isStar && grade >= 7.0 && raceProgress > 0.42 && r.wPrimeJ > r.wPrimeMaxJ * 0.25) {
            targetPct += isHills ? CLIMB_STAR_KICK : 0.13;
            intent = 'attack';
          } else if (myDistToFinish < (isHills ? 350 : 1500) && r.wPrimeJ > r.wPrimeMaxJ * 0.15) {
            targetPct += 0.1;
            intent = 'attack';
          }
        }

        if (sample.surface === 'cobbles') {
          targetPct += isOnStones
            ? Math.max(-0.2, Math.min(0.12, (r.ratings.cobbles - PAVE_SKILL_REF[stage.tier]) * PAVE_SKILL_PCT))
            : (r.ratings.cobbles - 70) * 0.005 + 0.03;
        }

        if (upcomingLine) {
          const distToLine = upcomingLine.distKm * 1000 * spline.scaleFactor - r.distanceM;
          if (distToLine > 0 && distToLine < INTERMEDIATE_WINDUP_M) {
            if (upcomingLine.type === 'sprint' && (r.role === 'sprinter' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.42;
              intent = 'sprint';
              sprintLineM = distToLine;
              sprintEffort = INTERMEDIATE_EFFORT;
            } else if (upcomingLine.type === 'kom' && (r.role === 'climber' || r.isStar) && r.wPrimeJ > r.wPrimeMaxJ * 0.2) {
              targetPct = 1.22;
              intent = 'attack';
            }
          }
        }

        if (!isBreakActive && myDistToFinish < finaleM + 300 && myDistToFinish >= SPRINT_WINDUP_M) {
          if (r.isSpent) {
            // Nothing left to work with: just hang on
          } else if (r.role === 'domestique') {
            targetPct = Math.max(targetPct, 1.02);
            intent = 'leadout';
          } else if (r.role === 'sprinter' || r.role === 'leader') {
            // Sprinters fight their way to the front before the last corner, whoever leads the bunch there
            const toFrontM = director && r.role === 'sprinter' ? Math.max(0, director.bunchFrontM - 6 - r.distanceM) : 0;
            targetPct = Math.max(targetPct, 0.94 + Math.min(SPRINTER_MOVE_UP, toFrontM * 0.012));
          }
        } else if (myDistToFinish < SPRINT_WINDUP_M && (r.wPrimeJ > 600 || r.sprintLaunchSec !== undefined)) {
          if (stage.biome === 'alpine') {
            targetPct = Math.max(targetPct, 1.16 + (r.ratings.accel - 65) * 0.008);
            intent = 'attack';
          } else if (myDistToFinish < FINISH_KICK_SEC * r.speedMs && !hasGivenUp) {
            // A full bunch comes to the last corner, but most of it has no business in the sprint
            const isPassenger = !isHills && r.ratings.sprint < PASSENGER_BELOW[stage.tier] && r.role !== 'sprinter' && !r.isBreakawayRider && !r.isTeammate;
            targetPct = Math.max(targetPct, isPassenger ? PASSENGER_PCT : 1.4 + (r.ratings.sprint - 68) * 0.02);
            intent = 'sprint';
            sprintLineM = myDistToFinish;
            sprintEffort = stage.tier === 'continental' && r.ratings.sprint < 66 ? NO_SPRINTER_EFFORT : 1;
            if (isPassenger) sprintEffort *= PASSENGER_EFFORT;
            // The fight for a line of their own costs the sprinter some of the shelter it gives him
            else if (trains && hasTrain(trains, i)) sprintEffort *= TRAIN_SPRINT_SHARE;
          }
        }

        const move = director ? director.move[i] : MOVE_NONE;
        if (director && move === MOVE_ATTACK && elapsedSec >= director.moveSinceSec[i]) {
          // Jump hard, then ride together with whoever came along
          const behindM = director.moveFrontM - r.distanceM;
          const sinceSec = elapsedSec - director.moveSinceSec[i];
          const holdPct = ATTACK_HOLD_PCT - ATTACK_CLIMB_EASE * Math.max(0, Math.min(1, grade / 6));
          const movePct =
            sinceSec < ATTACK_JUMP_SEC
              ? ATTACK_JUMP_PCT
              : sinceSec < ATTACK_CLEAR_SEC
              ? ATTACK_JUMP_PCT + ((holdPct + 0.1 - ATTACK_JUMP_PCT) * (sinceSec - ATTACK_JUMP_SEC)) / (ATTACK_CLEAR_SEC - ATTACK_JUMP_SEC)
              : (i === director.orderedMate ? holdPct + 0.04 : holdPct) -
                // Nobody holds that for ever: from here on the chase gains
                (director.moveSticks || director.phase === 'settled' || director.isPlayerMove ? 0 : Math.min(ATTACK_FADE_MAX, (sinceSec - ATTACK_CLEAR_SEC) * (ATTACK_FADE_PER_SEC / director.moveScale))) + Math.min(0.22, Math.max(0, behindM - 2) * 0.03) - (director.moveSize > 1 && behindM < 1 ? 0.04 : 0);
          targetPct = Math.max(targetPct, movePct);
          intent = 'attack';
          isBreakActive = true;
        } else if (move === MOVE_SIT_UP) {
          targetPct = Math.min(targetPct, 0.5);
          intent = 'recover';
        } else if (director && (i === director.pullerA || i === director.pullerB) && myDistToFinish > 1000) {
          // The team in charge rides on the front of the bunch, a length apart
          const holdM = pelotonDist + CHASE_FRONT_M - (i === director.pullerB ? CHASE_SLOT_SPACING_M : 0) - r.distanceM;
          targetPct = Math.max(0.35, 1.05 * pelotonTempoMult + Math.max(-0.7, Math.min(0.08, holdM * 0.045)));
          intent = 'chase';
          onDuty = true;
        }

        if (inGutter && !isBreakActive && intent !== 'sprint') {
          // No shelter and no room in the echelon: strong riders hang on a little longer
          targetPct = Math.min(targetPct, GUTTER_PCT + (r.ratings.flat - 70) * 0.006);
        }

        if (r.isHelpingPlayer && playerRef) {
          // Soft-pedal until the player is near, then come up to his speed in time and take him along
          const leadM = r.distanceM - playerRef.distanceM;
          const wantMs = helperSpeedMs(leadM, playerRef.speedMs, pelotonSpeedMs);
          // He sits up and feathers the brakes, or the bunch is out of sight before the two have met
          if (leadM > 12 && r.speedMs > wantMs) r.speedMs = Math.max(wantMs, r.speedMs - HELPER_BRAKE_MS2 * dtSec);
          const bikeKg = 8;
          const airMs = wantMs + headwindMs;
          const holdN = 0.5 * 1.2 * 0.295 * (1 - r.draftFactor) * airMs * Math.abs(airMs) + (r.weightKg + bikeKg) * 9.81 * (0.004 + sample.grade);
          const needW = (holdN + (r.weightKg + bikeKg) * Math.max(-1, Math.min(HELPER_PUSH_MS2, (wantMs - r.speedMs) * 0.9))) * wantMs / 0.97;
          targetPct = Math.max(0.2, Math.min(leadM < 1.5 ? 1.9 : HELPER_MAX_PCT, needW / Math.max(1, baseAiFtp)));
          intent = 'protect';
          onDuty = leadM < 10;
        }

        // PCM Tactical Team Radio orders for active teammates
        if (_leadoutSlots[i] >= 0) {
          if (isPlayerOrderedChase && myDistToFinish >= 450) {
            const legs = workingLegs(riderEnergyPct(r));
            onDuty = r.isChasePulling === true;
            const isPulling = r.isChasePulling;
            const pullPct = ctx.playerRole === 'leader' ? 1.24 : 1.20;
            const supportPct = ctx.playerRole === 'leader' ? 1.06 : 1.02;
            // Hold station on the front of the bunch: tow it along instead of riding away from it
            const slotRank = (_leadoutSlots[i] - chaseLeadA + chaseCount) % chaseCount;
            const slotDelta = pelotonDist + CHASE_FRONT_M - slotRank * CHASE_SLOT_SPACING_M - r.distanceM;
            const slotAdj = Math.max(-0.85, Math.min(0.06, slotDelta * 0.045));
            const basePct = isPulling ? pullPct - 0.18 * (1 - legs) : supportPct * (1 - r.draftFactor * 0.42);
            targetPct = Math.max(0.35, basePct + slotAdj);
            intent = 'chase';
          } else if (teamOrder === 'leadout' && playerRef && myDistToFinish >= 450) {
            // What counts in the sprint is what the race, and the train itself, have left him
            r.leadoutLegs = kickLegs(r);
            const legs = r.leadoutLegs;
            onDuty = r.draftFactor < 0.3;
            const slotIdx = _leadoutSlots[i];
            const slotDist = playerRef.distanceM + 2.4 + slotIdx * 2.3;
            const leadDelta = slotDist - r.distanceM;
            // Fight for position on the run-in, so the train keeps up when the player moves up the bunch
            const runInBoost =
              myDistToFinish < LEADOUT_RUN_IN_M && r.distanceM < pelotonDist + LEADOUT_CLEAR_M + LEADOUT_FRESH_CLEAR_M * legs ? LEADOUT_RUN_IN_BOOST * legs : 0;
            // Tired men ride along in the bunch, so they win no places for the player either
            const push = LEADOUT_TIRED_PUSH + (1 - LEADOUT_TIRED_PUSH) * legs;
            const leadPct =
              leadDelta > 3.0
                ? 1 + 0.14 * push + runInBoost
                : leadDelta > 0
                ? 1 + 0.07 * push + runInBoost
                : leadDelta > -3.0
                ? 1.0 + runInBoost * 0.75
                : Math.max(0.6, 0.86 + Math.min(0, leadDelta + 8) * 0.03); // too far up the road: wait for the player
            if (leadDelta <= -3.0 && intent !== 'sprint' && intent !== 'attack') {
              targetPct = leadPct;
            } else {
              targetPct = Math.max(targetPct, leadPct);
            }
            const place = r.leadoutPeelSide === undefined ? _train.indexOf(i) : -1;
            if (place === 0) {
              // The front man sets the pace. He only waits when the player cannot hold the wheel
              const pull = (myDistToFinish < LEADOUT_RUN_IN_M ? TRAIN_PULL_LATE_PCT : TRAIN_PULL_PCT) * (0.75 + 0.25 * legs);
              const wait = Math.max(0, Math.min(1.1, (trainGapM - 2) * 0.16));
              targetPct = Math.max(0.6, pull - wait);
              const overW = (targetPct - 1) * baseAiFtp;
              if (overW > 0 && r.draftFactor < 0.3) r.wPrimeJ = Math.max(0, r.wPrimeJ - overW * TRAIN_WIND_COST * dtSec);
              if (r.wPrimeJ < r.wPrimeMaxJ * TRAIN_EMPTY) r.leadoutPeelSide = playerRef.lateralOffsetM >= 0 ? -1 : 1;
            } else if (place > 0) {
              const front = riders[_train[place - 1]];
              const slotM = Math.max(front.distanceM - 2.3, playerRef.distanceM + 2.2) - r.distanceM;
              const wantMs = Math.max(playerRef.speedMs, front.speedMs) + Math.max(-1.2, Math.min(1.6, slotM * 0.35));
              targetPct = linePct(r, wantMs, headwindMs, sample.grade, baseAiFtp);
            }
            if (intent !== 'sprint' && intent !== 'attack') {
              intent = 'leadout';
            }
          }
        }

        if (_leadoutSlots[i] >= 0 && teamOrder === 'leadout' && playerRef && sprintLineM === myDistToFinish) {
          trainDeltaM = playerRef.distanceM + 2.4 + _leadoutSlots[i] * 2.3 - r.distanceM;
          if (trainDeltaM > LEADOUT_TRAIN_REACH_M || trainDeltaM < -LEADOUT_SERVE_REACH_M) trainDeltaM = Infinity;
          if (r.leadoutPeelSide === undefined && Math.abs(playerRef.distanceM - r.distanceM) < LEADOUT_SERVE_REACH_M) {
            // The last man stays until the player goes, however tired he is; those in front of him are done sooner
            let menBehind = 0;
            for (let j = 0; j < riders.length; j++) {
              if (j === i || !isTrainMan(riders[j], director, j) || riders[j].distanceM < playerRef.distanceM - 1) continue;
              if (riders[j].distanceM < r.distanceM || (riders[j].distanceM === r.distanceM && j < i)) menBehind++;
            }
            const peelM =
              sprintGoDistanceM(playerRef.speedMs, playerRef.gradePct) +
              LEADOUT_PEEL_LEAD_M +
              (menBehind > 0 ? LEADOUT_TIRED_PEEL_M * (1 - (r.leadoutLegs ?? leadoutLegs(riderEnergyPct(r)))) + menBehind * LEADOUT_PEEL_STEP_M : 0);
            if (myDistToFinish < peelM) {
              // Swing off to the nearer edge, unless the player is already riding along it
              const nearSide = playerRef.lateralOffsetM >= 0 ? 1 : -1;
              r.leadoutPeelSide = Math.abs(playerRef.lateralOffsetM) < 1.4 ? nearSide : nearSide === 1 ? -1 : 1;
            }
          }
        }
        if (trains && isTrainRider && sprintLineM === Infinity) {
          const train = trains.trains[trains.trainOf[i]];
          const place = trains.placeOf[i];
          if (place === 0 && director) {
            const lateT = Math.max(0, Math.min(1, (1300 - myDistToFinish) / 500));
            // Behind the first riders he brings the line up to them; on the front he does not ride away from it
            const next = riders[train.size > 1 ? train.men[1] : train.sprinter];
            const waitPct = Math.max(0, Math.min(0.5, (r.distanceM - next.distanceM - RIVAL_TRAIN_GAP_M - 2) * 0.08));
            const moveUpPct = Math.max(0, Math.min(0.2, (director.bunchFrontM - 1 - r.distanceM) * 0.02));
            targetPct = RIVAL_TRAIN_PCT + (RIVAL_TRAIN_LATE_PCT - RIVAL_TRAIN_PCT) * lateT + moveUpPct - waitPct;
          } else if (place > 0) {
            const front = riders[train.men[place - 1]];
            const slotM = front.distanceM - RIVAL_TRAIN_GAP_M - r.distanceM;
            targetPct = linePct(r, front.speedMs + Math.max(-1, Math.min(1.4, slotM * 0.22)), headwindMs, sample.grade, baseAiFtp);
          }
          intent = 'leadout';
        }
        if (director && playerRef && i === director.escort) {
          const leadM = r.distanceM - playerRef.distanceM;
          // He only makes ground with the player on his wheel, so whoever cannot follow is not left behind
          const isOn = leadM > 1 && leadM < 5 && Math.abs(r.lateralOffsetM - playerRef.lateralOffsetM) < 1.6;
          const wantMs = isOn ? Math.max(pelotonSpeedMs + ESCORT_GAIN_MS, playerRef.speedMs) + Math.max(-1, Math.min(0.6, (ESCORT_WHEEL_M - leadM) * 0.5)) : playerRef.speedMs + Math.max(-2, Math.min(2, (ESCORT_WHEEL_M - leadM) * 0.4));
          targetPct = linePct(r, wantMs, headwindMs, sample.grade, baseAiFtp);
          intent = 'protect';
          onDuty = true;
        }
        if (r.leadoutPeelSide !== undefined) intent = 'recover';
        if (playerRef && director && i === director.rivalIdx && (isRivalOnWheel || isRivalFollowing)) {
          const slotM = playerRef.distanceM - RIVAL_WHEEL_GAP_M - r.distanceM;
          targetPct = linePct(r, playerRef.speedMs + Math.max(-1.2, Math.min(isRivalFollowing ? 3 : 1.4, slotM * 0.3)), headwindMs, sample.grade, baseAiFtp, isRivalFollowing ? RIVAL_JUMP_PCT : undefined);
          intent = isRivalFollowing ? 'attack' : 'chase';
        }

        // Keep non-break peloton cohesive with realistic gentle elastic spacing
        if (!isBreakActive && r.groupLabel === 'Peloton' && intent === 'cruise') {
          const offset = r.distanceM - pelotonDist;
          if (offset < -12 && offset >= -OUT_OF_BUNCH_M) targetPct += 0.07;
          else if (offset > 14) targetPct -= 0.08;
        }
        if (!isHills && pave === null && !playerIsAway && !isBreakActive && !r.isBreakawayRider && !r.isSpent && !inGutter && intent === 'cruise' && Math.abs(grade) < 3 && myDistToFinish <= finaleM + 300 && myDistToFinish >= SPRINT_WINDUP_M) {
          const backM = pelotonDist - r.distanceM;
          if (backM > RUN_IN_HOLD_FROM_M && backM < RUN_IN_HOLD_TO_M && r.wPrimeJ > r.wPrimeMaxJ * RUN_IN_HOLD_RESERVE)
            targetPct = Math.max(targetPct, Math.min(RUN_IN_HOLD_MAX_PCT, 0.8 + backM * 0.02));
        }
        if (lastTopM > 0 && r.distanceM > lastTopM && r.distanceM > pelotonDist + LATE_CLIMB_AHEAD_M && intent === 'cruise' && !isBreakActive && !r.isSpent && myDistToFinish > finaleM) {
          targetPct = Math.max(targetPct, LATE_CLIMB_TEMPO * (1 - r.draftFactor * 0.5));
        }
        if (holdTogether > 0 && !isBreakActive && !r.isBreakawayRider && intent === 'cruise' && !r.isSpent && myDistToFinish > finaleM) {
          const offset = r.distanceM - pelotonDist;
          if (offset < -HOLD_TOGETHER_BACK_M && targetPct < HOLD_TOGETHER_CLOSE_PCT) {
            targetPct = Math.min(HOLD_TOGETHER_CLOSE_PCT, targetPct + holdTogether * Math.min(0.3, (-offset - HOLD_TOGETHER_BACK_M) * 0.012));
          } else if (offset > HOLD_TOGETHER_FRONT_M) {
            targetPct -= holdTogether * Math.min(0.25, (offset - HOLD_TOGETHER_FRONT_M) * 0.01);
          }
        }
      }

      // Riders who lost the bunch share the work: one in the wind, the others in line on his wheel
      const isOffBack =
        !isTT && !isBreakActive && !r.isHelpingPlayer && intent === 'cruise' && grade < 4 && !r.isSpent && r.distanceM < pelotonDist - OFF_BACK_M && myDistToFinish > finaleM;
      if (isOffBack) {
        let nextM = Infinity;
        for (let j = 0; j < riders.length; j++) {
          const dx = _distM[j] - r.distanceM;
          if (j === i || dx < 0 || dx > 12 || (dx === 0 && j > i) || riders[j].isPlayer) continue;
          // Whoever has fresher legs than the man in front comes through, and so the turns go round
          if (dx < 5 && riders[j].staminaPct < r.staminaPct - 2) continue;
          if (dx < nextM) nextM = dx;
        }
        if (nextM < OFF_BACK_WHEEL_M) targetPct = Math.max(0.5, targetPct - (OFF_BACK_WHEEL_M - nextM) * 0.14);
        else if (r.distanceM > pelotonDist - OFF_BACK_SIGHT_M) targetPct = Math.max(targetPct, OFF_BACK_PULL_PCT * (1 - r.draftFactor * 0.35));
      }

      // On a climb of close to an hour the limit lies below FTP, for everyone
      const sustainPct = Math.min(1, plannedPct);
      if (targetPct > 1.06 * sustainPct && r.wPrimeJ < 400) {
        targetPct = 0.96 * sustainPct;
      }
      if (r.staminaPct < 30 && targetPct > 1.18) {
        targetPct = 1.08 + (targetPct - 1.08) * (0.65 + (r.staminaPct / 30) * 0.35);
      }

      const wave = Math.sin(elapsedSec * 0.35 + r.bibNumber * 1.7) * 0.025;
      let aiWatts = Math.max(60, baseAiFtp * (targetPct + wave));
      if (sprintLineM < Infinity) {
        const inTrain = trainDeltaM < Infinity;
        const energy = riderEnergyPct(r);
        // Tired legs sprint slower, and a lead-out man gives what the day has left him
        const legShare = inTrain
          ? LEADOUT_EMPTY_SHARE + (LEADOUT_FRESH_SHARE - LEADOUT_EMPTY_SHARE) * (r.leadoutLegs ?? leadoutLegs(energy))
          : (0.73 + 0.2 * Math.min(1, energy / 70)) * (1 - teamWorkLoss(director, r.teamId, elapsedSec)) +
            // Whoever was towed to the line in a break pays it back with a fresh sprint
            (r.isBreakawayRider ? TOWED_SPRINT_GAIN * Math.max(0, Math.min(1, (energy - 70) / 15)) : 0);
        const peak = sprintPeakWatts(r, player6sWkg, stage.tier, grade) * sprintEffort * legShare;
        // The pace winds up towards the launch, so an early long-range jump gets no free gap
        const secToLine = sprintLineM / Math.max(3, r.speedMs);
        if (secToLine < SPRINT_WINDUP_SEC) {
          const windup = Math.min(1, (2 * (SPRINT_WINDUP_SEC - secToLine)) / SPRINT_WINDUP_SEC);
          const held = inTrain ? 1 : 1 - LEADOUT_HOLDS_BUNCH * trainLegs;
          aiWatts = Math.max(aiWatts, peak * SPRINT_WINDUP_SHARE * (0.75 + 0.25 * windup) * held);
          // A train on its last men still rides as hard as it can, or the bunch would swallow it
          if (inTrain && trainDeltaM > -5) aiWatts = Math.max(aiWatts, baseAiFtp * (r.wPrimeJ > r.wPrimeMaxJ * 0.06 ? TRAIN_LAST_PCT : 1.1));
        }
        // Lead-out men open early and burn out in front, so the player comes off a fast wheel
        const launchSec = inTrain
          ? LEADOUT_LAUNCH_SEC + LEADOUT_FRESH_LAUNCH_SEC * (r.leadoutLegs ?? leadoutLegs(energy))
          : SPRINT_LAUNCH_MIN_SEC +
            laneHash(r.bibNumber + 31) * SPRINT_LAUNCH_SPREAD_SEC +
            (playerHasJumped && r.ratings.sprint >= 70 ? SPRINT_REACT_SEC : 0);
        // If the player goes early, the train goes with them
        if (r.sprintLaunchSec === undefined && (sprintLineM < launchSec * r.speedMs || (inTrain && playerHasJumped))) {
          r.sprintLaunchSec = elapsedSec;
        }
        if (r.sprintLaunchSec !== undefined && r.wPrimeJ > 400) {
          aiWatts = Math.max(aiWatts, peak * sprintPowerShare(elapsedSec - r.sprintLaunchSec));
        }
        // Do not ride the player off the wheel, but never drop below the old finishing effort either
        if (inTrain && trainDeltaM < -2) {
          const eased = Math.max(0.35, 1 + (trainDeltaM + 2) * 0.12);
          aiWatts = trainDeltaM < -9 ? baseAiFtp * 0.8 : Math.max(baseAiFtp * 1.4, aiWatts * eased);
        }
      } else if (r.sprintLaunchSec !== undefined) {
        // Over an intermediate line: sit up and drift back instead of riding away with the points
        const sinceLaunchSec = elapsedSec - r.sprintLaunchSec;
        const isBack =
          sinceLaunchSec > SPRINT_SIT_UP_MAX_SEC ||
          (sinceLaunchSec > SPRINT_SIT_UP_MIN_SEC && r.distanceM < pelotonDist + 6);
        if (isBack) r.sprintLaunchSec = undefined;
        else aiWatts = Math.min(aiWatts, baseAiFtp * 0.55);
      }
      if (r.leadoutPeelSide !== undefined) aiWatts = Math.min(aiWatts, baseAiFtp * LEADOUT_SIT_UP_PCT);
      effectivePower = aiWatts;
      r.powerW = Math.round(aiWatts);
      r.aiIntent = intent;
      if (
        !isTT &&
        !r.isPlayer &&
        !r.isTeammate &&
        r.isStar &&
        intent === 'attack' &&
        r.distanceM > pelotonDist + 10 &&
        r.distanceM > attackerDist
      ) {
        attackerDist = r.distanceM;
        attackerName = r.name;
      }
      const reserveBefore = r.staminaPct;
      r.staminaPct = stepStamina(
        r.staminaPct,
        aiWatts,
        baseAiFtp,
        r.draftFactor,
        dtSec,
        0.92 + (r.ratings.stamina - 65) * 0.015
      );
      if (!isTT) settleReserve(r, reserveBefore, !onDuty ? 1 : intent === 'chase' ? CHASE_DUTY_COST : r.isHelpingPlayer ? HELPER_DUTY_COST : LEADOUT_DUTY_COST);
      // A planned effort lasts as long as it was planned for: only what goes beyond it eats into the reserve
      r.wPrimeJ = stepWPrime(r.wPrimeJ, r.wPrimeMaxJ, aiWatts, baseAiFtp * plannedPct, dtSec, r.staminaPct < 30 ? 0.6 : 1.0);
      r.cadenceRpm = Math.round(80 + Math.min(34, (targetPct - 0.6) * 30 - grade * 1.1));
      r.hrBpm = estimateHeartRate(r.hrBpm, aiWatts, baseAiFtp, 194, dtSec);
      inTuck = grade <= -4.5 && r.speedMs >= 15.0 && intent !== 'sprint' && intent !== 'attack' && targetPct < 0.45;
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
        const weave = Math.sin(elapsedSec * 0.10 + r.bibNumber * 2.13) * 0.07;
        const speedNarrow = pelotonSpeedMs > 12.6 ? Math.max(0.38, 1 - (pelotonSpeedMs - 12.6) * 0.14) : 1.0;
        const climbNarrow = grade > 6.0 ? Math.max(0.45, 1 - (grade - 6.0) * 0.11) : 1.0;
        const widthScale = Math.min(speedNarrow, climbNarrow);

        let desiredLat = (baseLane + weave) * 2.9 * widthScale;
        const isLeadoutTrainRider =
          _leadoutSlots[i] >= 0 &&
          teamOrder === 'leadout' &&
          Boolean(playerRef) &&
          (myDistToFinish >= SPRINT_WINDUP_M || trainDeltaM < Infinity);
        const isBreakPacelineRider = isBreakActive && r.distanceM >= pelotonDist + 20;
        if (r.leadoutPeelSide !== undefined) {
          desiredLat = r.leadoutPeelSide * 3;
        } else if (director && i === director.escort) {
          desiredLat = director.escortSide * 2.6;
        } else if (r.isHelpingPlayer && playerRef) {
          desiredLat = playerRef.lateralOffsetM;
        } else if (isBreakPacelineRider) {
          desiredLat = isInSideWind
            ? Math.max(-2.95, Math.min(2.95, -leewardDir * 1.4 + leewardDir * ((r.bibNumber % 4) * 0.55)))
            : -0.35;
        } else if (trains && isTrainRider) {
          desiredLat = trainLane(trains.trains[trains.trainOf[i]], ownTrainLaneM);
        } else if (isOffBack) {
          desiredLat = isInSideWind ? leewardDir * (1.8 + weave * 0.4) : 0.4 + weave * 0.5;
        } else if ((isLeadoutTrainRider || ((isRivalOnWheel || isRivalFollowing) && director && i === director.rivalIdx)) && playerRef) {
          desiredLat = playerRef.lateralOffsetM;
        } else if (isInSideWind) {
          // Geometric leeward diagonal echelon fanning: leader hugs windward curb, followers step leeward
          const lp = r.linePlace ?? 1;
          if (lp <= ECHELON_SIZE) {
            const slot = Math.max(0, lp - 1);
            desiredLat = Math.max(-2.95, Math.min(2.95, -leewardDir * 2.5 + leewardDir * slot * 0.42));
          } else {
            // Gutter riders form single-file line hugging the leeward edge
            desiredLat = leewardDir * (2.25 + ((lp - ECHELON_SIZE) % 3) * 0.22);
          }
        } else if (director && (i === director.pullerA || i === director.pullerB)) {
          desiredLat = (i === director.pullerA ? -0.35 : 0.35) * widthScale;
        } else if (isPlayerOrderedChase && _leadoutSlots[i] >= 0 && intent === 'chase') {
          const slot = _leadoutSlots[i];
          if (slot === chaseLeadA || slot === chaseLeadB) {
            desiredLat = (slot === chaseLeadA ? -0.35 : 0.35) * widthScale;
          } else {
            desiredLat = baseLane * 0.65 * widthScale;
          }
        } else if (intent === 'sprint' || intent === 'attack') {
          desiredLat = (baseLane >= 0 ? 1.55 : -1.55) * Math.max(0.7, widthScale) + Math.sin(elapsedSec * 0.4 + r.bibNumber) * 0.14;
        }
        for (let j = 0; j < riders.length; j++) {
          const dx = _distM[j] - r.distanceM;
          if (dx >= 2.2 || dx <= -2.2 || i === j) continue;
          const dy = r.lateralOffsetM - _latM[j];
          if (dy >= 0.85 || dy <= -0.85) continue;
          const o = riders[j];
          const isOwnLine = (isBreakPacelineRider && o.isBreakawayRider) || (isOffBack && _distM[j] < pelotonDist - OFF_BACK_M) || (isLeadoutTrainRider && o.isTeammate && !o.isStar) || (isTrainRider && o.teamId === r.teamId);
          const push = isOwnLine ? 0.06 : 0.24;
          desiredLat += dy >= 0 ? push : -push;
        }
        r.targetLateralM = Math.max(-3.05, Math.min(3.05, desiredLat));
        const maxAiLatStep = 0.85 * dtSec;
        const aiLatDelta = Math.max(
          -maxAiLatStep,
          Math.min(maxAiLatStep, (r.targetLateralM - r.lateralOffsetM) * Math.min(1, dtSec * 1.15))
        );
        r.lateralOffsetM = Math.max(-3.05, Math.min(3.05, r.lateralOffsetM + aiLatDelta));
      }
    }

    const aiTier = _teamTierMap.get(r.teamId) ?? stage.tier;
    const bikeWeight = r.isPlayer
      ? equipmentStats.bikeWeightKg
      : aiTier === 'worldtour'
      ? 6.9
      : aiTier === 'proteam'
      ? 7.4
      : 8.1;
    const cdaDelta = r.isPlayer
      ? equipmentStats.totalCdaDelta
      : aiTier === 'worldtour'
      ? -0.013
      : aiTier === 'proteam'
      ? -0.007
      : -0.002;
    const crr = r.isPlayer
      ? equipmentStats.crr
      : aiTier === 'worldtour'
      ? 0.0029
      : aiTier === 'proteam'
      ? 0.0033
      : 0.0037;

    let punchDraft = 0;
    let punchMult = 1;
    if (r.isPlayer && !isTT) {
      r.punch ??= createPunch();
      stepPunch(r.punch, ctx.playerRawWatts, calibration.ftp, r.draftFactor, dtSec);
      // Uphill the legs decide, not the slipstream
      punchMult = sample.gradePct > 4 ? 1 + (punchAccel(r.punch) - 1) * 0.4 : punchAccel(r.punch);
      // In the bunch sprint everybody jumps, so there the wind is the same for all
      if (totalDist - r.distanceM > PUNCH_SHELTER_TO_GO_M) punchDraft = punchShelter(r.punch) * Math.max(0, Math.min(1, 1 - (sample.gradePct - 1.5) / 3));
    }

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
      draftFactor: Math.max(r.draftFactor, punchDraft),
      accelMult: punchMult,
      windHeadwindMs: headwindMs,
      inTuck,
      curvatureRadPerM: sample.curvature,
      dtSec,
    });

    // Subtle micro-drafting cohesion ONLY while cruising inside draft (never hold back attacks!)
    let nextSpeed = phys.speedMs;
    if (r.isPlayer && !isTT && totalDist - r.distanceM < BOXED_TO_GO_M) {
      let limitMs = Infinity;
      let ahead = 0;
      for (let j = 0; j < riders.length; j++) {
        const o = riders[j];
        // His own lead-out men get out of the way
        if (o.isPlayer || o.finished || o.leadoutLegs !== undefined || o.leadoutPeelSide !== undefined) continue;
        const aheadM = o.distanceM - r.distanceM;
        if (aheadM > 0 && aheadM < BOXED_AHEAD_M) ahead++;
        limitMs = Math.min(limitMs, boxedSpeedMs(aheadM, o.lateralOffsetM - r.lateralOffsetM, o.speedMs));
      }
      if (ahead >= BOXED_MIN_AHEAD && nextSpeed > limitMs) nextSpeed = Math.max(limitMs, Math.min(nextSpeed, r.speedMs - BOXED_BRAKE_MS2 * dtSec));
    }
    if (
      r.isPlayer &&
      !isTT &&
      r.draftFactor >= 0.25 &&
      ctx.playerRawWatts >= calibration.ftp * (0.55 + ELASTIC_PRESS_PCT * stretched) &&
      ctx.playerRawWatts <= calibration.ftp * 0.92 &&
      sample.gradePct < COHESION_MAX_GRADE_PCT &&
      !isInSideWind &&
      !isOnStones
    ) {
      // Only in the shelter of a flat road: on a climb or out in the gutter the legs decide
      const diff = pelotonSpeedMs - nextSpeed;
      if (diff > 0 && diff < 1.8) {
        nextSpeed += diff * Math.min(1, dtSec * 1.2 * (1 - ELASTIC_HOLD_LOSS * stretched));
      }
    }

    const prevDist = r.distanceM;
    r.speedMs = nextSpeed;
    r.draftWattsSaved = Math.round(phys.draftWattsSaved);
    r.distanceM += r.speedMs * dtSec;
    _distM[i] = r.distanceM;
    _latM[i] = r.lateralOffsetM;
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
            r.splitsSec = { ...(r.splitsSec ?? {}), [line.id]: tickStartSec + (dtSec * (lineDist - prevDist)) / (r.distanceM - prevDist) };
          }
          const pts = line.points[rank - 1] ?? 0;
          if (line.type === 'sprint') r.sprintPoints += pts;
          if (line.type === 'kom') r.komPoints += pts;
          ctx.onLineCrossed?.(line.id, line.label, line.type, r, rank);
        }
      }
    }

    if (r.distanceM >= totalDist) {
      // Interpolate inside the tick, so riders crossing within the same 1/60 s are still separated
      r.finishTimeSec =
        r.distanceM > prevDist
          ? tickStartSec + (dtSec * (totalDist - prevDist)) / (r.distanceM - prevDist)
          : elapsedSec;
      r.distanceM = totalDist;
      r.finished = true;
    }
    gapClock?.record(r, prevDist, tickStartSec, r.finished ? r.finishTimeSec : elapsedSec);
  }

  _sortedRiders.length = riders.length;
  for (let i = 0; i < riders.length; i++) _sortedRiders[i] = riders[i];
  _sortedRiders.sort(compareByRank);

  const lead = _sortedRiders[0];
  let breakawayCount = 0;
  let maxBreakDist = 0;
  const pelAnchor = _sortedRiders[bunchAnchorIndex(riders, stage)] ?? lead;

  for (let i = 0; i < _sortedRiders.length; i++) {
    const r = _sortedRiders[i];
    r.position = i + 1;
    if (r.finished && r.prevDistanceM < totalDist && stage.format === 'road') {
      r.sprintPoints += FINISH_POINTS[i] ?? 0; // crossed the line this tick
    }
    if (i === 0) {
      r.gapToLeaderSec = 0;
    } else if (lead.finished && r.finished) {
      r.gapToLeaderSec = Math.max(0, r.finishTimeSec - lead.finishTimeSec);
    } else if (gapClock) {
      r.gapToLeaderSec = gapClock.lead.secondsSincePassage(r.distanceM, elapsedSec);
    } else {
      const refSpeed = Math.max(4.5, r.speedMs * 0.65 + lead.speedMs * 0.35);
      r.gapToLeaderSec = Math.max(0, (lead.distanceM - r.distanceM) / refSpeed);
    }
    if (!isTT && r.groupLabel === 'Breakaway') {
      breakawayCount++;
      if (r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (director && director.phase === 'settled') {
    // Once a break is let go it is the riders in it that count, however small the gap
    breakawayCount = director.frontCount;
    maxBreakDist = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if ((r.isBreakawayRider || (r.isPlayer && director.playerInBreak)) && r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (ctx.outMetrics) {
    const pelDistOut = pelAnchor?.distanceM ?? 0;
    const refSpeed = pelAnchor?.finished
      ? Math.max(9.5, pelAnchor.speedMs)
      : Math.max(5, pelAnchor?.speedMs ?? 10);
    ctx.outMetrics.breakawayCount = breakawayCount;
    ctx.outMetrics.maxBreakDist = maxBreakDist;
    ctx.outMetrics.pelotonDist = pelDistOut;
    ctx.outMetrics.pelotonSpeedMs = refSpeed;
    ctx.outMetrics.breakawayGapSec =
      breakawayCount > 0 && maxBreakDist > pelDistOut
        ? gapClock
          ? gapClock.lead.secondsSincePassage(pelDistOut, elapsedSec)
          : (maxBreakDist - pelDistOut) / refSpeed
        : 0;
    ctx.outMetrics.pelotonPaceLabel = pelotonPaceLabel;
    ctx.outMetrics.activeAttackerName = attackerName;
    ctx.outMetrics.isBreakEstablished = director !== undefined && director.phase === 'settled';
    ctx.outMetrics.isPlayerInBreak = director !== undefined && director.playerInBreak;
    ctx.outMetrics.chasingTeamCode = director?.chasingTeamCode;

    // Bridging: player is clear of the bunch with the break still up the road. Prefer the original
    // break riders so someone sitting on the player's wheel isn't mistaken for the break.
    let toBreakM = Infinity;
    let toOtherM = Infinity;
    if (!isTT && playerRef && !playerRef.finished && playerRef.distanceM > pelDistOut + BRIDGE_CLEAR_M) {
      for (let i = 0; i < riders.length; i++) {
        const r = riders[i];
        if (r.isPlayer || r.finished || r.groupLabel !== 'Breakaway') continue;
        const d = r.distanceM - playerRef.distanceM;
        if (d <= 0) continue;
        if (r.isBreakawayRider) toBreakM = Math.min(toBreakM, d);
        else toOtherM = Math.min(toOtherM, d);
      }
    }
    const bridgeM = toBreakM < Infinity ? toBreakM : toOtherM;
    const isBridging = bridgeM < Infinity && bridgeM > BRIDGE_JOINED_M;
    ctx.outMetrics.playerToBreakM = isBridging ? bridgeM : null;
    ctx.outMetrics.playerToBreakSec =
      isBridging && playerRef
        ? gapClock
          ? gapClock.rivalLead.secondsSincePassage(playerRef.distanceM, elapsedSec)
          : bridgeM / refSpeed
        : null;
  }
}
