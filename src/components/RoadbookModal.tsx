import React, { useEffect, useMemo, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Flag, MapPin, Mountain, Target } from 'lucide-react';
import { CareerState, StageDefinition } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getDistanceScaleFactor } from '../data/stages';
import { getStageWeather, WEATHER_LABEL } from '../data/weather';
import { bigRaceChoices, getSeasonYear } from '../engine/career';
import { compareSetups, estimateMinutes, getCourse, getRaceKind, RACE_KIND_TEXT } from '../engine/courseInsight';
import { planStageObjectives } from '../engine/objectives';
import { getRiderById } from '../data/teamsAndRiders';
import { formatOrdinal } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { cx, Modal } from './ui';

interface RoadbookModalProps {
  career: CareerState;
  mode: 'preview' | 'walkthrough';
  initialIndex: number;
  /** Opened by itself before the first race of a season. */
  isSeasonStart?: boolean;
  onClose: () => void;
  onPickBigRace: (eventId: string) => void;
  onOpenBriefing: (stage: StageDefinition) => void;
}

/** Interactive Race Roadbook modal supporting single-race inspection and guided 5-race pre-season coach walkthrough. */
export const RoadbookModal: React.FC<RoadbookModalProps> = ({
  career,
  mode,
  initialIndex,
  isSeasonStart = false,
  onClose,
  onPickBigRace,
  onOpenBriefing,
}) => {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  const [idx, setIdx] = useState(Math.max(0, Math.min(calendar.length - 1, initialIndex)));

  useEffect(() => {
    setIdx(Math.max(0, Math.min(calendar.length - 1, initialIndex)));
  }, [initialIndex, calendar.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIdx((i) => Math.min(calendar.length - 1, i + 1));
      else if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [calendar.length]);

  const isLast = idx >= calendar.length - 1;
  const goOn = () => (mode === 'walkthrough' && !isLast ? setIdx(idx + 1) : onClose());

  const ev = calendar[idx];
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);
  const stage = useMemo(() => buildStageFromCalendarEvent(ev), [ev]);
  const course = useMemo(() => getCourse(stage, scaleFactor), [stage, scaleFactor]);
  const kind = RACE_KIND_TEXT[getRaceKind(stage, course)];
  const raceTime = useMemo(() => estimateMinutes(stage, career.distanceScale, career), [stage, career.distanceScale, career]);
  const setups = useMemo(() => compareSetups(stage, scaleFactor, career), [stage, scaleFactor, career]);
  const weatherLabel = WEATHER_LABEL[getStageWeather(stage, career.seasonNumber)];
  const objectives = useMemo(() => planStageObjectives(stage, career), [stage, career]);
  const pastResult = career.calendarResults[ev.id];
  const isNext = !career.seasonCompleted && !pastResult && idx === career.calendarIndex;
  const isBig = career.bigRaceId === ev.id;
  const canSetBig = bigRaceChoices(career).some((c) => c.id === ev.id);
  const climbingM = Math.round(stage.elevationGainM * (course.totalM / 1000 / stage.baseDistanceKm));
  const rivals = useMemo(
    () =>
      ev.featuredRivals
        .map((id) => getRiderById(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .slice(0, 4),
    [ev.featuredRivals]
  );

  const footer =
    mode === 'walkthrough' ? (
      <>
        <div className="flex items-center">
          {calendar.map((c, i) => (
            <button
              key={c.id}
              type="button"
              aria-label={`Jump to race ${i + 1}: ${c.name}`}
              onClick={() => setIdx(i)}
              aria-current={i === idx}
              className="group py-2 px-1 cursor-pointer"
            >
              <span className={cx('block w-3 h-3 rounded-full transition-colors', i === idx ? 'bg-maillot' : 'bg-rule group-hover:bg-mid')} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {idx < calendar.length - 1 && (
            <button type="button" onClick={onClose} className="btn btn-secondary btn-sm whitespace-nowrap">
              Skip tour
            </button>
          )}
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="btn btn-secondary btn-sm disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">Prev</span>
          </button>
          {idx < calendar.length - 1 ? (
            <button
              type="button"
              onClick={() => setIdx((i) => Math.min(calendar.length - 1, i + 1))}
              className="btn btn-primary btn-sm px-5 text-lead whitespace-nowrap"
            >
              Next race <ChevronRight className="w-4 h-4" aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={onClose} className="btn btn-primary btn-sm px-5 text-lead whitespace-nowrap">
              Finish tour
            </button>
          )}
        </div>
      </>
    ) : (
      <>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="btn btn-secondary btn-sm disabled:opacity-40"
            aria-label="Previous race"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden />
          </button>
          <span className="text-meta text-mid">
            {pastResult ? 'Completed race' : isNext ? 'Next up' : `Race ${idx + 1} of ${calendar.length}`}
          </span>
          <button
            type="button"
            disabled={idx >= calendar.length - 1}
            onClick={() => setIdx((i) => Math.min(calendar.length - 1, i + 1))}
            className="btn btn-secondary btn-sm disabled:opacity-40"
            aria-label="Next race"
          >
            <ChevronRight className="w-4 h-4" aria-hidden />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary btn-sm px-4">
            Close
          </button>
          {isNext && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBriefing(stage);
              }}
              className="btn btn-primary btn-sm px-5 text-lead"
            >
              Open Race Briefing
            </button>
          )}
        </div>
      </>
    );

  return (
    <Modal
      onBikeFront={goOn}
      onClose={onClose}
      maxWidth="md"
      ariaLabel={mode === 'walkthrough' ? 'Coach roadbook walkthrough' : `${ev.name} roadbook`}
      subtitle={mode === 'walkthrough' ? `Coach Roadbook Tour · Race ${idx + 1} of ${calendar.length}` : `${ev.dateLabel} · ${ev.categoryLabel}`}
      title={ev.name}
      footer={footer}
    >
      {isSeasonStart && idx === 0 && (
        <p className="text-body">
          <b>Welcome to the {getSeasonYear(career.seasonNumber)} season.</b> These are your {calendar.length} races. Let me take you through them before we start.
        </p>
      )}
      {/* Paper Roadbook Header + Profile */}
      <div className="paper on-paper p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-print-mid">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <MapPin className="w-4 h-4" aria-hidden />
            {ev.region} · {weatherLabel}
          </span>
          <span className="font-semibold">
            {ev.dateLabel} · {ev.categoryLabel}
            {isBig && <span className="ml-2 px-2 py-0.5 rounded bg-maillot text-print font-bold uppercase text-[13px]">Big race</span>}
          </span>
        </div>
        <p className="text-body">
          <b>{kind.label}.</b> {ev.description}
        </p>
        <CourseProfile stage={stage} course={course} height={116} />
        <dl className="grid grid-cols-3 gap-3 pt-2 border-t border-print/25">
          <div>
            <dt className="text-[13.5px] text-print-mid flex items-center gap-1">
              <Flag className="w-3.5 h-3.5" aria-hidden /> Distance
            </dt>
            <dd className="font-display text-lead font-extrabold">{(course.totalM / 1000).toFixed(1)} km</dd>
          </div>
          <div>
            <dt className="text-[13.5px] text-print-mid flex items-center gap-1">
              <Mountain className="w-3.5 h-3.5" aria-hidden /> Climbing
            </dt>
            <dd className="font-display text-lead font-extrabold">{climbingM} m</dd>
          </div>
          <div>
            <dt className="text-[13.5px] text-print-mid">Est. time</dt>
            <dd className="font-display text-lead font-extrabold">{raceTime.low}–{raceTime.high} min</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-print-mid">
          <span>
            Shown for your <b>{career.distanceScale === 'short' ? 'Short' : 'Long'}</b> career length.
          </span>
          <span className="font-semibold text-print">
            {setups.faster === 'same'
              ? 'Both bike setups are equally fast'
              : `${setups.faster === 'aero' ? 'Aero' : 'Climbing'} setup is about ${Math.max(1, setups.seconds)} s faster`}
          </span>
        </div>
      </div>

      {/* Past result or Coach's tactical objectives */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-card border border-rule/55 p-4 space-y-2">
          <div className="text-[13.5px] font-bold uppercase tracking-wider text-maillot flex items-center gap-1.5">
            <Target className="w-4 h-4" aria-hidden />
            {pastResult ? 'Your result' : 'Coach plan for you'}
          </div>
          {pastResult ? (
            <div>
              <div className="font-display text-head font-extrabold text-hi">{formatOrdinal(pastResult.position)} place</div>
              <p className="text-meta text-mid mt-0.5">
                {pastResult.objectivesCompleted?.length ?? 0} of 2 objectives completed.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {objectives.map((o) => (
                <li key={o.id} className="text-meta">
                  <div className="font-semibold text-hi">{o.title}</div>
                  <div className="text-[14px] text-mid leading-snug">{o.description}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-card border border-rule/55 p-4 space-y-2.5">
          <div className="text-[13.5px] font-bold uppercase tracking-wider text-mid flex items-center gap-1.5">
            <Award className="w-4 h-4 text-maillot" aria-hidden />
            Key rivals &amp; stakes
          </div>
          <div className="flex flex-wrap gap-1.5">
            {rivals.map((r) => (
              <span key={r.id} className="px-2.5 py-0.5 rounded bg-raised border border-rule/50 text-[14px] font-semibold text-hi">
                {r.name}
              </span>
            ))}
          </div>
          {canSetBig && !pastResult && (
            <button
              type="button"
              onClick={() => onPickBigRace(ev.id)}
              className={cx(
                'btn btn-secondary btn-sm w-full mt-1',
                isBig && 'border-maillot text-maillot'
              )}
            >
              {isBig ? '★ Marked as your Big Race (+50% pay)' : 'Mark as my Big Race (+50% pay & +1 prep day)'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};
