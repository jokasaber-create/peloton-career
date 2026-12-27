import React, { useState } from 'react';
import { CareerState } from '../types/game';
import { legacyRewardText, legacyViews, nearestGoals, paintOf } from '../engine/legacy';
import { cx, DoneMark, Panel, ProgressLine } from './ui';

/** Goals shown to a rider in his first season, until he asks for all of them. */
const FIRST_GOALS = 3;

/** The goals that take a whole career, with the steps there and the title each one gives. */
export const LegacyPanel: React.FC<{ career: CareerState; onWearTitle: (id: string) => void }> = ({ career, onWearTitle }) => {
  const views = legacyViews(career);
  const [showsAll, setShowsAll] = useState(career.seasonNumber > 1);
  const shown = showsAll ? views : nearestGoals(views, FIRST_GOALS);
  const done = views.filter((v) => v.season !== null).length;
  return (
    <Panel title="Legacy" aside={`${done} of ${views.length} reached`}>
      <p className="text-mid max-w-[75ch]">Goals that take several seasons. Each gives a title to wear under your name, and skill points or a frame paint that is never for sale.</p>
      <ul className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {shown.map(({ goal, value, season, steps }) => {
          const isDone = season !== null;
          const isWorn = career.title === goal.id;
          const paint = paintOf(goal);
          return (
            <li key={goal.id} className={cx('rounded-lg border-2 px-4 py-3.5 flex flex-col gap-2.5', isDone ? 'border-maillot/70 bg-card-hover' : 'border-rule/50 bg-card')}>
              <div>
                <h3 className="font-display text-title font-bold leading-tight">{goal.title}</h3>
                <p className="text-meta text-mid mt-0.5">{goal.task}</p>
              </div>
              {steps && !isDone ? (
                <ul className="space-y-1.5">
                  {steps.map((s) => (
                    <li key={s.label} className="flex gap-2.5 text-meta">
                      <DoneMark done={s.done} />
                      <span className={cx(!s.done && 'text-mid')}>{s.label}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                !isDone && (
                  <div className="flex items-center gap-3">
                    <div className="flex-1"><ProgressLine pct={(value / goal.target) * 100} label={`${value} of ${goal.target}`} /></div>
                    <span className="text-meta text-mid tabular-nums">{value} of {goal.target}</span>
                  </div>
                )
              )}
              <div className="mt-auto pt-1">
                {isDone ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <p className="text-meta"><b className="text-maillot">{goal.name}</b><span className="text-mid"> since {2025 + season}</span></p>
                    <button type="button" aria-pressed={isWorn} aria-label={`Wear the title ${goal.name}`} className="btn btn-secondary btn-sm" onClick={() => onWearTitle(goal.id)}>
                      {isWorn ? 'Take it off' : 'Wear this title'}
                    </button>
                  </div>
                ) : (
                  <p className="text-meta text-mid flex items-center gap-2 flex-wrap">
                    <span>Gives <span className="text-hi font-semibold">{goal.name}</span> and {legacyRewardText(goal)}</span>
                    {paint && <span className="w-4 h-4 rounded-full border border-rule shrink-0" style={{ backgroundColor: paint.hex }} aria-hidden />}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {shown.length < views.length && (
        <button type="button" className="btn btn-secondary btn-sm mt-4" onClick={() => setShowsAll(true)}>
          See all {views.length} goals
        </button>
      )}
    </Panel>
  );
};
