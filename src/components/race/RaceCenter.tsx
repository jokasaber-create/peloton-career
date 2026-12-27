import React from 'react';
import { Radio } from 'lucide-react';
import { GapTrendLabel } from '../../engine/gapTrend';
import { RaceMessage } from '../../engine/messageQueue';
import { ESTIMATE_FROM_SEC } from '../../engine/powerTest';
import { ActionTone, SituationTone } from '../../engine/raceHud';
import { formatClockGap, formatTime } from '../../utils/format';
import { HudState } from './hudState';
import { WorkoutProfileSvg } from '../WorkoutProfileSvg';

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

const TrendText: React.FC<{ trend: GapTrendLabel }> = ({ trend }) => (
  <>
    {trend.word}
    {trend.rate !== null && ` ${trend.rate.toFixed(1)} s/km`}
  </>
);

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
      {hud.playerToBreakM === null && hud.breakTrend && (
        <span className="pl-3 border-l border-current/30 max-lg:hidden"><TrendText trend={hud.breakTrend} /></span>
      )}
    </div>
  );
};

const PowerTestCard: React.FC<{ cal: NonNullable<HudState['calInfo']>; onFinish: () => void }> = ({ cal, onFinish }) => {
  const isCounting = cal.countdown !== null;
  return (
    <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-yellow-400/50 p-3.5 shadow-2xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[13px] font-bold text-yellow-400">
            Part {cal.phaseIdx + 1} of {cal.phaseCount} · {cal.label}
          </div>
          <div className={isCounting ? 'text-2xl font-bold text-white' : 'text-sm text-slate-200'}>
            {isCounting ? `${cal.nextLabel} starts in` : cal.cue}
          </div>
          {cal.kind === 'steady' && (
            <div className="mt-1 text-[13px] text-slate-400">Target feel: 7/10 RPE — comfortably hard, not all-out.</div>
          )}
        </div>
        <div className="text-right font-mono tabular-nums shrink-0">
          {isCounting ? (
            <div className="text-8xl leading-none font-extrabold text-yellow-400">{cal.countdown}</div>
          ) : cal.kind === 'steady' ? (
            <>
              <div className="text-[13px] font-sans text-slate-300">Your average</div>
              <div className="text-6xl leading-none font-extrabold text-orange-400">
                {cal.blockAvgW}
                <span className="text-2xl ml-1">W</span>
              </div>
              <div className="mt-1 text-3xl font-bold text-white">{formatTime(cal.leftSec)} left</div>
            </>
          ) : (
            <>
              <div className="text-5xl leading-none font-extrabold text-yellow-400">{cal.targetWatts} W</div>
              <div className="mt-1 text-[13px] text-slate-300">{formatTime(cal.leftSec)} left</div>
            </>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-end gap-3 text-[13px]">
        {cal.finishText && !isCounting && (
          <button onClick={onFinish} className="text-yellow-300 hover:underline font-semibold text-right">
            {cal.finishText}
          </button>
        )}
      </div>
      {cal.kind === 'steady' && cal.blockSec < ESTIMATE_FROM_SEC && (
        <div className="mt-1 text-[13px] text-slate-400 text-right">From {ESTIMATE_FROM_SEC / 60} minutes on you can stop early and save a conservative estimate.</div>
      )}
    </div>
  );
};

const WorkoutCard: React.FC<{
  wo: NonNullable<HudState['woInfo']>;
  cadenceRpm: number;
  isWaiting: boolean;
  onFinish: () => void;
  onBias?: (deltaPct: number) => void;
  onSkip?: () => void;
  onToggleErg?: () => void;
}> = ({ wo, cadenceRpm, isWaiting, onFinish, onBias, onSkip, onToggleErg }) => {
  const [confirmFinish, setConfirmFinish] = React.useState(false);

  React.useEffect(() => {
    if (!confirmFinish) return;
    const t = window.setTimeout(() => setConfirmFinish(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmFinish]);

  const isFree = wo.mode === 'free';
  const cadMatch = !isWaiting && cadenceRpm > 0 && Math.abs(cadenceRpm - wo.targetCadence) <= 8;
  const modeLabel = isFree ? 'FREE' : wo.ergEnabled ? 'ERG' : 'SLOPE';
  const modeCls = isFree
    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
    : wo.ergEnabled
    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
    : 'bg-sky-500/20 border-sky-400 text-sky-300';

  return (
    <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-emerald-500/40 p-3.5 shadow-2xl">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-xl font-bold text-emerald-300 truncate">{wo.label}</span>
        <span className={`text-lg whitespace-nowrap tabular-nums ${cadMatch ? 'text-emerald-300 font-bold' : 'text-slate-300'}`}>{wo.targetCadence} rpm</span>
      </div>
      <div className="my-1.5 flex items-center justify-between gap-4 font-mono font-extrabold tabular-nums whitespace-nowrap text-[44px] sm:text-[60px] leading-none">
        <span className={isFree ? 'text-amber-300' : wo.inZone ? 'text-emerald-400' : 'text-amber-400'}>
          {isFree ? 'SPRINT' : `${wo.targetWatts} W`}
        </span>
        <span className={wo.countdown !== null ? 'px-3 rounded-xl bg-yellow-400 text-slate-950' : 'text-white'}>{formatTime(wo.leftSec)}</span>
      </div>
      <div className="text-xl text-slate-200 truncate">
        {wo.nextLabel ? (
          <>
            Next: <b className="text-white">{wo.nextLabel}</b>, {formatTime(wo.nextSec)}
            {wo.nextMode === 'free' ? ' all out' : ` at ${wo.nextWatts ?? '–'} W`}
          </>
        ) : (
          wo.cue
        )}
      </div>

      {/* Colored SVG interval profile + playhead */}
      <div className="mt-2.5 w-full rounded-lg bg-slate-900/90 border border-slate-800 px-1 py-0.5 relative overflow-hidden">
        <WorkoutProfileSvg
          intervals={wo.intervals}
          activeIdx={wo.idx}
          progressPct={wo.progressPct}
          biasPct={wo.biasPct}
          height={36}
        />
      </div>

      {/* Controls & Compliance */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-base">
        <div className="flex items-center gap-1.5 font-mono tabular-nums">
          <button
            type="button"
            onClick={onToggleErg}
            disabled={isFree}
            title="Toggle ERG / Slope mode (E)"
            className={`px-2 py-0.5 rounded border font-bold transition ${modeCls} disabled:cursor-default`}
          >
            {modeLabel}
          </button>
          <div className="flex items-center rounded border border-slate-700 bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => onBias?.(-5)}
              disabled={wo.biasPct <= 85}
              title="5% easier ([)"
              className="px-1.5 py-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-40 font-bold"
            >
              -5%
            </button>
            <span className="px-1.5 py-0.5 text-white font-bold border-x border-slate-700 min-w-[42px] text-center">
              {wo.biasPct}%
            </span>
            <button
              type="button"
              onClick={() => onBias?.(5)}
              disabled={wo.biasPct >= 115}
              title="5% harder (])"
              className="px-1.5 py-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-40 font-bold"
            >
              +5%
            </button>
          </div>
          {wo.idx < wo.count - 1 && (
            <button
              type="button"
              onClick={onSkip}
              title="Go to the next block"
              className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-700 text-slate-200 font-semibold"
            >
              Skip →
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-slate-300 whitespace-nowrap">On target: {wo.compliancePct}%</span>
          {confirmFinish ? (
            <span className="flex items-center gap-2 whitespace-nowrap">
              <button
                type="button"
                onClick={() => {
                  setConfirmFinish(false);
                  onFinish();
                }}
                className="px-2 py-0.5 rounded bg-emerald-400 text-slate-950 font-bold"
              >
                Stop now?
              </button>
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="text-slate-400 hover:text-slate-200 font-semibold"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmFinish(true)}
              className="text-emerald-300 hover:underline font-semibold text-right whitespace-nowrap"
            >
              Stop here
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/** Only while a segment or a sprint is on. The totals stand in the left column. */
const FreeRideCue: React.FC<{ ride: NonNullable<HudState['freeRide']> }> = ({ ride }) => {
  const { segment, sprint } = ride;
  if (segment) {
    const isDone = segment.state === 'done';
    return (
      <div className={`${PILL} text-sm sm:text-base flex items-center gap-3 bg-slate-950/92 text-white tabular-nums ${isDone ? 'border-emerald-400/60' : 'border-amber-400/60'}`}>
        <span className={isDone ? 'text-emerald-300' : 'text-amber-300'}>{segment.kind === 'kom' ? 'KOM' : 'SPRINT'}</span>
        <span>{segment.elapsedSec.toFixed(1)} s</span>
        <span className="text-slate-300">{segment.avgWatts} W</span>
        {isDone ? (
          <span className="text-emerald-300">
            {segment.isNewPr ? 'NEW PR! ' : ''}
            {segment.deltaSec !== null ? `${segment.deltaSec <= 0 ? '' : '+'}${segment.deltaSec.toFixed(1)} s ` : ''}
            {segment.bonusCash > 0 ? `+€${segment.bonusCash}` : ''}
          </span>
        ) : (
          <>
            {segment.deltaSec !== null && (
              <span className={segment.deltaSec <= 0 ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                {segment.deltaSec <= 0 ? '' : '+'}
                {segment.deltaSec.toFixed(1)}s vs PR
              </span>
            )}
            <span className="text-amber-300">{segment.distLeftM} m left</span>
          </>
        )}
      </div>
    );
  }
  if (!sprint?.isNow) return null;
  return (
    <div className={`${PILL} text-sm sm:text-base bg-slate-950/92 border-amber-400/60 text-amber-300`}>
      {sprint.label}: sprint if you like, {Math.ceil(sprint.sec)} s
    </div>
  );
};

const StartBoxCard: React.FC<{ sb: NonNullable<HudState['startBox']> }> = ({ sb }) => {
  const isCounting = sb.countdown !== null;
  const pct = Math.max(0, Math.min(100, ((sb.totalSec - sb.leftSec) / Math.max(1, sb.totalSec)) * 100));
  return (
    <div className="w-full max-w-xl rounded-2xl pointer-events-auto bg-slate-950/95 border-2 border-yellow-400/70 p-4 shadow-2xl space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[12px] font-bold uppercase tracking-widest text-yellow-400">
            Start box · Rolling neutral
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight truncate mt-0.5">
            {sb.stageName}
          </div>
          <span className="inline-flex mt-1.5 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-semibold">
            {sb.roleLabel}
          </span>
        </div>
        <div className="text-right font-mono tabular-nums shrink-0">
          {isCounting ? (
            <div className="text-6xl leading-none font-extrabold text-yellow-400">{sb.countdown}</div>
          ) : (
            <div className="text-4xl leading-none font-extrabold text-white">{formatTime(sb.leftSec)}</div>
          )}
          <div className="text-[11px] font-sans uppercase tracking-wider text-slate-400 mt-1">
            {isCounting ? 'Flag drops' : 'Until flag drop'}
          </div>
        </div>
      </div>

      <div className="h-2 rounded-full bg-slate-800 overflow-hidden" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-yellow-400 transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>

      <div className="rounded-xl bg-slate-900 border border-sky-400/35 px-3 py-2 flex items-start gap-2 text-sm text-sky-100">
        <Radio className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden />
        <span>{sb.radioLine}</span>
      </div>

      {sb.bullets.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-200">
          {sb.bullets.map((line, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="text-yellow-400 font-bold leading-snug">•</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 [@media(max-height:480px)]:hidden">
        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span>
            <b className="text-white text-sm">{sb.warmUpWatts}</b> W
          </span>
          <span>
            <b className="text-white text-sm">{sb.warmUpRpm}</b> rpm
          </span>
        </div>
        <span>Spin your legs &amp; steer with A/D or Kickr buttons · Race starts automatically</span>
      </div>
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
  onWorkoutBias?: (deltaPct: number) => void;
  onWorkoutSkip?: () => void;
  onToggleErg?: () => void;
}

/** Broadcast pills, the next action and messages share one column, so they stack instead of covering each other. */
export const RaceCenter: React.FC<RaceCenterProps> = ({
  hud, isRace, isRoad, message, onFinishWorkout, onFinishCalibration, onWorkoutBias, onWorkoutSkip, onToggleErg,
}) => (
  <>
    {hud?.startBox && <StartBoxCard sb={hud.startBox} />}
    {hud?.woInfo && (
      <WorkoutCard
        wo={hud.woInfo}
        cadenceRpm={hud.player.cadenceRpm}
        isWaiting={hud.isWaiting}
        onFinish={onFinishWorkout}
        onBias={onWorkoutBias}
        onSkip={onWorkoutSkip}
        onToggleErg={onToggleErg}
      />
    )}
    {hud?.freeRide && <FreeRideCue ride={hud.freeRide} />}
    {hud?.calInfo && <PowerTestCard cal={hud.calInfo} onFinish={onFinishCalibration} />}

    {!hud?.startBox && isRace && hud && <Countdown hud={hud} />}
    {!hud?.startBox && isRace && hud?.situation && (
      <div className={`${PILL} text-sm sm:text-base flex flex-wrap items-center justify-center gap-x-3 max-sm:whitespace-normal max-sm:rounded-2xl text-center ${SITUATION_CLS[hud.situation.tone]}`}>
        <span>{hud.situation.lead}</span>
        {hud.situation.detail && <span className="opacity-85 font-semibold">{hud.situation.detail}</span>}
      </div>
    )}
    {!hud?.startBox && isRoad && hud && !hud.situation && hud.breakawayCount > 0 && <BreakPill hud={hud} />}
    {!hud?.startBox && isRoad && hud && !hud.situation && !hud.isPlayerInBreak && hud.playerToBreakM !== null && (
      <div className={`${PILL} text-sm flex items-center gap-2 border-yellow-400/50 bg-slate-950/92 text-yellow-300`}>
        <span>YOU ▶ BREAK {Math.round(hud.playerToBreakM)} m</span>
        {hud.bridgeTrend && <span className="text-white"><TrendText trend={hud.bridgeTrend} /></span>}
      </div>
    )}
    {!hud?.startBox && hud?.action && (
      <div
        className={`px-6 py-1.5 rounded-2xl border-2 shadow-2xl font-display font-extrabold tracking-wide leading-none max-w-full whitespace-nowrap max-sm:whitespace-normal text-center flex flex-wrap items-baseline justify-center gap-x-3 ${
          ACTION_CLS[hud.action.tone]
        } ${hud.action.text === 'GO!' ? 'text-7xl' : hud.action.isUrgent ? 'text-3xl sm:text-5xl' : 'text-2xl sm:text-4xl'}`}
      >
        <span>{hud.action.text}</span>
        {hud.action.detail && <span className="text-xl sm:text-2xl font-bold opacity-85 tabular-nums">{hud.action.detail}</span>}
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
