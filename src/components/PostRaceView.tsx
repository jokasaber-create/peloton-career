import React from 'react';
import {
  Activity,
  Award,
  BatteryCharging,
  CheckCircle2,
  ChevronRight,
  Flag,
  Flame,
  Gauge,
  Shield,
  Trophy,
  Wind,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  CareerState,
  CoachObjective,
  RaceResultEntry,
  RaceResultRecord,
  StageDefinition,
} from '../types/game';
import { rankTourGc } from '../engine/career';
import { formatGap, formatTime } from '../utils/format';

interface PostRaceViewProps {
  stage: StageDefinition;
  career: CareerState;
  results: RaceResultEntry[];
  objectives: CoachObjective[];
  record: RaceResultRecord;
  onContinue: () => void;
  onNextTourStage?: () => void;
  onOpenGarage?: () => void;
  nextActionLabel?: string;
  onNextAction?: () => void;
}

export const PostRaceView: React.FC<PostRaceViewProps> = ({
  stage,
  career,
  results,
  objectives,
  record,
  onContinue,
  onNextTourStage,
  onOpenGarage,
  nextActionLabel,
  onNextAction,
}) => {
  const player = results.find((r) => r.isPlayer) ?? results[0];

  // Whole-second times and gaps that add up in the table
  const winnerSec = Math.round(results[0].timeSec);
  const gapTo = (r: RaceResultEntry) => formatGap(Math.round(r.timeSec) - winnerSec);

  const tourStandings = career.miniTour?.stageIds.includes(stage.id) ? rankTourGc(career.miniTour) : [];
  const gcRows = tourStandings.map((s, idx) => ({ s, idx })).filter(({ s, idx }) => idx < 8 || s.isPlayer);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Podium Banner */}
      <div className="rounded-2xl border border-yellow-400/35 bg-gradient-to-br from-[#141e30] via-[#0e1522] to-[#0a0f18] p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-yellow-400">
            <Flag className="w-4 h-4" /> Stage Classification · {stage.name}
          </div>
          <h1 className="font-display text-5xl sm:text-6xl font-extrabold text-white tracking-wide">
            {player.position === 1 ? 'VICTORY!' : `FINISHED P${player.position}`}
          </h1>
          <div className="text-sm text-slate-300 tabular-nums">
            Time <span className="font-mono text-white font-semibold">{formatTime(player.timeSec)}</span> · Gap{' '}
            <span className="font-mono text-yellow-400 font-semibold">{gapTo(player)}</span> · Avg{' '}
            <span className="font-mono text-emerald-400 font-semibold">
              {(player.avgWatts / Math.max(1, career.calibration.weightKg)).toFixed(2)} W/kg
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0 tabular-nums text-center">
          <div className="px-4 py-3 rounded-xl bg-slate-950/90 border border-sky-500/30">
            <div className="text-[10px] uppercase text-slate-400">Skill Pts</div>
            <div className="font-mono text-2xl font-bold text-sky-400">+{record.earnedSp}</div>
          </div>
          <div className="px-4 py-3 rounded-xl bg-slate-950/90 border border-emerald-500/30">
            <div className="text-[10px] uppercase text-slate-400">Prize + Fee</div>
            <div className="font-mono text-2xl font-bold text-emerald-400">+€{record.earnedCash}</div>
          </div>
          <div className="px-4 py-3 rounded-xl bg-slate-950/90 border border-yellow-500/30">
            <div className="text-[10px] uppercase text-slate-400">Reputation</div>
            <div className="font-mono text-2xl font-bold text-yellow-400">+{record.earnedRep}</div>
          </div>
        </div>
      </div>

      {/* Ride Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3 flex flex-col gap-0.5">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-yellow-400" /> Avg Speed
          </div>
          <div className="font-mono text-xl font-bold text-white">
            {record.avgSpeedKmh !== undefined ? record.avgSpeedKmh.toFixed(1) : '--'}{' '}
            {record.avgSpeedKmh !== undefined && (
              <span className="text-xs text-slate-400">km/h</span>
            )}
          </div>
        </div>
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3 flex flex-col gap-0.5">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" /> Avg Power
          </div>
          <div className="font-mono text-xl font-bold text-emerald-400">
            {player.avgWatts} <span className="text-xs text-slate-400">W</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3 flex flex-col gap-0.5">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" /> Max Sprint
          </div>
          <div className="font-mono text-xl font-bold text-amber-300">
            {record.maxWatts} <span className="text-xs text-slate-400">W</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3 flex flex-col gap-0.5">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-rose-400" /> Total Work
          </div>
          <div className="font-mono text-xl font-bold text-white">
            {record.workKj !== undefined ? record.workKj : '--'}{' '}
            {record.workKj !== undefined && <span className="text-xs text-slate-400">kJ</span>}
          </div>
        </div>
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3 flex flex-col gap-0.5 col-span-2 sm:col-span-1">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-sky-400" /> Avg Draft
          </div>
          <div className="font-mono text-xl font-bold text-sky-400">
            {record.avgDraftPct !== undefined ? `${record.avgDraftPct}%` : '--'}
          </div>
        </div>
      </div>

      {/* Progression Breakdown Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3.5 flex flex-col gap-1">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-sky-400" /> Manager Trust
          </div>
          <div className="flex items-baseline gap-2">
            <span
              className={`font-mono text-xl font-bold ${
                (record.trustDelta ?? 0) > 0
                  ? 'text-emerald-400'
                  : (record.trustDelta ?? 0) < 0
                  ? 'text-rose-400'
                  : 'text-slate-300'
              }`}
            >
              {(record.trustDelta ?? 0) >= 0 ? `+${record.trustDelta ?? 0}` : record.trustDelta}
            </span>
            <span className="text-xs font-mono text-slate-400">{career.managerTrust ?? 55}/100</span>
          </div>
          {record.promotedToLeader && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-yellow-400 text-slate-950 text-[10px] font-extrabold uppercase tracking-wide w-fit mt-0.5">
              <Award className="w-3 h-3" /> PROMOTED TO PROTECTED LEADER
            </span>
          )}
        </div>

        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3.5 flex flex-col gap-1">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-yellow-400" /> Season Points
          </div>
          <div className="font-mono text-xl font-bold text-yellow-300">
            +{record.seasonPointsEarned ?? 0} <span className="text-xs text-slate-400">PTS</span>
          </div>
          <div className="text-[11px] text-slate-400">Top-15 UCI classification</div>
        </div>

        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3.5 flex flex-col gap-1">
          <div className="text-[10px] uppercase text-slate-400">Objective Bonus</div>
          <div className="font-mono text-sm font-bold text-emerald-300 leading-tight mt-0.5">
            +{record.objSp ?? 0} SP · +€{record.objCash ?? 0} · +{record.objRep ?? 0} REP
          </div>
          <div className="text-[11px] text-slate-400">
            {record.objectivesCompleted.length} of {objectives.length} completed
          </div>
        </div>

        <div className="rounded-xl bg-[#0e1522] border border-slate-800 p-3.5 flex flex-col gap-1">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <BatteryCharging className="w-3.5 h-3.5 text-amber-400" /> Freshness
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-amber-300">
              {(record.freshnessDelta ?? 0) >= 0 ? `+${record.freshnessDelta ?? 0}` : record.freshnessDelta}%
            </span>
            <span className="text-xs font-mono text-slate-400">Now {career.freshness}%</span>
          </div>
          <div className="text-[11px] text-slate-400">
            Fitness {(record.fitnessDelta ?? 0) >= 0 ? `+${record.fitnessDelta ?? 0}` : record.fitnessDelta} → {career.fitness ?? 62}%
          </div>
        </div>
      </div>

      {/* Coach Objectives Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {objectives.map((obj) => (
          <div
            key={obj.id}
            className={`rounded-xl border p-4 flex items-center justify-between gap-4 ${
              obj.completed
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-[#0e1522] border-slate-800'
            }`}
          >
            <div className="flex items-start gap-3">
              {obj.completed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold text-white text-sm">{obj.title}</div>
                <div className="text-xs text-slate-400">{obj.description}</div>
              </div>
            </div>
            <div className="text-right font-mono text-xs shrink-0">
              {obj.completed ? (
                <span className="text-emerald-300 font-bold">
                  +{obj.rewardSp} SP · +€{obj.rewardCash} · +{obj.rewardRep} REP
                </span>
              ) : (
                <span className="text-slate-500">Missed</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Full Results Table + Optional Tour GC */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-[#0e1522] border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-yellow-400" />
            <h2 className="font-display text-xl font-bold text-white">OFFICIAL STAGE RESULTS</h2>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="sticky top-0 bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Pos</th>
                  <th className="py-2.5 px-3">Rider</th>
                  <th className="py-2.5 px-3">Team</th>
                  <th className="py-2.5 px-3 text-right">Time</th>
                  <th className="py-2.5 px-4 text-right">Gap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {results.map((r) => (
                  <tr
                    key={r.riderId}
                    className={
                      r.isPlayer
                        ? 'bg-yellow-400/15 font-semibold text-white'
                        : r.isTeammate
                        ? 'bg-sky-500/5 text-slate-200'
                        : 'text-slate-300'
                    }
                  >
                    <td className="py-2 px-4 font-mono font-bold">P{r.position}</td>
                    <td className="py-2 px-3">{r.name} {r.isPlayer && <span className="text-[10px] text-yellow-400 ml-1">(YOU)</span>}</td>
                    <td className="py-2 px-3 font-mono text-slate-400">{r.teamCode}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatTime(r.timeSec)}</td>
                    <td className="py-2 px-4 text-right font-mono text-slate-400">{gapTo(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          {tourStandings.length > 0 && (
            <div className="rounded-2xl bg-[#0e1522] border border-yellow-400/35 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
                <Award className="w-4 h-4 text-yellow-400" />
                <h2 className="font-display text-xl font-bold text-yellow-400">GC STANDINGS</h2>
              </div>
              <div className="divide-y divide-slate-800/60 text-xs tabular-nums">
                {gcRows.map(({ s, idx }) => (
                  <div
                    key={s.riderId}
                    className={`px-4 py-2 flex items-center justify-between gap-3 ${
                      idx > 8 ? 'border-t-2 border-slate-700' : ''
                    } ${s.isPlayer ? 'bg-yellow-400/15 text-white font-semibold' : 'text-slate-300'}`}
                  >
                    <span>
                      <span className="font-mono text-slate-500 mr-2">{idx + 1}.</span>
                      {s.name}
                      {s.isPlayer && <span className="text-[10px] text-yellow-400 ml-1">(YOU)</span>}
                    </span>
                    <span className="font-mono">
                      {idx === 0 ? formatTime(s.gcTimeSec) : formatGap(Math.round(s.gcTimeSec) - Math.round(tourStandings[0].gcTimeSec))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {onNextAction && nextActionLabel ? (
              <button
                onClick={onNextAction}
                className="w-full py-3.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-lg"
              >
                {nextActionLabel} <ChevronRight className="w-5 h-5" />
              </button>
            ) : career.miniTour?.active && onNextTourStage ? (
              <button
                onClick={onNextTourStage}
                className="w-full py-3.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-lg"
              >
                NEXT TOUR STAGE <ChevronRight className="w-5 h-5" />
              </button>
            ) : null}
            {onOpenGarage && (career.skillPoints >= 10 || career.cash >= 1000) && (
              <button
                onClick={onOpenGarage}
                className="w-full py-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-semibold text-sm border border-sky-400/40 flex items-center justify-center gap-2"
              >
                <Wrench className="w-4 h-4" /> Open 3D Garage / Skills
              </button>
            )}
            <button
              onClick={onContinue}
              className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700"
            >
              Return to Season Calendar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
