import React, { useMemo } from 'react';
import { raceLengthText } from '../engine/courseInsight';
import { CareerState, DistanceScale } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { closeSeason, goalReputation } from '../engine/careerDepth';
import { getNextTierProgress, nextSeasonForm } from '../engine/career';
import { canChooseType } from '../engine/riderType';
import { LEGACY_GOALS, legacyRewardText, titleOf } from '../engine/legacy';
import { seasonHeadline, seasonStory } from '../engine/seasonStory';
import { seasonProject } from '../engine/project';
import { rankOf, rankProgress, RANKS } from '../engine/standing';
import { MAX_DEMAND, sortStandings } from '../engine/seasonGoals';
import { formatTierLabel, formatTierTeam } from '../utils/format';
import { goalRewardText, ProjectItem, projectRewardText } from './GoalList';
import { SeasonRoad } from './SeasonRoad';
import { BikeButtonHint } from './bikeButtons';
import { cx, DoneMark, formatEuro, Page, Panel, TeamBadge, TitleCard, useEnterKey } from './ui';

/** Podium steps for the final top three. */
const STEPS = [
  { place: 2, height: 'h-24', order: 'order-1' },
  { place: 1, height: 'h-36', order: 'order-2' },
  { place: 3, height: 'h-16', order: 'order-3' },
];

export const SeasonReviewView: React.FC<{
  career: CareerState;
  onStartNextSeason: () => void;
  onChooseType: () => void;
  onExportSave: () => void;
  onChangeScale?: (scale: DistanceScale) => void;
}> = ({ career, onStartNextSeason, onChooseType, onExportSave, onChangeScale }) => {
  useEnterKey(onStartNextSeason);
  // Closed once ahead of time, to tell what the end of the season itself brings
  const { career: closed, review, legacy, rank: newRank } = useMemo(() => closeSeason(career), [career]);
  const lengths = useMemo(() => ({ short: raceLengthText('short', career), long: raceLengthText('long', career) }), [career]);
  const reached = LEGACY_GOALS.filter((g) => legacy.includes(g.id));
  const { entry } = review;
  const project = seasonProject(closed);
  const standings = sortStandings(career);
  const team = getTeamById(career.teamId);
  const progress = getNextTierProgress({ reputation: entry.reputation, seasonTier: career.seasonTier });
  const rank = rankProgress(entry);
  const outlook = goalReputation({ seasonNumber: career.seasonNumber + 1, seasonHistory: [entry] });

  const headline = seasonHeadline(entry, career.seasonHistory[0]);
  const name = [rankOf(entry)?.name, titleOf(career)].filter(Boolean).join(', ');

  return (
    <Page>
      <BikeButtonHint front="goes to the contracts" />
      <section className="paper on-paper px-6 sm:px-9 pt-7 grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-x-10 gap-y-8">
        <div className="pb-7 flex flex-col">
          <div className="flex items-center gap-3">
            <TeamBadge team={team} />
            <span className="font-semibold text-print-mid">{entry.year}, {formatTierLabel(entry.tier)}</span>
          </div>
          <h1 className="font-display text-[clamp(3rem,6.5vw,5.5rem)] leading-[0.94] font-extrabold mt-3">{headline}</h1>
          <dl className="mt-4 grid grid-cols-3 sm:grid-cols-5 gap-2.5 tabular-nums max-w-xl" aria-label="Season totals">
            {([
              ['Races', entry.races],
              ['Wins', entry.wins],
              ['Podiums', entry.podiums],
              ['Top 10', entry.top10s],
              ['Rep', `+${entry.reputationGained}`],
            ] as const).map(([label, val]) => (
              <div key={label} className="rounded-lg border border-print/20 bg-paper-2/75 px-2.5 py-2">
                <dt className="text-[12.5px] font-semibold uppercase tracking-wide text-print-mid">{label}</dt>
                <dd className="font-display text-title font-extrabold leading-tight text-print">{val}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 max-w-[60ch]">{seasonStory(career, entry).join(' ')}</p>
          {name && <p className="mt-3 font-semibold">{career.riderName}, {name}</p>}
          {entry.rank === 1 && (
            <p className="mt-3 self-start rounded px-3 py-1 font-semibold bg-maillot text-print border-2 border-print">
              {review.promoted ? 'Gold cuffs from now on.' : 'You start next season in the leader’s jersey.'}
            </p>
          )}
          {onChangeScale && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-meta">
              <span className="font-semibold text-print-mid">Next season race length:</span>
              {([
                ['short', `Short (${lengths.short})`],
                ['long', `Long (${lengths.long})`],
              ] as const).map(([id, label]) => {
                const active = career.distanceScale === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeScale(id)}
                    className={cx(
                      'px-3 py-1 rounded border-2 border-print font-semibold cursor-pointer',
                      active ? 'bg-print text-paper' : 'hover:bg-paper-2 text-print'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" className="btn btn-primary btn-hero !px-8 border-2 border-print" onClick={onStartNextSeason}>
              Go to the {entry.year + 1} contract offers
            </button>
            {canChooseType(career) && (
              <button type="button" className="btn btn-on-paper" onClick={onChooseType}>Choose your type</button>
            )}
          </div>
          <p className="text-meta text-print-mid mt-4">
            Your career is stored in this browser only.{' '}
            <button type="button" className="font-semibold text-print underline underline-offset-4 cursor-pointer min-h-8" onClick={onExportSave}>
              Save a copy to a file
            </button>
          </p>
        </div>
        {standings.length >= 3 && (
          <ol className="flex items-end gap-2 tabular-nums" aria-label="Final top three">
            {STEPS.map(({ place, height, order }) => {
              const s = standings[place - 1];
              return (
                <li key={place} className={cx('flex-1 text-center min-w-0', order)}>
                  <div className="font-display text-lead font-bold leading-tight px-1">{s.isPlayer ? 'You' : s.name}</div>
                  <div className="text-print-mid font-mono text-[14px] mb-2">{s.points} points</div>
                  <div className={cx('flex items-start justify-center pt-1 font-display text-head font-extrabold', height, s.isPlayer ? 'bg-maillot' : 'bg-print text-paper')}>
                    {place}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {(reached.length > 0 || newRank) && (
        <section aria-label="Reached this season" className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
          {reached.map((g) => (
            <TitleCard key={g.id} title={`Legacy goal reached: ${g.title}`} text={`They call you ${g.name} now. You get ${legacyRewardText(g)} when you move on.`} />
          ))}
          {newRank && <TitleCard title={`The bunch sees you as ${RANKS[newRank - 1].as} now`} text={RANKS[newRank - 1].gives} />}
        </section>
      )}

      <SeasonRoad career={career} />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        <Panel title="Team goals" aside={entry.goalsTotal > 0 ? `${entry.goalsMet} of ${entry.goalsTotal} met` : undefined}>
          {review.goals.length === 0 ? (
            <p className="text-mid">No goals were set for this season. Next season has them from the start.</p>
          ) : (
            <ul className="space-y-4">
              {review.goals.map(({ goal, met }) => (
                <li key={goal.id} className="flex gap-3">
                  <DoneMark done={met} />
                  <div>
                    <div className="font-semibold">{goal.title}</div>
                    <p className="text-meta text-mid">{met ? goalRewardText(goal) : goal.isExtra ? 'Not met. It was an extra goal.' : 'Not met'}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {project && (
            <ul className="mt-4 pt-4 border-t-2 border-raised"><ProjectItem career={{ ...career, project }} project={project} /></ul>
          )}
          {project?.state === 'done' && career.project?.state === 'open' && <p className="mt-2 font-semibold">{projectRewardText(project)}. Paid when you move on.</p>}
          {review.rewardCash > 0 && (
            <p className="mt-4 pt-4 border-t-2 border-raised">
              Goal bonus: <b>{formatEuro(review.rewardCash)}, {review.rewardSp} skill points, {review.rewardRep} reputation</b>. Paid when you move on.
            </p>
          )}
        </Panel>

        <div className="space-y-5">
        <Panel title="What opens up">
          <div className="font-display text-lead font-bold">
            {review.promoted ? `${formatTierTeam(review.nextTier)} contracts are open` : `Next season you race with ${formatTierTeam(review.nextTier, true)} again`}
          </div>
          <p className="text-mid">
            {review.promoted
              ? review.nextTier === 'worldtour'
                ? 'The biggest races are on the calendar, the Tour de France among them.'
                : 'Faster racing, better pay and stronger opponents.'
              : progress.nextTier
              ? `You need ${Math.max(0, progress.nextReq - entry.reputation)} more reputation for a ${formatTierTeam(progress.nextTier)} contract.`
              : rank
              ? `${rank.next.from - entry.reputation} more reputation makes you ${rank.next.as}. The calendar is new, and so is the winter.`
              : review.nextDemand > career.demandLevel
              ? 'Next year: a new calendar, and a team that expects more.'
              : review.nextDemand === MAX_DEMAND
              ? 'Next year: a new calendar, and a team that still asks for the most.'
              : 'Next year: a new calendar.'}
          </p>
          {outlook.text && <p className="mt-3">{outlook.text.replace('last season', 'this season')}</p>}
          <p className="mt-3 text-mid">
            Everyone starts the season fresh: your form goes from {Math.round(career.fitness)} to {nextSeasonForm(career)}{career.club.houses.length > 0 ? ', your training houses included' : ''}.
          </p>
          {review.trustDelta !== 0 && (
            <p className="mt-3 text-mid">The manager’s trust {review.trustDelta > 0 ? 'goes up' : 'goes down'} by {Math.abs(review.trustDelta)}.</p>
          )}
        </Panel>

        {career.seasonEvent?.seasonNumber === career.seasonNumber && career.seasonEvent.outcome && (
          <Panel title="The turning point">
            <div className="font-display text-lead font-bold">{career.seasonEvent.title}</div>
            <p className="font-semibold">You chose: {career.seasonEvent.label}</p>
            <p className="text-mid">{career.seasonEvent.outcome.text}</p>
          </Panel>
        )}
        </div>

        <Panel title="Final standings" className="md:col-span-2 xl:col-span-1">
          <ol className="tabular-nums">
            {standings.map((s, idx) => ({ s, idx })).filter(({ s, idx }) => idx < 8 || s.isPlayer).map(({ s, idx }) => (
              <li key={s.riderId} className={cx('flex items-baseline gap-3 py-1.5 px-2 -mx-2 rounded', s.isPlayer && 'bg-maillot text-print font-semibold')}>
                <span className="w-7 text-right font-display text-lead font-bold">{idx + 1}</span>
                <span className="flex-1 min-w-0 truncate">{s.name}</span>
                <span className="font-mono">{s.points}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </Page>
  );
};
