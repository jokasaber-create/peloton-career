import React from 'react';
import {
  Activity,
  Award,
  BatteryCharging,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  Flag,
  Flame,
  Lock,
  Mountain,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { CareerState, StageDefinition, WorkoutDefinition } from '../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { WORKOUT_CATALOG } from '../data/workouts';
import { getTeamById } from '../data/teamsAndRiders';
import { getNextTierProgress, TIER_THRESHOLDS } from '../engine/career';
import { getDistanceScaleFactor } from '../data/stages';
import { ElevationProfile } from './ElevationProfile';
import { formatRole, formatTierLabel, formatTime } from '../utils/format';

interface CareerHubViewProps {
  career: CareerState;
  onSelectStage: (stage: StageDefinition) => void;
  onStartNextSeason: () => void;
  onStartWorkout: (workout: WorkoutDefinition) => void;
  onRestDay: () => void;
  onNavigate: (view: 'contracts' | 'garage' | 'calibration') => void;
}

export const CareerHubView: React.FC<CareerHubViewProps> = ({
  career,
  onSelectStage,
  onStartNextSeason,
  onStartWorkout,
  onRestDay,
  onNavigate,
}) => {
  const team = getTeamById(career.teamId);
  const progress = getNextTierProgress(career.reputation);
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);
  const seasonTier = career.seasonTier ?? 'continental';
  const calendar = getSeasonCalendar(seasonTier);
  const activeIdx = Math.min(calendar.length - 1, career.calendarIndex ?? 0);
  const activeEvent = calendar[activeIdx];
  const activeStage = buildStageFromCalendarEvent(activeEvent);
  const nextTierUnlocked = career.reputation >= TIER_THRESHOLDS.proteam;
  const wtUnlocked = career.reputation >= TIER_THRESHOLDS.worldtour;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Hero Dashboard Card */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#101929] via-[#0e1522] to-[#0b1019] p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="px-2.5 py-1 rounded-md text-xs font-extrabold uppercase tracking-wider border border-white/10"
              style={{
                backgroundColor: team.kit.primary,
                color: team.kit.primary === '#f8fafc' ? '#0f172a' : '#ffffff',
              }}
            >
              {team.code}
            </div>
            <span className="text-xs font-semibold text-slate-400">
              Season {career.seasonNumber} · {formatTierLabel(seasonTier)} Calendar · Day {career.seasonDay}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
              {formatRole(career.role)}
            </span>
          </div>

          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-wide leading-none">
              {career.riderName.toUpperCase()}
            </h1>
            <p className="text-slate-400 text-sm mt-1.5">
              Riding for <span className="text-white font-semibold">{team.name}</span> ({team.country}) · {team.bikeBrand} Bikes
            </p>
          </div>

          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                {progress.nextTier
                  ? `Road to ${formatTierLabel(progress.nextTier)}`
                  : 'UCI WorldTour License Unlocked — Tour de France Ready'}
              </span>
              <span className="font-mono text-yellow-400 font-semibold">
                {career.reputation} / {progress.nextReq} REP
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-yellow-400 to-amber-500 transition-all duration-500"
                style={{ width: `${Math.max(4, progress.pct)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 tabular-nums">
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" /> Freshness
            </div>
            <div
              className={`font-mono text-2xl font-bold mt-1 ${
                career.freshness >= 75 ? 'text-emerald-400' : career.freshness >= 50 ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {career.freshness}%
            </div>
            <button onClick={onRestDay} className="text-[11px] text-sky-400 hover:text-sky-300 font-medium mt-0.5">
              Rest Day (+22%) →
            </button>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-yellow-400" /> Palmares
            </div>
            <div className="font-mono text-2xl font-bold text-white mt-1">
              {career.wins}W · {career.podiums}P
            </div>
            <div className="text-[11px] text-slate-400">{career.top10s} Top-10 finishes</div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500">Upgrades Ready</div>
            <div className="font-mono text-xl font-bold text-sky-400 mt-1">{career.skillPoints} SP</div>
            <button onClick={() => onNavigate('garage')} className="text-[11px] text-slate-300 hover:text-white mt-0.5">
              Upgrade Skills →
            </button>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500">Team Budget</div>
            <div className="font-mono text-xl font-bold text-emerald-400 mt-1">€{career.cash.toLocaleString()}</div>
            <button onClick={() => onNavigate('garage')} className="text-[11px] text-slate-300 hover:text-white mt-0.5">
              Open 3D Garage →
            </button>
          </div>
        </div>
      </div>

      {/* NEXT RACE SPOTLIGHT (or Season Complete Banner) */}
      {career.seasonCompleted ? (
        <div className="rounded-2xl border border-emerald-400/50 bg-gradient-to-r from-emerald-500/20 via-[#101929] to-[#0e1522] p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
              <Award className="w-4 h-4" /> Season {career.seasonNumber} Complete!
            </div>
            <h2 className="font-display text-3xl font-extrabold text-white tracking-wide">
              READY FOR SEASON {career.seasonNumber + 1}
            </h2>
            <p className="text-sm text-slate-300">
              {wtUnlocked
                ? 'You have unlocked the UCI WorldTour & Tour de France! Advance to negotiate top-tier contracts.'
                : nextTierUnlocked
                ? 'Great results! UCI ProTeam contracts and ProSeries races are now unlocked for next season.'
                : 'Solid rookie season. Keep earning UCI Reputation in Continental racing to step up to ProTeam offers.'}
            </p>
          </div>
          <button
            onClick={onStartNextSeason}
            className="shrink-0 px-6 py-3.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center gap-2 shadow-lg"
          >
            <ChevronRight className="w-5 h-5" /> START SEASON {career.seasonNumber + 1}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-yellow-400/45 bg-gradient-to-br from-yellow-500/10 via-[#101929] to-[#0e1522] p-5 grid grid-cols-1 lg:grid-cols-5 gap-5 items-center">
          <div className="lg:col-span-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-yellow-400 text-slate-950 text-[11px] font-extrabold uppercase tracking-wider">
                Next Race · {activeEvent.dateLabel}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 text-[10px] font-bold uppercase">
                {activeEvent.categoryLabel}
              </span>
              <span className="text-xs text-slate-400">
                Race {activeIdx + 1} of {calendar.length} · {career.trainingDaysLeft > 0 ? `${career.trainingDaysLeft} training day(s) available` : 'Race Day!'}
              </span>
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-wide leading-tight">
              {activeEvent.name.toUpperCase()}
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">{activeEvent.description}</p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950/90 border border-emerald-500/30 text-xs">
              <Target className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-400 font-semibold uppercase text-[10px]">Today&apos;s Objectives:</span>
              <span className="text-emerald-300 font-semibold">{activeEvent.objectivePreview}</span>
            </div>
          </div>

          <div className="lg:col-span-2 flex flex-col gap-3">
            <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-2.5">
              <ElevationProfile stage={activeStage} scaleFactor={scaleFactor} height={74} compact />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 px-1">
              <span>{(activeStage.baseDistanceKm * scaleFactor).toFixed(1)} km</span>
              <span className="flex items-center gap-1">
                <Mountain className="w-3 h-3" /> +{Math.round(activeStage.elevationGainM * scaleFactor)} m
              </span>
              <span>{career.distanceScale === 'quick' ? '5–10 min' : activeStage.estMinutesStandard}</span>
            </div>
            <button
              onClick={() => onSelectStage(activeStage)}
              className="w-full py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-yellow-400/20"
            >
              <Flag className="w-5 h-5" /> RACE DAY BRIEFING
            </button>
          </div>
        </div>
      )}

      {/* Sequential Season Calendar Timeline */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Calendar className="w-5 h-5 text-yellow-400" />
            SEASON {career.seasonNumber} CALENDAR ({formatTierLabel(seasonTier).toUpperCase()})
          </h2>
          <span className="text-xs text-slate-400">One race at a time — finish the active race to unlock the next</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {calendar.map((ev, idx) => {
            const done = career.calendarResults?.[ev.id];
            const isCurrent = !career.seasonCompleted && idx === activeIdx;
            const isLocked = !done && !isCurrent;
            return (
              <div
                key={ev.id}
                className={`rounded-xl border p-3.5 flex flex-col gap-2 transition-all ${
                  isCurrent
                    ? 'bg-[#121c2e] border-yellow-400/80 shadow-md shadow-yellow-400/10'
                    : done
                    ? 'bg-emerald-500/5 border-emerald-500/35'
                    : 'bg-[#0b1019] border-slate-800/70 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-bold text-slate-300">{ev.dateLabel}</span>
                  {done ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> P{done.position}
                    </span>
                  ) : isCurrent ? (
                    <span className="text-yellow-400 font-bold uppercase text-[10px]">Active</span>
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </div>
                <div>
                  <div className="text-[10px] uppercase font-semibold text-slate-500">{ev.categoryLabel}</div>
                  <div className="font-display text-lg font-bold text-white leading-tight mt-0.5">{ev.name}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{ev.objectivePreview}</div>
                </div>
                {isCurrent && (
                  <button
                    onClick={() => onSelectStage(buildStageFromCalendarEvent(ev))}
                    className="mt-auto w-full py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs"
                  >
                    Enter Briefing
                  </button>
                )}
                {isLocked && (
                  <div className="mt-auto text-[10px] text-slate-500 font-medium">Complete Race {idx} first</div>
                )}
              </div>
            );
          })}
        </div>

        {/* Career Ladder showing strictly locked higher tiers */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div className={`rounded-xl border p-4 flex items-center justify-between ${nextTierUnlocked ? 'bg-sky-500/10 border-sky-500/40' : 'bg-[#0b1019] border-slate-800/70 opacity-75'}`}>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">Tier 2 · UCI ProSeries</div>
              <div className="font-display text-xl font-bold text-white">Tudor, Pinarello-Q36.5, Unibet Rose Rockets</div>
              <div className="text-xs text-slate-400">Unlock ProSeries races and sign ProTeam contracts next season.</div>
            </div>
            {nextTierUnlocked ? (
              <span className="text-xs font-bold text-sky-300 shrink-0">Unlocked</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-400 shrink-0">
                <Lock className="w-3.5 h-3.5" /> {TIER_THRESHOLDS.proteam} REP
              </span>
            )}
          </div>
          <div className={`rounded-xl border p-4 flex items-center justify-between ${wtUnlocked ? 'bg-yellow-500/10 border-yellow-500/40' : 'bg-[#0b1019] border-slate-800/70 opacity-75'}`}>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-yellow-400">Tier 3 · UCI WorldTour & Tour de France</div>
              <div className="font-display text-xl font-bold text-white">Pogačar, Vingegaard, Evenepoel, Van der Poel</div>
              <div className="text-xs text-slate-400">Earn your WorldTour license to race the 3-Stage Tour de France.</div>
            </div>
            {wtUnlocked ? (
              <span className="text-xs font-bold text-yellow-300 shrink-0">Unlocked</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-400 shrink-0">
                <Lock className="w-3.5 h-3.5" /> {TIER_THRESHOLDS.worldtour} REP
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Training Workouts + Recent History */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 space-y-3">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Dumbbell className="w-5 h-5 text-emerald-400" />
            TRAINING DAYS BETWEEN RACES (3D ERG WORKOUTS)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {WORKOUT_CATALOG.map((wo) => {
              const icon =
                wo.category === 'sprint' ? (
                  <Zap className="w-4 h-4 text-emerald-400" />
                ) : wo.category === 'vo2' ? (
                  <Flame className="w-4 h-4 text-rose-400" />
                ) : wo.category === 'recovery' ? (
                  <BatteryCharging className="w-4 h-4 text-sky-400" />
                ) : (
                  <Activity className="w-4 h-4 text-yellow-400" />
                );
              return (
                <div
                  key={wo.id}
                  className="rounded-xl bg-[#0e1522] border border-slate-800 p-4 flex flex-col gap-2.5 hover:border-emerald-400/40 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    {icon}
                    <span className="text-[11px] font-mono text-slate-400">{wo.estMinutes} min</span>
                  </div>
                  <div>
                    <div className="font-semibold text-white text-sm">{wo.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{wo.description}</div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                    <span className="text-emerald-400 font-medium">+{wo.skillXp} Skill XP</span>
                    <span className={wo.freshnessDelta >= 0 ? 'text-sky-400' : 'text-amber-400'}>
                      {wo.freshnessDelta >= 0 ? `+${wo.freshnessDelta}%` : `${wo.freshnessDelta}%`} Fresh
                    </span>
                  </div>
                  <button
                    onClick={() => onStartWorkout(wo)}
                    className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-xs font-semibold text-slate-200 transition-colors"
                  >
                    Start Workout
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-400" />
            RECENT RESULTS
          </h2>
          <div className="rounded-2xl bg-[#0e1522] border border-slate-800 divide-y divide-slate-800/80 max-h-[360px] overflow-y-auto">
            {career.history.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No completed races yet. Start Race 1 on your Continental calendar!
              </div>
            ) : (
              career.history.slice(0, 8).map((h) => (
                <div key={h.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">{h.stageName}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {formatTime(h.timeSec)} · {h.avgWatts} W avg · +{h.earnedRep} REP
                    </div>
                  </div>
                  <div
                    className={`font-display text-2xl font-extrabold tabular-nums ${
                      h.position === 1
                        ? 'text-yellow-400'
                        : h.position <= 3
                        ? 'text-emerald-400'
                        : h.position <= 10
                        ? 'text-sky-400'
                        : 'text-slate-300'
                    }`}
                  >
                    P{h.position}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
