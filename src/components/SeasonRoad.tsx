import React from 'react';
import { CareerState } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { prepDaysFor } from '../engine/career';
import { isDuelRace } from '../engine/rival';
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
                  {isDuelRace(career, ev.id) && <b className="text-maillot">, duel</b>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
    <ol className="hidden sm:grid grid-cols-5 relative pt-7">
      <li aria-hidden className="absolute left-0 right-0 top-[7.1rem] h-3 bg-raised rounded-full">
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-mid/60" />
      </li>
      {calendar.map((ev, idx) => {
        const done = career.calendarResults[ev.id];
        const isNext = !career.seasonCompleted && !done && idx === career.calendarIndex;
        const isBig = career.bigRaceId === ev.id;
        const prepDays = prepDaysFor(career, ev.id);
        const stage = buildStageFromCalendarEvent(ev);
        const kind = RACE_KIND_TEXT[getRaceKind(stage, getCourse(stage, 1))].label;
        const inner = (
          <>
            <div className={cx('stone w-20 h-24 flex flex-col transition-transform', onInspectRace && 'group-hover:-translate-y-0.5', isNext && 'stone-next', !done && !isNext && 'stone-later', !done && !isNext && onInspectRace && 'group-hover:border-maillot/75')}>
              <div className={cx('stone-cap', isBig && '!bg-maillot text-print text-[13px] leading-[1.45rem] font-bold')}>{isBig && 'Big race'}</div>
              <div className="flex-1 flex items-center justify-center font-display font-extrabold leading-none">
                {done ? (
                  <span className="text-[1.9rem]">{formatOrdinal(done.position)}</span>
                ) : (
                  <span className="text-xl">{ev.dateLabel}</span>
                )}
              </div>
            </div>
            <div className={cx('mt-3 font-semibold leading-snug', onInspectRace && 'group-hover:text-maillot transition-colors', !done && !isNext && 'text-mid')}>{ev.name}</div>
            <div className="text-[14px] text-mid">
              {done
                ? `${done.objectivesCompleted?.length ?? 0} of 2 objectives`
                : isNext
                ? career.trainingDaysLeft > 0
                  ? `${kind}, ${career.trainingDaysLeft} prep day${career.trainingDaysLeft === 1 ? '' : 's'} left`
                  : `${kind}, today`
                : kind}
              {isDuelRace(career, ev.id) && <b className="text-maillot">{done ? (career.rival!.duel!.isWon ? ', duel won' : ', duel lost') : ', duel'}</b>}
            </div>
            {onInspectRace && (
              <span className="text-[13.5px] font-semibold text-mid/80 group-hover:text-maillot transition-colors mt-0.5">
                Roadbook
              </span>
            )}
          </>
        );
        return (
          <li key={ev.id} className="relative flex flex-col items-center text-center px-1.5" aria-current={isNext ? 'step' : undefined}>
            {isNext && (
              <div
                className="absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 pointer-events-none"
                role="img"
                aria-label={`${prepDays - career.trainingDaysLeft} of ${prepDays} preparation days used`}
              >
                {Array.from({ length: prepDays }, (_, d) => (
                  <span
                    key={d}
                    className={cx(
                      'w-4 h-4 rounded-full border-2 border-maillot',
                      d < prepDays - career.trainingDaysLeft ? 'bg-maillot' : 'bg-road'
                    )}
                  />
                ))}
              </div>
            )}
            {onInspectRace ? (
              <button
                type="button"
                onClick={() => onInspectRace(idx)}
                title={`Open ${ev.name} roadbook`}
                className="group flex flex-col items-center text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maillot rounded-lg p-1"
              >
                {inner}
              </button>
            ) : (
              <div className="flex flex-col items-center text-center p-1">{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
    </>
  );
};
