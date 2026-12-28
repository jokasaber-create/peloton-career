import React, { useEffect, useState } from 'react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { buildSeasonReview } from '../engine/careerDepth';
import { FREE_RIDE_SEGMENTS } from '../engine/freeRideSegments';
import { ACHIEVEMENTS, PERSONAL_BEST_META } from '../engine/palmares';
import { listActivities, RecordedActivity, subscribeActivities } from '../storage/activityStorage';
import { stravaClient } from '../integrations/strava';
import { formatOrdinal, formatTierLabel, formatTime } from '../utils/format';
import { ActivityList } from './ActivityList';
import { ChallengeDef, challengePay, CHALLENGES, formatChallengeValue, viewChallenge } from '../engine/challenges';
import { isClubOpen } from '../engine/club';
import { titleOf } from '../engine/legacy';
import { rankOf } from '../engine/standing';
import { ClubPanel } from './ClubPanel';
import { LegacyPanel } from './LegacyPanel';
import { StandingPanel } from './StandingPanel';
import { STONE_CAP } from './ChallengeStone';
import { TrophyShelf } from './TrophyShelf';
import { cx, DoneMark, Empty, formatEuro, Page, Panel, ProgressLine, TeamBadge } from './ui';

export type PalmaresTab = 'seasons' | 'legacy' | 'club' | 'challenges' | 'rides';

const PALMARES_TABS: ReadonlyArray<{ id: PalmaresTab; label: string }> = [
  { id: 'seasons', label: 'Seasons & Bests' },
  { id: 'legacy', label: 'Legacy' },
  { id: 'club', label: 'Your Name' },
  { id: 'challenges', label: 'Challenges & Milestones' },
  { id: 'rides', label: 'Recorded Rides' },
];

const rewardText = (def: ChallengeDef, level: number) => {
  const pay = challengePay(def, level);
  return pay.sp > 0 ? `${pay.sp} skill points` : formatEuro(pay.cash);
};

export const PalmaresView: React.FC<{
  career: CareerState;
  tab: PalmaresTab;
  onTab: (tab: PalmaresTab) => void;
  onOpenStrava: () => void;
  onWearTitle: (id: string) => void;
  onClub: (next: CareerState) => void;
}> = ({ career, tab: picked, onTab, onOpenStrava, onWearTitle, onClub }) => {
  const tabs = PALMARES_TABS.filter((t) => t.id !== 'club' || isClubOpen(career));
  const tab = tabs.some((t) => t.id === picked) ? picked : 'seasons';
  const [activities, setActivities] = useState<RecordedActivity[]>([]);
  const [stravaConnected, setStravaConnected] = useState(() => stravaClient.isConnected());
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      listActivities().then((items) => {
        if (alive) setActivities(items);
      });
    };
    load();
    const unsubAct = subscribeActivities(load);
    const unsubStrava = stravaClient.subscribe(() => setStravaConnected(stravaClient.isConnected()));
    return () => {
      alive = false;
      unsubAct();
      unsubStrava();
    };
  }, []);

  const handleUpload = async (activity: RecordedActivity) => {
    setUploadingId(activity.id);
    try {
      await stravaClient.uploadActivity(activity);
    } finally {
      setUploadingId(null);
    }
  };
  const current = buildSeasonReview(career).entry;
  const seasons = [...(career.contract ? [current] : []), ...career.seasonHistory];
  const bests = PERSONAL_BEST_META.filter((m) => career.personalBests[m.key]);
  const earned = ACHIEVEMENTS.filter((a) => career.achievements[a.id]).length;
  const milestones = [...ACHIEVEMENTS].sort((a, b) => Number(Boolean(career.achievements[b.id])) - Number(Boolean(career.achievements[a.id])));
  const levelsDone = Object.values(career.challenges).reduce((s, l) => s + (l ?? 0), 0);
  const { rival } = career;
  const title = [rankOf(career)?.name, titleOf(career)].filter(Boolean).join(', ');
  const races = Object.entries(career.raceRecords).sort(([, a], [, b]) => a.best - b.best || b.starts - a.starts);

  return (
    <Page>
      <section className="paper on-paper px-6 sm:px-9 py-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <div>
          <p className="font-semibold text-print-mid">{career.nationality}, {career.age} years, {career.calibration.weightKg} kg</p>
          <h1 className="font-display text-hero font-extrabold mt-1">{career.riderName}</h1>
          {title && <p className="font-display text-title font-bold">{title}</p>}
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-3 tabular-nums">
          {(
            [
              ['Races', career.totals.races],
              ['Wins', career.wins],
              ['Podiums', career.podiums],
              ['Top 10', career.top10s],
              ['Reputation', career.reputation],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dd className="font-display text-hero font-extrabold">{v}</dd>
              <dt className="text-print-mid">{k}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div role="tablist" aria-label="Palmares sections" className="grid grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none gap-1 rounded-xl bg-well border border-rule/50 p-1 max-w-5xl">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={cx(
              'min-h-11 px-3 rounded-lg font-semibold text-meta cursor-pointer transition-colors',
              tab === t.id ? 'bg-hi text-print shadow-sm' : 'text-mid hover:text-hi'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'seasons' && (
        <div className="space-y-5" role="tabpanel">
          <TrophyShelf career={career} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <Panel title="Season by season">
              {seasons.length === 0 ? (
                <Empty>Your first season appears here when you sign a contract.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-meta text-mid">
                      <tr>
                        <th className="py-2 pr-3 font-semibold">Year</th>
                        <th className="py-2 pr-3 font-semibold">Team</th>
                        <th className="py-2 pr-3 font-semibold text-right">Rank</th>
                        <th className="py-2 pr-3 font-semibold text-right">Wins</th>
                        <th className="py-2 pr-3 font-semibold text-right">Top 10</th>
                        <th className="py-2 font-semibold text-right">Goals</th>
                      </tr>
                    </thead>
                    <tbody>
                      {seasons.map((s) => {
                        const t = getTeamById(s.teamId);
                        return (
                          <tr key={s.seasonNumber} className="border-t border-raised">
                            <td className="py-2.5 pr-3 font-display text-lead font-bold">{s.year}</td>
                            <td className="py-2.5 pr-3">
                              <span className="flex items-center gap-3">
                                <TeamBadge team={t} />
                                <span>
                                  {t.shortName}
                                  <span className="block text-meta text-mid">{formatTierLabel(s.tier)}{s === current && !career.seasonCompleted ? ', under way' : ''}</span>
                                </span>
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right">{s.rank ? formatOrdinal(s.rank) : 'None'}</td>
                            <td className="py-2.5 pr-3 text-right tabular-nums">{s.wins}</td>
                            <td className="py-2.5 pr-3 text-right tabular-nums">{s.top10s}</td>
                            <td className="py-2.5 text-right tabular-nums">{s.goalsTotal > 0 ? `${s.goalsMet} of ${s.goalsTotal}` : 'None set'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel title="Personal bests" aside="From races">
              {bests.length === 0 ? (
                <Empty>Finish a race to set your first marks.</Empty>
              ) : (
                <ul className="divide-y divide-raised -mt-2">
                  {bests.map((m) => {
                    const b = career.personalBests[m.key]!;
                    return (
                      <li key={m.key} className="py-2.5 flex items-center justify-between gap-4">
                        <span>
                          <span className="font-semibold">{m.label}</span>
                          <span className="block text-meta text-mid">{m.note}, {b.label}</span>
                        </span>
                        <span className="font-display text-title font-bold whitespace-nowrap tabular-nums">{b.value} W</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-meta text-mid mt-3 tabular-nums">
                Your profile: FTP {career.calibration.ftp} W ({(career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2)} W/kg · {career.calibration.weightKg} kg).
              </p>
              <div className="mt-4 pt-3.5 border-t border-raised">
                <div className="text-[13.5px] font-bold uppercase tracking-wider text-mid mb-2">
                  Free Ride segment PRs
                </div>
                {(() => {
                  const ridden = FREE_RIDE_SEGMENTS.filter((seg) => typeof career.freeRideSegmentPrs?.[seg.id] === 'number');
                  if (ridden.length === 0) {
                    return <p className="text-meta text-mid">Ride a Free Ride Sprint or KOM to log segment PRs.</p>;
                  }
                  return (
                    <ul className="divide-y divide-raised/70 tabular-nums">
                      {ridden.map((seg) => (
                        <li key={seg.id} className="py-1.5 flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={cx(
                                'shrink-0 px-1.5 py-0.5 rounded text-[11.5px] font-bold uppercase tracking-wider',
                                seg.kind === 'kom' ? 'bg-bad/25 text-bad border border-bad/50' : 'bg-good/20 text-good border border-good/50'
                              )}
                            >
                              {seg.kind === 'kom' ? 'KOM' : 'SPRINT'}
                            </span>
                            <span className="text-[14.5px] font-semibold text-hi truncate">{seg.name}</span>
                          </span>
                          <span className="font-mono text-[14.5px] font-bold text-maillot shrink-0">
                            {career.freeRideSegmentPrs![seg.id].toFixed(1)}s
                          </span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-5 items-start">
            <Panel title="Results" aside={career.history.length > 0 ? `Last ${Math.min(20, career.history.length)}` : undefined}>
              {career.history.length === 0 ? (
                <Empty>No races yet. The first one is waiting on the season page.</Empty>
              ) : (
                <ul className="divide-y divide-raised -mt-2">
                  {career.history.slice(0, 20).map((h) => (
                    <li key={h.id} className="py-2.5 flex items-center gap-4">
                      <span className="w-18 font-display text-title font-bold">{formatOrdinal(h.position)}</span>
                      <span className="flex-1">
                        <span className="font-semibold">{h.stageName}</span>
                        <span className="block text-meta text-mid tabular-nums">
                          {formatTime(h.timeSec)}, {h.avgWatts} W on average{h.seasonNumber ? `, ${2025 + h.seasonNumber}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <div className="space-y-5">
              <Panel title="Your races">
                {races.length === 0 ? (
                  <Empty>Every race you finish is listed here with your best place.</Empty>
                ) : (
                  <ul className="divide-y divide-raised -mt-2">
                    {races.map(([name, r]) => (
                      <li key={name} className="py-2.5 flex items-center justify-between gap-4">
                        <span>
                          <span className="font-semibold">{name}</span>
                          <span className="block text-meta text-mid">{r.starts} {r.starts === 1 ? 'start' : 'starts'}</span>
                        </span>
                        <span className="font-display text-title font-bold">{formatOrdinal(r.best)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Rival">
                {rival ? (
                  <div className="flex items-center gap-4">
                    <TeamBadge team={getTeamById(rival.teamId)} large />
                    <div>
                      <div className="font-display text-title font-bold">{rival.name}</div>
                      <p className="text-mid">
                        {rival.wins} to you, {rival.losses} to them since {2025 + rival.sinceSeason}.
                      </p>
                    </div>
                  </div>
                ) : (
                  <Empty>After two races in a season, the rider closest to you on points becomes your rival.</Empty>
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}

      {tab === 'legacy' && (
        <div role="tabpanel" className="space-y-5">
          <StandingPanel career={career} />
          <LegacyPanel career={career} onWearTitle={onWearTitle} />
        </div>
      )}

      {tab === 'club' && (
        <div role="tabpanel">
          <ClubPanel career={career} onChange={onClub} />
        </div>
      )}

      {tab === 'challenges' && (
        <div className="space-y-5" role="tabpanel">
          <Panel title="Challenges" aside={`${levelsDone} of ${CHALLENGES.length * 4} levels`}>
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-6">
              {CHALLENGES.map((d) => viewChallenge(d, d.value(career))).map((c) => (
                <li key={c.def.id}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-display text-title font-bold">{c.def.title}</span>
                    <span className="flex gap-1" role="img" aria-label={`${c.level} of 4 levels done`}>
                      {STONE_CAP.map((color, i) => (
                        <span
                          key={color}
                          className="w-5 h-6 rounded-t-full rounded-b-sm border-2"
                          style={i < c.level ? { backgroundColor: color, borderColor: color } : { borderColor: 'var(--color-rule)' }}
                        />
                      ))}
                    </span>
                  </div>
                  {c.target === null ? (
                    <p className="text-good font-semibold">All four levels done, with {formatChallengeValue(c.def, c.value)} {c.def.unit}.</p>
                  ) : (
                    <>
                      <div className="flex justify-between gap-3 text-meta">
                        <span>
                          {c.def.task(c.target)} <span className="text-mid">for {rewardText(c.def, c.level + 1)}</span>
                        </span>
                        <span className="text-mid whitespace-nowrap tabular-nums">
                          {formatChallengeValue(c.def, c.value)} of {c.target.toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <ProgressLine pct={c.pct} label={`${formatChallengeValue(c.def, c.value)} of ${c.target}`} />
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Milestones" aside={`${earned} of ${ACHIEVEMENTS.length} reached`}>
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-5">
              {milestones.map((a) => {
                const got = career.achievements[a.id];
                const value = Math.min(a.target, a.value(career));
                return (
                  <li key={a.id} className="flex gap-3">
                    <DoneMark done={Boolean(got)} />
                    <div className="flex-1">
                      <div className={cx('font-semibold', !got && 'text-mid')}>{a.title}</div>
                      <p className="text-meta text-mid">
                        {a.description}
                        {got ? ` Reached in ${2025 + got.seasonNumber}.` : ''}
                      </p>
                      {!got && a.target > 1 && (
                        <div className="flex items-center gap-3 mt-1.5">
                          <div className="flex-1"><ProgressLine pct={(value / a.target) * 100} label={`${value} of ${a.target}`} /></div>
                          <span className="text-meta text-mid tabular-nums">{value} of {a.target}</span>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}

      {tab === 'rides' && (
        <div role="tabpanel">
          <Panel
            title="Recorded rides"
            aside={activities.length > 0 ? `${activities.length} saved locally` : undefined}
          >
            <ActivityList
              activities={activities}
              connected={stravaConnected}
              uploadingId={uploadingId}
              maxHeightClass="max-h-96"
              ftp={career.calibration.ftp}
              onUpload={handleUpload}
              onOpenStrava={onOpenStrava}
            />
            <div className="mt-4 pt-3 border-t border-raised flex justify-end">
              <button type="button" onClick={onOpenStrava} className="btn btn-secondary btn-sm">
                Open Strava settings
              </button>
            </div>
          </Panel>
        </div>
      )}
    </Page>
  );
};
