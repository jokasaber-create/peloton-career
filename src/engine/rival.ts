import { CareerState, RaceResultEntry, RivalMeeting, RivalState } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getTeamById } from '../data/teamsAndRiders';
import { selectStartListEntries } from './startList';

/** Races of the season to wait for, so one lucky or bad day does not choose the rival. */
const RACES_BEFORE_PICK = 2;
/** Meetings before a duel can be called one-sided, and the smaller share of wins that keeps it alive. */
const MIN_MEETINGS = 3;
const MIN_SHARE = 0.25;
/** A new rival has to be clearly closer than the old one, in places. */
const CLEARLY_CLOSER = 1.5;

/** The rival still races against the player: same level, other team. Anyone else is let go. */
export function rivalForSeason(career: Pick<CareerState, 'rival' | 'teamId' | 'seasonTier'>): RivalState | null {
  const { rival } = career;
  return rival && rival.teamId !== career.teamId && getTeamById(rival.teamId).tier === career.seasonTier ? rival : null;
}

export function isOneSided(rival: Pick<RivalState, 'wins' | 'losses'>): boolean {
  const met = rival.wins + rival.losses;
  return met >= MIN_MEETINGS && Math.min(rival.wins, rival.losses) / met < MIN_SHARE;
}

/** How far apart two riders have been this season: places per race, and season points per race on top. */
function distance(career: CareerState, results: RaceResultEntry[], riderId: string, playerId: string): number {
  const mine = career.seasonPlaces?.[playerId] ?? {};
  const theirs = career.seasonPlaces?.[riderId] ?? {};
  let gaps = Object.keys(mine).filter((ev) => theirs[ev] !== undefined).map((ev) => Math.abs(mine[ev] - theirs[ev]));
  if (gaps.length === 0) {
    const place = (id: string) => results.find((r) => r.riderId === id)?.position ?? results.length;
    gaps = [Math.abs(place(riderId) - place(playerId))];
  }
  const points = (id: string) => career.seasonStandings[id]?.points ?? 0;
  const races = Math.max(1, Object.keys(career.calendarResults).length);
  return gaps.reduce((a, b) => a + b, 0) / gaps.length + Math.abs(points(riderId) - points(playerId)) / races;
}

/** The opponent closest to the player in results and points who lines up for nearly every race of the season. */
export function pickRival(career: CareerState, results: RaceResultEntry[], notRiderId?: string): RivalState | null {
  const player = results.find((r) => r.isPlayer);
  if (!player || Object.keys(career.calendarResults).length < RACES_BEFORE_PICK) return null;
  const starts = new Map<string, number>();
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  for (const ev of calendar) {
    for (const { rider } of selectStartListEntries(buildStageFromCalendarEvent(ev), career.teamId)) {
      starts.set(rider.id, (starts.get(rider.id) ?? 0) + 1);
    }
  }
  const best = results
    .filter(
      (r) =>
        !r.isPlayer &&
        r.riderId !== notRiderId &&
        r.teamId !== career.teamId &&
        (starts.get(r.riderId) ?? 0) >= calendar.length - 1
    )
    .map((r) => ({ r, d: distance(career, results, r.riderId, player.riderId) }))
    .sort((a, b) => a.d - b.d)[0]?.r;
  if (!best) return null;
  return {
    riderId: best.riderId,
    name: best.name,
    teamId: best.teamId,
    sinceSeason: career.seasonNumber,
    wins: 0,
    losses: 0,
    lastMeeting: null,
  };
}

/** Keeps the rival while it is a contest at the same level, and adds today's result to the head-to-head. */
export function updateRival(
  career: CareerState,
  results: RaceResultEntry[],
  stageName: string
): { rival: RivalState | null; meeting?: RivalMeeting } {
  const player = results.find((r) => r.isPlayer);
  let rival = rivalForSeason(career);
  if (rival && player && isOneSided(rival)) {
    const closer = pickRival(career, results, rival.riderId);
    const d = (id: string) => distance(career, results, id, player.riderId);
    if (closer && d(closer.riderId) + CLEARLY_CLOSER <= d(rival.riderId)) rival = closer;
  }
  rival = rival ?? pickRival(career, results);
  const other = rival && results.find((r) => r.riderId === rival!.riderId);
  if (!rival || !player || !other) return { rival };
  const meeting: RivalMeeting = {
    riderId: rival.riderId,
    name: rival.name,
    stageName,
    playerPosition: player.position,
    rivalPosition: other.position,
  };
  const ahead = player.position < other.position;
  return {
    meeting,
    rival: {
      ...rival,
      wins: rival.wins + (ahead ? 1 : 0),
      losses: rival.losses + (ahead ? 0 : 1),
      lastMeeting: meeting,
    },
  };
}
