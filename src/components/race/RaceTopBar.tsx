import React from 'react';
import { formatClockGap, formatKm, formatTime } from '../../utils/format';
import { routeGapText } from '../../engine/routeBest';
import { HudState } from './hudState';

/** From here on the line has its own countdown under the bar. */
export const LINE_PILL_FROM_M = 500;

interface RaceTopBarProps {
  hud: HudState;
  mode: 'race' | 'workout' | 'calibration';
  title: string;
  isTT: boolean;
  isRoute?: boolean;
}

/** Zwift-inspired compact top-center telemetry bar with stage progress rail. */
export const RaceTopBar: React.FC<RaceTopBarProps> = ({ hud, mode, title, isTT, isRoute = false }) => {
  const isRace = mode === 'race';
  const showDistance = isRace || isRoute;
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  const progressPct = Math.max(0, Math.min(100, (hud.player.distanceM / Math.max(1, hud.distanceTotalM)) * 100));
  const routeGapSec = hud.freeRide?.routeGapSec ?? null;
  const bestDistM = hud.freeRide?.routeBestDistM ?? null;
  const bestPct = bestDistM === null ? null : Math.min(100, (bestDistM / Math.max(1, hud.distanceTotalM)) * 100);
  const gradeShown = Math.round(hud.player.gradePct * 10) / 10 || 0;
  const gradeCls =
    hud.player.gradePct >= 6
      ? 'text-rose-400'
      : hud.player.gradePct >= 2
      ? 'text-amber-300'
      : hud.player.gradePct <= -2
      ? 'text-sky-400'
      : 'text-emerald-300';

  return (
    <div className="w-full max-w-[520px] rounded-2xl bg-slate-950/92 border border-slate-700/80 px-3.5 py-2 shadow-2xl tabular-nums pointer-events-auto">
      <div className="flex items-baseline justify-between gap-3 sm:gap-5">
        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="font-mono text-2xl sm:text-3xl font-extrabold text-white leading-none">
            {hud.isWaiting ? '–' : Math.round(hud.player.speedMs * 3.6)}
          </span>
          <span className="text-[13px] font-semibold text-slate-300">km/h</span>
        </div>

        <div className="flex items-baseline gap-1 whitespace-nowrap">
          {showDistance ? (
            <>
              <span
                className={`font-mono text-2xl sm:text-3xl font-extrabold leading-none ${
                  leftM < 300 ? 'text-rose-400' : leftM < 999.5 ? 'text-yellow-400' : 'text-white'
                }`}
              >
                {leftM < 999.5 ? Math.round(leftM) : formatKm(leftM)}
              </span>
              <span className="text-[13px] font-semibold text-slate-300">{leftM < 999.5 ? 'm' : 'km'}</span>
            </>
          ) : (
            <span className="text-sm font-bold text-emerald-300 truncate max-w-[160px] max-sm:hidden">{title}</span>
          )}
        </div>

        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className={`font-mono text-xl sm:text-2xl font-extrabold leading-none ${gradeCls}`}>
            {gradeShown >= 0 ? '+' : ''}
            {gradeShown.toFixed(1)}%
          </span>
        </div>

        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="font-mono text-xl sm:text-2xl font-bold text-slate-200 leading-none">
            {formatTime(hud.elapsedSec)}
          </span>
        </div>
      </div>

      {showDistance && (
        <div className="relative mt-1.5">
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden" role="progressbar" aria-valuenow={Math.round(progressPct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full transition-[width] duration-200 ${isRoute ? 'bg-emerald-400' : 'bg-sky-400'}`} style={{ width: `${progressPct}%` }} />
          </div>
          {bestPct !== null && (
            <span className="absolute -top-0.5 -ml-[3px] w-1.5 h-2.5 rounded-sm bg-yellow-300 border border-slate-950 transition-[left] duration-200" style={{ left: `${bestPct}%` }} title="Your best ride" />
          )}
        </div>
      )}

      {isRoute && !isRace && (
        <div className="mt-1 flex items-baseline justify-between gap-3 text-[13.5px] font-semibold">
          <span className="text-emerald-300 truncate">{title}</span>
          {routeGapSec !== null && (
            <span className={`shrink-0 text-base sm:text-lg leading-tight ${routeGapSec < 0.5 ? 'text-yellow-300' : 'text-slate-300'}`}>{routeGapText(routeGapSec)}</span>
          )}
        </div>
      )}

      {isRace && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[13.5px] font-mono text-slate-300 whitespace-nowrap">
          <span className="truncate">
            <span className="text-slate-400">
              {hud.player.groupLabel === 'Peloton' && hud.pelotonPaceLabel
                ? `Peloton · ${hud.pelotonPaceLabel}`
                : hud.player.groupLabel}
            </span>
            {isTT && hud.gapToBestSec !== null ? (
              <span className={`ml-2 font-bold ${hud.gapToBestSec <= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                {hud.gapToBestSec > 0 ? '+' : '-'}
                {Math.abs(hud.gapToBestSec).toFixed(1)}s to the best
              </span>
            ) : (
              <span className="ml-2 font-bold text-yellow-300">
                {formatClockGap(Math.abs(hud.player.gapToLeaderSec), hud.player.gapToLeaderSec < 0 ? '-' : '+')}
              </span>
            )}
          </span>
          {hud.nextLineLabel && hud.nextLineType !== 'flamme' && hud.nextLineDistM > LINE_PILL_FROM_M && (
            <span className="text-emerald-300 font-semibold shrink-0">
              {hud.nextLineLabel}{' '}
              {hud.nextLineDistM < 999.5
                ? `${Math.max(0, Math.round(hud.nextLineDistM))} m`
                : `${formatKm(hud.nextLineDistM)} km`}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
