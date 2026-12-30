import React, { useEffect } from 'react';
import { CareerState, WorkoutDefinition } from '../types/game';
import { ABILITY_META, MAX_ABILITY } from '../data/equipmentAndSkills';
import { freeRideSpCap, FreeRideRewards, WorkoutRewards } from '../engine/career';
import { FreeRideSegmentCompletion } from '../engine/freeRideSegments';
import { RiddenBlock } from '../engine/blockLog';
import { skillCap, trainedSkill } from '../engine/riderType';
import { xpForNextLevel } from '../engine/upgrades';
import { formatSegmentTime, formatTime } from '../utils/format';
import { CHALLENGES } from '../engine/challenges';
import { uiSound } from '../renderer/uiSound';
import { ChallengeStone } from './ChallengeStone';
import { ActivitySyncBar } from './ActivitySyncBar';
import { RideTelemetryPanel } from './RideTelemetryPanel';
import { WorkoutProfileSvg } from './WorkoutProfileSvg';
import { AFTER_RIDE_GUARD_MS, BikeButtonHint } from './bikeButtons';
import { Change, cx, DoneMark, formatEuro, Page, Panel, ProgressLine, useEnterKey } from './ui';
import { routeBestOf } from '../engine/routeBest';
import { careerCalendar } from '../engine/seasonRaces';

export interface WorkoutResult {
  workout: WorkoutDefinition;
  before: CareerState;
  rewards: WorkoutRewards;
  freeRide?: FreeRideRewards;
  segmentCompletions?: FreeRideSegmentCompletion[];
  /** A route ridden to the end. */
  routeSec?: number;
  avgWatts: number;
  compliancePct: number;
  durationSec: number;
  inZoneSec?: number;
  blocks?: RiddenBlock[];
  activityId?: string | null;
}

const verdict = (pct: number) =>
  pct >= 85 ? 'You rode it as planned.' : pct >= 60 ? 'Mostly on target.' : 'Often off target. Easier efforts and harder ones both count less then.';

/** A time on a route against the best one before it. */
export function routeTimeText(sec: number, bestSec: number | null): string {
  if (bestSec === null) return 'That is your time to beat here. Next time you ride against it.';
  const gap = Math.round(sec) - Math.round(bestSec);
  if (gap === 0) return `The same as your best here, ${formatTime(bestSec)}.`;
  return gap < 0 ? `New best here, ${formatTime(-gap)} faster.` : `Your best here is ${formatTime(bestSec)}, ${formatTime(gap)} faster.`;
}

/** After a workout: how well it was ridden, what it changed and what comes next. */
export const WorkoutResultView: React.FC<{
  result: WorkoutResult;
  career: CareerState;
  onNext: (to: 'hub' | 'briefing') => void;
  onOpenStrava: () => void;
}> = ({ result, career, onNext, onOpenStrava }) => {
  const { workout, before, rewards, freeRide, segmentCompletions, compliancePct, durationSec, inZoneSec } = result;
  const isFreeRide = Boolean(workout.freeRide && freeRide);
  const blocks = isFreeRide ? [] : result.blocks ?? []; // a Free Ride has no targets to tick off
  const key = trainedSkill(before, workout.targetSkill);
  const skill = ABILITY_META.find((a) => a.key === key)!;
  const level = career.abilities[key];
  const cap = skillCap(career, key);
  const xp = career.skillXp[key];
  const need = xpForNextLevel(level);
  const isDone = isFreeRide || rewards.completedPct >= 99;
  const calendar = careerCalendar(career);
  const event = calendar[Math.min(calendar.length - 1, career.calendarIndex)];
  const steps = CHALLENGES.map((d) => ({ id: d.id, level: career.challenges[d.id] ?? 0 })).filter((s) => s.level > (before.challenges[s.id] ?? 0));
  const isRaceNext = career.trainingDaysLeft <= 0;
  const next = career.seasonCompleted ? 'Season review' : event.name;
  const routeBest = workout.route ? routeBestOf(before, workout.route.id) : null;
  const hasNewPr = Boolean(segmentCompletions?.some((s) => s.isNewPr));

  useEffect(() => {
    if (isFreeRide && (rewards.skillPoints > 0 || hasNewPr)) {
      uiSound.skillPoint(1);
    }
  }, [isFreeRide, rewards.skillPoints, hasNewPr]);

  const goOn = () => onNext(isFreeRide ? 'hub' : isRaceNext ? 'briefing' : 'hub');
  useEnterKey(goOn, AFTER_RIDE_GUARD_MS);

  return (
    <Page narrow>
      <BikeButtonHint front="goes on" />
      <section className="paper on-paper px-6 sm:px-9 py-7 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-x-10 gap-y-6 items-end">
        <div>
          <p className="font-semibold text-print-mid">{isFreeRide ? `${workout.route ? 'Route' : 'Free Ride'} · ${workout.name}` : workout.name}</p>
          <h1 className="font-display text-hero font-extrabold mt-1">
            {isFreeRide ? (workout.route ? (freeRide!.challengeHit ? 'Route done' : 'Stopped before the finish') : 'Free Ride done') : isDone ? 'Workout done' : `Stopped at ${rewards.completedPct}%`}
          </h1>
          <p className="text-lead mt-3 max-w-[60ch]">
            {isFreeRide
              ? `No prep day used. You banked ${formatEuro(freeRide!.cash)} from ${freeRide!.distanceKm.toFixed(1)} km and ${freeRide!.elevationGainM} m of climbing.${
                  workout.route
                    ? freeRide!.routePoints > 0
                      ? ` The route gave ${freeRide!.routePoints} skill point${freeRide!.routePoints === 1 ? '' : 's'}.`
                      : freeRide!.challengeHit
                      ? ' You had its points already this season.'
                      : ' Ride it to the end for its skill points.'
                    : freeRide!.challengeHit && workout.freeRideChallenge ? ` Challenge complete: ${workout.freeRideChallenge.label}.` : ''
                }`
              : isDone
              ? verdict(compliancePct)
              : 'You keep the share you rode. The day is used either way.'}
          </p>
          <p className="text-lead mt-1"><b>Next: {next}.</b></p>
        </div>
        <div className="space-y-2">
          <button type="button" onClick={goOn} className="btn btn-primary w-full !min-h-18 border-2 border-print">
            {isFreeRide ? 'Back to Team Base' : isRaceNext ? 'Race briefing' : 'Plan the next day'}
          </button>
          {isFreeRide && !career.seasonCompleted && (
            <button type="button" onClick={() => onNext('briefing')} className="btn btn-on-paper w-full">
              Race briefing
            </button>
          )}
        </div>
      </section>

      {isFreeRide && segmentCompletions && segmentCompletions.length > 0 && (
        <Panel title="Timed segments" aside={`${segmentCompletions.length} completed`}>
          <ul className="divide-y divide-raised -mt-2 tabular-nums">
            {segmentCompletions.map((seg, i) => {
              const delta = seg.prSec !== null ? seg.timeSec - seg.prSec : null;
              return (
                <li key={`${seg.segmentId}-${i}`} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cx(
                        'shrink-0 px-1.5 py-0.5 rounded text-[12px] font-bold uppercase tracking-wider',
                        seg.kind === 'kom' ? 'bg-bad/25 text-bad border border-bad/50' : 'bg-good/20 text-good border border-good/50'
                      )}
                    >
                      {seg.kind === 'kom' ? 'KOM' : 'SPRINT'}
                    </span>
                    <span className="font-semibold text-hi truncate">{seg.name}</span>
                    {seg.isNewPr && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-good text-print text-[12px] font-extrabold uppercase tracking-wide">
                        NEW PR
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-3 font-mono text-[14.5px] shrink-0">
                    <span className="font-bold text-hi">{formatSegmentTime(seg.timeSec)}</span>
                    <span className="text-mid">{seg.avgWatts} W</span>
                    {delta !== null && !seg.isNewPr && (
                      <span className="text-warn">
                        {delta > 0 ? '+' : ''}
                        {delta.toFixed(1)}s
                      </span>
                    )}
                    {seg.bonusCash > 0 && <span className="font-bold text-good">+{formatEuro(seg.bonusCash)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {blocks.length > 0 && (
        <Panel title="Block by block" aside="A tick means on target at least 80% of the time">
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2.5">
            {blocks.map((b, i) => (
              <li key={i} className="flex items-start gap-3 text-lead">
                <DoneMark done={b.isOnTarget} />
                <span>
                  <b>{b.label}:</b> {b.avgW}&nbsp;W{b.targetW !== null && <span className="whitespace-nowrap">, target {b.targetW} W</span>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
        {isFreeRide ? (
          <Panel title="Ride summary">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-meta text-mid">Distance</div>
                <div className="font-display text-title font-bold tabular-nums">{freeRide!.distanceKm.toFixed(1)} km</div>
              </div>
              <div>
                <div className="text-meta text-mid">Climbing</div>
                <div className="font-display text-title font-bold tabular-nums">{freeRide!.elevationGainM} m</div>
              </div>
            </div>
            <p className="text-meta text-mid mt-2">
              {formatTime(durationSec)}. You averaged {Math.round(result.avgWatts)} W.
            </p>
            {result.routeSec !== undefined && (
              <p className="text-meta font-semibold mt-2">{routeTimeText(result.routeSec, routeBest?.timeSec ?? null)}</p>
            )}
            {workout.freeRideChallenge && !workout.route && (
              <p className={`text-meta font-semibold mt-2 ${freeRide!.challengeHit ? 'text-good' : 'text-mid'}`}>
                {freeRide!.challengeHit ? `Challenge hit: ${workout.freeRideChallenge.label}` : `Challenge target: ${workout.freeRideChallenge.label} (${freeRide!.completedPct}%)`}
              </p>
            )}
          </Panel>
        ) : (
          <Panel title="How you rode it">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{isDone ? 'On target' : 'On target while you rode'}</span>
              <span className="font-display text-title font-bold">{Math.round(compliancePct)}%</span>
            </div>
            <div className="my-1.5">
              <ProgressLine pct={compliancePct} done={compliancePct >= 85} label={`${Math.round(compliancePct)}% on target`} />
            </div>
            <p className="text-meta text-mid">
              {inZoneSec === undefined ? '' : `${formatTime(inZoneSec)} of ${formatTime(durationSec)}. The hard blocks count for at least half. `}You averaged {Math.round(result.avgWatts)} W.
            </p>
          </Panel>
        )}

        <Panel title="What it changed">
          <div className="space-y-1.5">
            {isFreeRide && <div><Change label="Cash" from={before.cash} to={career.cash} format={formatEuro} /></div>}
            <div><Change label="Form" from={before.fitness} to={career.fitness} /></div>
            <div><Change label="Skill points" from={before.skillPoints} to={career.skillPoints} /></div>
          </div>
          {isFreeRide && (
            <p className="text-meta text-mid mt-2">
              {freeRide!.spCapRemaining} / {freeRideSpCap(before)} bonus SP left before next race.
            </p>
          )}
        </Panel>

        <Panel title={`${skill.shortName} skill`}>
          {rewards.leveledUp ? (
            <p className="text-good font-semibold">Free level earned. You are now at level {level} of {cap}.</p>
          ) : level >= cap ? (
            <p className="text-mid">{cap < MAX_ABILITY && !career.specialty ? `Level ${cap} is as far as this goes until you choose your rider type.` : 'Already at the highest level.'}</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">Towards a free level</span>
                <span>{xp} of {need}</span>
              </div>
              <div className="my-1.5">
                <ProgressLine pct={(xp / need) * 100} label={`${xp} of ${need} towards a free level`} />
              </div>
              <p className="text-meta text-mid">This ride added {rewards.skillXp}.</p>
            </>
          )}
        </Panel>
      </div>

      {steps.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {steps.map((s) => (
            <ChallengeStone key={s.id} id={s.id} level={s.level} />
          ))}
        </div>
      )}

      <Panel title="Your ride">
        {!isFreeRide && (
          <div className="rounded bg-raised/70 px-1.5 py-1 border border-rule/40">
            <WorkoutProfileSvg
              intervals={workout.intervals.map((iv) => ({
                durationSec: iv.durationSec,
                pct: iv.targetFtpPct,
                pctEnd: iv.targetFtpPctEnd,
                mode: iv.mode,
              }))}
              height={42}
            />
          </div>
        )}
        <div className={isFreeRide ? '-mt-5' : undefined}>
          <RideTelemetryPanel activityId={result.activityId ?? null} ftp={career.calibration.ftp} isWorkout />
        </div>
        {result.activityId && (
          <div className="mt-4 pt-4 border-t-2 border-raised">
            <ActivitySyncBar activityId={result.activityId} onOpenStrava={onOpenStrava} embedded />
          </div>
        )}
      </Panel>

    </Page>
  );
};
