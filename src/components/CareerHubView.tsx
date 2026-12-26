import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Bike, Compass, Dumbbell, Sparkles, Trophy, User, Users } from 'lucide-react';
import { CampKind, CareerState, OffDayKind, SavingTarget, StageDefinition, WorkoutDefinition } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getDistanceScaleFactor } from '../data/stages';
import { ABILITY_META, EQUIPMENT_CATALOG } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { FREE_RIDE_CATALOG, REHEARSAL_MINUTES, RehearsalMinutes, WORKOUT_CATALOG } from '../data/workouts';
import { FREE_RIDE_SP_BLOCK_CAP, getNextTierProgress, getSeasonYear, LEADER_TRUST, bigRaceChoices, bigRaceTip, CAMP_FORM, CAMP_RACES, CAMP_TRUST, campOffer, campTip, offDaysFor, offDaysUsed, isRoadbookTourDue, roadbookTip, seasonDecision } from '../engine/career';
import { formAfterWorkout, formatFormEffect, formEffectPct, OFF_DAY_TITLE, offDayDoneText, offDayText, recommendDay, rehearsalFor, teamGivesText } from '../engine/condition';
import { estimateMinutes, getCourse, getRaceKind, RACE_KIND_TEXT } from '../engine/courseInsight';
import { computeEquipmentStats } from '../engine/physiology';
import { raceMemory } from '../engine/raceMemory';
import { planStageObjectives } from '../engine/objectives';
import { partPrice } from '../engine/teamPerks';
import { canRaiseSkill, spendHint } from '../engine/upgrades';
import { hasOwnJob } from '../engine/roles';
import { isGoalMet, leadGap, sortStandings } from '../engine/seasonGoals';
import { firstName, talentOf } from '../engine/protege';
import { raceStakes } from '../engine/stakes';
import { formatOrdinal, formatRole, formatSurname, formatTierLabel, formatTierTeam } from '../utils/format';
import type { AppView } from '../App';
import { CourseProfile } from './CourseProfile';
import { GoalList } from './GoalList';
import { RoadbookModal } from './RoadbookModal';
import { SeasonRoad } from './SeasonRoad';
import { SetupSteps } from './SetupSteps';
import { WorkoutProfileSvg } from './WorkoutProfileSvg';
import { Change, ConditionBar, cx, Empty, formatEuro, Modal, Page, Panel, ProgressLine, Stakes, useEnterKey } from './ui';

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
}) => {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  const event = calendar[Math.min(calendar.length - 1, career.calendarIndex)];
  const stage = useMemo(() => buildStageFromCalendarEvent(event), [event]);
  const course = useMemo(() => getCourse(stage, getDistanceScaleFactor(career.distanceScale)), [stage, career.distanceScale]);
  const kind = RACE_KIND_TEXT[getRaceKind(stage, course)];
  const raceTime = estimateMinutes(stage, career.distanceScale, career);
  const objectives = planStageObjectives(stage, career);
  const [minutes, setMinutes] = useState<RehearsalMinutes>(30);
  const [prepOpen, setPrepOpen] = useState(false);
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [roadbook, setRoadbook] = useState<{ mode: 'preview' | 'walkthrough'; index: number; isSeasonStart?: boolean } | null>(() =>
    isRoadbookTourDue(career) ? { mode: 'walkthrough', index: 0, isSeasonStart: true } : null
  );

  const advice = useMemo(() => recommendDay(career, stage, minutes), [career, stage, minutes]);
  const canTrain = career.trainingDaysLeft > 0 && !career.seasonCompleted;
  const formAfter = advice.kind === 'workout' ? formAfterWorkout(career, advice.workout) : undefined;
  const skillReady = ABILITY_META.some((a) => canRaiseSkill(career, a.key));
  const partReady = EQUIPMENT_CATALOG.some((item) => !career.ownedEquipment.includes(item.id) && career.cash >= partPrice(career, item));
  const hint = useMemo(() => spendHint(career), [career]);
  const decision = seasonDecision(career);
  const progress = getNextTierProgress(career);
  const stakes = raceStakes(career, stage);
  const memory = raceMemory(career, stage.name);
  const firstRace = career.totals.races === 0;
  const eqStats = useMemo(() => computeEquipmentStats(career.equipped), [career.equipped]);
  const totalLevels = ABILITY_META.reduce((s, a) => s + career.abilities[a.key], 0);
  const wkg = (career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2);
  const team = getTeamById(career.teamId);
  const sortedStandings = useMemo(() => sortStandings(career), [career]);
  const playerRankIdx = sortedStandings.findIndex((s) => s.isPlayer);
  const lead = career.seasonCompleted ? null : leadGap(career);
  const goalsMetCount = career.seasonGoals.filter((g) => isGoalMet(g, career)).length;
  const hasSpendAction = Boolean(hint) || skillReady || partReady;
  const topNews = career.news[0] ?? null;

  const isRehearsal = advice.kind === 'workout' && Boolean(advice.workout.rehearsalStageId);

  const startDay = () => {
    if (advice.kind === 'race') onSelectStage(stage);
    else if (advice.kind === 'off') onOffDay(advice.offDay);
    else onStartWorkout(advice.workout);
  };
  useEnterKey(roadbook || prepOpen || seasonModalOpen ? null : career.seasonCompleted ? onOpenSeasonReview : career.leaderOffer === 'open' ? null : startDay);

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
      stat: `${career.skillPoints} SP · ${totalLevels}/40`,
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
      onClick: () => goRoom('contracts'),
    },
    {
      key: 'rider',
      title: 'Trophy Room',
      stat: `${career.wins} ${career.wins === 1 ? 'win' : 'wins'} · ${career.totals.races} races`,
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
          <section className="paper on-paper px-6 py-4 flex flex-col order-last lg:order-first">
            <p className="font-semibold text-print-mid text-meta">
              Race {career.calendarIndex + 1} of {calendar.length}, {event.dateLabel}
            </p>
            <h1 className="font-display text-[clamp(2.35rem,3.4vw,3.65rem)] leading-none font-extrabold mt-1">{event.name}</h1>
            <p className="text-body mt-1.5">
              <b>{kind.label}.</b> {kind.summary}
            </p>
            {memory && <p className="mt-1.5 text-meta">{memory}</p>}
            {stakes && <Stakes text={stakes} />}
            <div className="mt-auto pt-3">
              <CourseProfile stage={stage} course={course} height={96} />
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
          </section>

          {/* What to do today */}
          <section className="panel !py-4 flex flex-col gap-3 justify-between">
            <div>
              <p className="text-mid font-semibold text-meta">
                {canTrain ? (career.trainingDaysLeft === 1 ? 'Last day before the race' : `${career.trainingDaysLeft} days before the race`) : 'Race day — ready to roll'}
              </p>
              <h2 className="font-display text-head font-extrabold mt-1">{isRehearsal ? 'Rehearse this race' : advice.title}</h2>
              <p className="text-mid mt-1.5">{advice.reason}</p>
              {advice.kind === 'workout' && <WorkoutShape workout={advice.workout} className="mt-3" />}
            </div>
            <div className="space-y-2">
              <ConditionBar label="Form" value={career.fitness} after={formAfter} />
              <p className="text-meta text-mid">
                {formatFormEffect(formEffectPct(career.fitness))}.{isRehearsal && ' Every length pays the same.'}
              </p>
            </div>
            <div className="space-y-2">
              {isRehearsal && <LengthPicker value={minutes} onPick={setMinutes} />}
              <button type="button" className="btn btn-primary w-full" onClick={startDay}>
                {advice.kind === 'race' ? 'Race briefing' : advice.kind === 'off' ? 'Drive the course' : `Ride ${advice.workout.estMinutes} min`}
              </button>
              {advice.kind !== 'race' && (
                <button type="button" className="btn btn-secondary btn-md w-full" onClick={() => onSelectStage(stage)}>
                  Skip to race briefing
                </button>
              )}
              {!career.seasonCompleted && (
                <button type="button" className="btn btn-secondary btn-md w-full text-meta" onClick={() => setPrepOpen(true)}>
                  <Dumbbell className="w-4 h-4 text-maillot" aria-hidden />
                  <span>Free Ride &amp; Training</span>
                  <span className="ml-auto text-[13.5px] font-mono text-mid tabular-nums">
                    {canTrain ? `${career.trainingDaysLeft} prep ${career.trainingDaysLeft === 1 ? 'day' : 'days'}` : 'Unlimited'}
                  </span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 3-Column Live Career Pulse Strip */}
      <section aria-label="Career pulse" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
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
            {playerRankIdx >= 0 ? `${formatOrdinal(playerRankIdx + 1)} overall` : 'Season opens next race'}
          </div>
          <p className="text-[14px] text-mid leading-snug truncate">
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
              {career.seasonGoals.length > 0 ? `${goalsMetCount}/${career.seasonGoals.length} met` : 'No goals'}
            </span>
          </div>
          <div className="font-display text-title font-extrabold text-hi leading-tight tabular-nums">
            Trust {career.managerTrust}/100
          </div>
          <div className="mt-0.5">
            <ProgressLine pct={career.managerTrust} done={career.managerTrust >= LEADER_TRUST} label={`Manager trust ${career.managerTrust} of 100`} />
          </div>
          <p className="text-[14px] text-mid truncate">
            {progress.nextTier
              ? `${career.reputation}/${progress.nextReq} rep toward ${formatTierTeam(progress.nextTier)}`
              : `${career.reputation} reputation · WorldTour`}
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
          <div className="font-display text-title font-extrabold leading-tight truncate text-hi">
            {hint?.kind === 'buy'
              ? `Buy ${hint.name}`
              : skillReady
                ? `${career.skillPoints} SP ready to invest`
                : partReady
                  ? 'Bike upgrade affordable'
                  : topNews
                    ? topNews.headline
                    : 'All quiet in the team car'}
          </div>
          <p className="text-[14px] text-mid leading-snug truncate">
            {hint?.kind === 'buy'
              ? `Open Bike Garage · ${formatEuro(career.cash)} on hand`
              : skillReady
                ? `Open Skill Lab · ${formatEuro(career.cash)} on hand`
                : partReady
                  ? `Open Bike Garage · ${formatEuro(career.cash)} on hand`
                  : topNews?.body ?? 'Race headlines appear after every finish.'}
          </p>
        </button>
      </section>

      {/* Compact Dark-Teal Team Base Room Quick-Jump Row */}
      <section aria-label="Team base rooms">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="w-1 h-5 rounded-full bg-maillot" aria-hidden />
            <h2 className="font-display text-title font-bold">Team base</h2>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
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
                <span className="block text-[13.5px] font-mono text-mid tabular-nums truncate mt-0.5">{stat}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Interactive Season Road */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="font-display text-title font-bold">
            {getSeasonYear(career.seasonNumber)} season · {formatTierLabel(career.seasonTier)}
          </h2>
          <button
            type="button"
            onClick={() => setRoadbook({ mode: 'walkthrough', index: career.calendarIndex })}
            className="btn btn-secondary btn-sm"
          >
            <Compass className="w-4 h-4 text-maillot" aria-hidden />
            <span>Coach Roadbook Tour</span>
          </button>
        </div>
        <SeasonRoad
          career={career}
          onInspectRace={(idx) => setRoadbook({ mode: 'preview', index: idx })}
        />
        {!firstRace && decision === null && career.leaderOffer !== 'open' && <BigRaceLater career={career} onPick={onPickBigRace} />}
      </section>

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

      {/* Free Ride & Training Options Modal */}
      {prepOpen && !career.seasonCompleted && (
        <Modal
          onClose={() => setPrepOpen(false)}
          title="Free Ride & training"
          icon={<Dumbbell className="w-5 h-5" aria-hidden />}
          ariaLabel="Free Ride and training options"
          maxWidth="lg"
        >
          <section className="space-y-3" aria-label="Free Ride and challenges">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lead font-extrabold text-hi">Free Ride &amp; Challenges</h3>
                <p className="text-meta text-mid">Unlimited · does not use a prep day · earns € per km &amp; climbing m</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-raised border border-rule/60 text-[13.5px] font-mono font-semibold text-maillot tabular-nums">
                {Math.max(0, FREE_RIDE_SP_BLOCK_CAP - (career.freeRideSpThisBlock ?? 0))} / {FREE_RIDE_SP_BLOCK_CAP} bonus SP left before next race
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FREE_RIDE_CATALOG.map((w) => (
                <div key={w.id} className="rounded-xl bg-card border border-rule/55 p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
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
              ))}
            </div>
          </section>

          <div className="border-t border-rule/45 pt-4">
            {canTrain ? (
              <DayChoices
                bare
                career={career}
                stage={stage}
                advised={advice}
                minutes={minutes}
                onMinutes={setMinutes}
                onStartWorkout={(w) => {
                  setPrepOpen(false);
                  onStartWorkout(w);
                }}
                onOffDay={(k) => {
                  setPrepOpen(false);
                  onOffDay(k);
                }}
              />
            ) : (
              <p className="text-meta text-mid">
                All structured prep days used for this race block — you can still Free Ride as much as you like or head straight to the Race Briefing.
              </p>
            )}
          </div>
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
              {career.seasonGoals.length > 0 ? <GoalList career={career} /> : <Empty>No goals were set for this season.</Empty>}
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
  const camps: { kind: CampKind; title: string; text: string }[] = [
    { kind: 'form', title: 'Altitude camp', text: `Start the season at form ${CAMP_FORM}.` },
    { kind: 'skills', title: 'Skills camp', text: `${offer.points} skill points.` },
    { kind: 'team', title: 'Team camp', text: career.managerTrust < CAMP_TRUST ? `The manager’s trust starts at ${CAMP_TRUST}.${mate}` : mate.trim() || 'The manager already trusts you.' },
  ];
  return (
    <Panel title="Winter camp" aside="One camp a year, before the first race">
      <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {camps.map((c) => (
          <li key={c.kind} className="rounded border-2 border-rule px-3.5 py-3 flex flex-col gap-3 justify-between">
            <div>
              <h3 className="font-display text-lead font-bold">{c.title}</h3>
              <p className="text-mid">{c.text}</p>
            </div>
            <button type="button" className="btn btn-secondary w-full" aria-label={`${c.title}, ${formatEuro(offer.price)}`} disabled={short > 0 || !offer.open[c.kind]} onClick={() => onCamp(c.kind)}>
              {short > 0 ? `${formatEuro(short)} short` : offer.open[c.kind] ? formatEuro(offer.price) : 'Nothing to gain'}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secondary mt-4 w-full sm:w-auto" onClick={onStayHome}>
        No camp, stay home
      </button>
    </Panel>
  );
};

const WorkoutShape: React.FC<{ workout: WorkoutDefinition; className?: string }> = ({ workout, className }) => (
  <WorkoutProfileSvg
    intervals={workout.intervals.map((iv) => ({ durationSec: iv.durationSec, pct: iv.targetFtpPct, pctEnd: iv.targetFtpPctEnd, mode: iv.mode }))}
    height={34}
    className={cx('rounded bg-raised/60 px-1 py-0.5', className)}
  />
);

/** How long the rehearsal takes. Every length pays the same. */
const LengthPicker: React.FC<{ value: RehearsalMinutes; onPick: (m: RehearsalMinutes) => void }> = ({ value, onPick }) => (
  <div role="group" aria-label="Length of the rehearsal" className="grid grid-cols-3 gap-2">
    {REHEARSAL_MINUTES.map((m) => (
      <button
        key={m}
        type="button"
        aria-pressed={value === m}
        onClick={() => onPick(m)}
        className={cx('min-h-11 rounded border-2 px-2 font-semibold whitespace-nowrap', value === m ? 'border-hi bg-raised' : 'border-rule hover:border-mid')}
      >
        {m} min
      </button>
    ))}
  </div>
);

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

const DayChoices: React.FC<{
  bare?: boolean;
  career: CareerState;
  stage: StageDefinition;
  advised: ReturnType<typeof recommendDay>;
  minutes: RehearsalMinutes;
  onMinutes: (m: RehearsalMinutes) => void;
  onStartWorkout: (w: WorkoutDefinition) => void;
  onOffDay: (kind: OffDayKind) => void;
}> = ({ bare = false, career, stage, advised, minutes, onMinutes, onStartWorkout, onOffDay }) => {
  const [all, setAll] = useState(false);
  const skillName = (w: WorkoutDefinition) => ABILITY_META.find((a) => a.key === w.targetSkill)!.shortName.toLowerCase();
  const race = useMemo(() => rehearsalFor(career, stage, minutes), [career.distanceScale, stage, minutes]);
  const teamGives = teamGivesText(stage, career.teamId);
  // The suggested workout is already at the top of the page
  const isOnTop = (w: WorkoutDefinition) => advised.kind === 'workout' && advised.workout.id === w.id;
  const shown = [race, ...WORKOUT_CATALOG.filter((w) => all || w.category === 'recovery')].filter((w) => !isOnTop(w));
  const offDays = offDaysFor(stage, career.teamId);
  const used = offDaysUsed(career);
  const badge = <span className="ml-3 text-meta font-semibold rounded bg-hi text-print px-2 py-0.5 whitespace-nowrap">Suggested</span>;
  const title = advised.kind === 'race' ? 'Train first' : 'Or do something else today';
  const body = (
    <>
      <ul className="divide-y-2 divide-raised">
        {shown.map((w) => (
          <li key={w.id} className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto_10rem] gap-x-6 gap-y-2 items-center py-3">
            <div>
              <div className="font-semibold">
                {w.name}
              </div>
              <div className="text-meta text-mid">
                {w === race ? `${w.description} ` : ''}Trains {skillName(w)}.{w === race ? ' Every length pays the same.' : ''}
              </div>
              {w === race && (
                <div className="mt-2 max-w-64">
                  <LengthPicker value={minutes} onPick={onMinutes} />
                </div>
              )}
            </div>
            <WorkoutShape workout={w} />
            <Change label="Form" from={career.fitness} to={formAfterWorkout(career, w)} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onStartWorkout(w)}>
              Ride {w.estMinutes} min
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={LINK} onClick={() => setAll((v) => !v)}>
        {all ? 'Show fewer workouts' : 'Show all workouts'}
      </button>
      <div className="mt-2 pt-4 border-t-2 border-raised">
        <p className="mb-3">
          <b>Tired legs?</b> <span className="text-mid">Take a day off the bike. It counts too.</span>
        </p>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {offDays.map((kind) => {
            const isUsed = used.includes(kind);
            return (
              <li key={kind}>
                <button
                  type="button"
                  disabled={isUsed}
                  onClick={() => onOffDay(kind)}
                  className={cx('w-full h-full rounded-lg border-2 px-3.5 py-2.5 text-left transition-colors', isUsed ? 'border-raised bg-well' : 'border-rule bg-card hover:border-mid cursor-pointer')}
                >
                  <span className="font-semibold block">
                    {OFF_DAY_TITLE[kind]}
                    {isUsed && <span className="text-good">, done</span>}
                    {advised.kind === 'off' && advised.offDay === kind && badge}
                  </span>
                  <span className="text-meta text-mid block">{isUsed ? offDayDoneText(career, kind) : offDayText(career, kind)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {teamGives && <p className="mt-3 text-mid">{teamGives}</p>}
      </div>
    </>
  );
  if (bare) {
    return (
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="font-display text-lead font-extrabold text-hi">{title}</h3>
          <span className="text-meta text-mid">Each choice uses one day</span>
        </div>
        {body}
      </section>
    );
  }
  return (
    <Panel title={title} aside="Each choice uses one day">
      {body}
    </Panel>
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
                <span className="flex-1 min-w-0 truncate">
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
