import React from 'react';
import { Award, CheckCircle2, ChevronRight, Flag, Trophy, XCircle } from 'lucide-react';
import {
  CareerState,
  CoachObjective,
  RaceResultEntry,
  RaceResultRecord,
  StageDefinition,
} from '../types/game';
import { formatGap, formatTime } from '../utils/format';

interface PostRaceViewProps {
  stage: StageDefinition;
  career: CareerState;
  results: RaceResultEntry[];
  objectives: CoachObjective[];
  record: RaceResultRecord;
  onContinue: () => void;
  onNextTourStage?: () => void;
}

export const PostRaceView: React.FC<PostRaceViewProps> = ({
  stage,
  career,
  results,
  objectives,
  record,
  onContinue,
  onNextTourStage,
}) => {
  const player = results.find((r) => r.isPlayer) ?? results[0];

  const tourStandings = career.miniTour
    ? Object.values(career.miniTour.standings).sort((a, b) => a.gcTimeSec - b.gcTimeSec)
    : [];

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
            <span className="font-mono text-yellow-400 font-semibold">{formatGap(player.gapSec)}</span> · Avg Power{' '}
            <span className="font-mono text-emerald-400 font-semibold">{player.avgWatts} W</span>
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
                  +{obj.rewardSp} SP · +€{obj.rewardCash}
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
                    <td className="py-2 px-4 text-right font-mono text-slate-400">{formatGap(r.gapSec)}</td>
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
                {tourStandings.slice(0, 8).map((s, idx) => (
                  <div
                    key={s.riderId}
                    className={`px-4 py-2 flex items-center justify-between ${s.isPlayer ? 'bg-yellow-400/15 text-white font-semibold' : 'text-slate-300'}`}
                  >
                    <span>
                      <span className="font-mono text-slate-500 mr-2">{idx + 1}.</span>
                      {s.name}
                    </span>
                    <span className="font-mono">
                      {idx === 0 ? formatTime(s.gcTimeSec) : formatGap(s.gcTimeSec - tourStandings[0].gcTimeSec)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {career.miniTour?.active && onNextTourStage && (
              <button
                onClick={onNextTourStage}
                className="w-full py-3.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2"
              >
                NEXT TOUR STAGE <ChevronRight className="w-5 h-5" />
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
