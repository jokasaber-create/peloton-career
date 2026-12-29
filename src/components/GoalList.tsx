import React from 'react';
import { CareerState, Project, SeasonGoal } from '../types/game';
import { goalProgressPct, goalStatusText, isGoalMet, isGoalOutOfReach, isGoalSecure } from '../engine/seasonGoals';
import { PROJECT_TRUST, projectDetail, projectLastYear, projectNote, projectPay, projectPct, projectRule, projectStatus, projectTitle, seasonProject } from '../engine/project';
import { careerCalendar } from '../engine/seasonRaces';
import { DoneMark, formatEuro, ProgressLine } from './ui';

export const goalRewardText = (g: SeasonGoal) =>
  `${formatEuro(g.rewardCash)}, ${g.rewardSp} skill points, ${g.rewardRep} reputation`;

export const projectRewardText = (p: Project) => {
  const { cash, sp, rep } = projectPay(p);
  return `${formatEuro(cash)}, ${sp} skill points, ${rep} reputation`;
};

/** The two-season aim, in the same shape as the goals it stands between. */
export const ProjectItem: React.FC<{ career: CareerState; project: Project; showRewards?: boolean }> = ({ career, project: p, showRewards }) => (
  <li className="flex gap-3">
    <DoneMark done={p.state === 'done'} />
    <div className="flex-1 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{projectTitle(p)}</span>
        <span className="text-meta text-mid">{projectStatus(career, p)}</span>
      </div>
      <div className="my-1.5">
        <ProgressLine pct={projectPct(career, p)} done={p.state === 'done'} label={projectStatus(career, p)} />
      </div>
      <p className="text-meta text-mid">
        <b>Two-season aim, to the end of {projectLastYear(p)}.</b> {projectNote(career, p)}
        {showRewards && p.state === 'open' && ` ${projectRule(p)} Worth ${projectRewardText(p)}.`}
      </p>
    </div>
  </li>
);

/** One of the aims to choose between when signing. */
export const ProjectChoice: React.FC<{ project: Project; onPick: () => void }> = ({ project: p, onPick }) => (
  <button type="button" onClick={onPick} className="w-full rounded-lg px-4 py-3 text-left border-2 bg-card border-rule/50 hover:border-maillot cursor-pointer transition-colors">
    <span className="block font-display text-lead font-bold text-hi">{projectTitle(p)}</span>
    <span className="block text-meta text-mid">{projectDetail(p)}</span>
  </button>
);

/** What every aim of this team is worth. */
export const ProjectWorth: React.FC<{ project: Project }> = ({ project }) => (
  <p className="text-meta text-mid">
    Each is worth {projectRewardText(project)}, {PROJECT_TRUST} trust and a better fee if you sign again. Missing it costs nothing.
  </p>
);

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
  const project = seasonProject(career);
  const racesLeft = career.seasonCompleted ? 0 : careerCalendar(career).length - career.calendarIndex;
  return (
    <ul className="space-y-4">
      {project && <ProjectItem career={career} project={project} showRewards={showRewards} />}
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
                {met && !isGoalSecure(g, career) && !career.seasonCompleted ? 'On track. Hold it to the end of the season.' : isGoalOutOfReach(g, career, racesLeft) ? 'Out of reach this season.' : g.description}
                {showRewards && ` Worth ${goalRewardText(g)}.`}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
