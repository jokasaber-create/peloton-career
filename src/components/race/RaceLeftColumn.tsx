import React, { useRef } from 'react';
import { Check, Target } from 'lucide-react';
import { CoachObjective, TeamOrder } from '../../types/game';
import { escortUntilM } from '../../engine/pelotonAI';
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

const ORDERS: ReadonlyArray<readonly [TeamOrder, string, string, string]> = [
  ['sit_in', 'Sit In', 'Q', 'bg-sky-400 text-slate-950'],
  ['chase', 'Chase', 'W', 'bg-emerald-400 text-slate-950'],
  ['leadout', 'Leadout', 'E', 'bg-yellow-400 text-slate-950'],
  ['attack', 'Attack', 'R', 'bg-orange-400 text-slate-950'],
];

const ACTIVE_JOBS = new Set(['PULLING', 'IN BREAK', 'LEADOUT', 'ATTACKING', 'HELPING YOU', 'BRINGS YOU UP']);

/** The bonus has the screen for this long at the start and each time it moves on. */
const BONUS_SHOW_SEC = 10;

/** Only the job that counts, and the bonus for a moment when something happens to it. */
const MainObjective: React.FC<{ objectives: CoachObjective[]; elapsedSec: number }> = ({ objectives, elapsedSec }) => {
  const seen = useRef(new Map<string, { step: string; untilSec: number }>());
  const main = objectives.find((o) => o.kind === 'primary' && !o.completed) ?? objectives.find((o) => !o.completed);
  const shown = objectives.filter((o) => {
    // Quarter steps, or a job counted in seconds would never leave the screen again
    const step = `${o.completed}|${Math.floor(o.progress * 4)}`;
    const last = seen.current.get(o.id);
    if (last?.step !== step) seen.current.set(o.id, { step, untilSec: elapsedSec + BONUS_SHOW_SEC });
    return o === main || elapsedSec < seen.current.get(o.id)!.untilSec;
  });
  if (shown.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-3 py-2 space-y-2">
      {shown.map((o) => (
        <div key={o.id} className="text-lg leading-snug">
          <div className={`font-semibold flex items-start gap-1.5 ${o.completed ? 'text-emerald-300' : 'text-white'}`}>
            {o.completed ? <Check className="w-5 h-5 mt-0.5 shrink-0" /> : <Target className="w-5 h-5 mt-0.5 shrink-0 text-yellow-400" />}
            <span>{o.title}</span>
          </div>
          {!o.completed && <div className="pl-6.5 text-slate-300 tabular-nums">{o.currentDisplay}</div>}
        </div>
      ))}
    </div>
  );
};

const Objectives: React.FC<{ objectives: CoachObjective[] }> = ({ objectives }) => {
  const open = objectives.filter((o) => !o.completed);
  const doneCount = objectives.length - open.length;
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-2.5 py-2 space-y-1.5">
      {open.map((o) => (
        <div key={o.id} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-base">
            <span className="font-semibold text-white flex items-center gap-1 min-w-0">
              <Target className="w-3 h-3 shrink-0 text-yellow-400" />
              <span className="truncate">{o.title}</span>
            </span>
            <span className="font-mono text-sm text-slate-300 shrink-0 whitespace-nowrap">{o.currentDisplay}</span>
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
  isFull: boolean;
  isMoveUp: boolean;
}> = ({ order, onOrder, mates, isCompact, isFull, isMoveUp }) => {
  // Only those with a job get a line; the full view shows them all, or one bar each on a small screen
  const rows = isCompact || !isFull ? mates.filter((m) => ACTIVE_JOBS.has(m.job)) : mates;
  const idle = isCompact && isFull ? mates.filter((m) => !ACTIVE_JOBS.has(m.job)) : [];
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 p-2 shadow-lg space-y-1.5 tabular-nums">
      <div className="flex items-center gap-1">
        {ORDERS.map(([ord, label, altKey, activeCls], i) => (
          <button
            key={ord}
            type="button"
            title={`${ord === 'leadout' && isMoveUp ? 'Move up' : label} (${i + 1} or ${altKey})`}
            onClick={() => onOrder(ord)}
            className={`min-h-8 px-2 py-1 rounded-md text-[14px] font-bold whitespace-nowrap flex items-center gap-1 ${
              order === ord ? activeCls : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <span className={`font-mono text-[11px] ${order === ord ? 'text-slate-900/75' : 'text-slate-400'}`}>
              {i + 1}/{altKey}
            </span>
            <span>{ord === 'leadout' && isMoveUp ? 'Move up' : label}</span>
          </button>
        ))}
      </div>
      {rows.map((m) => (
        <div key={m.id} className="flex items-center gap-2 whitespace-nowrap text-base leading-tight">
          <span className="w-[108px] truncate font-semibold text-sky-200">{m.lastName}</span>
          <span className="flex-1 min-w-[60px] space-y-[3px]" title={`Engine ${m.enginePct}%, punch ${m.punchPct}%`}>
            <span className="block h-[6px] rounded-full bg-slate-800 overflow-hidden">
              <span className={`block h-full rounded-full ${ENERGY_BAR_CLS[m.state]}`} style={{ width: `${m.enginePct}%` }} />
            </span>
            <span className="block h-[4px] rounded-full bg-slate-800 overflow-hidden">
              <span className={`block h-full rounded-full ${m.punchPct < 25 ? 'bg-rose-400' : 'bg-violet-400'}`} style={{ width: `${m.punchPct}%` }} />
            </span>
          </span>
          <span
            className={`w-[104px] text-right text-[13px] font-bold ${ACTIVE_JOBS.has(m.job) ? 'text-white' : 'text-slate-400'}`}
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
  isFull: boolean;
  teamOrder: TeamOrder;
  onOrder: (order: TeamOrder) => void;
}

export const RaceLeftColumn: React.FC<RaceLeftColumnProps> = ({ hud, mode, title, isCompact, isFull, teamOrder, onOrder }) => {
  if (mode !== 'race') {
    return (
      <div className="rounded-xl bg-slate-950/92 border border-slate-700/70 p-3 tabular-nums shadow-xl">
        <span className="text-base text-emerald-400 block font-semibold">{title}</span>
        <span className="font-mono text-4xl font-bold text-white">{formatTime(hud.elapsedSec)}</span>
      </div>
    );
  }
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  // The pill in the middle of the screen gives the gap to the break already
  const isGapOnPill = !hud.situation && hud.breakawayCount > 0;
  const isSprintFocus = leftM < SPRINT_FOCUS_M;
  return (
    <>
      <div className="rounded-xl bg-slate-950/92 border border-slate-700/70 p-3 tabular-nums shadow-xl min-w-[250px]">
        <div className="flex items-end justify-between gap-4">
          <div className="font-display font-extrabold text-yellow-400 text-5xl leading-[0.85]">
            P{hud.player.position}
            <span className="font-sans font-normal text-base text-slate-300 ml-1">/ {hud.riderCount}</span>
          </div>
          <div className="text-right">
            <span className="text-base text-slate-300 block leading-none mb-1">To finish</span>
            <span
              className={`font-mono text-[40px] font-bold leading-none ${
                leftM < 300 ? 'text-rose-400' : leftM < 999.5 ? 'text-yellow-400' : 'text-white'
              }`}
            >
              {leftM < 999.5 ? Math.round(leftM) : formatKm(leftM)}
              <span className="text-base text-slate-300 ml-0.5">{leftM < 999.5 ? 'm' : 'km'}</span>
            </span>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-base font-mono whitespace-nowrap">
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
            {hud.player.groupLabel === 'Peloton' && hud.pelotonPaceLabel
              ? `Peloton · ${hud.pelotonPaceLabel}`
              : hud.player.groupLabel}
          </span>
          {(isFull || !isGapOnPill) && (
            <span className="text-yellow-300 text-xl font-extrabold leading-none">
              {formatClockGap(Math.abs(hud.player.gapToLeaderSec), hud.player.gapToLeaderSec < 0 ? '-' : '+')}
            </span>
          )}
          <span className="text-slate-300">{formatTime(hud.elapsedSec)}</span>
        </div>
        {hud.nextLineLabel && hud.nextLineType !== 'flamme' && (
          <div className="mt-1.5 text-base text-emerald-300 font-semibold flex items-center justify-between gap-3">
            <span className="truncate">Next: {hud.nextLineLabel}</span>
            <span className="font-mono whitespace-nowrap">
              {hud.nextLineDistM < 999.5 ? `${Math.max(0, Math.round(hud.nextLineDistM))} m` : `${formatKm(hud.nextLineDistM)} km`}
            </span>
          </div>
        )}
      </div>
      {!isSprintFocus && hud.objectives.length > 0 && (isFull ? <Objectives objectives={hud.objectives} /> : <MainObjective objectives={hud.objectives} elapsedSec={hud.elapsedSec} />)}
      {!isSprintFocus && hud.teammates.length > 0 && (
        <TeamPanel order={teamOrder} onOrder={onOrder} mates={hud.teammates} isCompact={isCompact} isFull={isFull} isMoveUp={leftM > escortUntilM(hud.distanceTotalM)} />
      )}
    </>
  );
};
