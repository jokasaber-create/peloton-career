import React from 'react';
import { Radio } from 'lucide-react';
import { GapTrendLabel } from '../../engine/gapTrend';
import { RaceMessage } from '../../engine/messageQueue';
import { ESTIMATE_FROM_SEC } from '../../engine/powerTest';
import { ActionTone, SituationTone } from '../../engine/raceHud';
import { formatClockGap, formatSegmentTime, formatTime } from '../../utils/format';
import { HudState } from './hudState';
import { PhoneLine, pickPhoneLines, SHORT_UPRIGHT_HIDDEN } from '../../utils/hudLayout';
import { LINE_PILL_FROM_M } from './RaceTopBar';
import { WorkoutProfileSvg } from '../WorkoutProfileSvg';

const PILL = 'px-4 py-1.5 phone:py-1 rounded-full border shadow-xl font-mono font-extrabold tracking-wide tabular-nums whitespace-nowrap max-w-full';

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

const isLineNear = (hud: HudState): boolean =>
  hud.nextLineDistM > 0 && hud.nextLineDistM <= LINE_PILL_FROM_M && (hud.nextLineType === 'sprint' || hud.nextLineType === 'kom');

/** Which lines over the road want to be seen, and on a phone which of them get the room. */
export function linesToShow(hud: HudState, message: RaceMessage | null, isRace: boolean, isRoad: boolean, isPhone: boolean): ReadonlySet<PhoneLine> {
  const isRiding = !hud.startBox;
  const isQuietRoad = isRiding && isRoad && !hud.situation;
  const wanted: Record<PhoneLine, boolean> = {
    action: isRiding && hud.action !== null,
    message: message !== null,
    pace: hud.pace !== null && !hud.isWaiting,
    countdown: isRiding && isRace && isLineNear(hud),
    situation: isRiding && isRace && hud.situation !== null,
    bridge: isQuietRoad && !hud.isPlayerInBreak && hud.playerToBreakM !== null,
    break: isQuietRoad && hud.breakawayCount > 0,
  };
  return isPhone ? pickPhoneLines(wanted) : new Set((Object.keys(wanted) as PhoneLine[]).filter((line) => wanted[line]));
}

/** The next sprint or climb line. The metres to the finish already stand large in the top bar. */
const Countdown: React.FC<{ hud: HudState }> = ({ hud }) => {
  const isSprint = hud.nextLineType === 'sprint';
  return (
    <div className={`${PILL} text-base phone:text-sm ${isSprint ? 'bg-emerald-400 border-emerald-200 text-slate-950' : 'bg-rose-500 border-rose-200 text-white'}`}>
      {isSprint ? 'SPRINT' : 'TOP'} · {hud.nextLineLabel} · {Math.round(hud.nextLineDistM)} m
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
      <span className="text-2xl phone:text-lg leading-none phone:leading-none">{formatClockGap(hud.gapToBreakSec)}</span>
      <span className={isUnder10 ? '' : 'text-slate-300'}>
        ◀ {hud.chasingTeamCode ? `${hud.chasingTeamCode} chasing` : 'PELOTON'}
      </span>
      {hud.playerToBreakM === null && hud.breakTrend && (
        <span className="pl-3 border-l border-current/30 max-lg:hidden"><TrendText trend={hud.breakTrend} /></span>
      )}
    </div>
  );
};

const PowerTestCard: React.FC<{ cal: NonNullable<HudState['calInfo']>; isPhone: boolean; onFinish: () => void }> = ({ cal, isPhone, onFinish }) => {
  const isCounting = cal.countdown !== null;
  // Upright the rider starts half-way down, so the numbers stand side by side and the words get two lines
  if (isPhone) {
    const isSteady = cal.kind === 'steady';
    return (
      <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-yellow-400/50 px-3.5 py-2 shadow-2xl">
        <div className="text-[13px] font-bold text-yellow-400">
          Part {cal.phaseIdx + 1} of {cal.phaseCount} · {cal.label}{isSteady && !isCounting ? ' · your average' : ''}
        </div>
        <div className="my-1 flex items-center justify-between gap-3 font-mono font-extrabold leading-none tabular-nums whitespace-nowrap">
          {isCounting ? (
            <>
              <span className="font-sans text-xl text-white whitespace-normal">{cal.nextLabel} starts in</span>
              <span className="text-5xl text-yellow-400">{cal.countdown}</span>
            </>
          ) : (
            <>
              <span className={`text-[40px] ${isSteady ? 'text-orange-400' : 'text-yellow-400'}`}>{isSteady ? cal.blockAvgW : cal.targetWatts} W</span>
              <span className="text-[34px] text-white">{formatTime(cal.leftSec)}</span>
            </>
          )}
        </div>
        {!isCounting && (
          <div className="flex items-center justify-between gap-3 text-sm leading-snug text-slate-200">
            <span className="line-clamp-2">
              {cal.kind === 'easy' && cal.nextLabel ? <>Next: <b className="text-white">{cal.nextLabel}</b>, {formatTime(cal.nextSec)}. You set the power</> : cal.cue}
            </span>
            {cal.finishText && (
              <button type="button" onClick={onFinish} className="min-h-11 max-w-[45%] shrink-0 text-yellow-300 font-semibold text-right">
                {cal.finishText}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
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
          {cal.kind === 'easy' && !isCounting && cal.nextLabel && (
            <div className="mt-1 text-xl text-slate-200">
              Next: <b className="text-white">{cal.nextLabel}</b>, {formatTime(cal.nextSec)}. You set the power
            </div>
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
              <div className="mt-1 text-3xl font-bold text-white">{formatTime(cal.leftSec)} left</div>
            </>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-end gap-3 text-[13px]">
        {cal.finishText && !isCounting && (
          <button onClick={onFinish} className="pointer-coarse:min-h-11 text-yellow-300 hover:underline font-semibold text-right">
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

interface WorkoutControlsProps {
  wo: NonNullable<HudState['woInfo']>;
  onFinish: () => void;
  onBias?: (deltaPct: number) => void;
  onSkip?: () => void;
  onToggleErg?: () => void;
}

/** ERG, easier and harder, the next block and the end: under the numbers, and on a phone in a bar of their own. */
export const WorkoutControls: React.FC<WorkoutControlsProps & { isPhone?: boolean; isOnSide?: boolean }> = ({ wo, isPhone = false, isOnSide = false, onFinish, onBias, onSkip, onToggleErg }) => {
  const [confirmFinish, setConfirmFinish] = React.useState(false);

  React.useEffect(() => {
    if (!confirmFinish) return;
    const t = window.setTimeout(() => setConfirmFinish(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmFinish]);

  const isFree = wo.mode === 'free';
  const modeLabel = isFree ? 'FREE' : wo.ergEnabled ? 'ERG' : 'SLOPE';
  const modeCls = isFree
    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
    : wo.ergEnabled
    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
    : 'bg-sky-500/20 border-sky-400 text-sky-300';

  return (
    <div className={isPhone ? `${isOnSide ? 'w-[42vw] self-end' : 'w-full'} rounded-xl pointer-events-auto bg-slate-950/92 border border-slate-800 px-2 py-1 flex items-center justify-between gap-1.5 text-sm` : 'mt-2 flex flex-wrap items-center justify-between gap-2 text-base'}>
      <div className="flex items-center gap-1.5 font-mono tabular-nums">
        <button
          type="button"
          onClick={onToggleErg}
          disabled={isFree}
          title="Toggle ERG / Slope mode (E)"
          className={`px-2 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded border font-bold transition ${modeCls} disabled:cursor-default`}
        >
          {modeLabel}
        </button>
        <div className="flex items-center rounded border border-slate-700 bg-slate-900 overflow-hidden">
          <button
            type="button"
            onClick={() => onBias?.(-5)}
            disabled={wo.biasPct <= 85}
            title="5% easier ([)"
            className="px-1.5 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-slate-300 hover:bg-slate-700 disabled:opacity-40 font-bold"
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
            className="px-1.5 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-slate-300 hover:bg-slate-700 disabled:opacity-40 font-bold"
          >
            +5%
          </button>
        </div>
        {wo.idx < wo.count - 1 && (
          <button
            type="button"
            onClick={onSkip}
            title="Go to the next block"
            className="px-2 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded border border-slate-700 bg-slate-900 hover:bg-slate-700 text-slate-200 font-semibold"
          >
            Skip →
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span className="phone:hidden text-slate-300 whitespace-nowrap">On target: {wo.compliancePct}%</span>
        {confirmFinish ? (
          <span className="flex items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() => {
                setConfirmFinish(false);
                onFinish();
              }}
              className="px-2 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded bg-emerald-400 text-slate-950 font-bold"
            >
              Stop now?
            </button>
            <button
              type="button"
              onClick={() => setConfirmFinish(false)}
              className="pointer-coarse:min-h-11 text-slate-400 hover:text-slate-200 font-semibold"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmFinish(true)}
            className="pointer-coarse:min-h-11 text-emerald-300 hover:underline font-semibold text-right whitespace-nowrap"
          >
            Stop here
          </button>
        )}
      </div>
    </div>
  );
};

const WorkoutCard: React.FC<WorkoutControlsProps & {
  cadenceRpm: number;
  isWaiting: boolean;
  /** A phone has the controls at its lower edge, so the card ends above the player. */
  isPhone: boolean;
}> = ({ wo, cadenceRpm, isWaiting, isPhone, onFinish, onBias, onSkip, onToggleErg }) => {
  const isFree = wo.mode === 'free';
  const cadMatch = !isWaiting && cadenceRpm > 0 && Math.abs(cadenceRpm - wo.targetCadence) <= 8;

  return (
    <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-emerald-500/40 p-3.5 phone:py-2.5 shadow-2xl">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-xl font-bold text-emerald-300 truncate">{wo.label}</span>
        <span className={`text-lg whitespace-nowrap tabular-nums ${cadMatch ? 'text-emerald-300 font-bold' : 'text-slate-300'}`}>{wo.targetCadence} rpm</span>
      </div>
      <div className="my-1.5 flex items-center justify-between gap-4 font-mono font-extrabold tabular-nums whitespace-nowrap text-[44px] sm:text-[60px] phone:text-[44px] leading-none">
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
      <div className={`mt-2.5 w-full rounded-lg bg-slate-900/90 border border-slate-800 px-1 py-0.5 relative overflow-hidden ${SHORT_UPRIGHT_HIDDEN} [@media(max-height:480px)]:hidden`}>
        <WorkoutProfileSvg
          intervals={wo.intervals}
          activeIdx={wo.idx}
          progressPct={wo.progressPct}
          biasPct={wo.biasPct}
          height={36}
        />
      </div>

      {!isPhone && <WorkoutControls wo={wo} onFinish={onFinish} onBias={onBias} onSkip={onSkip} onToggleErg={onToggleErg} />}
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
        <span className={isDone ? 'text-emerald-300' : 'text-amber-300'}>
          <span className="max-sm:hidden">{segment.name}</span>
          <span className="sm:hidden">{segment.kind === 'kom' ? 'KOM' : 'SPRINT'}</span>
        </span>
        <span>{formatSegmentTime(segment.elapsedSec)}</span>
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

export const StartBoxCard: React.FC<{ sb: NonNullable<HudState['startBox']> }> = ({ sb }) => {
  const isCounting = sb.countdown !== null;
  const pct = Math.max(0, Math.min(100, ((sb.totalSec - sb.leftSec) / Math.max(1, sb.totalSec)) * 100));
  return (
    <div className="w-full max-w-xl rounded-2xl pointer-events-auto bg-slate-950/95 border-2 border-yellow-400/70 p-4 phone:p-3 shadow-2xl space-y-3 phone:space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className={`text-[12px] font-bold uppercase tracking-widest text-yellow-400 ${SHORT_UPRIGHT_HIDDEN}`}>
            Easy roll-out
          </div>
          <div className="font-display text-2xl sm:text-3xl phone:text-xl font-extrabold text-white leading-tight mt-0.5">
            {sb.stageName}
          </div>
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

      <div className={`h-2 rounded-full bg-slate-800 overflow-hidden ${SHORT_UPRIGHT_HIDDEN}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-yellow-400 transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>

      <div className="rounded-xl bg-slate-900 border border-sky-400/35 px-3 py-2 phone:py-1.5 flex items-start gap-2 text-sm phone:leading-snug text-sky-100">
        <Radio className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden />
        <span>{sb.radioLine}</span>
      </div>

      {/* The briefing said these, and on a phone they would cover the player */}
      {sb.bullets.length > 0 && (
        <ul className="phone:hidden space-y-1 text-sm text-slate-200">
          {sb.bullets.map((line, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="text-yellow-400 font-bold leading-snug">•</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="pt-2 border-t border-slate-800 text-[13px] text-slate-300 phone:hidden">
        Warm up and steer with A and D or the buttons on your bars. The race starts by itself.
      </div>
    </div>
  );
};

interface RaceCenterProps {
  hud: HudState | null;
  showStartBox: boolean;
  isPhone: boolean;
  /** From `linesToShow`. */
  lines: ReadonlySet<PhoneLine>;
  message: RaceMessage | null;
  onFinishWorkout: () => void;
  onFinishCalibration: () => void;
  onWorkoutBias?: (deltaPct: number) => void;
  onWorkoutSkip?: () => void;
  onToggleErg?: () => void;
}

/** Broadcast pills, the next action and messages share one column, so they stack instead of covering each other. */
export const RaceCenter: React.FC<RaceCenterProps> = ({
  hud, showStartBox, isPhone, lines, message, onFinishWorkout, onFinishCalibration, onWorkoutBias, onWorkoutSkip, onToggleErg,
}) => (
  <>
    {showStartBox && hud?.startBox && <StartBoxCard sb={hud.startBox} />}
    {hud?.woInfo && (
      <WorkoutCard
        wo={hud.woInfo}
        cadenceRpm={hud.player.cadenceRpm}
        isWaiting={hud.isWaiting}
        isPhone={isPhone}
        onFinish={onFinishWorkout}
        onBias={onWorkoutBias}
        onSkip={onWorkoutSkip}
        onToggleErg={onToggleErg}
      />
    )}
    {hud?.freeRide && <FreeRideCue ride={hud.freeRide} />}
    {hud?.calInfo && <PowerTestCard cal={hud.calInfo} isPhone={isPhone} onFinish={onFinishCalibration} />}

    {hud && lines.has('countdown') && <Countdown hud={hud} />}
    {hud?.situation && lines.has('situation') && (
      <div className={`${PILL} text-sm sm:text-base phone:text-sm flex flex-wrap items-center justify-center gap-x-3 max-sm:whitespace-normal max-sm:rounded-2xl phone:whitespace-normal phone:rounded-2xl text-center ${SITUATION_CLS[hud.situation.tone]}`}>
        <span>{hud.situation.lead}</span>
        {hud.situation.detail && <span className="opacity-85 font-semibold">{hud.situation.detail}</span>}
      </div>
    )}
    {hud && lines.has('break') && <BreakPill hud={hud} />}
    {hud && hud.playerToBreakM !== null && lines.has('bridge') && (
      <div className={`${PILL} text-sm flex items-center gap-2 border-yellow-400/50 bg-slate-950/92 text-yellow-300`}>
        <span>YOU ▶ BREAK {Math.round(hud.playerToBreakM)} m</span>
        {hud.bridgeTrend && <span className="text-white"><TrendText trend={hud.bridgeTrend} /></span>}
      </div>
    )}
    {hud?.action && lines.has('action') && (
      <div
        className={`px-6 phone:px-4 py-1.5 phone:py-1 rounded-2xl border-2 shadow-2xl font-display font-extrabold tracking-wide leading-none max-w-full whitespace-nowrap max-sm:whitespace-normal text-center flex flex-wrap items-baseline justify-center gap-x-3 ${
          ACTION_CLS[hud.action.tone]
        } ${hud.action.text === 'GO!' ? 'text-7xl phone:text-5xl' : hud.action.isUrgent ? 'text-5xl phone:text-2xl' : 'text-4xl phone:text-2xl'}`}
      >
        <span>{hud.action.text}</span>
        {hud.action.detail && <span className="text-2xl phone:text-lg font-bold opacity-85 tabular-nums">{hud.action.detail}</span>}
      </div>
    )}
    {message && lines.has('message') &&
      (message.tone === 'radio' ? (
        <div className="px-4 py-1.5 rounded-2xl bg-slate-950/92 border border-sky-400/50 text-sky-100 font-semibold text-base phone:text-[13px] phone:leading-tight phone:py-1 shadow-xl max-w-full text-center flex items-center gap-2">
          <Radio className="w-4 h-4 text-sky-400 shrink-0" />
          <span>{message.text}</span>
        </div>
      ) : (
        <div
          className={`px-6 py-2 phone:py-1 rounded-2xl text-slate-950 font-display text-2xl font-extrabold tracking-wide shadow-2xl max-w-full text-center ${
            message.tone === 'good' ? 'bg-emerald-400' : message.tone === 'alert' ? 'bg-orange-400' : 'bg-yellow-400'
          }`}
        >
          {message.text}
        </div>
      ))}
  </>
);
