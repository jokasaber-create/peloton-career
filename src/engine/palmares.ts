import {
  CareerState,
  CareerTotals,
  NewPersonalBest,
  PersonalBest,
  PersonalBestKey,
  RaceResultRecord,
  StageDefinition,
} from '../types/game';
import { getEquipmentById, MAX_ABILITY } from '../data/equipmentAndSkills';
import { TRAINING_ROUTES } from '../data/trainingRoutes';

export const PERSONAL_BEST_META: { key: PersonalBestKey; label: string; note: string }[] = [
  { key: 'peakW', label: 'Highest power', note: 'Highest reading in a race' },
  { key: 'best6sW', label: 'Best 6 seconds', note: 'Highest 6-second average' },
  { key: 'best20mW', label: 'Best 20 minutes', note: 'Highest 20-minute average' },
  { key: 'avg5W', label: 'Best average, 5 min or longer', note: 'Whole-ride average' },
  { key: 'avg20W', label: 'Best average, 20 min or longer', note: 'Whole-ride average' },
  { key: 'avg40W', label: 'Best average, 40 min or longer', note: 'Whole-ride average' },
];

type Bests = CareerState['personalBests'];
type RideForBests = Pick<RaceResultRecord, 'timeSec' | 'avgWatts' | 'maxWatts' | 'best6sW' | 'best20mW' | 'stageName' | 'date'>;

/** Folds one race into the personal bests. A first-ever value is stored, but not announced as beaten. */
export function updatePersonalBests(bests: Bests, ride: RideForBests): { bests: Bests; beaten: NewPersonalBest[] } {
  const candidates: Partial<Record<PersonalBestKey, number>> = {
    peakW: ride.maxWatts,
    best6sW: ride.best6sW,
    best20mW: ride.best20mW,
    avg5W: ride.timeSec >= 300 ? ride.avgWatts : undefined,
    avg20W: ride.timeSec >= 1200 ? ride.avgWatts : undefined,
    avg40W: ride.timeSec >= 2400 ? ride.avgWatts : undefined,
  };
  const next: Bests = { ...bests };
  const beaten: NewPersonalBest[] = [];
  for (const { key } of PERSONAL_BEST_META) {
    const value = candidates[key];
    if (!value || !Number.isFinite(value)) continue;
    const prev: PersonalBest | undefined = bests[key];
    if (prev && value <= prev.value) continue;
    next[key] = { value: Math.round(value), date: ride.date, label: ride.stageName };
    if (prev) beaten.push({ key, value: Math.round(value), previous: prev.value });
  }
  return { bests: next, beaten };
}

export type CourseKind = 'tt' | 'coastal' | 'hills' | 'boulevard' | 'alpine';

export function courseKind(stage: Pick<StageDefinition, 'format' | 'biome'>): CourseKind {
  return stage.format === 'tt' ? 'tt' : stage.biome;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  target: number;
  value: (career: CareerState) => number;
}

const reached = (ok: boolean) => (ok ? 1 : 0);

/** Milestones. Every value is read from the career state, so progress can be shown at any time. */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-race', title: 'First number pinned on', description: 'Finish a race.', target: 1, value: (c) => c.totals.races },
  { id: 'first-top10', title: 'In the mix', description: 'Finish in the top 10.', target: 1, value: (c) => c.top10s },
  { id: 'first-podium', title: 'On the podium', description: 'Finish in the top 3.', target: 1, value: (c) => c.podiums },
  { id: 'first-win', title: 'First across the line', description: 'Win a race.', target: 1, value: (c) => c.wins },
  { id: 'all-terrain', title: 'All-terrain rider', description: 'Top 10 on the coast, in the hills, on the boulevards and in the high mountains.', target: 4, value: (c) => c.totals.terrainTop10s.filter((t) => t !== 'tt').length },
  { id: 'leader', title: 'The team rides for you', description: 'Become protected leader.', target: 1, value: (c) => reached(c.role === 'leader') },
  { id: 'goals', title: 'Promise kept', description: 'Meet every season goal in one season.', target: 1, value: (c) => reached(c.seasonHistory.some((s) => s.goalsTotal > 0 && s.goalsMet === s.goalsTotal)) },
  { id: 'proteam', title: 'Turned pro', description: 'Sign with a ProTeam.', target: 1, value: (c) => reached(c.contract !== null && c.seasonTier !== 'continental') },
  { id: 'worldtour', title: 'Top of the sport', description: 'Sign with a WorldTour team.', target: 1, value: (c) => reached(c.contract !== null && c.seasonTier === 'worldtour') },
  { id: 'tour', title: 'Made it to the end', description: 'Finish all stages of the Tour de France.', target: 1, value: (c) => c.totals.tours },
  { id: 'top-skill', title: 'World class', description: 'Raise a skill to the highest level.', target: 1, value: (c) => reached(Object.values(c.abilities).some((l) => l >= MAX_ABILITY)) },
  { id: 'prototype', title: 'One of a kind', description: 'Own a prototype part.', target: 1, value: (c) => reached(c.ownedEquipment.some((id) => getEquipmentById(id).tier === 5)) },
  { id: 'all-routes', title: 'Been everywhere', description: 'Ride every route on the map.', target: TRAINING_ROUTES.length, value: (c) => Object.keys(c.routesRidden ?? {}).length },
  { id: 'yellow', title: 'A day in yellow', description: 'Take the yellow jersey at the Tour de France.', target: 1, value: (c) => reached(c.history.some((h) => h.jerseyEarned === 'yellow')) },
];

/** Marks everything newly reached. Returns the same object when nothing is. */
export function unlockAchievements(career: CareerState): { career: CareerState; unlocked: AchievementDef[] } {
  const unlocked = ACHIEVEMENTS.filter((a) => !career.achievements[a.id] && a.value(career) >= a.target);
  if (unlocked.length === 0) return { career, unlocked };
  const achievements = { ...career.achievements };
  for (const a of unlocked) achievements[a.id] = { seasonNumber: career.seasonNumber };
  return { career: { ...career, achievements }, unlocked };
}

export const EMPTY_TOTALS: CareerTotals = {
  races: 0,
  workouts: 0,
  objectives: 0,
  workKj: 0,
  tours: 0,
  terrainTop10s: [],
  raceKm: 0,
  frontKm: 0,
  climbM: 0,
  sprintPoints: 0,
  komPoints: 0,
  rivalWins: 0,
};
