import { CareerState, OffDayKind, StageDefinition, WorkoutDefinition } from '../types/game';
import { getWorkoutById } from '../data/workouts';
import { computeWorkoutRewards, getWorkoutPlannedSec, offDaysFor, offDaysUsed, SPONSOR_REPUTATION, sponsorPay } from './career';
import { hasSmallChaseCrew } from './pelotonAI';
import { formMultiplier } from './physiology';
import { RECON_TEXT } from './racePlot';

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
      return `${hasSmallChaseCrew(career.role) ? 'One more teammate joins when you call 2 Chase, and all of them' : 'Your teammates'} have 12% more for hard efforts.`;
    case 'sponsor':
      return `€${sponsorPay(career).toLocaleString('en-US')} and ${SPONSOR_REPUTATION} reputation.`;
  }
}

/** The same line once the day is taken. */
export function offDayDoneText(career: CareerState, kind: OffDayKind): string {
  if (kind === 'recon') return career.recon ? RECON_TEXT[career.recon.plot] : 'Done.';
  return kind === 'team' ? 'Your teammates are ready.' : 'Paid.';
}

export type DayAdvice =
  | { kind: 'race'; title: string; reason: string }
  | { kind: 'off'; offDay: OffDayKind; title: string; reason: string }
  | { kind: 'workout'; workout: WorkoutDefinition; title: string; reason: string };

/** The workout that trains what the coming course asks for. */
export function workoutForStage(stage: Pick<StageDefinition, 'format' | 'biome'>): WorkoutDefinition {
  if (stage.format === 'tt') return getWorkoutById('aero-tt-tempo');
  if (stage.biome === 'alpine') return getWorkoutById('vo2max-4x4');
  if (stage.biome === 'hills') return getWorkoutById('threshold-2x10');
  return getWorkoutById('sprint-micro-bursts');
}

/** One clear recommendation for today, picked from what is coming. How the rider feels is his own call. */
export function recommendDay(
  career: CareerState,
  stage: Pick<StageDefinition, 'format' | 'biome'>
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
  const suited = workoutForStage(stage);
  const [lastRide] = career.workoutLogs;
  const isDone = lastRide?.workoutId === suited.id && lastRide.date >= (career.history[0]?.date ?? '');
  if (!isDone) {
    return { kind: 'workout', workout: suited, title: `Train: ${suited.name}`, reason: 'It suits the next course.' };
  }
  if (offDaysFor(stage).includes('recon') && !offDaysUsed(career).includes('recon')) {
    return { kind: 'off', offDay: 'recon', title: OFF_DAY_TITLE.recon, reason: offDayText(career, 'recon') };
  }
  const workout = getWorkoutById('z2-recovery-spin');
  return { kind: 'workout', workout, title: workout.name, reason: 'An easy spin adds form too.' };
}
