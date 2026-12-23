import { CareerState, RaceResultEntry, RivalMeeting, RivalState } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getTeamById } from '../data/teamsAndRiders';
import { selectStartListEntries } from './pelotonAI';

/** Races of the season to wait for, so one lucky or bad day does not choose the rival. */
const RACES_BEFORE_PICK = 2;

/** The opponent closest to the player on season points who lines up for nearly every race of the season. */
export function pickRival(career: CareerState, results: RaceResultEntry[]): RivalState | null {
  const player = results.find((r) => r.isPlayer);
  if (!player || Object.keys(career.calendarResults).length < RACES_BEFORE_PICK) return null;
  const starts = new Map<string, number>();
  const calendar = getSeasonCalendar(career.seasonTier);
  for (const ev of calendar) {
    for (const { rider } of selectStartListEntries(buildStageFromCalendarEvent(ev), career.teamId)) {
      starts.set(rider.id, (starts.get(rider.id) ?? 0) + 1);
    }
  }
  const points = (id: string) => career.seasonStandings[id]?.points ?? 0;
  const playerPoints = points(player.riderId);
  const best = results
    .filter((r) => !r.isPlayer && r.teamId !== career.teamId && (starts.get(r.riderId) ?? 0) >= calendar.length - 1)
    .sort(
      (a, b) =>
        Math.abs(points(a.riderId) - playerPoints) - Math.abs(points(b.riderId) - playerPoints) ||
        Math.abs(a.position - player.position) - Math.abs(b.position - player.position)
    )[0];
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

/** Keeps the rival while both race at the same level, and adds today's result to the head-to-head. */
export function updateRival(
  career: CareerState,
  results: RaceResultEntry[],
  stageName: string
): { rival: RivalState | null; meeting?: RivalMeeting } {
  const kept =
    career.rival &&
    career.rival.teamId !== career.teamId &&
    getTeamById(career.rival.teamId).tier === career.seasonTier
      ? career.rival
      : null;
  const rival = kept ?? pickRival(career, results);
  const player = results.find((r) => r.isPlayer);
  const other = rival && results.find((r) => r.riderId === rival.riderId);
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
