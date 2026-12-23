import React from 'react';
import {
  Activity,
  Award,
  BatteryCharging,
  Calendar,
  ChevronRight,
  Dumbbell,
  Flag,
  Flame,
  Lock,
  Mountain,
  Trophy,
  Zap,
} from 'lucide-react';
import { CareerState, StageDefinition, WorkoutDefinition } from '../types/game';
import { STAGES, TDF_MINI_TOUR_STAGES, getStageById } from '../data/stages';
import { WORKOUT_CATALOG } from '../data/workouts';
import { getTeamById } from '../data/teamsAndRiders';
import { getNextTierProgress } from '../engine/career';
import { getDistanceScaleFactor } from '../data/stages';
import { ElevationProfile } from './ElevationProfile';
import { formatRole, formatTierLabel, formatTime } from '../utils/format';

interface CareerHubViewProps {
  career: CareerState;
  onSelectStage: (stage: StageDefinition) => void;
  onStartMiniTour: () => void;
  onStartWorkout: (workout: WorkoutDefinition) => void;
  onRestDay: () => void;
  onNavigate: (view: 'contracts' | 'garage' | 'calibration') => void;
}

export const CareerHubView: React.FC<CareerHubViewProps> = ({
  career,
  onSelectStage,
  onStartMiniTour,
  onStartWorkout,
  onRestDay,
  onNavigate,
}) => {
  const team = getTeamById(career.teamId);
  const progress = getNextTierProgress(career.reputation);
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);

  const stageUnlocked = (s: StageDefinition): boolean => {
    if (s.tier === 'continental') return true;
    if (s.tier === 'proteam') return career.reputation >= 120;
    return career.reputation >= 340;
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Hero Dashboard Card */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#101929] via-[#0e1522] to-[#0b1019] p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="px-2.5 py-1 rounded-md text-xs font-extrabold uppercase tracking-wider border border-white/10"
              style={{ backgroundColor: team.kit.primary, color: team.kit.primary === '#f8fafc' ? '#0f172a' : '#ffffff' }}
            >
              {team.code}
            </div>
            <span className="text-xs font-semibold text-slate-400">
              Season {career.seasonNumber} · Day {career.seasonDay}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
              {formatRole(career.role)}
            </span>
            {!career.calibrated && (
              <button
                onClick={() => onNavigate('calibration')}
                className="text-xs px-2.5 py-0.5 rounded-full bg-yellow-400/20 border border-yellow-400/40 text-yellow-300 font-semibold hover:bg-yellow-400/30"
              >
                Calibrate 20m / 6s Power →
              </button>
            )}
          </div>

          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-wide leading-none">
              {career.riderName.toUpperCase()}
            </h1>
            <p className="text-slate-400 text-sm mt-1.5">
              Riding for <span className="text-white font-semibold">{team.name}</span> · {formatTierLabel(team.tier)} · {team.bikeBrand} Bikes
            </p>
          </div>

          {/* UCI Tier Promotion Bar */}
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

        {/* Career Telemetry Grid */}
        <div className="grid grid-cols-2 gap-3 tabular-nums">
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" /> Freshness
            </div>
            <div className={`font-mono text-2xl font-bold mt-1 ${career.freshness >= 75 ? 'text-emerald-400' : career.freshness >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
              {career.freshness}%
            </div>
            <button
              onClick={onRestDay}
              className="text-[11px] text-sky-400 hover:text-sky-300 font-medium mt-0.5"
            >
              Take Rest Day (+22%) →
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
            <button
              onClick={() => onNavigate('garage')}
              className="text-[11px] text-slate-300 hover:text-white mt-0.5"
            >
              Upgrade Skills →
            </button>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500">Team Budget</div>
            <div className="font-mono text-xl font-bold text-emerald-400 mt-1">€{career.cash.toLocaleString()}</div>
            <button
              onClick={() => onNavigate('garage')}
              className="text-[11px] text-slate-300 hover:text-white mt-0.5"
            >
              Open 3D Garage →
            </button>
          </div>
        </div>
      </div>

      {/* Tour de France 3-Stage Mini-Tour Spotlight */}
      <div className="rounded-2xl border border-yellow-400/35 bg-gradient-to-r from-yellow-500/15 via-[#101929] to-[#0e1522] p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-yellow-400">
            <Award className="w-4 h-4" /> Tour de France — 3-Stage Mini-Tour
          </div>
          <h2 className="font-display text-3xl font-extrabold text-white tracking-wide">
            CHRONO TT · GRAND BOULEVARD · ALPE D'HUEZ
          </h2>
          <p className="text-xs text-slate-300">
            {career.miniTour?.active
              ? `In progress: Stage ${career.miniTour.currentStageIdx + 1} of 3 (${getStageById(career.miniTour.stageIds[career.miniTour.currentStageIdx]).name})`
              : 'Battle Tadej Pogačar, Jonas Vingegaard & Remco Evenepoel across Yellow, Green, and Polka-Dot classifications.'}
          </p>
        </div>
        <button
          onClick={() => {
            if (career.miniTour?.active) {
              onSelectStage(getStageById(career.miniTour.stageIds[career.miniTour.currentStageIdx]));
            } else {
              onStartMiniTour();
            }
          }}
          className="shrink-0 px-5 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-xl font-extrabold tracking-wide flex items-center gap-2 shadow-lg shadow-yellow-400/20"
        >
          <Flag className="w-5 h-5" />
          {career.miniTour?.active
            ? `CONTINUE STAGE ${career.miniTour.currentStageIdx + 1}`
            : 'ENTER TOUR DE FRANCE'}
        </button>
      </div>

      {/* Race Calendar */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Calendar className="w-5 h-5 text-yellow-400" />
            SIGNATURE RACE CALENDAR
          </h2>
          <span className="text-xs text-slate-400">
            All stages open to try · Career Rep unlocks official progression
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {STAGES.map((stage) => {
            const unlocked = stageUnlocked(stage);
            const isNextTour =
              career.miniTour?.active &&
              career.miniTour.stageIds[career.miniTour.currentStageIdx] === stage.id;
            return (
              <div
                key={stage.id}
                className={`rounded-2xl border bg-[#0e1522] p-4 flex flex-col gap-3 transition-all hover:border-yellow-400/50 ${
                  isNextTour ? 'border-yellow-400/70' : 'border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          stage.tier === 'worldtour'
                            ? 'bg-yellow-400/20 text-yellow-300'
                            : stage.tier === 'proteam'
                            ? 'bg-sky-400/20 text-sky-300'
                            : 'bg-emerald-400/20 text-emerald-300'
                        }`}
                      >
                        {formatTierLabel(stage.tier)}
                      </span>
                      {stage.format === 'tt' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-500/20 text-purple-300">
                          TT
                        </span>
                      )}
                      {TDF_MINI_TOUR_STAGES.includes(stage.id) && (
                        <span className="text-[10px] font-semibold text-yellow-400">
                          TdF Stage {stage.tourStageNumber}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white mt-1 leading-tight">
                      {stage.name}
                    </h3>
                    <div className="text-xs text-slate-400">{stage.subtitle}</div>
                  </div>
                  {!unlocked && (
                    <span
                      className="text-[10px] inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-slate-300"
                      title="You can still ride this stage as a wildcard test!"
                    >
                      <Lock className="w-3 h-3" /> Wildcard
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-950/80 border border-slate-800/80 p-2">
                  <ElevationProfile stage={stage} scaleFactor={scaleFactor} height={74} compact />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                  <div className="bg-slate-900/70 rounded-lg py-1.5">
                    <div className="text-slate-500">Dist</div>
                    <div className="font-mono font-bold text-white">
                      {(stage.baseDistanceKm * scaleFactor).toFixed(1)} km
                    </div>
                  </div>
                  <div className="bg-slate-900/70 rounded-lg py-1.5">
                    <div className="text-slate-500 flex items-center justify-center gap-0.5">
                      <Mountain className="w-3 h-3" /> Elev
                    </div>
                    <div className="font-mono font-bold text-white">
                      +{Math.round(stage.elevationGainM * scaleFactor)} m
                    </div>
                  </div>
                  <div className="bg-slate-900/70 rounded-lg py-1.5">
                    <div className="text-slate-500">Duration</div>
                    <div className="font-mono font-bold text-slate-200">
                      {career.distanceScale === 'quick'
                        ? '5–12 min'
                        : career.distanceScale === 'extended'
                        ? stage.estMinutesExtended
                        : stage.estMinutesStandard}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => onSelectStage(stage)}
                  className="mt-auto w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-yellow-400 hover:text-slate-950 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-all"
                >
                  Open Race Briefing <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Training Workouts + Recent History */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 space-y-3">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Dumbbell className="w-5 h-5 text-emerald-400" />
            TRAINING DAYS (3D ERG WORKOUTS)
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

        {/* Recent Results */}
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-400" />
            RECENT RESULTS
          </h2>
          <div className="rounded-2xl bg-[#0e1522] border border-slate-800 divide-y divide-slate-800/80 max-h-[360px] overflow-y-auto">
            {career.history.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No completed races yet. Pick a stage on the calendar to make your 2026 pro debut!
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
