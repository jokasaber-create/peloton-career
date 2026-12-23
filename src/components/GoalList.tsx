import React from 'react';
import { CareerState, SeasonGoal } from '../types/game';
import { goalProgressPct, goalStatusText, isGoalMet, isGoalSecure } from '../engine/seasonGoals';
import { DoneMark, formatEuro, ProgressLine } from './ui';

export const goalRewardText = (g: SeasonGoal) =>
  `${formatEuro(g.rewardCash)}, ${g.rewardSp} skill points, ${g.rewardRep} reputation`;

/** The manager's goals with where the rider stands. `eventId` marks what the race just ridden added. */
export const GoalList: React.FC<{ career: CareerState; eventId?: string; showRewards?: boolean }> = ({
  career,
  eventId,
  showRewards,
}) => {
  const before = eventId
    ? {
        ...career,
        calendarResults: Object.fromEntries(Object.entries(career.calendarResults).filter(([id]) => id !== eventId)),
      }
    : null;
  return (
    <ul className="space-y-4">
      {career.seasonGoals.map((g) => {
        const met = isGoalMet(g, career);
        // A goal set by this very race starts from here
        const isNew = g.isExtra && career.history[0]?.promotedToLeader;
        const moved = before && !isNew && g.kind !== 'season_rank' && g.kind !== 'fitness' && goalProgressPct(g, career) > goalProgressPct(g, before);
        return (
          <li key={g.id} className="flex gap-3">
            <DoneMark done={met} />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-semibold">{g.title}</span>
                <span className="text-meta text-mid">
                  {goalStatusText(g, career)}
                  {moved && <span className="text-good font-semibold"> (+1 today)</span>}
                </span>
              </div>
              <div className="my-1.5">
                <ProgressLine pct={goalProgressPct(g, career)} done={met} label={goalStatusText(g, career)} />
              </div>
              <p className="text-meta text-mid">
                {met && !isGoalSecure(g, career) && !career.seasonCompleted ? 'On track. Hold it to the end of the season.' : g.description}
                {showRewards && ` Worth ${goalRewardText(g)}.`}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
