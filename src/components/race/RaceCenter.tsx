import React from 'react';
import { Radio } from 'lucide-react';
import { RaceMessage } from '../../engine/messageQueue';
import { ActionTone, SituationTone } from '../../engine/raceHud';
import { formatClockGap, formatTime } from '../../utils/format';
import { HudState } from './hudState';

const PILL = 'px-4 py-1.5 rounded-full border shadow-xl font-mono font-extrabold tracking-wide tabular-nums whitespace-nowrap max-w-full';

const SITUATION_CLS: Record<SituationTone, string> = {
  good: 'bg-emerald-500/95 border-emerald-200 text-slate-950',
  warn: 'bg-slate-950/92 border-orange-400 text-orange-200',
  neutral: 'bg-slate-950/92 border-slate-600 text-white',
};

const ACTION_CLS: Record<ActionTone, string> = {
  go: 'bg-emerald-400 border-white text-slate-950',
  push: 'bg-orange-500 border-orange-200 text-slate-950',
  work: 'bg-yellow-400 border-yellow-100 text-slate-950',
  warn: 'bg-rose-500 border-rose-200 text-white',
  calm: 'bg-slate-950/92 border-slate-500 text-white',
};

const formatClosingRate = (secPerKm: number): string =>
  Math.abs(secPerKm) < 0.5 ? 'HOLDING' : `${secPerKm > 0 ? 'CLOSING' : 'GROWING'} ${Math.abs(secPerKm).toFixed(1)} s/km`;

const Countdown: React.FC<{ hud: HudState }> = ({ hud }) => {
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  const isLineNear = hud.nextLineDistM > 0 && hud.nextLineDistM <= 500;
  if (leftM > 0 && leftM <= 500) {
    return <div className={`${PILL} text-base bg-yellow-400 border-yellow-200 text-slate-950`}>FINISH LINE · {Math.round(leftM)} m</div>;
  }
  if (!isLineNear || (hud.nextLineType !== 'sprint' && hud.nextLineType !== 'kom')) return null;
  const isSprint = hud.nextLineType === 'sprint';
  return (
    <div className={`${PILL} text-base ${isSprint ? 'bg-emerald-400 border-emerald-200 text-slate-950' : 'bg-rose-500 border-rose-200 text-white'}`}>
      {isSprint ? 'SPRINT' : 'KOM'} · {hud.nextLineLabel} · {Math.round(hud.nextLineDistM)} m
    </div>
  );
};

const BreakPill: React.FC<{ hud: HudState }> = ({ hud }) => {
  const isUnder10 = hud.isBreakEstablished && !hud.isPlayerInBreak && hud.gapToBreakSec < 10;
  const name = hud.isPlayerInBreak ? 'YOUR BREAK' : hud.isBreakEstablished ? 'BREAKAWAY' : 'ATTACK';
  return (
    <div
      className={`${PILL} text-sm flex items-center gap-3 ${
        isUnder10 ? SITUATION_CLS.good : hud.isPlayerInBreak ? 'bg-slate-950/92 border-yellow-400 text-white' : SITUATION_CLS.neutral
      }`}
    >
      <span className={isUnder10 ? '' : hud.isPlayerInBreak ? 'text-yellow-300' : 'text-sky-400'}>
        {name} ({hud.breakawayCount})
      </span>
      <span className="text-2xl leading-none">{formatClockGap(hud.gapToBreakSec)}</span>
      <span className={isUnder10 ? '' : 'text-slate-300'}>
        ◀ {hud.chasingTeamCode ? `${hud.chasingTeamCode} chasing` : 'PELOTON'}
      </span>
      {hud.playerToBreakM === null && hud.closingSecPerKm !== null && (
        <span className="pl-3 border-l border-current/30">{formatClosingRate(hud.closingSecPerKm)}</span>
      )}
    </div>
  );
};

interface RaceCenterProps {
  hud: HudState | null;
  isRace: boolean;
  isRoad: boolean;
  message: RaceMessage | null;
  onFinishWorkout: () => void;
  onFinishCalibration: () => void;
}

/** Broadcast pills, the next action and messages share one column, so they stack instead of covering each other. */
export const RaceCenter: React.FC<RaceCenterProps> = ({ hud, isRace, isRoad, message, onFinishWorkout, onFinishCalibration }) => (
  <>
    {hud?.woInfo && (
      <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-emerald-500/40 p-3.5 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12px] uppercase font-bold text-emerald-400">
              Block {hud.woInfo.idx + 1} / {hud.woInfo.count} · {hud.woInfo.label}
            </div>
            <div className="text-sm text-slate-300">{hud.woInfo.cue}</div>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className={`text-5xl leading-none font-extrabold ${hud.woInfo.inZone ? 'text-emerald-400' : 'text-amber-400'}`}>
              {hud.woInfo.targetWatts} W
            </div>
            <div className="mt-1 text-[13px] text-slate-300">
              {formatTime(hud.woInfo.leftSec)} left · {hud.woInfo.targetCadence} rpm
            </div>
          </div>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hud.woInfo.progressPct}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-[13px]">
          <span className="text-slate-400 font-mono whitespace-nowrap">Compliance: {hud.woInfo.compliancePct}%</span>
          <button onClick={onFinishWorkout} className="text-emerald-300 hover:underline font-semibold text-right">
            Finish now · <span className="font-mono tabular-nums">{hud.woInfo.rewardText}</span>
          </button>
        </div>
      </div>
    )}
    {hud?.calInfo && (
      <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-yellow-400/50 p-3.5 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12px] uppercase font-bold text-yellow-400">
              Phase {hud.calInfo.phaseIdx + 1} / {hud.calInfo.phaseCount} · {hud.calInfo.label}
            </div>
            <div className="text-sm text-slate-200">{hud.calInfo.cue}</div>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className="text-5xl leading-none font-extrabold text-yellow-400">{hud.calInfo.targetWatts} W</div>
            <div className="mt-1 text-[13px] text-slate-300">{formatTime(hud.calInfo.leftSec)} left</div>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between text-[13px] font-mono">
          <span className="text-emerald-400">Peak 6s: {hud.calInfo.peak6s} W</span>
          <span className="text-orange-400">20m Avg: {hud.calInfo.avg20m} W</span>
          {hud.calInfo.canFinishEarly && (
            <button onClick={onFinishCalibration} className="text-yellow-300 hover:underline font-sans font-semibold">
              Finish & Apply
            </button>
          )}
        </div>
      </div>
    )}

    {isRace && hud && <Countdown hud={hud} />}
    {isRace && hud?.situation && (
      <div className={`${PILL} text-base flex items-center gap-3 ${SITUATION_CLS[hud.situation.tone]}`}>
        <span>{hud.situation.lead}</span>
        {hud.situation.detail && <span className="opacity-85 font-semibold">{hud.situation.detail}</span>}
      </div>
    )}
    {isRoad && hud && !hud.situation && hud.breakawayCount > 0 && <BreakPill hud={hud} />}
    {isRoad && hud && !hud.situation && !hud.isPlayerInBreak && hud.playerToBreakM !== null && (
      <div className={`${PILL} text-sm flex items-center gap-2 border-yellow-400/50 bg-slate-950/92 text-yellow-300`}>
        <span>YOU ▶ BREAK {Math.round(hud.playerToBreakM)} m</span>
        {hud.closingSecPerKm !== null && <span className="text-white">{formatClosingRate(hud.closingSecPerKm)}</span>}
      </div>
    )}
    {hud?.action && (
      <div
        className={`px-6 py-1.5 rounded-2xl border-2 shadow-2xl font-display font-extrabold tracking-wide leading-none whitespace-nowrap flex items-baseline gap-3 ${
          ACTION_CLS[hud.action.tone]
        } ${hud.action.text === 'GO!' ? 'text-7xl' : hud.action.isUrgent ? 'text-5xl' : 'text-4xl'}`}
      >
        <span>{hud.action.text}</span>
        {hud.action.detail && <span className="text-2xl font-bold opacity-85 tabular-nums">{hud.action.detail}</span>}
      </div>
    )}
    {message &&
      (message.tone === 'radio' ? (
        <div className="px-4 py-1.5 rounded-2xl bg-slate-950/92 border border-sky-400/50 text-sky-100 font-semibold text-base shadow-xl max-w-full text-center flex items-center gap-2">
          <Radio className="w-4 h-4 text-sky-400 shrink-0" />
          <span>{message.text}</span>
        </div>
      ) : (
        <div
          className={`px-6 py-2 rounded-2xl text-slate-950 font-display text-2xl font-extrabold tracking-wide shadow-2xl max-w-full text-center ${
            message.tone === 'good' ? 'bg-emerald-400' : message.tone === 'alert' ? 'bg-orange-400' : 'bg-yellow-400'
          }`}
        >
          {message.text}
        </div>
      ))}
  </>
);
