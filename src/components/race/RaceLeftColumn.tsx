import React, { useRef } from 'react';
import { Check, Target } from 'lucide-react';
import { CoachObjective, RiderAbilities, StageDefinition, TeamOrder } from '../../types/game';
import { roughRoadWord } from '../../data/stages';
import { escortUntilM } from '../../engine/pelotonAI';
import { EnergyState } from '../../engine/teamEnergy';
import { formatHrDisplay, getPowerZone } from '../../utils/format';
import { isAeroPosition } from '../../renderer/riderPose';
import { SHORT_UPRIGHT_HIDDEN } from '../../utils/hudLayout';
import { FreeRideCard } from './FreeRideCard';
import { HudState, TeammateRow } from './hudState';

/** In here only the sprint counts, so everything about the day as a whole steps aside. */
const SPRINT_FOCUS_M = 500;

/** The best of the sprint is only news once the legs have fallen off it. */
const PEAK_ABOVE_W = 15;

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

const ZONE_SEGMENTS: ReadonlyArray<{ label: string; maxRatio: number; color: string }> = [
  { label: 'Z1', maxRatio: 0.56, color: '#94a3b8' },
  { label: 'Z2', maxRatio: 0.76, color: '#38bdf8' },
  { label: 'Z3', maxRatio: 0.91, color: '#34d399' },
  { label: 'Z4', maxRatio: 1.06, color: '#facc15' },
  { label: 'Z5', maxRatio: 1.21, color: '#fb923c' },
  { label: 'Z6', maxRatio: Infinity, color: '#f43f5e' },
];

const ACTIVE_JOBS = new Set(['PULLING', 'IN BREAK', 'LEADOUT', 'ATTACKING', 'HELPING YOU', 'BRINGS YOU UP']);

/** Says why a mate is up the road: he works on the front, or he waits for the player to reach him. */
const WAITS_FROM_M = 10;
const jobText = ({ job, aheadM }: TeammateRow): string =>
  job === 'HELPING YOU' && aheadM > WAITS_FROM_M ? `WAITS +${aheadM} m`
  : job === 'PULLING' && aheadM > WAITS_FROM_M ? `PULLING +${aheadM} m`
  : job;

/** Side by side on one line under the orders. */
const MAX_UPRIGHT_MATES = 2;

const BONUS_SHOW_SEC = 10;

const FULL_DRAFT = 0.25;
const HALF_DRAFT = 0.1;
type Shelter = 'full' | 'half' | 'none';
const shelterOf = (draftFactor: number): Shelter => (draftFactor >= FULL_DRAFT ? 'full' : draftFactor >= HALF_DRAFT ? 'half' : 'none');

/** The whole power box takes the colour, so the shelter can be seen without reading. */
const SHELTER_BOX_CLS: Record<Shelter, string> = {
  full: 'bg-emerald-950/95 border-emerald-400',
  half: 'bg-yellow-950/95 border-yellow-300',
  none: 'bg-slate-950/92 border-slate-500',
};

/** A tall phone has room for numbers that can be read from the saddle. */
const TALL_NUMBER = '[@media(min-height:761px)]:max-sm:text-2xl';

const SteerButton: React.FC<{ dir: -1 | 1; disabled: boolean; onSteer: (dir: number) => void }> = ({ dir, disabled, onSteer }) => (
  <button
    type="button"
    aria-label={dir < 0 ? 'Steer left' : 'Steer right'}
    title={dir < 0 ? 'Hold to steer left (A)' : 'Hold to steer right (D)'}
    disabled={disabled}
    onPointerDown={() => onSteer(dir)}
    onPointerUp={() => onSteer(0)}
    onPointerLeave={() => onSteer(0)}
    onPointerCancel={() => onSteer(0)}
    className="w-8 h-7 phone:w-11 phone:h-11 rounded-md bg-slate-950/92 border border-slate-700 hover:bg-slate-700 active:bg-sky-400 active:text-slate-950 disabled:opacity-40 text-xs font-bold text-slate-200 select-none touch-none shrink-0 cursor-pointer"
  >
    {dir < 0 ? '◀' : '▶'}
  </button>
);

const PowerBox: React.FC<{
  hud: HudState;
  stage: StageDefinition;
  ftp: number;
  weightKg: number;
  abilities: RiderAbilities;
  isFull: boolean;
  shelter: Shelter | null;
}> = ({ hud, stage, ftp, weightKg, abilities, isFull, shelter }) => {
  const pZone = getPowerZone(hud.power3sW, ftp);
  const ratio = hud.power3sW / Math.max(1, ftp);
  const activeSegIdx = Math.max(0, ZONE_SEGMENTS.findIndex((s) => ratio < s.maxRatio));
  const rideBadge =
    hud.player.effortState === 'tuck'
      ? { label: 'TUCK', cls: 'bg-indigo-500/25 border-indigo-400/50 text-indigo-200' }
      : hud.player.effortState === 'sprint' && abilities.sprintExplosiveness > 1
      ? { label: 'SPRINT+', cls: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200' }
      : hud.player.effortState === 'sprint'
      ? { label: 'SPRINT', cls: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200' }
      : hud.player.gradePct >= 4.0 && abilities.climbingEfficiency > 1
      ? { label: 'CLIMB+', cls: 'bg-rose-500/25 border-rose-400/50 text-rose-200' }
      : hud.player.effortState === 'standing'
      ? { label: 'STAND', cls: 'bg-amber-500/20 border-amber-400/40 text-amber-200' }
      : isAeroPosition(stage.format === 'tt', hud.player.effortState, hud.player.speedMs, hud.player.gradePct)
      ? { label: 'AERO', cls: 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200' }
      : null;

  const trace = hud.powerTrace;
  const maxTraceW = Math.max(ftp * 1.45, 250, ...trace, hud.woInfo?.targetWatts ?? 0);

  return (
    <div className={`rounded-2xl border-2 shadow-2xl overflow-hidden tabular-nums w-full max-sm:max-w-[264px] transition-colors duration-300 ${shelter ? SHELTER_BOX_CLS[shelter] : 'bg-slate-950/92 border-slate-700/80'}`}>
      <div className="px-3 pt-2.5 pb-2 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-baseline gap-1 min-w-0">
            <span className={`font-mono text-5xl font-extrabold leading-none tracking-tight ${hud.isWaiting ? 'text-slate-400' : pZone.colorClass}`}>
              {hud.isWaiting ? '–' : hud.power3sW}
            </span>
            <span className="font-mono text-sm font-bold text-slate-400">W</span>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
            {!hud.isWaiting && rideBadge && (
              <div className="flex items-center gap-1">
                <span className={`px-1.5 py-0.5 rounded border text-[12px] font-bold leading-none ${rideBadge.cls}`}>
                  {rideBadge.label}
                </span>
                {hud.player.effortState === 'sprint' && hud.sprintPeakW && hud.sprintPeakW > hud.power3sW + PEAK_ABOVE_W && (
                  <span className="px-1.5 py-0.5 rounded border border-yellow-400/60 bg-yellow-400/15 text-yellow-300 text-[13px] font-bold leading-none whitespace-nowrap">
                    Peak {hud.sprintPeakW} W
                  </span>
                )}
              </div>
            )}
            <span className="text-[13px] font-mono font-bold text-slate-300 leading-none">
              {hud.isWaiting ? '–' : `${Math.round(ratio * 100)}% FTP`}
            </span>
          </div>
        </div>

        {/* Zwift-style 6-segment power zone bar */}
        <div className="flex gap-0.5 h-1.5" aria-hidden>
          {ZONE_SEGMENTS.map((seg, i) => (
            <div
              key={seg.label}
              className="flex-1 rounded-full transition-opacity"
              style={{
                backgroundColor: seg.color,
                opacity: !hud.isWaiting && i === activeSegIdx ? 1 : !hud.isWaiting && i < activeSegIdx ? 0.55 : 0.2,
              }}
            />
          ))}
        </div>

        {/* Compact 2x2 metrics grid */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-slate-200">
          <div className="flex items-baseline justify-between gap-1">
            <span className={`font-mono text-lg ${TALL_NUMBER} font-bold leading-none text-white`}>
              {hud.isWaiting ? '–' : Math.round(hud.player.cadenceRpm)}
            </span>
            <span className="text-[11.5px] phone:text-[12px] font-bold uppercase text-slate-300">RPM</span>
          </div>
          <div className="flex items-baseline justify-between gap-1">
            <span className={`font-mono text-lg ${TALL_NUMBER} font-bold leading-none text-rose-400`}>
              {formatHrDisplay(hud.player.hrBpm, hud.isWaiting)}
            </span>
            <span className="text-[11.5px] phone:text-[12px] font-bold uppercase text-slate-300">BPM</span>
          </div>
          <div className="flex items-baseline justify-between gap-1" title={hud.liveNpW !== null ? `NP ${hud.liveNpW} W` : undefined}>
            <span className={`font-mono text-base ${TALL_NUMBER} font-bold leading-none text-slate-200`}>
              {hud.isWaiting && hud.avgPowerW === 0 ? '–' : hud.avgPowerW}
            </span>
            <span className="text-[11.5px] phone:text-[12px] font-bold uppercase text-slate-300">
              {isFull && hud.liveNpW !== null ? `AVG/${hud.liveNpW}` : 'AVG W'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1">
            <span className={`font-mono text-base ${TALL_NUMBER} font-bold leading-none text-sky-300`}>
              {hud.isWaiting ? '–' : (hud.power3sW / Math.max(1, weightKg)).toFixed(1)}
            </span>
            <span className="text-[11.5px] phone:text-[12px] font-bold uppercase text-slate-300">W/KG</span>
          </div>
        </div>

        {hud.gear && (
          <div className={`pt-1 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono ${SHORT_UPRIGHT_HIDDEN}`}>
            <span className="text-slate-400 uppercase font-bold">Gear</span>
            <span className="text-yellow-300 font-bold">
              {hud.isWaiting ? '–' : hud.gear.frontCount > 1 ? `${hud.gear.front}–${hud.gear.rear}` : `${hud.gear.rear}`}
            </span>
          </div>
        )}
      </div>

      {/* Slim 60s power-zone sparkline ribbon */}
      <div className={`w-full h-4 ${SHORT_UPRIGHT_HIDDEN} bg-slate-900/95 border-t border-slate-800/90 px-1 flex items-end`} aria-hidden>
        <svg viewBox="0 0 360 20" preserveAspectRatio="none" className="w-full h-full block">
          {trace.map((w, i) => {
            const slot = 60 - trace.length + i;
            const barH = Math.max(2, Math.min(20, Math.round((w / maxTraceW) * 19)));
            return (
              <rect
                key={i}
                x={slot * 6 + 0.5}
                y={20 - barH}
                width={5}
                height={barH}
                rx={0.5}
                fill={getPowerZone(w, ftp).hexColor}
              />
            );
          })}
          <line
            x1={0}
            y1={20 - Math.min(19, Math.round((ftp / maxTraceW) * 19))}
            x2={360}
            y2={20 - Math.min(19, Math.round((ftp / maxTraceW) * 19))}
            stroke="#f8fafc"
            strokeWidth={0.7}
            strokeDasharray="3 3"
            opacity={0.45}
          />
          {hud.woInfo && hud.woInfo.mode !== 'free' && hud.woInfo.targetWatts > 0 && (
            <line
              x1={0}
              y1={20 - Math.min(19, Math.round((hud.woInfo.targetWatts / maxTraceW) * 19))}
              x2={360}
              y2={20 - Math.min(19, Math.round((hud.woInfo.targetWatts / maxTraceW) * 19))}
              stroke="#34d399"
              strokeWidth={1.1}
              strokeDasharray="4 2"
              opacity={0.95}
            />
          )}
        </svg>
      </div>
    </div>
  );
};

const MainObjective: React.FC<{ objectives: CoachObjective[]; elapsedSec: number }> = ({ objectives, elapsedSec }) => {
  const seen = useRef(new Map<string, { step: string; untilSec: number }>());
  const main = objectives.find((o) => o.kind === 'primary' && !o.completed) ?? objectives.find((o) => !o.completed);
  const shown = objectives.filter((o) => {
    const step = `${o.completed}|${Math.floor(o.progress * 4)}`;
    const last = seen.current.get(o.id);
    if (last?.step !== step) seen.current.set(o.id, { step, untilSec: elapsedSec + BONUS_SHOW_SEC });
    return o === main || elapsedSec < seen.current.get(o.id)!.untilSec;
  });
  if (shown.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-3 py-2 phone:py-1 space-y-1.5 w-full">
      {shown.map((o) => (
        // A phone has room for one objective: on its side the teammates' energy would fall off the bottom, upright the panel would cover the player.
        <div key={o.id} className={`text-sm leading-snug max-sm:flex items-center justify-between gap-2 ${main && o !== main ? 'phone:hidden' : ''}`}>
          <div className={`font-semibold flex items-start gap-1.5 ${o.completed ? 'text-emerald-300' : 'text-white'}`}>
            {o.completed ? <Check className="w-4 h-4 mt-0.5 shrink-0" /> : <Target className="w-4 h-4 mt-0.5 shrink-0 text-yellow-400" />}
            <span>{o.title}</span>
          </div>
          {!o.completed && o.currentDisplay && (
            <div className="pl-5.5 max-sm:pl-0 max-sm:shrink-0 text-[13px] text-slate-300 tabular-nums">{o.currentDisplay}</div>
          )}
        </div>
      ))}
    </div>
  );
};

const Objectives: React.FC<{ objectives: CoachObjective[] }> = ({ objectives }) => {
  const open = objectives.filter((o) => !o.completed);
  const doneCount = objectives.length - open.length;
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-2.5 py-2 space-y-1.5 w-full">
      {open.map((o) => (
        <div key={o.id} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-white flex items-center gap-1 min-w-0">
              <Target className="w-3 h-3 shrink-0 text-yellow-400" />
              <span className="truncate">{o.title}</span>
            </span>
            <span className="font-mono text-[11px] text-slate-300 shrink-0 whitespace-nowrap">{o.currentDisplay}</span>
          </div>
          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-yellow-400 transition-all" style={{ width: `${Math.round(o.progress * 100)}%` }} />
          </div>
        </div>
      ))}
      {doneCount > 0 && (
        <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
          <Check className="w-3.5 h-3.5" />
          {open.length === 0 ? 'All objectives done' : `${doneCount} done`}
        </div>
      )}
    </div>
  );
};

const TeamPanel: React.FC<{
  order: TeamOrder;
  pendingOrder: TeamOrder | null;
  onOrder: (order: TeamOrder) => void;
  mates: TeammateRow[];
  isCompact: boolean;
  isUpright: boolean;
  isMoveUp: boolean;
}> = ({ order, pendingOrder, onOrder, mates, isCompact, isUpright, isMoveUp }) => {
  const active = mates.filter((m) => ACTIVE_JOBS.has(m.job));
  const rows = !isCompact ? mates : isUpright ? active.slice(0, MAX_UPRIGHT_MATES) : active;
  // Upright there is one line for the team: those at work if any, or how fresh everyone is
  const idle = !isCompact || (isUpright && rows.length > 0) ? [] : mates.filter((m) => !ACTIVE_JOBS.has(m.job));
  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 p-1.5 shadow-lg space-y-1.5 tabular-nums w-full">
      <div className={`grid gap-1 ${isUpright ? 'grid-cols-4' : 'grid-cols-2 phone:grid-cols-4'}`}>
        {ORDERS.map(([ord, label, altKey, activeCls], i) => (
          <button
            key={ord}
            type="button"
            title={`${ord === 'leadout' && isMoveUp ? 'Move up' : label} (${i + 1} or ${altKey})`}
            onClick={() => onOrder(ord)}
            className={`min-h-7 phone:min-h-11 px-2 phone:px-1 phone:justify-center py-0.5 rounded-md text-[13px] font-bold whitespace-nowrap flex items-center gap-1 cursor-pointer ${
              order === ord ? activeCls : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
            } ${pendingOrder === ord ? 'outline-2 outline-white animate-pulse' : ''}`}
          >
            <span className={`font-mono text-[10px] phone:hidden ${order === ord ? 'text-slate-900/75' : 'text-slate-400'}`}>
              {altKey}
            </span>
            <span className="truncate">{ord === 'leadout' && isMoveUp ? 'Move up' : label}</span>
          </button>
        ))}
      </div>
      <div className={isUpright ? 'grid grid-cols-2 gap-x-2' : 'contents'}>
        {rows.map((m) => (
          <div key={m.id} className={`flex items-center gap-1.5 whitespace-nowrap text-[13px] leading-tight px-0.5 ${ACTIVE_JOBS.has(m.job) ? '' : 'opacity-65'}`}>
            <span className="w-[94px] max-sm:w-[80px] truncate font-menu text-[13.5px] font-semibold text-sky-200">{m.lastName}</span>
            <span className="flex-1 min-w-[44px] max-sm:min-w-[8px] space-y-[2px]" title={`Engine ${m.enginePct}%, punch ${m.punchPct}%`}>
              <span className="block h-[5px] rounded-full bg-slate-800 overflow-hidden">
                <span className={`block h-full rounded-full ${ENERGY_BAR_CLS[m.state]}`} style={{ width: `${m.enginePct}%` }} />
              </span>
              <span className="block h-[3px] rounded-full bg-slate-800 overflow-hidden">
                <span className={`block h-full rounded-full ${m.punchPct < 25 ? 'bg-rose-400' : 'bg-violet-400'}`} style={{ width: `${m.punchPct}%` }} />
              </span>
            </span>
            <span className={`text-right text-[11.5px] font-bold ${ACTIVE_JOBS.has(m.job) ? 'text-white' : 'text-slate-400'}`}>
              {jobText(m)}
            </span>
          </div>
        ))}
      </div>
      {idle.length > 0 && (
        <div className="flex items-center gap-1 text-[12px] text-slate-300 px-0.5">
          <span>Team</span>
          {idle.map((m) => (
            <span key={m.id} className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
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
  stage: StageDefinition;
  mode: 'race' | 'workout' | 'calibration';
  title: string;
  ftp: number;
  weightKg: number;
  abilities: RiderAbilities;
  isCompact: boolean;
  /** On a phone held upright the panels below the power box use the full width, to end above the player. */
  isUpright: boolean;
  isFull: boolean;
  teamOrder: TeamOrder;
  pendingOrder: TeamOrder | null;
  onFinishWorkout: () => void;
  steerDisabled: boolean;
  onOrder: (order: TeamOrder) => void;
  onSteer: (dir: number) => void;
}

export const RaceLeftColumn: React.FC<RaceLeftColumnProps> = ({
  hud,
  stage,
  mode,
  ftp,
  weightKg,
  abilities,
  isCompact,
  isUpright,
  isFull,
  teamOrder,
  pendingOrder,
  onFinishWorkout,
  steerDisabled,
  onOrder,
  onSteer,
}) => {
  const isRace = mode === 'race';
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  const isSprintFocus = isRace && leftM < SPRINT_FOCUS_M;
  const showDraftPill =
    isRace &&
    !hud.isWaiting &&
    !hud.startBox &&
    (stage.format === 'road' || hud.player.effortState === 'tuck' || hud.player.surface === 'cobbles');

  const shelter = showDraftPill && stage.format === 'road' ? shelterOf(hud.player.draftFactor) : null;

  return (
    <div className={`${isUpright && isRace ? 'w-[calc(100vw-24px)]' : 'w-[264px] sm:w-[276px]'} flex flex-col gap-2 max-sm:gap-1.5 [@media(max-height:760px)]:max-sm:gap-1 [@media(max-height:480px)]:gap-1`}>
      <PowerBox hud={hud} stage={stage} ftp={ftp} weightKg={weightKg} abilities={abilities} isFull={isFull} shelter={shelter} />

      {/* A phone has it under the top bar, which would lie beneath it here */}
      {hud.freeRide && (
        <div className="max-sm:hidden">
          <FreeRideCard ride={hud.freeRide} onFinish={onFinishWorkout} />
        </div>
      )}

      {showDraftPill && (
        <div className="flex items-center gap-1.5 w-full max-sm:max-w-[264px]">
          {stage.format === 'road' && <SteerButton dir={-1} disabled={steerDisabled} onSteer={onSteer} />}
          {(() => {
            const isTuck = hud.player.effortState === 'tuck';
            const isFullDraft = !isTuck && hud.player.draftFactor >= FULL_DRAFT;
            const isHalfDraft = !isTuck && !isFullDraft && hud.player.draftFactor >= HALF_DRAFT;
            const draftPct = Math.round(hud.player.draftFactor * 100);
            const barPct = isTuck ? 100 : Math.min(100, Math.round((hud.player.draftFactor / 0.49) * 100));
            return (
              <div
                className={`relative overflow-hidden flex-1 min-w-0 text-center px-2 py-1 pb-1.5 phone:min-h-11 phone:leading-8 rounded-md border text-[13px] font-mono font-extrabold shadow-md truncate tabular-nums ${
                  isTuck
                    ? 'bg-indigo-500/92 border-indigo-200 text-white'
                    : isFullDraft
                    ? 'bg-emerald-400 border-emerald-200 text-slate-950'
                    : isHalfDraft
                    ? 'bg-yellow-300 border-yellow-100 text-slate-950'
                    : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
                    ? 'bg-slate-950/92 border-amber-300 text-amber-200'
                    : 'bg-slate-950/92 border-slate-700/80 text-slate-300'
                }`}
              >
                {isTuck
                  ? 'TUCK -22% DRAG'
                  : isFullDraft
                  ? `DRAFT -${hud.player.draftWattsSaved} W · ${draftPct}%`
                  : isHalfDraft
                  ? `HALF DRAFT -${hud.player.draftWattsSaved} W · ${draftPct}%`
                  : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
                  ? `CLOSE GAP ${hud.nearestAheadM.toFixed(1)}m → DRAFT`
                  : stage.format === 'tt'
                  ? 'SOLO TT'
                  : 'IN THE WIND'}
                {hud.player.surface === 'cobbles' ? ` · ${roughRoadWord(stage).toUpperCase()}` : ''}
                {(isTuck || isFullDraft || isHalfDraft) && (
                  <span
                    aria-hidden
                    className={`absolute left-0 bottom-0 h-[3px] transition-[width] duration-150 ${
                      isTuck ? 'bg-indigo-200/85' : 'bg-slate-950/45'
                    }`}
                    style={{ width: `${barPct}%` }}
                  />
                )}
              </div>
            );
          })()}
          {stage.format === 'road' && <SteerButton dir={1} disabled={steerDisabled} onSteer={onSteer} />}
        </div>
      )}

      {isRace && !hud.startBox && !isSprintFocus && hud.rivalWatch && (
        <div
          className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[13px] font-mono tabular-nums shadow-md bg-slate-950/92 ${SHORT_UPRIGHT_HIDDEN} ${
            hud.rivalWatch.status === 'ATTACKING'
              ? 'border-rose-400/70 text-rose-200'
              : hud.rivalWatch.status === 'IN BREAK'
              ? 'border-amber-400/60 text-amber-200'
              : 'border-sky-500/40 text-slate-200'
          }`}
        >
          <div className="min-w-0 flex items-center gap-1.5 truncate">
            <span className="shrink-0 px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px] leading-none">
              RIVAL
            </span>
            <span className="font-menu text-[14px] font-bold text-white truncate">{hud.rivalWatch.name}</span>
            {/* With a gap to show there is no room for his place beside a long name */}
            {(hud.rivalWatch.name.length <= 10 || Math.abs(hud.rivalWatch.gapSec) < 0.5) && <span className="text-slate-400 shrink-0">P{hud.rivalWatch.position}</span>}
          </div>
          <div className="shrink-0 flex items-center gap-1.5 font-bold">
            <span
              className={
                hud.rivalWatch.status === 'ATTACKING'
                  ? 'text-rose-300'
                  : hud.rivalWatch.status === 'IN BREAK'
                  ? 'text-amber-300'
                  : 'text-sky-300'
              }
            >
              {hud.rivalWatch.status === 'IN BREAK' ? 'BREAK' : hud.rivalWatch.status}
            </span>
            {/* Next to him there is no gap, and his name needs the room */}
            {Math.abs(hud.rivalWatch.gapSec) >= 0.5 && <span className="text-slate-300">
              {`${hud.rivalWatch.gapSec > 0 ? '+' : '-'}${Math.abs(hud.rivalWatch.gapSec) < 10 ? Math.abs(hud.rivalWatch.gapSec).toFixed(1) : Math.round(Math.abs(hud.rivalWatch.gapSec))}s`}
            </span>}
          </div>
        </div>
      )}

      {isRace && !hud.startBox && !isSprintFocus && hud.objectives.length > 0 && (
        isFull ? <Objectives objectives={hud.objectives} /> : <MainObjective objectives={hud.objectives} elapsedSec={hud.elapsedSec} />
      )}
      {isRace && !hud.startBox && !isSprintFocus && hud.teammates.length > 0 && (
        <TeamPanel
          order={teamOrder}
          pendingOrder={pendingOrder}
          onOrder={onOrder}
          mates={hud.teammates}
          isCompact={isCompact}
          isUpright={isUpright}
          isMoveUp={leftM > escortUntilM(hud.distanceTotalM)}
        />
      )}
    </div>
  );
};
