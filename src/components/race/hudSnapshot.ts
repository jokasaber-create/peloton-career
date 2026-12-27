import { LiveRiderSimState, StageDefinition, TeamOrder, WorkoutDefinition } from '../../types/game';
import { getIntervalTargetFtpPct } from '../../data/workouts';
import { CourseSpline } from '../../engine/CourseSpline';
import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { energyState, riderEnergyPct, shortReservePct, teammateJob } from '../../engine/teamEnergy';
import { formatSurname } from '../../utils/format';
import { HudState, NearbyRider, RivalWatchHud } from './hudState';

/**
 * Reads the parts of the race screen that only depend on where everybody is right now.
 * Nothing here changes the race or remembers anything between two readings.
 */

/** From this target up, a block of a Free Ride is an optional sprint. */
export const FREE_SPRINT_FROM_PCT = 1.2;
const CLIMB_LOOK_AHEAD_M = [120, 240, 350];
const CLIMB_FROM_PCT = 3.5;
const LEADERBOARD_ROWS = 10;
const MAX_MARKER_DOTS = 6;
/** A rival this close in time is always listed. */
const RIVAL_LISTED_SEC = 30;

type Riders = readonly LiveRiderSimState[];

/** Metres to the wheel in front, or null when nobody is close enough to follow. */
export function readNearestAhead(riders: Riders, player: LiveRiderSimState): number | null {
  let nearestM: number | null = null;
  for (const r of riders) {
    if (r.isPlayer) continue;
    const aheadM = r.distanceM - player.distanceM;
    if (aheadM > 0.6 && aheadM < 14 && Math.abs(r.lateralOffsetM - player.lateralOffsetM) < 2.2 && (nearestM === null || aheadM < nearestM)) {
      nearestM = aheadM;
    }
  }
  return nearestM;
}

/** The wind as the rider feels it, and the climb that is about to start. */
export function readRoadAhead(
  spline: CourseSpline,
  stage: Pick<StageDefinition, 'windDirectionDeg' | 'windSpeedMs'>,
  player: LiveRiderSimState
): Pick<HudState, 'climbAheadPct' | 'windArrowDeg' | 'windMs' | 'windRelLabel'> {
  const here = spline.sampleAtDistance(player.distanceM);
  const relRad = (stage.windDirectionDeg * Math.PI) / 180 - here.headingRad;
  const cosRel = Math.cos(relRad);

  let climbAheadPct: number | null = null;
  if (spline.totalLengthM - player.distanceM > 50 && player.gradePct < 3) {
    const lastM = Math.max(0, spline.totalLengthM - 10);
    const steepest = Math.max(...CLIMB_LOOK_AHEAD_M.map((m) => spline.sampleAtDistance(Math.min(lastM, player.distanceM + m)).gradePct));
    if (steepest >= CLIMB_FROM_PCT) climbAheadPct = Math.round(steepest * 10) / 10;
  }

  return {
    climbAheadPct,
    // 180 deg points straight down toward the rider (headwind), 0 deg straight up (tailwind)
    windArrowDeg: Math.round(180 + (relRad * 180) / Math.PI),
    windMs: stage.windSpeedMs,
    windRelLabel: cosRel > 0.45 ? 'HEAD' : cosRel < -0.45 ? 'TAIL' : 'CROSS',
  };
}

/** Ten places around the player, plus the men who chase and a rival who is close. */
export function readNearbyRiders(riders: Riders, player: LiveRiderSimState, rivalId: string | null, playerPowerW: number): NearbyRider[] {
  const firstPlace = player.position <= 3 ? 1 : Math.max(1, Math.min(riders.length - LEADERBOARD_ROWS + 1, player.position - 3));
  const lastPlace = Math.min(riders.length, firstPlace + LEADERBOARD_ROWS - 1);
  const rows: NearbyRider[] = [];
  for (const r of riders) {
    const isRival = rivalId !== null && r.id === rivalId;
    const relGapSec = r.gapToLeaderSec - player.gapToLeaderSec;
    const isListed =
      (r.position >= firstPlace && r.position <= lastPlace) || r.isChasePulling || (isRival && Math.abs(relGapSec) <= RIVAL_LISTED_SEC);
    if (!isListed) continue;
    rows.push({
      id: r.id,
      teamCode: r.teamCode,
      lastName: formatSurname(r.name),
      isPlayer: r.isPlayer,
      isTeammate: r.isTeammate,
      isPulling: !!r.isChasePulling,
      isLeadout: r.aiIntent === 'leadout' && r.leadoutPeelSide === undefined,
      isBreakaway: r.groupLabel === 'Breakaway',
      isRival,
      isStar: !!r.isStar,
      jersey: r.jerseyOverride,
      relGapSec,
      distDeltaM: Math.round(player.distanceM - r.distanceM),
      groupLabel: r.groupLabel,
      wkg: (r.isPlayer ? playerPowerW : r.powerW) / Math.max(1, r.weightKg),
      position: r.position,
    });
  }
  return rows.sort((a, b) => a.position - b.position);
}

/** The bunch behind a player who is up the road. */
export function readChasers(riders: Riders, player: LiveRiderSimState, m: PelotonStepMetrics): HudState['chaserSummary'] {
  const leadM = player.distanceM - m.pelotonDist;
  if (leadM <= 10) return undefined;
  const count = riders.filter((r) => !r.isPlayer && r.groupLabel === 'Peloton' && r.distanceM < player.distanceM).length;
  return count > 0 ? { label: 'PELOTON', distM: Math.round(leadM), gapSec: leadM / Math.max(4, m.pelotonSpeedMs), count } : undefined;
}

export function readTeammates(riders: Riders, order: TeamOrder, escortIdx: number | undefined): HudState['teammates'] {
  const rows: HudState['teammates'] = [];
  const playerM = riders.find((r) => r.isPlayer)?.distanceM ?? 0;
  riders.forEach((r, i) => {
    if (!r.isTeammate) return;
    const energyPct = Math.round(riderEnergyPct(r));
    rows.push({
      id: r.id,
      lastName: formatSurname(r.name),
      energyPct,
      enginePct: Math.round(r.staminaPct),
      punchPct: Math.round(shortReservePct(r)),
      state: energyState(energyPct),
      job: teammateJob(r, order, i === escortIdx),
      aheadM: Math.round(r.distanceM - playerM),
    });
  });
  return rows;
}

/** Who gets a dot on the course profile: the break, the rival, the leader and one man for the bunch. */
export function readMarkerDots(riders: Riders, rivalId: string | null): HudState['markerDots'] {
  const isWanted = [
    (r: LiveRiderSimState) => r.groupLabel === 'Breakaway',
    (r: LiveRiderSimState) => r.id === rivalId,
    (r: LiveRiderSimState) => r.position === 1,
    (r: LiveRiderSimState) => r.position === 12,
  ];
  const picked = new Set(isWanted.flatMap((want) => riders.filter((r) => !r.isPlayer && want(r))));
  return [...picked]
    .slice(0, MAX_MARKER_DOTS)
    .map((r) => ({ id: r.id, distanceM: r.distanceM, isBreakaway: r.groupLabel === 'Breakaway' }));
}

/** What to do now on a Free Ride, and the next optional sprint. */
export function readFreeRideCue(workout: WorkoutDefinition, cursorSec: number): Pick<NonNullable<HudState['freeRide']>, 'cue' | 'sprint'> {
  let cue = 'Ride on for as long as you like.';
  let endSec = 0;
  for (const iv of workout.intervals) {
    const startSec = endSec;
    endSec += iv.durationSec;
    if (cursorSec >= endSec) continue;
    const isNow = cursorSec >= startSec;
    if (isNow) cue = iv.cue;
    if (iv.targetFtpPct > FREE_SPRINT_FROM_PCT) {
      return { cue, sprint: { label: iv.label, sec: (isNow ? endSec : startSec) - cursorSec, isNow } };
    }
  }
  return { cue, sprint: null };
}

export type WorkoutInfo = NonNullable<HudState['woInfo']>;

export function readWorkoutInfo(ride: {
  workout: WorkoutDefinition;
  intervals: WorkoutInfo['intervals'];
  plannedSec: number;
  cursorSec: number;
  ftp: number;
  biasPct: number;
  rawPower3sW: number;
  /** Just after a new block or a stop the watts need a moment to settle. */
  isInGrace: boolean;
  compliancePct: number;
  isErgOn: boolean;
}): WorkoutInfo {
  const { workout, cursorSec, ftp, biasPct, rawPower3sW } = ride;
  const lastIdx = workout.intervals.length - 1;
  let startSec = 0;
  let idx = 0;
  while (idx < lastIdx && cursorSec >= startSec + workout.intervals[idx].durationSec) {
    startSec += workout.intervals[idx].durationSec;
    idx++;
  }
  const iv = workout.intervals[idx];
  const next = idx < lastIdx ? workout.intervals[idx + 1] : null;
  const mode = iv.mode ?? 'erg';
  const donePct = Math.max(0, Math.min(1, (cursorSec - startSec) / Math.max(1, iv.durationSec)));
  const targetWatts = Math.round(ftp * getIntervalTargetFtpPct(iv, donePct) * (biasPct / 100));
  const leftSec = Math.max(0, startSec + iv.durationSec - cursorSec);
  const isOnTarget =
    mode === 'free' ? rawPower3sW >= targetWatts * 0.85 : Math.abs(rawPower3sW - targetWatts) <= Math.max(25, targetWatts * 0.12);
  return {
    label: iv.label,
    cue: iv.cue,
    leftSec,
    targetWatts,
    targetCadence: iv.targetCadence,
    idx,
    count: workout.intervals.length,
    compliancePct: ride.compliancePct,
    inZone: ride.isInGrace || isOnTarget,
    progressPct: Math.min(100, (cursorSec / Math.max(1, ride.plannedSec)) * 100),
    mode,
    biasPct,
    ergEnabled: ride.isErgOn,
    countdown: next && leftSec > 0 && leftSec <= 3 ? Math.ceil(leftSec) : null,
    nextLabel: next?.label ?? null,
    nextWatts: next ? Math.round(ftp * next.targetFtpPct * (biasPct / 100)) : null,
    nextMode: next ? next.mode ?? 'erg' : null,
    nextSec: next?.durationSec ?? 0,
    intervals: ride.intervals,
  };
}

/** Live status of the season rival relative to the player during a road race. */
export function readRivalWatch(
  riders: Riders,
  player: LiveRiderSimState,
  rivalId: string | null,
  activeAttackerId: string | null
): RivalWatchHud | null {
  if (!rivalId) return null;
  const rival = riders.find((r) => r.id === rivalId);
  if (!rival) return null;
  const distDeltaM = Math.round(rival.distanceM - player.distanceM);
  const gapSec = (rival.distanceM - player.distanceM) / Math.max(4, (player.speedMs + rival.speedMs) * 0.5);
  let status: RivalWatchHud['status'];
  if (activeAttackerId === rival.id) status = 'ATTACKING';
  else if (rival.groupLabel === 'Breakaway') status = 'IN BREAK';
  else if (distDeltaM > 4) status = 'AHEAD';
  else if (distDeltaM < -4) status = 'BEHIND';
  else status = 'ALONGSIDE';
  return {
    id: rival.id,
    name: formatSurname(rival.name),
    teamCode: rival.teamCode,
    position: rival.position,
    gapSec,
    distDeltaM,
    status,
  };
}

