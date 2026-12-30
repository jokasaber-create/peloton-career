import React from 'react';
import { PaceState } from '../../engine/pacing';
import { PaceHud } from './hudState';

const STATE: Record<PaceState, { label: string; cls: string }> = {
  UNDER: { label: 'UNDER', cls: 'bg-sky-400 text-slate-950' },
  'ON PACE': { label: 'ON PACE', cls: 'bg-emerald-400 text-slate-950' },
  OVER: { label: 'OVER', cls: 'bg-rose-500 text-white' },
};

/** Target power for the climb or time trial, with a needle for where the legs are now. */
export const PaceStrip: React.FC<{ pace: PaceHud }> = ({ pace }) => (
  <div className="w-full max-w-2xl rounded-xl bg-slate-950/92 border border-slate-700 px-3 py-1.5 phone:py-1 flex phone:flex-wrap items-center gap-x-3 phone:gap-x-2 gap-y-1 tabular-nums whitespace-nowrap">
    <span className="phone:flex-1 text-[14px] phone:text-[13px] font-semibold text-slate-200">{pace.title}</span>
    <span className="font-mono text-2xl phone:text-xl font-extrabold text-white leading-none">
      {pace.lowW}–{pace.highW}
      <span className="text-sm text-slate-400 ml-0.5">W</span>
    </span>
    {/* On a phone the word says it, in one line instead of two */}
    <span className="phone:hidden relative flex-1 min-w-[80px] h-3 rounded-full bg-slate-800 overflow-hidden">
      <span className="absolute inset-y-0 left-[40%] w-[20%] bg-emerald-500/60" />
      <span className="absolute inset-y-0 w-1.5 -ml-[3px] bg-white rounded-full" style={{ left: `${pace.needle * 100}%` }} />
    </span>
    <span className={`w-24 phone:w-[70px] text-center rounded-md py-0.5 font-display text-xl phone:text-base phone:leading-none font-extrabold leading-none ${STATE[pace.state].cls}`}>
      {STATE[pace.state].label}
    </span>
  </div>
);
