import React, { useMemo, useState } from 'react';
import { CareerState, CoachObjective, RaceResultEntry, RaceResultRecord, RaceStory, StageDefinition } from '../types/game';
import { getNextTierProgress, objectiveReward, rankTourGc } from '../engine/career';
import { ACHIEVEMENTS, PERSONAL_BEST_META } from '../engine/palmares';
import { buildRaceStory } from '../engine/raceStory';
import { formatGap, formatOrdinal, formatTierTeam, formatTime, wholeGapSec } from '../utils/format';
import { getChallenge } from '../engine/challenges';
import { RewardScene } from './RewardScene';
import { GoalList } from './GoalList';
import { ActivitySyncBar } from './ActivitySyncBar';
import { cx, DoneMark, formatEuro, Page, Panel } from './ui';

interface PostRaceViewProps {
  stage: StageDefinition;
  career: CareerState;
  results: RaceResultEntry[];
  objectives: CoachObjective[];
  record: RaceResultRecord;
  /** What was logged during the ride; missing for results without a live race. */
  ride?: RaceStory;
  activityId?: string | null;
  nextLabel: string;
  onNext: () => void;
  onOpenGarage: () => void;
  onOpenStrava: () => void;
}

const JERSEY: Record<NonNullable<RaceResultRecord['jerseyEarned']>, { text: string; color: string }> = {
  yellow: { text: 'You wear the yellow jersey', color: '#ffd21a' },
  green: { text: 'You wear the green jersey', color: '#3fae63' },
  polka: { text: 'You wear the polka-dot jersey', color: '#d94545' },
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export const PostRaceView: React.FC<PostRaceViewProps> = ({ stage, career, results, objectives, record, ride, activityId = null, nextLabel, onNext, onOpenGarage, onOpenStrava }) => {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const story = useMemo(() => buildRaceStory(stage, results, record, career.calibration, ride), [stage, results, record, career.calibration, ride]);

  const [showsRewards, setShowsRewards] = useState(true);

  // Whole-second times and gaps that add up in the table
  const gapTo = (r: RaceResultEntry) => (r === results[0] ? '' : formatGap(wholeGapSec(r.timeSec, results[0].timeSec)));

  const gc = career.miniTour?.stageIds.includes(stage.id) ? rankTourGc(career.miniTour) : [];
  const gcRows = gc.map((s, idx) => ({ s, idx })).filter(({ s, idx }) => idx < 8 || s.isPlayer);
  const unlocked = ACHIEVEMENTS.filter((a) => record.newAchievements?.includes(a.id) && !(a.id === 'leader' && record.promotedToLeader));
  const bests = record.newBests ?? [];
  const steps = record.challengeSteps ?? [];
  const meeting = record.rivalMeeting;
  const { nextTier, nextReq } = getNextTierProgress(career);
  const openedTier = nextTier && career.reputation >= nextReq && career.reputation - record.earnedRep < nextReq ? nextTier : null;
  const extraGoal = record.promotedToLeader ? career.seasonGoals.find((g) => g.isExtra) : undefined;
  const highlights = Boolean(openedTier) || bests.length > 0 || unlocked.length > 0 || Boolean(record.promotedToLeader) || Boolean(record.leaderOffered) || Boolean(record.jerseyEarned);

  const facts: [string, string][] = [
    ['Time', formatTime(player.timeSec)],
    ['Average power', `${player.avgWatts} W`],
    ['Per kilo', `${(player.avgWatts / Math.max(1, career.calibration.weightKg)).toFixed(2)} W/kg`],
    ['Highest power', `${record.maxWatts} W`],
    ...(record.avgSpeedKmh !== undefined ? ([['Average speed', `${record.avgSpeedKmh.toFixed(1)} km/h`]] as [string, string][]) : []),
    ...(record.workKj !== undefined ? ([['Work', `${record.workKj} kJ`]] as [string, string][]) : []),
    ...(record.avgDraftPct !== undefined && stage.format !== 'tt' ? ([['Shelter from others', `${record.avgDraftPct}%`]] as [string, string][]) : []),
  ];

  if (showsRewards) {
    return (
      <RewardScene
        stage={stage}
        career={career}
        objectives={objectives}
        record={record}
        summary={story.summary}
        onReport={() => {
          setShowsRewards(false);
          window.scrollTo(0, 0);
        }}
        onUpgrade={onOpenGarage}
      />
    );
  }

  return (
    <Page>
      <section className="paper on-paper px-6 sm:px-9 py-7 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-x-10 gap-y-6 items-end">
        <div>
          <p className="font-semibold text-print-mid">{stage.name}</p>
          <h1 className="font-display text-[clamp(3.5rem,8vw,6.5rem)] leading-[0.92] font-extrabold mt-1">{story.headline}</h1>
          <p className="text-lead mt-3 max-w-[60ch]">{story.summary}</p>
        </div>
        <button type="button" onClick={onNext} className="btn btn-primary w-full !min-h-18 border-2 border-print">
          {nextLabel}
        </button>
      </section>

      {highlights && (
        <section aria-label="Highlights" className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
          {record.jerseyEarned && (
            <div className="rounded-md px-5 py-4 text-print" style={{ backgroundColor: JERSEY[record.jerseyEarned].color }}>
              <div className="font-display text-title font-bold">{JERSEY[record.jerseyEarned].text}</div>
              <div>Tour de France</div>
            </div>
          )}
          {record.promotedToLeader && (
            <div className="rounded-md px-5 py-4 bg-good text-print">
              <div className="font-display text-title font-bold">You are now protected leader</div>
              <div>
                Teammates ride for you, and your race fee is 15% higher.
                {extraGoal && ` New goal: ${extraGoal.title.toLowerCase()}.`}
              </div>
            </div>
          )}
          {record.leaderOffered && (
            <div className="rounded-md px-5 py-4 bg-good text-print">
              <div className="font-display text-title font-bold">The team wants you as leader</div>
              <div>Answer on the next page. You can also keep the job you signed for.</div>
            </div>
          )}
          {openedTier && (
            <div className="rounded-md px-5 py-4 bg-good text-print">
              <div className="font-display text-title font-bold">{formatTierTeam(openedTier)} contracts are open</div>
              <div>Your reputation is high enough to sign one next season.</div>
            </div>
          )}
          {bests.map((b) => (
            <div key={b.key} className="rounded-md px-5 py-4 bg-good text-print">
              <div className="font-display text-title font-bold">Personal best: {b.value} W</div>
              <div>
                {PERSONAL_BEST_META.find((m) => m.key === b.key)!.label}. Before: {b.previous} W.
              </div>
            </div>
          ))}
          {unlocked.map((a) => (
            <div key={a.id} className="rounded-md px-5 py-4 border-2 border-good">
              <div className="font-display text-title font-bold">{a.title}</div>
              <div className="text-mid">Milestone. {a.description}</div>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        <Panel title="What decided it">
          <ul className="space-y-4">
            {story.points.map((p) => (
              <li key={p.title}>
                <div className="font-display text-lead font-bold">{p.title}</div>
                <p className="text-mid">{p.text}</p>
              </li>
            ))}
            {meeting && (
              <li>
                <div className="font-display text-lead font-bold">
                  {meeting.playerPosition < meeting.rivalPosition ? `You beat ${meeting.name}` : `${meeting.name} finished ahead of you`}
                </div>
                <p className="text-mid">
                  Your rival was {formatOrdinal(meeting.rivalPosition)}.
                  {career.rival && ` It is ${career.rival.wins}–${career.rival.losses} between you.`}
                </p>
              </li>
            )}
          </ul>
        </Panel>

        <Panel title="The coach’s objectives">
          <ul className="space-y-4">
            {objectives.map((o) => (
              <li key={o.id} className="flex gap-3">
                <DoneMark done={o.completed} />
                <div>
                  <div className="font-semibold">{o.title}</div>
                  <p className="text-meta text-mid">
                    {o.completed
                      ? `Done. ${formatEuro(objectiveReward(o).cash)}, ${objectiveReward(o).sp} skill points, ${objectiveReward(o).rep} reputation`
                      : `Missed. It was worth ${formatEuro(objectiveReward(o).cash)}.`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5 pt-4 border-t-2 border-raised">
            <h3 className="font-display text-lead font-bold mb-2">What you earned</h3>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
              {(
                [
                  ['Prize money and race fee', formatEuro(record.earnedCash)],
                  ['Skill points', signed(record.earnedSp)],
                  ...(steps.length > 0 ? [[steps.length === 1 ? 'Challenge level reached' : 'Challenge levels reached', steps.map((s) => getChallenge(s.id).title).join(', ')] as const] : []),
                  ['Reputation', signed(record.earnedRep)],
                  ['Season points', signed(record.seasonPointsEarned ?? 0)],
                  ['Manager’s trust', `${signed(record.trustDelta ?? 0)}, now ${career.managerTrust}`],
                  ['Freshness', `${signed(record.freshnessDelta ?? 0)}, now ${Math.round(career.freshness)}`],
                  ['Fitness', `${signed(record.fitnessDelta ?? 0)}, now ${Math.round(career.fitness)}`],
                ] as const
              ).map(([k, v]) => (
                <React.Fragment key={k}>
                  <dt className="text-mid">{k}</dt>
                  <dd className="font-semibold text-right">{v}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        </Panel>

        <Panel title="Your season goals" className="md:col-span-2 xl:col-span-1">
          {career.seasonGoals.length > 0 ? (
            <GoalList career={career} eventId={stage.id} />
          ) : (
            <p className="text-mid">No goals were set for this season.</p>
          )}
        </Panel>
      </div>

      <Panel title="Your ride">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-x-6 gap-y-3">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-meta text-mid">{k}</dt>
              <dd className="font-display text-title font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <ActivitySyncBar activityId={activityId} onOpenStrava={onOpenStrava} />
      </Panel>

      <div className={cx('grid grid-cols-1 gap-5 items-start', gcRows.length > 0 && 'lg:grid-cols-2')}>
        {gcRows.length > 0 && (
          <Panel title="Overall standings" aside="Total time over the stages so far">
            <table className="w-full">
              <tbody>
                {gcRows.map(({ s, idx }) => (
                  <tr key={s.riderId} className={s.isPlayer ? 'bg-maillot text-print font-semibold' : 'border-b border-raised'}>
                    <td className="py-1.5 px-2 w-10 font-display text-lead font-bold">{idx + 1}</td>
                    <td className="py-1.5 px-2">{s.name}</td>
                    <td className="py-1.5 px-2 text-right">
                      {idx === 0 ? formatTime(s.gcTimeSec) : formatGap(Math.round(s.gcTimeSec) - Math.round(gc[0].gcTimeSec))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
        <Panel title="Stage classification" aside={`${results.length} riders. S.T. means same time.`}>
          <div className="max-h-[34rem] overflow-y-auto" tabIndex={0} role="region" aria-label="Stage classification">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-panel text-meta text-mid">
                <tr>
                  <th className="py-2 px-2 font-semibold w-12">Pos.</th>
                  <th className="py-2 px-2 font-semibold">Rider</th>
                  <th className="py-2 px-2 font-semibold">Team</th>
                  <th className="py-2 px-2 font-semibold text-right">Time</th>
                  <th className="py-2 px-2 font-semibold text-right">Gap</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.riderId} className={cx(r.isPlayer ? 'bg-maillot text-print font-semibold' : 'border-b border-raised')}>
                    <td className="py-1.5 px-2 font-display text-lead font-bold">{r.position}</td>
                    <td className="py-1.5 px-2">
                      {r.name}
                      {r.isTeammate && <span className="text-meta text-mid"> teammate</span>}
                    </td>
                    <td className="py-1.5 px-2">{r.teamCode}</td>
                    <td className="py-1.5 px-2 text-right">{formatTime(r.timeSec)}</td>
                    <td className="py-1.5 px-2 text-right">{gapTo(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </Page>
  );
};
