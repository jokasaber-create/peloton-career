import React, { useEffect, useMemo, useState } from 'react';
import { CareerState, CoachObjective, RaceResultEntry, RaceResultRecord, RaceStory, RiderCalibration, StageDefinition } from '../types/game';
import { ABILITY_META, EQUIPMENT_CATALOG } from '../data/equipmentAndSkills';
import { FORGIVEN_PLACE, getNextTierProgress, objectiveReward, rankTourGc } from '../engine/career';
import { ACHIEVEMENTS, PERSONAL_BEST_META } from '../engine/palmares';
import { adviseFtpAdjustment } from '../engine/ftpAdvisor';
import { buildRaceStory, buildRideReport, RideMark } from '../engine/raceStory';
import { RANKS } from '../engine/standing';
import { partPrice } from '../engine/teamPerks';
import { canRaiseSkill } from '../engine/upgrades';
import { getActivity, RecordedActivity } from '../storage/activityStorage';
import { formatGap, formatOrdinal, formatTierTeam, formatTime, wholeGapSec } from '../utils/format';
import { getChallenge } from '../engine/challenges';
import { LEGACY_GOALS, legacyRewardText } from '../engine/legacy';
import { earnings } from '../engine/rewardLines';
import { RewardScene } from './RewardScene';
import { CrewReport } from './CrewPanel';
import { GoalList } from './GoalList';
import { ActivitySyncBar } from './ActivitySyncBar';
import { RideTelemetryPanel } from './RideTelemetryPanel';
import { AFTER_RIDE_GUARD_MS, BikeButtonHint } from './bikeButtons';
import { cx, DoneMark, formatEuro, Page, Panel, TitleCard, useEnterKey } from './ui';

type DebriefTab = 'story' | 'power' | 'results';

const DEBRIEF_TABS: ReadonlyArray<{ id: DebriefTab; label: string }> = [
  { id: 'story', label: 'Story & Goals' },
  { id: 'power', label: 'Power & Telemetry' },
  { id: 'results', label: 'Results' },
];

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
  /** Straight to the next start, without a day of training. Missing once the season is over. */
  onSkipToBriefing?: () => void;
  onOpenGarage: () => void;
  onOpenSkills?: () => void;
  onOpenStrava: () => void;
  onApplyCalibration?: (cal: RiderCalibration) => void;
  isExhibition?: boolean;
}

const JERSEY: Record<NonNullable<RaceResultRecord['jerseyEarned']>, { text: string; color: string }> = {
  yellow: { text: 'You wear the yellow jersey', color: '#ffd21a' },
  green: { text: 'You wear the green jersey', color: '#3fae63' },
  polka: { text: 'You wear the polka-dot jersey', color: '#d94545' },
};

const LEADER_CLOTH = '#6d28d9';

const MARK_CLS: Record<RideMark, string> = {
  Strong: 'bg-good text-print',
  Fair: 'bg-raised',
  Costly: 'bg-warn text-print',
};

const earnedRow = ([name, value]: readonly [string, string]) => (
  <React.Fragment key={name + value}>
    <dt className="text-mid">{name}</dt>
    <dd className="font-semibold text-right tabular-nums">{value}</dd>
  </React.Fragment>
);

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** The two of them side by side after the race they had marked. */
const DuelCard: React.FC<{ career: CareerState; results: RaceResultEntry[]; rivalId: string; duel: NonNullable<RaceResultRecord['duel']> }> = ({ career, results, rivalId, duel }) => {
  const you = results.find((r) => r.isPlayer);
  const him = results.find((r) => r.riderId === rivalId);
  if (!you || !him) return null;
  const gap = Math.abs(you.timeSec - him.timeSec);
  const sides = [
    { r: you, name: 'You', isWinner: duel.isWon },
    { r: him, name: him.name, isWinner: !duel.isWon },
  ];
  return (
    <section aria-label="The duel" className="panel !py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-head font-extrabold">{duel.isWon ? 'You won the duel' : `${him.name} won the duel`}</h2>
        <p className="text-mid">
          {gap < 1 ? 'Less than a second between you' : `${Math.round(gap)} s between you`}
          {career.rival?.riderId === rivalId && `, and ${career.rival.wins}–${career.rival.losses} in all`}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {sides.map(({ r, name, isWinner }) => (
          <div key={r.riderId} className={cx('rounded-lg px-4 py-3 min-w-0', isWinner ? 'bg-maillot text-print' : 'bg-well border border-rule/50')}>
            <div className="font-semibold leading-tight">{name}</div>
            <div className="font-display text-hero font-extrabold leading-none mt-1">{formatOrdinal(r.position)}</div>
            <div className="mt-1 text-meta tabular-nums">{formatTime(r.timeSec)}, {r.teamCode}</div>
          </div>
        ))}
      </div>
      {duel.isWon && <p className="mt-3 text-good font-semibold">{duel.rep} reputation, {duel.sp} skill points</p>}
    </section>
  );
};

export const PostRaceView: React.FC<PostRaceViewProps> = ({ stage, career, results, objectives, record, ride, activityId = null, nextLabel, onNext, onSkipToBriefing, onOpenGarage, onOpenSkills, onOpenStrava, onApplyCalibration, isExhibition = false }) => {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const story = useMemo(() => buildRaceStory(stage, results, record, career.calibration, ride), [stage, results, record, career.calibration, ride]);

  const report = useMemo(() => buildRideReport(stage, player.position, career.calibration.power6s, ride), [stage, player.position, career.calibration.power6s, ride]);

  const [showsRewards, setShowsRewards] = useState(!isExhibition);
  const [tab, setTab] = useState<DebriefTab>('story');
  useEnterKey(showsRewards ? null : onNext, AFTER_RIDE_GUARD_MS);
  const [activity, setActivity] = useState<RecordedActivity | null>(null);
  const [appliedPr, setAppliedPr] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!activityId) {
      setActivity(null);
      return;
    }
    getActivity(activityId).then((rec) => {
      if (alive) setActivity(rec);
    });
    return () => {
      alive = false;
    };
  }, [activityId]);

  const ftpAdvice = useMemo(
    () =>
      adviseFtpAdjustment({
        career,
        stage,
        record,
        ride,
        isBle: activity?.source === 'ble',
        isExhibition,
      }),
    [career, stage, record, ride, activity?.source, isExhibition]
  );

  // Whole-second times and gaps that add up in the table
  const gapTo = (r: RaceResultEntry) => (r === results[0] ? '' : formatGap(wholeGapSec(r.timeSec, results[0].timeSec)));

  const gc = career.miniTour?.stageIds.includes(stage.id) ? rankTourGc(career.miniTour) : [];
  const gcRows = gc.map((s, idx) => ({ s, idx })).filter(({ s, idx }) => idx < 8 || s.isPlayer);
  const unlocked = ACHIEVEMENTS.filter((a) => record.newAchievements?.includes(a.id) && !(a.id === 'leader' && record.promotedToLeader));
  const bests = record.newBests ?? [];
  const steps = record.challengeSteps ?? [];
  const legacy = LEGACY_GOALS.filter((g) => record.newLegacy?.includes(g.id));
  // The same lines as in the reward scene, so both pages show the same totals
  const earned = earnings(career, objectives, record).reduce((s, l) => ({ cash: s.cash + l.cash, sp: s.sp + l.sp, rep: s.rep + l.rep }), { cash: 0, sp: 0, rep: 0 });
  const meeting = record.rivalMeeting;
  const { nextTier, nextReq } = getNextTierProgress(career);
  const openedTier = nextTier && career.reputation >= nextReq && career.reputation - record.earnedRep < nextReq ? nextTier : null;
  const extraGoal = record.promotedToLeader ? career.seasonGoals.find((g) => g.isExtra) : undefined;
  const turn = record.turningPoint;
  const turnGains = turn
    ? [turn.cash > 0 && formatEuro(turn.cash), turn.sp > 0 && `${turn.sp} skill points`, turn.rep > 0 && `${turn.rep} reputation`, turn.trust > 0 && `${turn.trust} trust`].filter((g): g is string => Boolean(g))
    : [];
  const isLeader = record.seasonLead === 'taken' || record.seasonLead === 'kept';
  const highlights = !isExhibition && (Boolean(openedTier) || Boolean(record.newRank) || legacy.length > 0 || Boolean(record.previousBest) || Boolean(record.defence) || bests.length > 0 || unlocked.length > 0 || Boolean(record.promotedToLeader) || Boolean(record.leaderOffered) || Boolean(record.jerseyEarned) || isLeader);

  const facts: [string, string][] = [
    ['Time', formatTime(player.timeSec)],
    ['Average power', `${player.avgWatts} W`],
    ['Per kilo', `${(player.avgWatts / Math.max(1, career.calibration.weightKg)).toFixed(2)} W/kg`],
    ['Highest power', `${record.maxWatts} W`],
    ...(record.avgSpeedKmh !== undefined ? ([['Average speed', `${record.avgSpeedKmh.toFixed(1)} km/h`]] as [string, string][]) : []),
    ...(!activityId && record.workKj !== undefined ? ([['Work', `${record.workKj} kJ`]] as [string, string][]) : []),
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
      />
    );
  }

  const canRaiseAnySkill = ABILITY_META.some((a) => canRaiseSkill(career, a.key));
  const hasAffordablePart = EQUIPMENT_CATALOG.some((item) => !career.ownedEquipment.includes(item.id) && career.cash >= partPrice(career, item));
  const showUpgradeStep = !isExhibition && !career.seasonCompleted && (canRaiseAnySkill || record.earnedSp > 0 || hasAffordablePart);
  const goUpgrades = () => {
    if ((canRaiseAnySkill || record.earnedSp > 0) && onOpenSkills) onOpenSkills();
    else onOpenGarage();
  };

  return (
    <Page>
      <BikeButtonHint front="goes on" />
      <section className="paper on-paper px-6 sm:px-9 py-6 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-x-10 gap-y-5 items-end">
        <div>
          <p className="font-semibold text-print-mid">{stage.name}</p>
          <h1 className="font-display text-[clamp(3.25rem,7vw,5.75rem)] leading-[0.92] font-extrabold mt-1">{story.headline}</h1>
          <p className="text-lead mt-2.5 max-w-[60ch]">{story.summary}</p>
        </div>
        <div className="space-y-2.5">
          {showUpgradeStep ? (
            <>
              <button type="button" onClick={goUpgrades} className="btn btn-primary w-full !min-h-16 border-2 border-print flex-col !gap-0.5 py-2">
                <span>Next: Upgrades &amp; Skills</span>
                <span className="font-mono text-[13.5px] font-semibold opacity-85">
                  {career.skillPoints} skill points · {formatEuro(career.cash)}
                </span>
              </button>
              <button type="button" onClick={onNext} className="btn btn-on-paper btn-md w-full">
                {nextLabel}
              </button>
            </>
          ) : (
            <button type="button" onClick={onNext} className="btn btn-primary w-full !min-h-16 border-2 border-print">
              {nextLabel}
            </button>
          )}
          {onSkipToBriefing && (
            <button type="button" onClick={onSkipToBriefing} className="btn btn-on-paper btn-sm w-full border-print/45">
              Skip to the next briefing
            </button>
          )}
        </div>
      </section>

      {ftpAdvice && onApplyCalibration && (
        <div
          className={cx(
            'rounded-xl border-2 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3',
            ftpAdvice.direction === 'up'
              ? 'border-good/65 bg-good/10'
              : 'border-warn/65 bg-warn/10'
          )}
        >
          <div className="text-meta">
            <div className={cx('font-semibold', ftpAdvice.direction === 'up' ? 'text-good' : 'text-warn')}>
              {appliedPr ? `FTP updated to ${ftpAdvice.suggestedFtp} W` : ftpAdvice.headline}
            </div>
            <p className="text-mid tabular-nums">{ftpAdvice.reason}</p>
          </div>
          <button
            type="button"
            disabled={appliedPr}
            onClick={() => {
              onApplyCalibration(ftpAdvice.calibration);
              setAppliedPr(true);
            }}
            className="btn btn-primary btn-sm px-5 text-lead disabled:opacity-60"
          >
            {appliedPr ? 'Applied' : ftpAdvice.ctaLabel}
          </button>
        </div>
      )}

      {record.duel && meeting && <DuelCard career={career} results={results} rivalId={meeting.riderId} duel={record.duel} />}

      {record.turningPoint && (
        <section aria-label="The turning point" className={cx('rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4', record.turningPoint.done ? 'border-l-good' : 'border-l-warn')}>
          <p className="text-meta text-mid font-semibold">{record.turningPoint.title}: {record.turningPoint.choice}</p>
          <p className="font-display text-title font-bold">{record.turningPoint.text}</p>
          {turnGains.length > 0 && <p className="text-good font-semibold">{turnGains.join(', ')}</p>}
        </section>
      )}

      {record.project && (
        <section aria-label="The two-season aim" className={cx('rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4', record.project.isDone ? 'border-l-good' : 'border-l-maillot')}>
          <p className="text-meta text-mid font-semibold">Two-season aim: {record.project.title}</p>
          <p className="font-display text-title font-bold">{record.project.isDone ? 'Reached' : 'It counts'}</p>
          <p className="text-mid">{record.project.text}</p>
          {record.project.isDone && <p className="text-good font-semibold">{formatEuro(record.project.cash)}, {record.project.sp} skill points, {record.project.rep} reputation</p>}
        </section>
      )}

      {highlights && (
        <section aria-label="Highlights" className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
          {record.jerseyEarned && (
            <div className="rounded-xl px-5 py-4 text-print shadow-md" style={{ backgroundColor: JERSEY[record.jerseyEarned].color }}>
              <div className="font-display text-title font-bold">{JERSEY[record.jerseyEarned].text}</div>
              <div className="font-medium opacity-85">Tour de France</div>
            </div>
          )}
          {isLeader && (
            <div className="rounded-xl px-5 py-4 text-white shadow-md" style={{ backgroundColor: LEADER_CLOTH }}>
              <div className="font-display text-title font-bold">{career.seasonCompleted ? 'You won the season' : 'You lead the season'}</div>
              <div className="opacity-90">{career.seasonCompleted ? 'Gold cuffs from now on.' : 'You wear the leader’s jersey in your next race.'}</div>
            </div>
          )}
          {record.promotedToLeader && (
            <div className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-good text-hi">
              <div className="font-display text-title font-bold text-good">You are now protected leader</div>
              <div className="text-mid">
                Teammates ride for you, and your race fee is 15% higher.
                {extraGoal && ` New goal: ${extraGoal.title.toLowerCase()}.`}
              </div>
            </div>
          )}
          {record.leaderOffered && (
            <div className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-maillot text-hi">
              <div className="font-display text-title font-bold text-maillot">The team wants you as leader</div>
              <div className="text-mid">Answer on the next page. You can also keep the job you signed for.</div>
            </div>
          )}
          {openedTier && (
            <div className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-good text-hi">
              <div className="font-display text-title font-bold text-good">{formatTierTeam(openedTier)} contracts are open</div>
              <div className="text-mid">Your reputation is high enough to sign one next season.</div>
            </div>
          )}
          {record.newRank && (
            <TitleCard title={`The bunch sees you as ${RANKS[record.newRank - 1].as} now`} text={RANKS[record.newRank - 1].gives} />
          )}
          {legacy.map((g) => (
            <TitleCard key={g.id} title={`Legacy goal reached: ${g.title}`} text={`They call you ${g.name} now. You got ${legacyRewardText(g)}.`} />
          ))}
          {record.defence && (
            <TitleCard title={record.defence === 'tour' ? 'You defended your Tour title' : 'Title defended'} text={`You keep number 1 in ${record.defence === 'tour' ? 'the Tour de France' : stage.name}.`} />
          )}
          {record.previousBest && (
            <div className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-good text-hi">
              <div className="font-display text-title font-bold text-good">Your best result in this race</div>
              <div className="text-mid">Before: {formatOrdinal(record.previousBest)}.</div>
            </div>
          )}
          {bests.map((b) => (
            <div key={b.key} className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-maillot text-hi">
              <div className="font-display text-title font-bold text-maillot">Personal best: {b.value} W</div>
              <div className="text-mid">
                {PERSONAL_BEST_META.find((m) => m.key === b.key)!.label}. Before: {b.previous} W.
              </div>
            </div>
          ))}
          {unlocked.map((a) => (
            <div key={a.id} className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-good text-hi">
              <div className="font-display text-title font-bold">{a.title}</div>
              <div className="text-mid">Milestone. {a.description}</div>
            </div>
          ))}
        </section>
      )}

      {/* 3 Debrief Tabs */}
      <div role="tablist" aria-label="Post-race debrief sections" className="grid grid-cols-3 gap-1 rounded-xl bg-well border border-rule/50 p-1 max-w-2xl">
        {DEBRIEF_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'min-h-11 px-3 rounded-lg font-semibold text-meta cursor-pointer transition-colors',
              tab === t.id ? 'bg-hi text-print shadow-sm' : 'text-mid hover:text-hi'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'story' && (
        <div className="space-y-5" role="tabpanel">
          {report && (report.rows.length > 0 || report.moments.length > 0) && (
            <Panel title="How you rode">
              <div className={cx('grid grid-cols-1 gap-x-10 gap-y-5', report.rows.length > 0 && report.moments.length > 0 && 'lg:grid-cols-[3fr_2fr]')}>
                {report.rows.length > 0 && (
                  <ul className="space-y-3">
                    {report.rows.map((r) => (
                      <li key={r.title} className="grid grid-cols-[5rem_1fr] gap-x-4 items-start">
                        <span className={cx('rounded-sm px-2 py-0.5 text-center text-meta font-bold', MARK_CLS[r.mark])}>{r.mark}</span>
                        <p>
                          <span className="font-display text-lead font-bold mr-2">{r.title}</span>
                          <span className="text-mid">{r.text}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {report.moments.length > 0 && (
                  <ol className="space-y-1.5">
                    {report.moments.map((m, i) => (
                      <li key={i} className="grid grid-cols-[5rem_1fr] gap-x-4">
                        <span className="font-semibold tabular-nums">{m.at}</span>
                        <span className="text-mid">{m.text}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </Panel>
          )}

          <CrewReport record={record} />

          <div className={cx('grid grid-cols-1 gap-5 items-start', !isExhibition && 'md:grid-cols-2 xl:grid-cols-3')}>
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

            {!isExhibition && (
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
                            : `Missed. It was worth ${formatEuro(objectiveReward(o).cash)}.${o.kind === 'primary' && record.position <= FORGIVEN_PLACE ? ' Your place made up for it, so you lose no trust.' : ''}`}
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
                        ['Money', formatEuro(earned.cash)],
                        ['Skill points', signed(earned.sp)],
                        ['Reputation', signed(earned.rep)],
                        ['Season points', signed(record.seasonPointsEarned ?? 0)],
                        ['Manager’s trust', `${signed(record.trustDelta ?? 0)}, now ${career.managerTrust}`],
                        ['Form', `${signed(record.fitnessDelta ?? 0)}, now ${Math.round(career.fitness)}`],
                      ] as const
                    ).map(earnedRow)}
                  </dl>
                  {(record.duel?.isWon || record.project?.isDone || turnGains.length > 0 || steps.length > 0 || legacy.length > 0) && (
                    <>
                      <h4 className="font-semibold mt-4 mb-1">Part of that came from</h4>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        {[
                        ...(record.duel?.isWon ? [['Duel won', `${record.duel.rep} reputation, ${record.duel.sp} skill points`] as const] : []),
                        ...(turnGains.length > 0 ? [['The turning point', turnGains.join(', ')] as const] : []),
                        ...(record.project?.isDone ? [['Two-season aim', `${formatEuro(record.project.cash)}, ${record.project.sp} skill points, ${record.project.rep} reputation`] as const] : []),
                        ...(steps.length > 0 ? [[steps.length === 1 ? 'Challenge level reached' : 'Challenge levels reached', steps.map((s) => getChallenge(s.id).title).join(', ')] as const] : []),
                        ...legacy.map((g) => ['Legacy goal reached', `${g.title}, ${legacyRewardText(g)}`] as const),
                        ].map(earnedRow)}
                      </dl>
                    </>
                  )}
                </div>
              </Panel>
            )}

            {!isExhibition && (
              <Panel title="Your season goals" className="md:col-span-2 xl:col-span-1">
                {career.seasonGoals.length > 0 || career.project ? (
                  <GoalList career={career} eventId={stage.id} />
                ) : (
                  <p className="text-mid">No goals were set for this season.</p>
                )}
              </Panel>
            )}
          </div>
        </div>
      )}

      {tab === 'power' && (
        <div role="tabpanel">
          <Panel title="Your ride">
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-x-6 gap-y-3">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-meta text-mid">{k}</dt>
                  <dd className="font-display text-title font-bold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <RideTelemetryPanel activityId={activityId} ftp={career.calibration.ftp} hidesWork />
            <ActivitySyncBar activityId={activityId} onOpenStrava={onOpenStrava} />
          </Panel>
        </div>
      )}

      {tab === 'results' && (
        <div role="tabpanel" className={cx('grid grid-cols-1 gap-5 items-start', !isExhibition && gcRows.length > 0 && 'lg:grid-cols-2')}>
          {!isExhibition && gcRows.length > 0 && (
            <Panel title="Overall standings" aside="Total time so far. A group gets one time, and the first three on a road stage gain 10, 6 and 4 s">
              <table className="w-full">
                <tbody>
                  {gcRows.map(({ s, idx }) => (
                    <tr key={s.riderId} className={s.isPlayer ? 'bg-maillot text-print font-semibold' : 'border-b border-raised'}>
                      <td className="py-1.5 px-2 w-10 font-display text-lead font-bold">{idx + 1}</td>
                      <td className="py-1.5 px-2">{s.name}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {idx === 0 ? formatTime(s.gcTimeSec) : formatGap(Math.round(s.gcTimeSec) - Math.round(gc[0].gcTimeSec))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
          <Panel title="Full result" aside={`${results.length} riders. S.T. means same time.`}>
            <div className="max-h-[34rem] overflow-y-auto" tabIndex={0} role="region" aria-label="Stage classification">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-panel text-meta text-mid">
                  <tr>
                    <th className="py-2 px-2 font-semibold w-12">Pos.</th>
                    <th className="py-2 px-2 font-semibold">Rider</th>
                    <th className="max-sm:hidden py-2 px-2 font-semibold">Team</th>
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
                      <td className="max-sm:hidden py-1.5 px-2">{r.teamCode}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{formatTime(r.timeSec)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{gapTo(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </Page>
  );
};
