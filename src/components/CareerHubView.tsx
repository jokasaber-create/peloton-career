import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Bike, Compass, MapPin, Sparkles, Trophy, User, Users } from 'lucide-react';
import { CampKind, CareerState, OffDayKind, SavingTarget, StageDefinition, WorkoutDefinition } from '../types/game';
import { buildStageFromCalendarEvent } from '../data/seasonCalendar';
import { getDistanceScaleFactor } from '../data/stages';
import { ABILITY_META } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { FREE_RIDE_CATALOG } from '../data/workouts';
import { freeRideSpCap, getNextTierProgress, getSeasonYear, LEADER_TRUST, bigRaceChoices, bigRaceTip, CAMP_FORM, CAMP_RACES, CAMP_TRUST, campOffer, campTip, offDaysFor, offDaysUsed, isRoadbookTourDue, roadbookTip, seasonDecision } from '../engine/career';
import { formatFormEffect, formEffectPct, OFF_DAY_TITLE, offDayDoneText, offDayText, teamGivesText } from '../engine/condition';
import { estimateMinutes, getCourse, getRaceKind, RACE_KIND_TEXT, raceSummary } from '../engine/courseInsight';
import { computeEquipmentStats } from '../engine/physiology';
import { editionMemory } from '../engine/champion';
import { projectLastYear, projectStatus, projectTitle, seasonProject } from '../engine/project';
import { selectStartListEntries } from '../engine/startList';
import { planStageObjectives } from '../engine/objectives';
import { bestPart, canRaiseSkill, spendHint } from '../engine/upgrades';
import { hasOwnJob } from '../engine/roles';
import { isGoalMet, leadGap, sortStandings } from '../engine/seasonGoals';
import { nextTeaching } from '../engine/crew';
import { firstName, talentOf } from '../engine/protege';
import { eventInRace, pendingSeasonEvent } from '../engine/seasonEvents';
import { duelLine } from '../engine/rival';
import { raceStakes } from '../engine/stakes';
import { rankOf, rankProgress } from '../engine/standing';
import { routesDone } from '../engine/trainingRoutes';
import { TRAINING_ROUTES } from '../data/trainingRoutes';
import { formatOrdinal, formatRole, formatSurname, formatTierLabel, formatTierTeam } from '../utils/format';
import type { AppView } from '../App';
import { CourseProfile } from './CourseProfile';
import { GoalList } from './GoalList';
import { RoadbookModal } from './RoadbookModal';
import { RouteMapModal } from './RouteMapModal';
import { SeasonRoad } from './SeasonRoad';
import { SetupSteps } from './SetupSteps';
import { BikeButtonHint } from './bikeButtons';
import { ConditionBar, cx, Empty, formatEuro, Modal, Page, Panel, ProgressLine, Stakes, useEnterKey } from './ui';
import { LEVELS_IN_REACH } from '../engine/riderType';
import { careerCalendar } from '../engine/seasonRaces';

interface CareerHubViewProps {
  career: CareerState;
  onSelectStage: (stage: StageDefinition) => void;
  onOpenSeasonReview: () => void;
  onStartWorkout: (workout: WorkoutDefinition) => void;
  onOffDay: (kind: OffDayKind) => void;
  onPickBigRace: (eventId: string) => void;
  onOpenGarage: (target?: SavingTarget) => void;
  onOpenSkills?: () => void;
  onNavigate?: (view: AppView) => void;
  onAnswerLeaderOffer: (accept: boolean) => void;
  onSeenTip: (id: string) => void;
  onCamp: (kind: CampKind) => void;
  onAnswerEvent: (pick: 0 | 1) => void;
}

const LINK = 'min-h-11 py-2 text-left font-semibold underline underline-offset-4 decoration-2';

export const CareerHubView: React.FC<CareerHubViewProps> = ({
  career,
  onSelectStage,
  onOpenSeasonReview,
  onStartWorkout,
  onOffDay,
  onPickBigRace,
  onOpenGarage,
  onOpenSkills,
  onNavigate,
  onAnswerLeaderOffer,
  onSeenTip,
  onCamp,
  onAnswerEvent,
}) => {
  const calendar = careerCalendar(career);
  const event = calendar[Math.min(calendar.length - 1, career.calendarIndex)];
  const stage = useMemo(() => buildStageFromCalendarEvent(event), [event]);
  const course = useMemo(() => getCourse(stage, getDistanceScaleFactor(career.distanceScale)), [stage, career.distanceScale]);
  const kindId = getRaceKind(stage, course);
  const kind = RACE_KIND_TEXT[kindId];
  const raceTime = estimateMinutes(stage, career.distanceScale, career);
  const objectives = planStageObjectives(stage, career);
  const [prepOpen, setPrepOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [roadbook, setRoadbook] = useState<{ mode: 'preview' | 'walkthrough'; index: number; isSeasonStart?: boolean } | null>(() =>
    isRoadbookTourDue(career) ? { mode: 'walkthrough', index: 0, isSeasonStart: true } : null
  );

  const canTrain = career.trainingDaysLeft > 0 && !career.seasonCompleted;
  const offDays = offDaysFor(stage, career.teamId, career.reputation);
  const usedOffDays = offDaysUsed(career);
  const teamGives = teamGivesText(stage, career.teamId, career.reputation);
  const freeRideSp = freeRideSpCap(career);
  const freeRideSpLeft = Math.max(0, freeRideSp - (career.freeRideSpThisBlock ?? 0));
  const skillReady = ABILITY_META.some((a) => canRaiseSkill(career, a.key));
  const teaching = skillReady ? undefined : nextTeaching(career);
  const canTeachNow = teaching !== undefined && career.skillPoints >= teaching.points && career.cash >= teaching.cash;
  const partReady = useMemo(() => bestPart(career) !== undefined, [career]);
  const hint = useMemo(() => spendHint(career), [career]);
  const decision = seasonDecision(career);
  const seasonEvent = decision === 'event' ? pendingSeasonEvent(career) : null;
  const duel = duelLine(career, stage.id);
  const atStake = eventInRace(career, stage.id);
  const progress = getNextTierProgress(career);
  const rank = rankProgress(career);
  const stakes = raceStakes(career, stage);
  const memory = useMemo(() => editionMemory(career, stage, new Set(selectStartListEntries(stage, career.teamId, career.protege).map((e) => e.rider.id))), [career, stage]);
  const firstRace = career.totals.races === 0;
  const eqStats = useMemo(() => computeEquipmentStats(career.equipped), [career.equipped]);
  const totalLevels = ABILITY_META.reduce((s, a) => s + career.abilities[a.key], 0);
  const wkg = (career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2);
  const team = getTeamById(career.teamId);
  const sortedStandings = useMemo(() => sortStandings(career), [career]);
  const playerRankIdx = sortedStandings.findIndex((s) => s.isPlayer);
  const lead = career.seasonCompleted ? null : leadGap(career);
  // Counted as in the season review: an extra goal can only add
  const countedGoals = career.seasonGoals.filter((g) => !g.isExtra || isGoalMet(g, career));
  const goalsMetCount = countedGoals.filter((g) => isGoalMet(g, career)).length;
  const project = seasonProject(career);
  const hasSpendAction = Boolean(hint) || skillReady || partReady;
  const topNews = career.news[0] ?? null;

  // A turning point is a real choice, so one press must not ride past it
  const enter = roadbook || seasonEvent || prepOpen || seasonModalOpen ? null : career.seasonCompleted ? onOpenSeasonReview : career.leaderOffer === 'open' ? null : () => onSelectStage(stage);
  useEnterKey(enter);

  const goSkills = () => (onOpenSkills ? onOpenSkills() : onNavigate ? onNavigate('skills') : onOpenGarage());
  const goRoom = (view: AppView) => (onNavigate ? onNavigate(view) : onOpenGarage());

  const quickRooms: {
    key: string;
    title: string;
    stat: string;
    icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
    badge?: string;
    onClick: () => void;
  }[] = [
    {
      key: 'garage',
      title: 'Bike Garage',
      stat: `${eqStats.bikeWeightKg.toFixed(1)} kg · ${formatEuro(career.cash)}`,
      icon: Bike,
      badge: partReady ? 'Upgrade' : undefined,
      onClick: () => onOpenGarage(),
    },
    {
      key: 'skills',
      title: 'Skill Lab',
      stat: `${career.skillPoints} SP · ${totalLevels}/${LEVELS_IN_REACH}`,
      icon: Sparkles,
      badge: skillReady ? 'Ready' : undefined,
      onClick: goSkills,
    },
    {
      key: 'look',
      title: 'Rider Quarters',
      stat: `${career.calibration.ftp} W · ${wkg} W/kg`,
      icon: User,
      onClick: () => goRoom('look'),
    },
    {
      key: 'contracts',
      title: 'Team Bus',
      stat: `${team.shortName} · ${formatRole(career.role)}`,
      icon: Users,
      badge: canTeachNow ? 'Teach' : undefined,
      onClick: () => goRoom('contracts'),
    },
    {
      key: 'rider',
      title: 'Trophy Room',
      stat: `${career.wins} ${career.wins === 1 ? 'win' : 'wins'} · ${career.totals.races} ${career.totals.races === 1 ? 'race' : 'races'}`,
      icon: Trophy,
      onClick: () => goRoom('rider'),
    },
  ];

  return (
    <Page>
      {firstRace && <SetupSteps current={2} />}
      {career.leaderOffer === 'open' && !career.seasonCompleted && (
        <Panel title={`${team.shortName} want you as leader`}>
          <p className="text-mid max-w-[75ch]">
            Teammates would ride for you and your race fee goes up 15%, but the coach asks for higher places and sets one more season goal. Or you stay{' '}
            {formatRole(career.role).toLowerCase()} and keep the tasks you signed for.
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[40rem]">
            <button type="button" className="btn btn-primary" onClick={() => onAnswerLeaderOffer(true)}>
              Become leader
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onAnswerLeaderOffer(false)}>
              Stay {formatRole(career.role).toLowerCase()}
            </button>
          </div>
        </Panel>
      )}

      {decision === 'camp' && <WinterCamp career={career} onCamp={onCamp} onStayHome={() => onSeenTip(campTip(career))} />}
      {seasonEvent && (
        <Panel title={seasonEvent.title} aside="The turning point of your season">
          <p className="text-mid max-w-[75ch]">{seasonEvent.text}</p>
          <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            {seasonEvent.choices.map((c, i) => (
              <li key={c.label} className="rounded-lg border-2 border-rule/60 bg-card px-4 py-3 flex flex-col gap-3 justify-between">
                <p>{c.text}</p>
                <button type="button" className="btn btn-secondary w-full" onClick={() => onAnswerEvent(i as 0 | 1)}>{c.label}</button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {decision === 'bigrace' && (
        <Panel title="Pick your big race" aside="One a season">
          <BigRaceChoices career={career} onPick={onPickBigRace} />
          <button type="button" className="btn btn-secondary mt-4 w-full sm:w-auto" onClick={() => onSeenTip(bigRaceTip(career))}>
            No big race this season
          </button>
        </Panel>
      )}

      {career.seasonCompleted ? (
        <section className="paper on-paper px-6 py-6 sm:px-9 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="font-display text-hero font-extrabold">The {getSeasonYear(career.seasonNumber)} season is over</h1>
            <p className="text-lead text-print-mid mt-2">See where you finished, which goals you met and what opens up next.</p>
          </div>
          <button type="button" className="btn btn-primary !px-8 border-2 border-print" onClick={onOpenSeasonReview}>
            See the season review
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-5">
          {/* The next race, as a page from the roadbook */}
          <section className="paper on-paper px-6 py-4 flex flex-col">
            <p className="font-semibold text-print-mid text-meta">
              Race {career.calendarIndex + 1} of {calendar.length}, {event.dateLabel}
            </p>
            <h1 className="font-display text-[clamp(2.35rem,3.4vw,3.65rem)] leading-none font-extrabold mt-1">{event.name}</h1>
            <p className="text-body mt-1.5">
              <b>{kind.label}.</b> {raceSummary(kindId, objectives[0], course)}
            </p>
            {memory && <p className="mt-1.5 text-meta">{memory}</p>}
            {stakes && <Stakes text={stakes} />}
            {duel && <Stakes text={duel} />}
            {atStake && <Stakes text={`${atStake.title}. ${atStake.task}`} />}
            <div className="mt-auto pt-3">
              <div className="lg:hidden"><CourseProfile stage={stage} course={course} height={96} /></div>
              <div className="max-lg:hidden"><CourseProfile stage={stage} course={course} height={220} detailed /></div>
            </div>
            <dl className="mt-3 pt-2.5 border-t-2 border-print grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2">
              <div>
                <dt className="text-meta text-print-mid">Climbing</dt>
                <dd className="font-display text-title font-bold">{Math.round(stage.elevationGainM * (course.totalM / 1000 / stage.baseDistanceKm))} m</dd>
              </div>
              <div>
                <dt className="text-meta text-print-mid">Time for you</dt>
                <dd className="font-display text-title font-bold">{raceTime.low} to {raceTime.high} min</dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-meta text-print-mid">Main objective</dt>
                <dd className="font-display text-title font-bold">{objectives[0].title}</dd>
              </div>
            </dl>
            {/* On a phone the race stands above the preparation, so its button goes with it. */}
            <button type="button" className="lg:hidden btn btn-primary w-full mt-4 border-2 border-print" onClick={() => onSelectStage(stage)}>
              Race briefing
            </button>
          </section>

          {/* Pre-race prep */}
          <section className="panel !py-4 flex flex-col gap-3.5 justify-between">
            <div className="space-y-3">
              <div>
                <p className="text-mid font-semibold text-meta">
                  {canTrain ? `${career.trainingDaysLeft} off-bike prep ${career.trainingDaysLeft === 1 ? 'day' : 'days'} left` : 'Race day'}
                </p>
                <h2 className="font-display text-head font-extrabold mt-1">{canTrain ? 'Pre-race prep' : 'Ready to race'}</h2>
              </div>
              <div className="space-y-1.5">
                <ConditionBar label="Form" value={career.fitness} />
                <p className="text-meta text-mid">
                  {formatFormEffect(formEffectPct(career.fitness))}. Free rides add money and form.
                </p>
              </div>
              {offDays.length > 0 && (
                <div className="space-y-1.5">
                  <ul className="space-y-1.5">
                    {offDays.map((kind) => {
                      const isUsed = usedOffDays.includes(kind);
                      return (
                        <li key={kind}>
                          <button
                            type="button"
                            disabled={isUsed || !canTrain}
                            onClick={() => onOffDay(kind)}
                            className={cx(
                              'w-full rounded-lg border px-3 py-2 text-left transition-colors flex items-center justify-between gap-3',
                              isUsed
                                ? 'border-rule/45 bg-well text-mid cursor-default'
                                : canTrain
                                  ? 'border-rule/60 bg-card hover:border-maillot/75 hover:bg-card-hover cursor-pointer'
                                  : 'border-rule/45 bg-well opacity-65 cursor-default'
                            )}
                          >
                            <span className="min-w-0">
                              <span className="font-semibold text-[15px] text-hi block leading-snug">{OFF_DAY_TITLE[kind]}</span>
                              <span className="text-[13.5px] text-mid block leading-snug">
                                {isUsed ? offDayDoneText(career, kind) : offDayText(career, kind)}
                              </span>
                            </span>
                            <span
                              className={cx(
                                'shrink-0 text-[13.5px] font-semibold whitespace-nowrap',
                                isUsed ? 'text-good' : canTrain ? 'text-maillot font-mono' : 'text-mid'
                              )}
                            >
                              {isUsed ? 'Done' : canTrain ? '1 day' : 'No days'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {teamGives && <p className="text-[13.5px] text-mid">{teamGives}</p>}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <button type="button" className="max-lg:hidden btn btn-primary w-full" onClick={() => onSelectStage(stage)}>
                Race briefing
              </button>
              {!career.seasonCompleted && (
                <button type="button" className="btn btn-secondary btn-md w-full text-meta" onClick={() => setPrepOpen(true)}>
                  <Bike className="w-4 h-4 text-maillot" aria-hidden />
                  <span>Free Ride</span>
                  <span className="ml-auto text-[13.5px] font-mono text-mid tabular-nums">
                    {freeRideSpLeft > 0 ? `+${freeRideSpLeft} skill points` : 'cash and form'}
                  </span>
                </button>
              )}
              {!career.seasonCompleted && (
                <button type="button" className="btn btn-secondary btn-md w-full text-meta" onClick={() => setMapOpen(true)}>
                  <MapPin className="w-4 h-4 text-maillot" aria-hidden />
                  <span>Route map</span>
                  <span className="ml-auto text-[13.5px] font-mono text-mid tabular-nums">
                    {routesDone(career)} of {TRAINING_ROUTES.length} ridden
                  </span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 3-Column Live Career Pulse Strip. Before the first race it has nothing to tell */}
      {!firstRace && <section aria-label="Career pulse" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setSeasonModalOpen(true)}
          className="text-left rounded-xl bg-card border border-rule/60 hover:border-maillot/75 hover:bg-card-hover p-4 transition-colors cursor-pointer flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[13.5px] font-bold uppercase tracking-wider text-mid">
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-maillot" aria-hidden />
              Standings &amp; Rival
            </span>
            {career.rival && (
              <span className="font-mono text-hi tabular-nums">
                {career.rival.wins}–{career.rival.losses}
              </span>
            )}
          </div>
          <div className="font-display text-title font-extrabold text-hi leading-tight">
            {playerRankIdx >= 0 ? `${formatOrdinal(playerRankIdx + 1)} overall` : sortedStandings.length > 0 ? 'No points yet' : 'Season opens next race'}
          </div>
          <p className="text-[14px] text-mid leading-snug">
            {career.rival
              ? `vs ${career.rival.name}${lead ? ` · ${lead.isLeading ? 'Leading' : `${lead.points} pts back`}` : ''}`
              : lead
                ? leadText(lead)
                : 'Points go to the top 15 every race.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSeasonModalOpen(true)}
          className="text-left rounded-xl bg-card border border-rule/60 hover:border-maillot/75 hover:bg-card-hover p-4 transition-colors cursor-pointer flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[13.5px] font-bold uppercase tracking-wider text-mid">
            <span>Trust &amp; Season Goals</span>
            <span className="font-mono text-hi tabular-nums">
              {career.seasonGoals.length > 0 ? `${goalsMetCount}/${countedGoals.length} met` : 'No goals'}
            </span>
          </div>
          <div className="font-display text-title font-extrabold text-hi leading-tight tabular-nums">
            Trust {career.managerTrust}/100
          </div>
          <div className="mt-0.5">
            <ProgressLine pct={career.managerTrust} done={career.managerTrust >= LEADER_TRUST} label={`Manager trust ${career.managerTrust} of 100`} />
          </div>
          <p className="text-[14px] text-mid leading-snug">
            {progress.nextTier
              ? career.reputation >= progress.nextReq
                ? `${formatTierTeam(progress.nextTier)} contracts are open to you next season`
                : `${career.reputation}/${progress.nextReq} rep toward ${formatTierTeam(progress.nextTier)}`
              : rank
                ? `${career.reputation}/${rank.next.from} rep to become ${rank.next.as}`
                : `${career.reputation} reputation · ${rankOf(career)!.name}`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (hint?.kind === 'buy') onOpenGarage(hint.target);
            else if (skillReady) goSkills();
            else if (partReady || hint?.kind === 'plan') onOpenGarage();
            else setSeasonModalOpen(true);
          }}
          className="text-left rounded-xl bg-card border border-rule/60 hover:border-maillot/75 hover:bg-card-hover p-4 transition-colors cursor-pointer flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[13.5px] font-bold uppercase tracking-wider text-mid">
            <span>{hasSpendAction ? 'Ready to spend' : 'Team wire'}</span>
            {hasSpendAction && <span className="w-2.5 h-2.5 rounded-full bg-good shrink-0" aria-hidden />}
          </div>
          <div className="font-display text-title font-extrabold leading-tight line-clamp-2 text-hi">
            {hint?.kind === 'buy'
              ? `Buy ${hint.name}`
              : skillReady
                ? `${career.skillPoints} skill points to spend`
                : partReady
                  ? 'Bike upgrade affordable'
                  : topNews
                    ? topNews.headline
                    : 'All quiet in the team car'}
          </div>
          <p className="text-[14px] text-mid leading-snug">
            {hint?.kind === 'buy'
              ? `Open ${hint.target.kind === 'club' ? 'Your Name' : hint.target.kind === 'fan' ? 'Fan club' : hint.target.kind === 'teammate' ? 'Team Bus' : 'Bike Garage'} · ${formatEuro(career.cash)} on hand`
              : skillReady
                ? `Open Skill Lab · ${formatEuro(career.cash)} on hand`
                : partReady
                  ? `Open Bike Garage · ${formatEuro(career.cash)} on hand`
                  : topNews ? topNews.body ?? 'Read all the news' : 'Race headlines appear after every finish.'}
          </p>
        </button>
      </section>}

      {project && (
        <button
          type="button"
          onClick={() => setSeasonModalOpen(true)}
          className="w-full text-left rounded-xl bg-card border border-rule/60 hover:border-maillot/75 hover:bg-card-hover px-4 py-3 transition-colors cursor-pointer flex flex-wrap items-baseline justify-between gap-x-4"
        >
          <span>
            <span className="text-mid">Aim for {projectLastYear(project) - 1} and {projectLastYear(project)}: </span>
            <span className="font-semibold text-hi">{projectTitle(project)}</span>
          </span>
          <span className={cx('tabular-nums', project.state === 'done' ? 'text-good font-semibold' : 'text-mid')}>{projectStatus(career, project)}</span>
        </button>
      )}

      {/* Interactive Season Road */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="font-display text-title font-bold">
            {getSeasonYear(career.seasonNumber)} season · {formatTierLabel(career.seasonTier)}
          </h2>
          {!career.seasonCompleted && (
            <button
              type="button"
              onClick={() => setRoadbook({ mode: 'walkthrough', index: career.calendarIndex })}
              className="btn btn-secondary btn-sm"
            >
              <Compass className="w-4 h-4 text-maillot" aria-hidden />
              <span>Coach Roadbook Tour</span>
            </button>
          )}
        </div>
        <SeasonRoad
          career={career}
          onInspectRace={(idx) => setRoadbook({ mode: 'preview', index: idx })}
        />
        {!firstRace && decision === null && career.leaderOffer !== 'open' && <BigRaceLater career={career} onPick={onPickBigRace} />}
      </section>

      {/* A phone has the same five pages in the bar at the top */}
      <section aria-label="Team base rooms" className="hidden sm:block">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="w-1 h-5 rounded-full bg-maillot" aria-hidden />
            <h2 className="font-display text-title font-bold">Team base</h2>
          </div>
        </div>
        <div className="grid grid-cols-3 lg:grid-cols-5 gap-2.5">
          {quickRooms.map(({ key, title, stat, icon: Icon, badge, onClick }) => (
            <button
              key={key}
              type="button"
              onClick={onClick}
              className="group relative text-left rounded-xl bg-well border border-rule/60 hover:border-maillot/75 hover:bg-card-hover px-3.5 py-3 transition-colors cursor-pointer flex items-center gap-3 min-w-0"
            >
              <span className="w-9 h-9 rounded-lg bg-raised border border-rule/50 text-maillot flex items-center justify-center shrink-0">
                <Icon className="w-4.5 h-4.5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-display text-[18px] font-extrabold text-hi group-hover:text-maillot transition-colors truncate leading-tight">
                    {title}
                  </span>
                  {badge && <span className="w-2 h-2 rounded-full bg-good shrink-0" title={badge} aria-label={badge} />}
                </span>
                <span className="block text-[13.5px] font-mono text-mid tabular-nums leading-snug mt-0.5">{stat}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {enter && <BikeButtonHint front={career.seasonCompleted ? 'opens the season review' : 'opens the race briefing'} />}

      {/* Roadbook Preview / Pre-season Walkthrough Modal */}
      {roadbook && (
        <RoadbookModal
          career={career}
          mode={roadbook.mode}
          initialIndex={roadbook.index}
          isSeasonStart={roadbook.isSeasonStart}
          onClose={() => {
            setRoadbook(null);
            if (roadbook.mode === 'walkthrough' && isRoadbookTourDue(career)) onSeenTip(roadbookTip(career));
          }}
          onPickBigRace={onPickBigRace}
          onOpenBriefing={(s) => onSelectStage(s)}
        />
      )}

      {mapOpen && !career.seasonCompleted && (
        <RouteMapModal
          career={career}
          onClose={() => setMapOpen(false)}
          onRide={(w) => {
            setMapOpen(false);
            onStartWorkout(w);
          }}
        />
      )}

      {/* Free Ride & Challenges Modal */}
      {prepOpen && !career.seasonCompleted && (
        <Modal
          onClose={() => setPrepOpen(false)}
          title="Free Ride"
          icon={<Bike className="w-5 h-5" aria-hidden />}
          ariaLabel="Free Ride and challenges"
          maxWidth="lg"
        >
          <section className="space-y-3" aria-label="Free Ride and challenges">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-meta text-mid">Ride at any power. It never costs a prep day.</p>
              <span className="px-2.5 py-1 rounded-full bg-raised border border-rule/60 text-[13.5px] font-mono font-semibold text-maillot tabular-nums">
                {freeRideSpLeft} / {freeRideSp} skill points left before the next race
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FREE_RIDE_CATALOG.map((w) => {
                const skillTag = ABILITY_META.find((a) => a.key === w.targetSkill)?.shortName;
                return (
                  <div key={w.id} className="rounded-xl bg-card border border-rule/55 p-3.5 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {skillTag && (
                          <span className="inline-block text-[12px] font-bold uppercase tracking-wider text-maillot mb-0.5">
                            Trains {skillTag}
                          </span>
                        )}
                        <div className="font-display text-lead font-bold text-hi leading-tight">{w.name}</div>
                        <div className="text-[14px] text-mid mt-0.5">{w.description}</div>
                      </div>
                      <span className="shrink-0 text-[13.5px] font-mono text-mid tabular-nums">~{w.estMinutes} min</span>
                    </div>
                    {w.freeRideChallenge && (
                      <div className="inline-flex self-start items-center gap-1.5 px-2 py-0.5 rounded bg-maillot/15 border border-maillot/40 text-maillot text-[13.5px] font-semibold">
                        <Award className="w-3.5 h-3.5" aria-hidden />
                        <span>{w.freeRideChallenge.label} (+€140 bonus)</span>
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm mt-auto w-full text-lead"
                      onClick={() => {
                        setPrepOpen(false);
                        onStartWorkout(w);
                      }}
                    >
                      Ride now
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <p className="border-t border-rule/45 pt-3.5 text-meta text-mid">
            No power targets and no prep days used. Ride at your own pace and stop when you like. You earn money, practice for a skill, and up to {freeRideSp} skill points before each race.
          </p>
        </Modal>
      )}

      {/* Season Goals, Standings & News Modal */}
      {seasonModalOpen && (
        <Modal
          onClose={() => setSeasonModalOpen(false)}
          title={`${getSeasonYear(career.seasonNumber)} season overview`}
          icon={<Award className="w-5 h-5" aria-hidden />}
          ariaLabel="Season goals, standings and news"
          maxWidth="xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            <Panel title={`What ${team.shortName} expects`} aside="Judged after the last race">
              {career.seasonGoals.length > 0 || project ? <GoalList career={career} /> : <Empty>No goals were set for this season.</Empty>}
              <div className="mt-5 pt-4 border-t-2 border-raised space-y-4">
                <ConditionBar
                  label="Manager’s trust"
                  value={career.managerTrust}
                  hint={
                    career.role === 'leader'
                      ? 'You are protected leader. Below 35 you lose that place.'
                      : hasOwnJob(career.role)
                        ? `You ride as ${formatRole(career.role).toLowerCase()}. From ${LEADER_TRUST}, a top-10 finish brings an offer to lead the team.`
                        : `From ${LEADER_TRUST}, a top-10 finish makes you protected leader. Race objectives raise it.`
                  }
                />
                {progress.nextTier && (
                  <div>
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold">Reputation</span>
                      <span>{career.reputation} of {progress.nextReq}</span>
                    </div>
                    <div className="my-1.5">
                      <ProgressLine pct={progress.pct} done={progress.pct >= 100} label={`Reputation ${career.reputation} of ${progress.nextReq}`} />
                    </div>
                    <p className="text-meta text-mid">
                      {progress.pct >= 100
                        ? `${formatTierTeam(progress.nextTier, true)} are open to you next season.`
                        : `Opens ${formatTierTeam(progress.nextTier)} contracts next season.`}
                    </p>
                  </div>
                )}
                {!progress.nextTier && rank && (
                  <div>
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold">Reputation</span>
                      <span>{career.reputation} of {rank.next.from}</span>
                    </div>
                    <div className="my-1.5">
                      <ProgressLine pct={rank.pct} label={`Reputation ${career.reputation} of ${rank.next.from}`} />
                    </div>
                    <p className="text-meta text-mid">Makes you {rank.next.as}. {rank.next.gives}</p>
                  </div>
                )}
              </div>
            </Panel>
            <Standings career={career} />
            <News career={career} />
          </div>
        </Modal>
      )}
    </Page>
  );
};

/** One card a year, between signing and the first race. */
const WinterCamp: React.FC<{ career: CareerState; onCamp: (kind: CampKind) => void; onStayHome: () => void }> = ({ career, onCamp, onStayHome }) => {
  const offer = campOffer(career);
  if (!offer) return null;
  const short = offer.price - career.cash;
  const mate = career.protege ? ` ${firstName(talentOf(career.protege).name)} gets ${CAMP_RACES} races of experience.` : '';
  const priceText = offer.price === 0 ? 'Paid by the team' : formatEuro(offer.price);
  const camps: { kind: CampKind; title: string; text: string }[] = [
    { kind: 'form', title: 'Altitude camp', text: `Start the season at form ${CAMP_FORM}.` },
    { kind: 'skills', title: 'Skills camp', text: `${offer.points} skill points.` },
    { kind: 'team', title: 'Team camp', text: career.managerTrust < CAMP_TRUST ? `The manager’s trust starts at ${CAMP_TRUST}.${mate}` : mate.trim() || 'The manager already trusts you.' },
  ];
  return (
    <Panel title={offer.isSecond ? 'A second camp?' : 'Winter camp'} aside={offer.isSecond ? 'You have the money, and the winter is long' : 'Before the first race'}>
      <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {camps.map((c) => (
          <li key={c.kind} className="rounded border-2 border-rule px-3.5 py-3 flex flex-col gap-3 justify-between">
            <div>
              <h3 className="font-display text-lead font-bold">{c.title}</h3>
              <p className="text-mid">{c.text}</p>
            </div>
            <button type="button" className="btn btn-secondary w-full" aria-label={`${c.title}, ${priceText}`} disabled={short > 0 || !offer.open[c.kind]} onClick={() => onCamp(c.kind)}>
              {!offer.open[c.kind] ? (offer.isSecond && career.camp?.kind === c.kind ? 'You were there' : 'Nothing to gain') : short > 0 ? `${priceText}, ${formatEuro(short)} short` : priceText}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secondary mt-4 w-full sm:w-auto" onClick={onStayHome}>
        {offer.isSecond ? 'One camp is enough' : 'No camp, stay home'}
      </button>
    </Panel>
  );
};

/** Once the question is answered, the choice stays within reach under the season road. */
const BigRaceLater: React.FC<{ career: CareerState; onPick: (eventId: string) => void }> = ({ career, onPick }) => {
  const [open, setOpen] = useState(false);
  if (bigRaceChoices(career).length === 0) return null;
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} className={LINK} onClick={() => setOpen((v) => !v)}>
        {open ? 'Close' : career.bigRaceId ? 'Change your big race' : 'Pick a big race'}
      </button>
      {open && (
        <BigRaceChoices
          career={career}
          onPick={(id) => {
            onPick(id);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
};

/** One race a season gets an extra day and better pay. */
const BigRaceChoices: React.FC<{ career: CareerState; onPick: (eventId: string) => void }> = ({ career, onPick }) => {
  const choices = bigRaceChoices(career);
  return (
    <div>
      <p className="mb-3 text-mid">You get an extra day to prepare for it, and the result pays 50% more.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {choices.map((ev) => {
          const stage = buildStageFromCalendarEvent(ev);
          const best = career.raceRecords[ev.name]?.best;
          const active = career.bigRaceId === ev.id;
          return (
            <button
              key={ev.id}
              type="button"
              aria-pressed={active}
              onClick={() => onPick(ev.id)}
              className={cx('rounded border-2 px-3.5 py-2.5 text-left', active ? 'border-maillot' : 'border-rule hover:border-mid')}
            >
              <span className="font-semibold block">{ev.name}</span>
              <span className="text-meta text-mid block">
                {RACE_KIND_TEXT[getRaceKind(stage, getCourse(stage, 1))].label}
                {best ? `, your best is ${formatOrdinal(best)}` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const leadText = ({ isLeading, points, other }: NonNullable<ReturnType<typeof leadGap>>) => {
  const gap = `${points} ${points === 1 ? 'point' : 'points'}`;
  if (!isLeading) return points > 0 ? `${gap} from the leader’s jersey.` : 'Level on points with the leader.';
  return other ? `You wear the jersey, ${points > 0 ? `${gap} ahead of` : 'level on points with'} ${formatSurname(other)}.` : 'You wear the jersey.';
};

const Standings: React.FC<{ career: CareerState }> = ({ career }) => {
  const [all, setAll] = useState(false);
  const sorted = sortStandings(career);
  const { rival } = career;
  const keep = (idx: number, s: (typeof sorted)[number]) => all || idx < 5 || s.isPlayer || s.riderId === rival?.riderId;
  const lead = career.seasonCompleted ? null : leadGap(career);
  const rows = sorted.map((s, idx) => ({ s, idx })).filter(({ s, idx }) => keep(idx, s));
  return (
    <Panel title="Season standings">
      {sorted.length === 0 ? (
        <Empty>Points are given to the first 15 in every race. Your first race opens the table.</Empty>
      ) : (
        <>
          <ol>
            {rows.map(({ s, idx }, i) => (
              <li
                key={s.riderId}
                className={cx(
                  'flex items-baseline gap-3 py-1.5 px-2 -mx-2 rounded',
                  s.isPlayer && 'bg-maillot text-print font-semibold',
                  i > 0 && rows[i - 1].idx !== idx - 1 && 'mt-3'
                )}
              >
                <span className="w-7 text-right font-display text-lead font-bold">{idx + 1}</span>
                <span className="flex-1 min-w-0">
                  {s.name}
                  {s.riderId === rival?.riderId && <span className="text-meta text-mid"> your rival</span>}
                </span>
                <span>{s.points}</span>
              </li>
            ))}
          </ol>
          {sorted.length > rows.length || all ? (
            <button type="button" className={LINK} onClick={() => setAll((v) => !v)}>
              {all ? 'Show fewer' : `Show all ${sorted.length}`}
            </button>
          ) : null}
          {lead && <p className="mt-3 font-semibold">{leadText(lead)}</p>}
        </>
      )}
      {rival && (
        <div className="mt-4 pt-4 border-t-2 border-raised">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">You against {rival.name}</span>
            <span className="font-display text-title font-bold">{rival.wins}–{rival.losses}</span>
          </div>
          {rival.lastMeeting && (
            <p className="text-meta text-mid">
              Last time, {rival.lastMeeting.stageName}: you {formatOrdinal(rival.lastMeeting.playerPosition)}, rival{' '}
              {formatOrdinal(rival.lastMeeting.rivalPosition)}.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
};

const News: React.FC<{ career: CareerState }> = ({ career }) => {
  const [count, setCount] = useState(3);
  return (
    <Panel title="News" className="md:col-span-2 xl:col-span-1">
      {career.news.length === 0 ? (
        <Empty>Headlines arrive after your next race.</Empty>
      ) : (
        <>
          <ul className="divide-y-2 divide-raised -mt-2">
            {career.news.slice(0, count).map((n) => (
              <li key={n.id} className="py-2.5">
                <div className="font-display text-lead font-bold leading-snug">{n.headline}</div>
                {n.body && <p className="text-meta text-mid">{n.body}</p>}
              </li>
            ))}
          </ul>
          {career.news.length > count && (
            <button type="button" className={LINK} onClick={() => setCount(30)}>
              Show older news
            </button>
          )}
        </>
      )}
    </Panel>
  );
};
