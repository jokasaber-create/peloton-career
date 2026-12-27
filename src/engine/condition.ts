import { CareerState, OffDayKind, StageDefinition, WorkoutDefinition } from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { getWorkoutById, rehearsal, RehearsalMinutes, workoutForStage } from '../data/workouts';
import { computeWorkoutRewards, getWorkoutPlannedSec, offDaysFor, offDaysUsed, SPONSOR_REPUTATION, sponsorPay } from './career';
import { getCourse, getRaceKind } from './courseInsight';
import { hasSmallChaseCrew } from './pelotonAI';
import { formMultiplier } from './physiology';
import { RECON_TEXT } from './racePlot';
import { hasDrilledMates } from './standing';
import { perkOf } from './teamPerks';

/** What form adds to every watt in a race, in percent. Never less than nothing. */
export function formEffectPct(form: number): number {
  return (formMultiplier(form) - 1) * 100;
}

export function formatFormEffect(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  return rounded === 0 ? 'Form above 60 makes your watts count more' : `Your watts count ${rounded.toFixed(1)}% more`;
}

/** Form after the workout ridden in full and on target. */
export function formAfterWorkout(career: CareerState, workout: WorkoutDefinition): number {
  return career.fitness + computeWorkoutRewards(career, workout, 100, getWorkoutPlannedSec(workout)).fitnessDelta;
}

export const OFF_DAY_TITLE: Record<OffDayKind, string> = { recon: 'Course recon', team: 'Team day', sponsor: 'Sponsor day' };

/** What a day off the bike gives, in one line. */
export function offDayText(career: CareerState, kind: OffDayKind): string {
  switch (kind) {
    case 'recon':
      return 'Drive the course and learn what kind of race to expect.';
    case 'team':
      return `${hasSmallChaseCrew(career.role) ? 'One more teammate joins when you call Chase, and all of them' : 'Your teammates'} have 12% more for hard efforts.`;
    case 'sponsor':
      return `€${sponsorPay(career).toLocaleString('en-US')} and ${SPONSOR_REPUTATION} reputation.`;
  }
}

/** The same line once the day is taken. */
export function offDayDoneText(career: CareerState, kind: OffDayKind): string {
  if (kind === 'recon') return career.recon ? RECON_TEXT[career.recon.plot] : 'Done.';
  return kind === 'team' ? 'Your teammates are ready.' : 'Paid.';
}

/** Why a day off is missing from the list: the team already takes care of it. */
export function teamGivesText(stage: Pick<StageDefinition, 'format'>, teamId: string | null, reputation = 0): string | null {
  if (stage.format === 'tt') return null;
  const perk = perkOf(teamId);
  if (perk === 'drilled') return 'No team day needed: this team rides every race as if you had one.';
  if (hasDrilledMates({ reputation })) return 'No team day needed: with your name, teammates always train your way.';
  return perk === 'scouts' ? 'No course recon needed: the team’s scouts have already driven it.' : null;
}

export { workoutForStage };

export type DayAdvice =
  | { kind: 'race'; title: string; reason: string }
  | { kind: 'off'; offDay: OffDayKind; title: string; reason: string }
  | { kind: 'workout'; workout: WorkoutDefinition; title: string; reason: string };

/** The coming race as a workout, on its own road. */
export function rehearsalFor(career: Pick<CareerState, 'distanceScale'>, stage: StageDefinition, minutes: RehearsalMinutes = 30): WorkoutDefinition {
  return rehearsal(stage, getRaceKind(stage, getCourse(stage, getDistanceScaleFactor(career.distanceScale))), minutes);
}

/** One clear recommendation for today, picked from what is coming. How the rider feels is his own call. */
export function recommendDay(
  career: CareerState,
  stage: StageDefinition,
  minutes: RehearsalMinutes = 30
): DayAdvice {
  if (career.trainingDaysLeft <= 0) {
    return { kind: 'race', title: 'Race day', reason: 'The preparation is done.' };
  }
  if (career.totals.races === 0) {
    return {
      kind: 'race',
      title: 'Your first race is ready',
      reason: career.workoutLogs.length > 0 ? 'Your training is done, so you can race.' : 'You can race right away. Training first is fine too.',
    };
  }
  const [lastRide] = career.workoutLogs;
  // Any length of the rehearsal counts, and so does the workout that trains the same
  const isDone =
    lastRide !== undefined &&
    (lastRide.workoutId === workoutForStage(stage).id || lastRide.workoutId.startsWith(`rehearsal-${stage.id}-`)) &&
    lastRide.date >= (career.history[0]?.date ?? '');
  if (!isDone) {
    const workout = rehearsalFor(career, stage, minutes);
    return { kind: 'workout', workout, title: workout.name, reason: workout.description };
  }
  if (offDaysFor(stage, career.teamId).includes('recon') && !offDaysUsed(career).includes('recon')) {
    return { kind: 'off', offDay: 'recon', title: OFF_DAY_TITLE.recon, reason: offDayText(career, 'recon') };
  }
  const workout = getWorkoutById('z2-recovery-spin');
  return { kind: 'workout', workout, title: workout.name, reason: 'An easy spin adds form too.' };
}
