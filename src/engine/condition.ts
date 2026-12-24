import { CareerState, StageDefinition, WorkoutDefinition } from '../types/game';
import { getWorkoutById } from '../data/workouts';
import { computeWorkoutRewards, getWorkoutPlannedSec, REST_DAY_FITNESS, REST_DAY_FRESHNESS } from './career';
import { applyEffectivePower, computeAbilityMultipliers } from './physiology';

const NO_SKILLS = computeAbilityMultipliers({
  sprintExplosiveness: 1,
  enduranceTank: 1,
  climbingEfficiency: 1,
  pelotonDrafting: 1,
  aeroDescending: 1,
});

/** What today's freshness and fitness do to every watt in a race, in percent. Read from the race model itself. */
export function formEffectPct(freshness: number, fitness: number): number {
  return applyEffectivePower(100, 1000, 0, NO_SKILLS, freshness, fitness) - 100;
}

export function formatFormEffect(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return 'No effect on your speed';
  return `Your watts count ${Math.abs(rounded).toFixed(1)}% ${rounded > 0 ? 'more' : 'less'}`;
}

export interface ConditionAfter {
  freshness: number;
  fitness: number;
}

export function afterRestDay(career: CareerState): ConditionAfter {
  return {
    freshness: Math.min(100, career.freshness + REST_DAY_FRESHNESS),
    fitness: Math.max(40, career.fitness + REST_DAY_FITNESS),
  };
}

/** Condition after the workout ridden in full and on target. */
export function afterWorkout(career: CareerState, workout: WorkoutDefinition): ConditionAfter {
  const r = computeWorkoutRewards(career, workout, 100, getWorkoutPlannedSec(workout));
  return { freshness: career.freshness + r.freshnessDelta, fitness: career.fitness + r.fitnessDelta };
}

export type DayAdvice =
  | { kind: 'race'; title: string; reason: string }
  | { kind: 'rest'; title: string; reason: string }
  | { kind: 'workout'; workout: WorkoutDefinition; title: string; reason: string };

/** The workout that trains what the coming course asks for. */
export function workoutForStage(stage: Pick<StageDefinition, 'format' | 'biome'>): WorkoutDefinition {
  if (stage.format === 'tt') return getWorkoutById('aero-tt-tempo');
  if (stage.biome === 'alpine') return getWorkoutById('vo2max-4x4');
  if (stage.biome === 'hills') return getWorkoutById('threshold-2x10');
  return getWorkoutById('sprint-micro-bursts');
}

/** One clear recommendation for today: work while there is time to recover, then arrive fresh. */
export function recommendDay(
  career: CareerState,
  stage: Pick<StageDefinition, 'format' | 'biome'>
): DayAdvice {
  const days = career.trainingDaysLeft;
  const fresh = Math.round(career.freshness);
  if (days <= 0) {
    return {
      kind: 'race',
      title: 'Race day',
      reason:
        fresh >= 75
          ? 'You are fresh and the preparation is done.'
          : 'The preparation is done. You start a little tired, so save energy in the bunch.',
    };
  }
  if (career.totals.races === 0) {
    return {
      kind: 'race',
      title: 'Your first race is ready',
      reason:
        fresh < 75
          ? 'You start a little tired, so a rest day first is a good choice.'
          : career.workoutLogs.length > 0
          ? 'Your training is done and you are fresh enough to race.'
          : 'You are fresh, so you can race right away. Training first is fine too.',
    };
  }
  if (fresh < 60) {
    return { kind: 'rest', title: 'Rest today', reason: `Freshness is low at ${fresh}. A day off helps most now.` };
  }
  if (days >= 2 && fresh >= 70) {
    const workout = workoutForStage(stage);
    return {
      kind: 'workout',
      workout,
      title: `Train: ${workout.name}`,
      reason: 'It suits the next course, and you have a day left to recover.',
    };
  }
  if (days === 1 && fresh >= 85) {
    const workout = getWorkoutById('z2-recovery-spin');
    return {
      kind: 'workout',
      workout,
      title: `Easy ride: ${workout.name}`,
      reason: 'You are nearly fresh. An easy spin adds fitness without costing you anything.',
    };
  }
  return {
    kind: 'rest',
    title: 'Rest today',
    reason:
      days === 1
        ? 'The race is next. Rest gives you the best legs for it.'
        : `Freshness is ${fresh}. Rest now, then train or rest again tomorrow.`,
  };
}
