import { CareerState, LiveRiderSimState, Protege, ProRider, StageDefinition, Team, TeamTier } from '../types/game';
import { getRidersByTeam, getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { CourseSpline } from './CourseSpline';
import { rankTourGc } from './career';
import { planCoursePacing, sustainableFtpPct } from './pacing';
import { dealRaceNumbers, defendingChampion } from './champion';
import { computeAbilityMultipliers, computeEquipmentStats } from './physiology';
import { asRider, joinsChase, protegeReserve } from './protege';
import { defendTitle } from './playerMark';
import { newMate } from './peloton/mateJobs';
import { attachRaceDirector } from './raceDirector';
import { dayForm, PlotKind } from './racePlot';
import { seasonLeaderId } from './seasonGoals';
import { createTourPlay } from './tourPlay';
import { frameColor } from './upgrades';
import { drawWindDay, WindTurn } from './windDay';

/** Who is at the start, how strong each of them is today, and where they line up. The race itself is in `pelotonAI.ts`. */

/** With the finish still far away nobody rides a climb as if it were the last. */
const EARLY_CLIMB_SHARE = 0.3;
/** Punch reserve of the teammates after a day with the team. */
const TEAM_DAY_RESERVE = 1.12;

export interface RaceFieldConfig {
  stage: StageDefinition;
  career: CareerState;
  spline: CourseSpline;
  seed?: number;
  /** Settles the kind of day, for tests. */
  plot?: PlotKind;
  /** The same for a turn of the wind. */
  wind?: WindTurn | 'steady';
  /** The team rode together before this race: one more man answers 2 Chase, and all have a bigger punch reserve. */
  teamDay?: boolean;
}

/** Share of flat races that start with the break already up the road. */
const OPENING_BREAK_CHANCE = 0.15;

/** `preBreakaway` settles it for a stage; otherwise the race seed does, on flat stages only. */
function hasOpeningBreak(stage: StageDefinition, roll: number): boolean {
  if (stage.format === 'tt') return false;
  if (stage.preBreakaway !== undefined) return stage.preBreakaway;
  return (stage.biome === 'coastal' || stage.biome === 'boulevard') && roll < OPENING_BREAK_CHANCE;
}

export function compareByDistDesc(a: LiveRiderSimState, b: LiveRiderSimState): number {
  return b.distanceM - a.distanceM;
}

/** The field follows the player's own level, but not all the way: a rider with a big engine has to notice it. */
const FIELD_PAR_WKG = 3.4;
const FIELD_FOLLOWS = 0.93;
export const fieldFtpWkg = (wkg: number) => (wkg <= FIELD_PAR_WKG ? wkg : FIELD_PAR_WKG + (wkg - FIELD_PAR_WKG) * FIELD_FOLLOWS);

/**
 * The rest of the field gets better bikes and better legs from season to season, as a share of a top kit
 * (see `TOP_SKILLS` and `TOP_BIKE`). It follows the calendar alone: what the player buys never makes the others faster.
 */
const FIELD_PROGRESS = [0.1, 0.25, 0.4, 0.5, 0.6];
export const fieldProgressIn = (seasonNumber: number) => FIELD_PROGRESS[Math.max(0, Math.min(FIELD_PROGRESS.length, seasonNumber) - 1)];

export function seededRandom(seed: number): () => number {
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
  isChasePulling: undefined, isHelpingPlayer: undefined, mate: undefined, breakawayTimeSec: undefined, splitsSec: undefined, ttPacePct: undefined, linePlace: 1, raceNumber: undefined, lateralSpeedMs: 0,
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
    const taught = isTeammate ? career.crew?.mates.find((m) => m.riderId === pr.id) : undefined;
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
      mate: taught && newMate(taught.job, taught.level),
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

  const champion = defendingChampion(career, stage);
  dealRaceNumbers(riders, champion?.riderId);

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

    const ranked = [...riders].sort(compareByDistDesc);
    // The board already shows the places while the bunch waits for the flag
    ranked.forEach((r, i) => (r.position = i + 1));
    if (openingBreak && breakSelected.length > 0) {
      const leadDist = ranked[0]?.distanceM ?? 0;
      const leadSpeed = Math.max(5, ranked[0]?.speedMs ?? startSpeed);
      for (let i = 0; i < ranked.length; i++) {
        ranked[i].gapToLeaderSec =
          i === 0
            ? 0
            : Math.max(0, (leadDist - ranked[i].distanceM) / Math.max(4.5, ranked[i].speedMs * 0.65 + leadSpeed * 0.35));
      }
    }
    const director = attachRaceDirector(riders, stage, openingBreak, raceRng, cfg.spline.totalLengthM, cfg.plot, stage.isTourStage && career.miniTour?.active ? createTourPlay(riders, rankTourGc(career.miniTour)) : null, career.rival?.riderId);
    if (champion?.riderId === 'player') defendTitle(director.mark, champion.of);
    director.wind = drawWindDay(stage, cfg.spline, seededRandom(director.climbPlay.seed), cfg.wind);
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
