import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, ChevronLeft, ChevronRight, Flag, MapPin, Mountain, Target, X } from 'lucide-react';
import { CareerState, StageDefinition } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getDistanceScaleFactor } from '../data/stages';
import { bigRaceChoices, getSeasonYear } from '../engine/career';
import { estimateMinutes, getCourse, getRaceKind, RACE_KIND_TEXT } from '../engine/courseInsight';
import { planStageObjectives } from '../engine/objectives';
import { getRiderById } from '../data/teamsAndRiders';
import { formatOrdinal } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { cx } from './ui';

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
      if (e.key === 'Escape') onClose();
      else if (mode === 'walkthrough' && e.key === 'ArrowRight') setIdx((i) => Math.min(calendar.length - 1, i + 1));
      else if (mode === 'walkthrough' && e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, mode, calendar.length]);

  const ev = calendar[idx];
  const stage = useMemo(() => buildStageFromCalendarEvent(ev), [ev]);
  const course = useMemo(() => getCourse(stage, getDistanceScaleFactor(career.distanceScale)), [stage, career.distanceScale]);
  const kind = RACE_KIND_TEXT[getRaceKind(stage, course)];
  const raceTime = useMemo(() => estimateMinutes(stage, career.distanceScale, career), [stage, career.distanceScale, career]);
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

  // The page around it may be moving in, and a moving parent would hold the dialog in place of the window
  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'walkthrough' ? 'Coach roadbook walkthrough' : `${ev.name} roadbook`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#091c24] border-2 border-rule shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-rule/60 bg-[#07161c]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-1 h-5 rounded-full bg-maillot shrink-0" aria-hidden />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-maillot">
                {mode === 'walkthrough' ? `Coach Roadbook Tour · Race ${idx + 1} of ${calendar.length}` : `${ev.dateLabel} · ${ev.categoryLabel}`}
              </div>
              <h2 className="font-display text-title font-extrabold truncate leading-tight">{ev.name}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close roadbook"
            className="p-2 rounded-lg text-mid hover:text-hi hover:bg-raised cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isSeasonStart && idx === 0 && (
            <p className="text-body">
              <b>Welcome to the {getSeasonYear(career.seasonNumber)} season.</b> These are your {calendar.length} races. Let me take you through them before we start.
            </p>
          )}
          {/* Paper Roadbook Header + Profile */}
          <div className="paper on-paper p-4 sm:p-5 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-print-mid">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <MapPin className="w-4 h-4" aria-hidden />
                {ev.region}
              </span>
              <span className="font-semibold">
                {ev.dateLabel} · {ev.categoryLabel}
                {isBig && <span className="ml-2 px-2 py-0.5 rounded bg-maillot text-print font-bold uppercase text-[11px]">Big race</span>}
              </span>
            </div>
            <p className="text-body">
              <b>{kind.label}.</b> {ev.description}
            </p>
            <CourseProfile stage={stage} course={course} height={116} />
            <dl className="grid grid-cols-3 gap-3 pt-2 border-t border-print/25">
              <div>
                <dt className="text-[12px] text-print-mid flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5" aria-hidden /> Distance
                </dt>
                <dd className="font-display text-lead font-extrabold">{(course.totalM / 1000).toFixed(1)} km</dd>
              </div>
              <div>
                <dt className="text-[12px] text-print-mid flex items-center gap-1">
                  <Mountain className="w-3.5 h-3.5" aria-hidden /> Climbing
                </dt>
                <dd className="font-display text-lead font-extrabold">{climbingM} m</dd>
              </div>
              <div>
                <dt className="text-[12px] text-print-mid">Est. time</dt>
                <dd className="font-display text-lead font-extrabold">{raceTime.low}–{raceTime.high} min</dd>
              </div>
            </dl>
            <p className="text-[12px] text-print-mid">
              Shown for your <b>{career.distanceScale === 'short' ? 'Short (8–12 min)' : 'Long (16–25 min)'}</b> career length.
            </p>
          </div>

          {/* Past result or Coach's tactical objectives */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#0a1d24] border border-rule/55 p-4 space-y-2">
              <div className="text-[12px] font-bold uppercase tracking-wider text-maillot flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" aria-hidden />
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
                    <li key={o.id} className="text-[14px]">
                      <div className="font-semibold text-hi">{o.title}</div>
                      <div className="text-[12.5px] text-mid leading-snug">{o.description}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl bg-[#0a1d24] border border-rule/55 p-4 space-y-2.5">
              <div className="text-[12px] font-bold uppercase tracking-wider text-mid flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-maillot" aria-hidden />
                Key rivals &amp; stakes
              </div>
              <div className="flex flex-wrap gap-1.5">
                {rivals.map((r) => (
                  <span key={r.id} className="px-2 py-0.5 rounded bg-raised border border-rule/50 text-[12.5px] font-semibold text-hi">
                    {r.name}
                  </span>
                ))}
              </div>
              {canSetBig && !pastResult && (
                <button
                  type="button"
                  onClick={() => onPickBigRace(ev.id)}
                  className={cx(
                    'btn w-full !min-h-10 text-meta mt-1',
                    isBig ? 'btn-secondary border-maillot text-maillot' : 'btn-secondary'
                  )}
                >
                  {isBig ? '★ Marked as your Big Race (+50% pay)' : 'Mark as my Big Race (+50% pay & +1 prep day)'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-rule/60 bg-[#07161c] sticky bottom-0">
          {mode === 'walkthrough' ? (
            <>
              <div className="flex items-center gap-1.5">
                {calendar.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Jump to race ${i + 1}: ${c.name}`}
                    onClick={() => setIdx(i)}
                    className={cx(
                      'w-2.5 h-2.5 rounded-full transition-colors cursor-pointer',
                      i === idx ? 'bg-maillot' : 'bg-rule hover:bg-mid'
                    )}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                {idx < calendar.length - 1 && (
                  <button type="button" onClick={onClose} className="btn btn-secondary !min-h-10 !px-3 text-meta">
                    Skip tour
                  </button>
                )}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => setIdx((i) => Math.max(0, i - 1))}
                  className="btn btn-secondary !min-h-10 !px-3 text-meta disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden /> Prev
                </button>
                {idx < calendar.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setIdx((i) => Math.min(calendar.length - 1, i + 1))}
                    className="btn btn-primary !min-h-10 !px-5 text-meta"
                  >
                    Next race <ChevronRight className="w-4 h-4" aria-hidden />
                  </button>
                ) : (
                  <button type="button" onClick={onClose} className="btn btn-primary !min-h-10 !px-5 text-meta">
                    Finish tour
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="text-meta text-mid">
                {pastResult ? 'Completed race' : isNext ? 'Next up on your calendar' : `Upcoming · Race ${idx + 1} of ${calendar.length}`}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className="btn btn-secondary !min-h-10 !px-4 text-meta">
                  Close
                </button>
                {isNext && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBriefing(stage);
                    }}
                    className="btn btn-primary !min-h-10 !px-5 text-meta"
                  >
                    Open Race Briefing
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
