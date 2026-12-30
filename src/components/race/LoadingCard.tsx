import React, { useMemo } from 'react';
import { routeBestOf } from '../../engine/routeBest';
import { getDistanceScaleFactor } from '../../data/stages';
import { getStageWeather, StageWeather, WEATHER_LABEL } from '../../data/weather';
import { getCourse } from '../../engine/courseInsight';
import { planStageObjectives } from '../../engine/objectives';
import { CareerState, StageDefinition, WorkoutDefinition } from '../../types/game';
import { formatTierLabel } from '../../utils/format';
import { CourseProfile } from '../CourseProfile';
import { WorkoutProfileSvg } from '../WorkoutProfileSvg';

interface LoadingCardProps {
  mode: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  career: CareerState;
  workout?: WorkoutDefinition;
  weatherOverride?: StageWeather;
  pct: number;
}

/** What is about to be ridden, shown while the road is being built. */
export const LoadingCard: React.FC<LoadingCardProps> = ({ mode, stage, career, workout, weatherOverride, pct }) => {
  const isFreeRide = mode === 'workout' && Boolean(workout?.freeRide);
  const scaleFactor = mode === 'race' || workout?.route ? getDistanceScaleFactor(career.distanceScale) : 1;
  const course = useMemo(
    () => (mode === 'race' || isFreeRide ? getCourse(stage, scaleFactor) : null),
    [mode, isFreeRide, stage, scaleFactor]
  );
  const objective = useMemo(
    () => (mode === 'race' ? planStageObjectives(stage, career)[0] : null),
    [mode, stage, career.role, career.teamId, career.distanceScale]
  );
  const tip = useMemo(() => {
    if (workout?.route)
      return routeBestOf(career, workout.route.id)
        ? 'Tip: The yellow mark on the bar at the top is your own best ride here. Any pace gets you to the finish.'
        : 'Tip: Ride to the finish for the skill points, at any pace. Next time you can ride against your own time.';
    if (isFreeRide) return 'Tip: There is no clock and no target. Ride as long as you like, then finish to collect your money.';
    if (mode === 'workout') return 'Tip: Press [ and ] to make the targets 5% easier or harder. E switches between fixed power and the slope of the road.';
    if (mode === 'calibration') return 'Tip: Keep the 8-minute block even and comfortably hard. You should have something left at the end.';
    if (stage.format === 'tt') return 'Tip: Stay low on fast descents, and stay close to your target watts on every rise.';
    const tips = [
      'Tip: Sit inside the draft to save 30–40% of your power on flat roads.',
      'Tip: Use team radio 1/Q Sit In, 2/W Chase, 3/E Move up / Leadout, and 4/R Attack.',
      'Tip: Press C for another camera.',
      'Tip: On crosswind sectors, move into the front 15 before the bunch splits.',
    ];
    return tips[stage.name.length % tips.length];
  }, [mode, isFreeRide, workout?.route, stage.format, stage.name]);

  return (
    <div className="menus absolute inset-0 z-50 flex items-center justify-center bg-road px-5 py-6">
      <div className="w-full max-w-3xl space-y-5">
        <div className="paper on-paper px-6 sm:px-8 py-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 text-meta font-semibold text-print-mid">
            <span>
              {isFreeRide
                ? workout?.route
                  ? `Route · ${stage.region}`
                  : `Free Ride · ${stage.region}`
                : mode === 'workout'
                ? 'Structured Workout'
                : mode === 'calibration'
                ? 'Guided Power Test'
                : `${formatTierLabel(stage.tier)} · ${stage.region}`}
            </span>
            <span>{WEATHER_LABEL[weatherOverride ?? getStageWeather(stage, career.seasonNumber)]}</span>
          </div>
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-[0.96] font-extrabold mt-1">
            {mode === 'workout' && workout ? workout.name : mode === 'calibration' ? '11-Min Calibration Ride' : stage.name}
          </h1>
          {mode === 'race' && course && (
            <>
              <div className="mt-4">
                <CourseProfile stage={stage} course={course} height={124} />
              </div>
              <dl className="mt-3 pt-3 border-t-2 border-print grid grid-cols-3 gap-4">
                <div>
                  <dt className="text-meta text-print-mid">Distance</dt>
                  <dd className="font-display text-title font-bold">{(stage.baseDistanceKm * scaleFactor).toFixed(1)} km</dd>
                </div>
                <div>
                  <dt className="text-meta text-print-mid">Climbing</dt>
                  <dd className="font-display text-title font-bold">{Math.round(stage.elevationGainM * scaleFactor)} m</dd>
                </div>
                <div>
                  <dt className="text-meta text-print-mid">Main objective</dt>
                  <dd className="font-display text-lead font-bold truncate">{objective?.title ?? 'Finish strong'}</dd>
                </div>
              </dl>
            </>
          )}
          {isFreeRide && workout && (
            <>
              <p className="text-lead text-print-mid mt-2">{workout.description}</p>
              {course && (
                <div className="mt-4">
                  <CourseProfile stage={stage} course={course} height={116} />
                </div>
              )}
            </>
          )}
          {mode === 'workout' && workout && !isFreeRide && (
            <div className="mt-4 rounded bg-road/90 px-2 py-2">
              <WorkoutProfileSvg
                intervals={workout.intervals.map((iv) => ({
                  durationSec: iv.durationSec,
                  pct: iv.targetFtpPct,
                  pctEnd: iv.targetFtpPctEnd,
                  mode: iv.mode,
                }))}
                height={56}
              />
            </div>
          )}
          {mode === 'calibration' && (
            <p className="text-lead text-print-mid mt-2">
              3-minute easy warm-up followed by 8 minutes comfortably hard (7 out of 10).
            </p>
          )}
        </div>

        <div className="space-y-2 px-1">
          <div className="h-3 rounded-sm bg-panel border border-rule overflow-hidden">
            <div
              className="h-full bg-maillot transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-4 text-meta font-mono tabular-nums text-mid">
            <span>Getting the road ready</span>
            <span className="font-bold text-hi">{pct}%</span>
          </div>
          <p className="text-meta text-mid text-center pt-1">{tip}</p>
        </div>
      </div>
    </div>
  );
};
