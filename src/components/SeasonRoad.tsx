import React from 'react';
import { CareerState } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { prepDaysFor } from '../engine/career';
import { getCourse, getRaceKind, RACE_KIND_TEXT } from '../engine/courseInsight';
import { formatOrdinal } from '../utils/format';
import { cx } from './ui';

/** The season as one road: a milestone stone per race, with the preparation days before the next one. */
export const SeasonRoad: React.FC<{ career: CareerState; onInspectRace?: (idx: number) => void }> = ({ career, onInspectRace }) => {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  return (
    <>
    <ol className="sm:hidden space-y-1.5">
      {calendar.map((ev, idx) => {
        const done = career.calendarResults[ev.id];
        const isNext = !career.seasonCompleted && !done && idx === career.calendarIndex;
        const stage = buildStageFromCalendarEvent(ev);
        return (
          <li key={ev.id} aria-current={isNext ? 'step' : undefined}>
            <button
              type="button"
              onClick={() => onInspectRace?.(idx)}
              className={cx(
                'w-full text-left flex items-center gap-3 rounded border-l-[6px] pl-3 py-1.5 cursor-pointer hover:bg-panel/90 transition-colors',
                isNext ? 'border-maillot bg-panel' : 'border-rule'
              )}
            >
              <span className="w-16 shrink-0 whitespace-nowrap font-display text-lead font-bold">{done ? formatOrdinal(done.position) : ev.dateLabel}</span>
              <span className="min-w-0 flex-1">
                <span className={cx('block font-semibold leading-snug', !done && !isNext && 'text-mid')}>{ev.name}</span>
                <span className="block text-meta text-mid">
                  {RACE_KIND_TEXT[getRaceKind(stage, getCourse(stage, 1))].label}
                  {career.bigRaceId === ev.id && <b className="text-maillot">, big race</b>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
    <ol className="hidden sm:grid grid-cols-5 relative">
      <li aria-hidden className="absolute left-0 right-0 top-[5.35rem] h-3 bg-raised">
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-mid/60" />
      </li>
      {calendar.map((ev, idx) => {
        const done = career.calendarResults[ev.id];
        const isNext = !career.seasonCompleted && !done && idx === career.calendarIndex;
        const isBig = career.bigRaceId === ev.id;
        const prepDays = prepDaysFor(career, ev.id);
        const stage = buildStageFromCalendarEvent(ev);
        const kind = RACE_KIND_TEXT[getRaceKind(stage, getCourse(stage, 1))].label;
        return (
          <li key={ev.id} className="relative flex flex-col items-center text-center px-1.5" aria-current={isNext ? 'step' : undefined}>
            <button
              type="button"
              onClick={() => onInspectRace?.(idx)}
              title={`Open ${ev.name} roadbook`}
              className="group flex flex-col items-center text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maillot rounded-lg p-1"
            >
              <div className={cx('stone w-20 h-24 flex flex-col transition-transform group-hover:-translate-y-0.5', isNext && 'stone-next', !done && !isNext && 'stone-later group-hover:border-maillot/75')}>
                <div className={cx('stone-cap', isBig && '!bg-maillot text-print text-[13px] leading-[1.55rem] font-semibold')}>{isBig && 'Big race'}</div>
                <div className="flex-1 flex items-center justify-center font-display font-extrabold leading-none">
                  {done ? (
                    <span className="text-[1.9rem]">{formatOrdinal(done.position)}</span>
                  ) : (
                    <span className="text-xl">{ev.dateLabel}</span>
                  )}
                </div>
              </div>
              <div className={cx('mt-3 font-semibold leading-snug group-hover:text-maillot transition-colors', !done && !isNext && 'text-mid')}>{ev.name}</div>
              <div className="text-meta text-mid">
                {done
                  ? `${done.objectivesCompleted?.length ?? 0} of 2 objectives`
                  : isNext
                  ? career.trainingDaysLeft > 0
                    ? `${kind}, ${career.trainingDaysLeft} prep day${career.trainingDaysLeft === 1 ? '' : 's'} left`
                    : `${kind}, today`
                  : kind}
              </div>
              <span className="text-[11px] font-semibold text-maillot/0 group-hover:text-maillot/90 transition-colors mt-0.5">
                View roadbook
              </span>
            </button>
            {isNext && (
              <div
                className="absolute top-[4.9rem] right-[calc(50%+3.1rem)] flex gap-1.5 pointer-events-none"
                role="img"
                aria-label={`${prepDays - career.trainingDaysLeft} of ${prepDays} preparation days used`}
              >
                {Array.from({ length: prepDays }, (_, d) => (
                  <span
                    key={d}
                    className={cx(
                      'w-6 h-6 rounded-full border-[3px] border-maillot',
                      d < prepDays - career.trainingDaysLeft ? 'bg-maillot' : 'bg-road'
                    )}
                  />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ol>
    </>
  );
};
