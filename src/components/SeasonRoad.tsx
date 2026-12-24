import React from 'react';
import { CareerState } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { prepDaysFor } from '../engine/career';
import { getCourse, getRaceKind, RACE_KIND_TEXT } from '../engine/courseInsight';
import { formatOrdinal } from '../utils/format';
import { cx } from './ui';

/** The season as one road: a milestone stone per race, with the preparation days before the next one. */
export const SeasonRoad: React.FC<{ career: CareerState }> = ({ career }) => {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  return (
    <div className="overflow-x-auto" tabIndex={-1}>
    <ol className="grid grid-cols-5 relative min-w-[38rem]">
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
            <div className={cx('stone w-20 h-24 flex flex-col', isNext && 'stone-next', !done && !isNext && 'stone-later')}>
              <div className="stone-cap" />
              <div className="flex-1 flex items-center justify-center font-display font-extrabold leading-none">
                {done ? (
                  <span className="text-[1.9rem]">{formatOrdinal(done.position)}</span>
                ) : (
                  <span className="text-xl">{ev.dateLabel}</span>
                )}
              </div>
            </div>
            {isNext && (
              <div
                className="absolute top-[4.9rem] right-[calc(50%+3.1rem)] flex gap-1.5"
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
            {isBig && <div className="mt-2 -mb-1.5 text-meta font-semibold rounded bg-maillot text-print px-2 py-0.5">Big race</div>}
            <div className={cx('mt-3 font-semibold leading-snug', !done && !isNext && 'text-mid')}>{ev.name}</div>
            <div className="text-meta text-mid">
              {done
                ? `${done.objectivesCompleted?.length ?? 0} of 2 objectives`
                : isNext
                ? career.trainingDaysLeft > 0
                  ? `${kind}, ${career.trainingDaysLeft} prep day${career.trainingDaysLeft === 1 ? '' : 's'} left`
                  : `${kind}, today`
                : kind}
            </div>
          </li>
        );
      })}
    </ol>
    </div>
  );
};
