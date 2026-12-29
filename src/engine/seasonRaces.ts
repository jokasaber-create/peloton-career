import { findRetired, raceNameToday } from '../data/retiredRaces';
import { buildStageFromCalendarEvent, CalendarEvent, EDITION_COUNT, getSeasonCalendar } from '../data/seasonCalendar';
import { CareerState, RaceResultRecord, TeamTier } from '../types/game';
import { drawPlotKind, isPlotFor } from './racePlot';

/**
 * The races of one season, fixed when it starts. The calendar in the game may change from one version to the next;
 * a season that has begun may not, or its results end up under races that were never ridden.
 */
export interface SeasonRaces {
  tier: TeamTier;
  variant: number;
  races: CalendarEvent[];
}

type Season = Partial<Pick<CareerState, 'seasonTier' | 'calendarVariant' | 'seasonRaces'>>;

/** The calendar of the season this career is in. */
export function careerCalendar(career: Season): CalendarEvent[] {
  const { seasonTier = 'continental', calendarVariant = 0, seasonRaces } = career;
  return seasonRaces?.tier === seasonTier && seasonRaces.variant === calendarVariant ? seasonRaces.races : getSeasonCalendar(seasonTier, calendarVariant);
}

export function freezeSeason(career: CareerState): CareerState {
  return { ...career, seasonRaces: { tier: career.seasonTier, variant: career.calendarVariant, races: careerCalendar(career) } };
}

/** Every race that is or was held under this id, the ones on the calendar of today last. */
function racesUnder(event: CalendarEvent): CalendarEvent[] {
  const now = Array.from({ length: EDITION_COUNT }, (_, v) => getSeasonCalendar(event.tier, v).find((e) => e.id === event.id)!);
  return [...findRetired(event.tier, event.id).map((r) => ({ ...event, ...r })), ...now];
}

/** The race a stored result belongs to. */
export function raceOf(tier: TeamTier, result: Pick<RaceResultRecord, 'stageId' | 'stageName'>): CalendarEvent | null {
  const event = getSeasonCalendar(tier, 0).find((e) => e.id === result.stageId);
  if (!event) return null;
  const name = raceNameToday(result.stageName);
  return racesUnder(event).find((e) => e.name === name) ?? null;
}

const isCalendar = (v: unknown, tier: TeamTier): v is CalendarEvent[] => {
  const ids = getSeasonCalendar(tier, 0).map((e) => e.id);
  return Array.isArray(v) && v.length === ids.length && v.every((e, i) => e?.id === ids[i] && typeof e.name === 'string' && typeof e.baseStageId === 'string');
};

/**
 * Fixes the calendar of a season that began before calendars were kept. What was ridden is known from the results.
 * The races still to come are those of today, except that no course comes twice because of it.
 */
export function restoreSeason(career: CareerState): CareerState {
  const kept = career.seasonRaces;
  if (kept && kept.tier === career.seasonTier && kept.variant === career.calendarVariant && isCalendar(kept.races, kept.tier)) return career;
  if (!career.contract) return { ...career, seasonRaces: undefined };

  const races = getSeasonCalendar(career.seasonTier, career.calendarVariant).map((ev) => {
    if (!career.calendarResults[ev.id]) return ev;
    const result = career.history.find((h) => h.stageId === ev.id && (h.seasonNumber ?? career.seasonNumber) === career.seasonNumber);
    return (result && raceOf(career.seasonTier, result)) ?? ev;
  });
  const used = new Set(races.filter((ev) => career.calendarResults[ev.id]).map((ev) => ev.baseStageId));
  const settled = races.map((ev) => {
    if (career.calendarResults[ev.id]) return ev;
    const free = used.has(ev.baseStageId)
      ? racesUnder(ev).find((e) => e.format === 'road' && !used.has(e.baseStageId) && !races.some((r) => r.baseStageId === e.baseStageId))
      : undefined;
    const race = free ?? ev;
    used.add(race.baseStageId);
    return race;
  });
  // The course was driven before the race moved to another road: he gets a report that fits the new one
  const { recon } = career;
  const reported = recon && settled.find((ev) => ev.id === recon.eventId);
  const stage = reported && buildStageFromCalendarEvent(reported);
  const plot = recon && stage && !isPlotFor(stage, recon.plot) ? drawPlotKind(stage, Math.random) : recon?.plot;
  return { ...career, recon: recon && plot ? { ...recon, plot } : recon, seasonRaces: { tier: career.seasonTier, variant: career.calendarVariant, races: settled } };
}
