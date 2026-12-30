import React from 'react';
import { formatKm, formatTime } from '../../utils/format';
import { HudState } from './hudState';

/** Speed, distance to go and slope on one line, for screens too narrow for the top bar. Without a finish the time stands in the place of the distance. */
export const RideLine: React.FC<{ hud: HudState; showsDistance?: boolean }> = ({ hud, showsDistance = true }) => {
  const leftM = Math.max(0, hud.distanceTotalM - hud.player.distanceM);
  const isMetres = leftM < 999.5;
  const grade = Math.round(hud.player.gradePct * 10) / 10 || 0;
  return (
    <div className="px-4 max-sm:px-3 max-[389px]:px-2 py-1 rounded-xl bg-slate-950/92 border border-slate-700/80 flex items-baseline gap-5 max-sm:gap-3 max-[389px]:gap-2 font-mono tabular-nums whitespace-nowrap text-xl max-sm:text-lg font-extrabold text-white leading-tight">
      <span>
        {Math.round(hud.player.speedMs * 3.6)}
        <span className="ml-1 text-[12px] font-bold text-slate-400">km/h</span>
      </span>
      {showsDistance ? <span className={leftM < 300 ? 'text-rose-400' : isMetres ? 'text-yellow-400' : ''}>
        {isMetres ? Math.round(leftM) : formatKm(leftM)}
        <span className="ml-1 text-[12px] font-bold text-slate-400">{isMetres ? 'm' : 'km'} to go</span>
      </span> : <span>{formatTime(hud.elapsedSec)}</span>}
      <span className="text-base text-slate-300">
        {grade >= 0 ? '+' : ''}
        {grade.toFixed(1)}%
      </span>
    </div>
  );
};
