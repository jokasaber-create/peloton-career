import React from 'react';
import { Check, Radio, Target } from 'lucide-react';
import { CoachObjective, TeamOrder } from '../../types/game';
import { EnergyState } from '../../engine/teamEnergy';
import { formatClockGap, formatKm, formatTime } from '../../utils/format';
import { HudState, TeammateRow } from './hudState';

/** In here only the sprint counts, so everything about the day as a whole steps aside. */
const SPRINT_FOCUS_M = 500;

const ENERGY_BAR_CLS: Record<EnergyState, string> = {
  FRESH: 'bg-emerald-400',
  OK: 'bg-lime-300',
  TIRED: 'bg-amber-400',
  EMPTY: 'bg-rose-500',
};

const ORDERS: ReadonlyArray<readonly [TeamOrder, string, string]> = [
  ['sit_in', 'Sit In', 'bg-sky-400 text-slate-950'],
  ['chase', 'Chase', 'bg-emerald-400 text-slate-950'],
  ['leadout', 'Leadout', 'bg-yellow-400 text-slate-950'],
  ['attack', 'Attack', 'bg-orange-400 text-slate-950'],
];

const ACTIVE_JOBS = new Set(['PULLING', 'IN BREAK', 'LEADOUT', 'ATTACKING', 'HELPING YOU']);

const Objectives: React.FC<{ objectives: CoachObjective[] }> = ({ objectives }) => {
  const open = objectives.filter((o) => !o.completed);
  const doneCount = objectives.length - open.length;
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-2.5 py-2 space-y-1.5">
      {open.map((o) => (
        <div key={o.id} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="font-semibold text-white flex items-center gap-1 min-w-0">
              <Target className="w-3 h-3 shrink-0 text-yellow-400" />
              <span className="truncate">{o.title}</span>
            </span>
            <span className="font-mono text-[12px] text-slate-300 shrink-0 whitespace-nowrap">{o.currentDisplay}</span>
          </div>
          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-yellow-400 transition-all" style={{ width: `${Math.round(o.progress * 100)}%` }} />
          </div>
        </div>
      ))}
      {doneCount > 0 && (
        <div className="flex items-center gap-1 text-[12px] font-semibold text-emerald-300">
          <Check className="w-3.5 h-3.5" />
          {open.length === 0 ? 'All objectives done' : `${doneCount} done`}
        </div>
      )}
    </div>
  );
};

const TeamPanel: React.FC<{
  order: TeamOrder;
  onOrder: (order: TeamOrder) => void;
  mates: TeammateRow[];
  isCompact: boolean;
}> = ({ order, onOrder, mates, isCompact }) => {
  // On a small screen only those with a job get a line; the others are one bar each
  const rows = isCompact ? mates.filter((m) => ACTIVE_JOBS.has(m.job)) : mates;
  const idle = isCompact ? mates.filter((m) => !ACTIVE_JOBS.has(m.job)) : [];
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 p-2 shadow-lg space-y-1.5 tabular-nums">
      <div className="flex items-center gap-1">
        <Radio className="w-3.5 h-3.5 text-sky-400 shrink-0 mr-0.5" />
        {ORDERS.map(([ord, label, activeCls], i) => (
          <button
            key={ord}
            onClick={() => onOrder(ord)}
            className={`min-h-8 px-2 py-1 rounded-md text-[12px] font-bold whitespace-nowrap ${
              order === ord ? activeCls : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {i + 1} {label}
          </button>
        ))}
      </div>
      {rows.length > 0 && !isCompact && (
        <div className="flex items-center justify-end gap-3 text-[11px] text-slate-400 leading-none">
          <span className="flex items-center gap-1"><span className="w-3 h-[5px] rounded-full bg-emerald-500" />Engine</span>
          <span className="flex items-center gap-1"><span className="w-3 h-[4px] rounded-full bg-violet-400" />Punch</span>
        </div>
      )}
      {rows.map((m) => (
        <div key={m.id} className="flex items-center gap-1.5 whitespace-nowrap text-[13px] leading-tight">
          <span className="w-[96px] truncate font-semibold text-sky-200">{m.lastName}</span>
          <span className="flex-1 min-w-[72px] space-y-[3px]" title={`Engine ${m.enginePct}%, punch ${m.punchPct}%`}>
            <span className="block h-[6px] rounded-full bg-slate-800 overflow-hidden">
              <span className={`block h-full rounded-full ${ENERGY_BAR_CLS[m.state]}`} style={{ width: `${m.enginePct}%` }} />
            </span>
            <span className="block h-[4px] rounded-full bg-slate-800 overflow-hidden">
              <span className={`block h-full rounded-full ${m.punchPct < 25 ? 'bg-rose-400' : 'bg-violet-400'}`} style={{ width: `${m.punchPct}%` }} />
            </span>
          </span>
          <span
            className={`w-[84px] text-right text-[11px] font-bold ${ACTIVE_JOBS.has(m.job) ? 'text-white' : 'text-slate-400'}`}
          >
            {m.job}
          </span>
        </div>
      ))}
      {idle.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <span>Resting</span>
          {idle.map((m) => (
            <span key={m.id} className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
              <span className={`block h-full ${ENERGY_BAR_CLS[m.state]}`} style={{ width: `${m.energyPct}%` }} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

interface RaceLeftColumnProps {
  hud: HudState;
  mode: 'race' | 'workout' | 'calibration';
  title: string;
  isCompact: boolean;
  teamOrder: TeamOrder;
  onOrder: (order: TeamOrder) => void;
}

export const RaceLeftColumn: React.FC<RaceLeftColumnProps> = ({ hud, mode, title, isCompact, teamOrder, onOrder }) => {
  if (mode !== 'race') {
    return (
      <div className="rounded-xl bg-slate-950/92 border border-slate-700/70 p-3 tabular-nums shadow-xl">
        <span className="text-[12px] uppercase text-emerald-400 block font-semibold">{title}</span>
        <span className="font-mono text-2xl font-bold text-white">{formatTime(hud.elapsedSec)}</span>
      </div>
    );
  }
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  const isSprintFocus = leftM < SPRINT_FOCUS_M;
  return (
    <>
      <div className="rounded-xl bg-slate-950/92 border border-slate-700/70 p-3 tabular-nums shadow-xl min-w-[250px]">
        <div className="flex items-end justify-between gap-4">
          <div className="font-display font-extrabold text-yellow-400 text-5xl leading-[0.85]">
            P{hud.player.position}
            <span className="font-sans font-normal text-xs text-slate-400 ml-1">/ {hud.riderCount}</span>
          </div>
          <div className="text-right">
            <span className="text-[12px] uppercase text-slate-400 block">To Finish</span>
            <span
              className={`font-mono text-3xl font-bold leading-none ${
                leftM < 300 ? 'text-rose-400' : leftM < 999.5 ? 'text-yellow-400' : 'text-white'
              }`}
            >
              {leftM < 999.5 ? Math.round(leftM) : formatKm(leftM)}
              <span className="text-xs text-slate-400 ml-0.5">{leftM < 999.5 ? 'm' : 'km'}</span>
            </span>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[13px] font-mono whitespace-nowrap">
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
            {hud.player.groupLabel === 'Peloton' && hud.pelotonPaceLabel
              ? `Peloton · ${hud.pelotonPaceLabel}`
              : hud.player.groupLabel}
          </span>
          <span className="text-yellow-300 text-xl font-extrabold leading-none">
            {formatClockGap(Math.abs(hud.player.gapToLeaderSec), hud.player.gapToLeaderSec < 0 ? '-' : '+')}
          </span>
          <span className="text-slate-400">{formatTime(hud.elapsedSec)}</span>
        </div>
        {hud.nextLineLabel && hud.nextLineType !== 'flamme' && (
          <div className="mt-1.5 text-[12px] text-emerald-300 font-semibold flex items-center justify-between gap-3">
            <span className="truncate">Next: {hud.nextLineLabel}</span>
            <span className="font-mono whitespace-nowrap">
              {hud.nextLineDistM < 999.5 ? `${Math.max(0, Math.round(hud.nextLineDistM))} m` : `${formatKm(hud.nextLineDistM)} km`}
            </span>
          </div>
        )}
      </div>
      {!isSprintFocus && hud.objectives.length > 0 && <Objectives objectives={hud.objectives} />}
      {!isSprintFocus && hud.teammates.length > 0 && (
        <TeamPanel order={teamOrder} onOrder={onOrder} mates={hud.teammates} isCompact={isCompact} />
      )}
    </>
  );
};
