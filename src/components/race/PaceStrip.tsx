import React from 'react';
import { PaceState } from '../../engine/pacing';
import { PaceHud } from './hudState';

const STATE: Record<PaceState, { label: string; cls: string }> = {
  UNDER: { label: 'UNDER', cls: 'bg-sky-400 text-slate-950' },
  'ON PACE': { label: 'ON PACE', cls: 'bg-emerald-400 text-slate-950' },
  OVER: { label: 'OVER', cls: 'bg-rose-500 text-white' },
};

const climbBarColor = (gradePct: number): string => {
  if (gradePct >= 8.5) return '#f43f5e';
  if (gradePct >= 5.5) return '#fb923c';
  if (gradePct >= 2.5) return '#facc15';
  return '#34d399';
};

const gradeBadgeCls = (gradePct: number): string => {
  if (gradePct >= 8.5) return 'bg-rose-500/25 border-rose-400/60 text-rose-300';
  if (gradePct >= 5.5) return 'bg-orange-500/25 border-orange-400/60 text-orange-300';
  if (gradePct >= 2.5) return 'bg-amber-400/20 border-amber-400/50 text-amber-300';
  return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300';
};

/** Target power for the climb or time trial, with a live TV climb bar and power needle. */
export const PaceStrip: React.FC<{ pace: PaceHud }> = ({ pace }) => (
  <div className="w-full max-w-2xl rounded-xl bg-slate-950/92 border border-slate-700 px-3 py-1.5 space-y-1.5 tabular-nums whitespace-nowrap">
    {pace.climb && (
      <div className="space-y-1 pb-1 border-b border-slate-800/90">
        <div className="flex items-center justify-between gap-3 text-[12px] font-mono">
          <span className="font-sans font-bold uppercase tracking-wider text-yellow-300 truncate">
            {pace.climb.name ?? 'CLIMB'}
          </span>
          <div className="flex items-center gap-2 shrink-0 text-slate-300">
            <span>
              {pace.climb.distLeftM < 1000
                ? `${pace.climb.distLeftM} m`
                : `${(pace.climb.distLeftM / 1000).toFixed(2)} km`}
            </span>
            <span className="text-slate-400">+{pace.climb.elevLeftM} m</span>
            <span className={`px-1.5 py-0.5 rounded border text-[11px] font-bold leading-none ${gradeBadgeCls(pace.climb.currentGradePct)}`}>
              {pace.climb.currentGradePct >= 0 ? '+' : ''}
              {pace.climb.currentGradePct.toFixed(1)}%
            </span>
          </div>
        </div>
        <svg viewBox="0 0 180 20" preserveAspectRatio="none" className="w-full h-5 block" aria-hidden>
          {pace.climb.bins.map((bin, i) => {
            const binPct = ((i + 0.5) / pace.climb!.bins.length) * 100;
            const barH = Math.max(3, Math.round(bin.elevFrac * 18));
            const ridden = binPct < pace.climb!.progressPct;
            return (
              <rect
                key={i}
                x={i * 10 + 0.6}
                y={20 - barH}
                width={8.8}
                height={barH}
                rx={1}
                fill={climbBarColor(bin.gradePct)}
                opacity={ridden ? 0.3 : 0.95}
              />
            );
          })}
          <line
            x1={(pace.climb.progressPct / 100) * 180}
            y1={0}
            x2={(pace.climb.progressPct / 100) * 180}
            y2={20}
            stroke="#facc15"
            strokeWidth={2}
          />
        </svg>
      </div>
    )}
    <div className="flex items-center gap-3">
      <span className="text-[13px] font-semibold text-slate-300">{pace.title}</span>
      <span className="font-mono text-2xl font-extrabold text-white leading-none">
        {pace.lowW}–{pace.highW}
        <span className="text-sm text-slate-400 ml-0.5">W</span>
      </span>
      <span className="relative flex-1 min-w-[80px] h-3 rounded-full bg-slate-800 overflow-hidden">
        <span className="absolute inset-y-0 left-[40%] w-[20%] bg-emerald-500/60" />
        <span className="absolute inset-y-0 w-1.5 -ml-[3px] bg-white rounded-full" style={{ left: `${pace.needle * 100}%` }} />
      </span>
      <span className={`w-24 text-center rounded-md py-0.5 font-display text-xl font-extrabold leading-none ${STATE[pace.state].cls}`}>
        {STATE[pace.state].label}
      </span>
    </div>
  </div>
);
