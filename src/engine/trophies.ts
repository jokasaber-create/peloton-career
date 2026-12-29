import { CareerState, MiniTourState, TourRecord, TrophyGrade, TrophyId } from '../types/game';
import { getSeasonCalendar } from '../data/seasonCalendar';
import { rankTourGc } from './career';
import { tourChampion } from './champion';
import { EDITIONS } from './raceCatalog';
import { BIG_FIVE_PAINT, LEGEND_PAINT } from '../data/equipmentAndSkills';
import { careerCalendar } from './seasonRaces';

export interface TrophyDef {
  id: TrophyId;
  name: string;
  /** The place on the calendar. Classics take turns there, so the name tells whose turn it is. The Tour is ridden every season. */
  event: string;
}

export const BIG_FIVE: TrophyDef[] = [
  { id: 'cobbles', name: 'North Sea WorldTour Classic', event: 'wt-1-classic' },
  { id: 'dyke', name: 'North Sea Dyke Race', event: 'wt-1-classic' },
  { id: 'fens', name: 'Ardennes WorldTour Monument', event: 'wt-2-liege' },
  { id: 'wall', name: 'Ardennes Wall Classic', event: 'wt-2-liege' },
  { id: 'tour', name: 'Tour de France', event: 'wt-3-tdf-1' },
];

const GRADE_ORDER: TrophyGrade[] = ['bronze', 'silver', 'gold'];

export function gradeFor(place: number): TrophyGrade | null {
  return place === 1 ? 'gold' : place <= 3 ? 'silver' : place <= 10 ? 'bronze' : null;
}

export interface TrophyView {
  def: TrophyDef;
  grade: TrophyGrade | null;
  /** Best place so far, also when it was not good enough for a trophy. */
  best: number | null;
  bestYear: number | null;
  /** The first year it can be ridden again; null while the rider is not on a WorldTour calendar. */
  nextYear: number | null;
}

type Shelf = Pick<CareerState, 'raceRecords' | 'tourRecord' | 'seasonTier' | 'calendarVariant' | 'seasonRaces' | 'calendarIndex' | 'seasonCompleted' | 'seasonNumber'>;

function nextChance(c: Shelf, def: TrophyDef): number | null {
  if (c.seasonTier !== 'worldtour') return null;
  const at = careerCalendar(c).findIndex((e) => e.id === def.event);
  // The Tour has three stages and is only over after the last
  const last = def.id === 'tour' ? at + 2 : at;
  const isOver = c.seasonCompleted || last < c.calendarIndex;
  const isOn = (ahead: number) => def.id === 'tour' || (ahead === 0 ? careerCalendar(c) : getSeasonCalendar('worldtour', c.calendarVariant + ahead)).some((e) => e.id === def.event && e.name === def.name);
  for (let ahead = isOver ? 1 : 0; ahead <= EDITIONS; ahead++) if (isOn(ahead)) return 2025 + c.seasonNumber + ahead;
  return null;
}

export function trophyShelf(career: Shelf): TrophyView[] {
  return BIG_FIVE.map((def) => {
    const r = def.id === 'tour' ? career.tourRecord : career.raceRecords[def.name];
    return { def, grade: r ? gradeFor(r.best) : null, best: r?.best ?? null, bestYear: r?.bestYear ?? null, nextYear: nextChance(career, def) };
  });
}

/** Trophies that are new or of a better metal than before. */
export function newTrophies(before: Shelf, after: Shelf): { id: TrophyId; grade: TrophyGrade; from?: TrophyGrade }[] {
  const old = trophyShelf(before);
  return trophyShelf(after).flatMap((t, i) => {
    const from = old[i].grade;
    return t.grade && (!from || GRADE_ORDER.indexOf(t.grade) > GRADE_ORDER.indexOf(from)) ? [{ id: t.def.id, grade: t.grade, from: from ?? undefined }] : [];
  });
}

/** Files the overall place once the last stage is ridden. */
export function fileTour(old: TourRecord | null, tour: MiniTourState | null, year: number): TourRecord | null {
  if (!tour || tour.active) return old;
  const ranking = rankTourGc(tour);
  const place = ranking.findIndex((e) => e.isPlayer) + 1;
  if (place < 1) return old;
  const [{ riderId, name }] = ranking;
  const before = tourChampion(old);
  const isDefended = place === 1 && before?.riderId === 'player' && before.year === year - 1;
  const isBest = !old || place <= old.best;
  return {
    starts: (old?.starts ?? 0) + 1, best: isBest ? place : old.best, bestYear: isBest ? year : old.bestYear,
    champion: { riderId: place === 1 ? 'player' : riderId, name, year },
    ...((old?.defended || isDefended) && { defended: [...(old?.defended ?? []), ...(isDefended ? [year] : [])] }),
  };
}

/** The two finishes that only trophies give. */
export function trophyPaints(career: CareerState): CareerState {
  const shelf = trophyShelf(career);
  const won = [
    ...(shelf.every((t) => t.grade) ? [BIG_FIVE_PAINT.id] : []),
    ...(shelf.every((t) => t.grade === 'gold') ? [LEGEND_PAINT.id] : []),
  ].filter((id) => !career.ownedPaints.includes(id));
  return won.length > 0 ? { ...career, ownedPaints: [...career.ownedPaints, ...won] } : career;
}

/** For the briefing: what this race is, and the best trophy from it. Null for any other race. */
export function bigFiveLine(career: Shelf, stage: { name: string; isTourStage?: boolean }): string | null {
  const t = trophyShelf(career).find((v) => (v.def.id === 'tour' ? stage.isTourStage : v.def.name === stage.name));
  if (!t) return null;
  const what = t.def.id === 'tour' ? 'The Tour overall is one of the Big Five.' : 'One of the Big Five.';
  return t.grade ? `${what} Your best: ${t.grade}.` : `${what} A top 10 puts a trophy on your shelf.`;
}

