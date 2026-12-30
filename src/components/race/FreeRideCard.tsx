import React from 'react';
import { formatTime } from '../../utils/format';
import { formatEuro } from '../ui';
import { HudState } from './hudState';

/** What the ride has earned so far, small and at the edge, so the road stays in view. */
export const FreeRideCard: React.FC<{ ride: NonNullable<HudState['freeRide']>; onFinish: () => void }> = ({ ride, onFinish }) => {
  const [confirmFinish, setConfirmFinish] = React.useState(false);

  React.useEffect(() => {
    if (!confirmFinish) return;
    const t = window.setTimeout(() => setConfirmFinish(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmFinish]);

  const { challenge, sprint, nextSegment } = ride;
  const next =
    sprint && !sprint.isNow
      ? `${sprint.label} in ${formatTime(sprint.sec)}`
      : nextSegment && nextSegment.distToStartM <= 600
      ? `${nextSegment.kind === 'kom' ? 'KOM' : 'Sprint'} in ${nextSegment.distToStartM} m`
      : null;

  return (
    <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-3 py-2 space-y-1.5 w-full tabular-nums">
      <div className="flex items-baseline justify-between gap-2 text-sm font-mono font-bold text-slate-200 whitespace-nowrap">
        <span>{(Math.floor(ride.distanceKm * 10) / 10).toFixed(1)} km</span>
        <span>{ride.elevationM} m up</span>
        <span className="text-emerald-400">{formatEuro(ride.cash)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-[13px] text-slate-300">
        <span className="font-semibold">{ride.skillPoints === 1 ? '1 skill point' : `${ride.skillPoints} skill points`}</span>
        <span className="font-mono">{ride.finishPoints > 0 ? `+${ride.finishPoints} at the finish` : ride.kmToNextPoint === null ? 'max reached' : `next in ${(Math.ceil(ride.kmToNextPoint * 10) / 10).toFixed(1)} km`}</span>
      </div>
      {challenge && (
        <div>
          <div className={`text-[13px] truncate ${challenge.isHit ? 'text-emerald-300 font-semibold' : 'text-slate-300'}`} title={challenge.label}>
            {challenge.isHit ? 'Challenge done' : challenge.progressText}
          </div>
          <div
            className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-label={challenge.label}
            aria-valuenow={challenge.pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={`h-full ${challenge.isHit ? 'bg-emerald-400' : 'bg-yellow-400'}`} style={{ width: `${challenge.pct}%` }} />
          </div>
        </div>
      )}
      {next && <div className="text-[13px] font-semibold text-amber-300 truncate">{next}</div>}
      <button
        type="button"
        onClick={() => {
          if (!confirmFinish) return setConfirmFinish(true);
          setConfirmFinish(false);
          onFinish();
        }}
        className={`w-full py-1 pointer-coarse:min-h-11 rounded-md font-bold text-[13px] cursor-pointer ${
          confirmFinish ? 'bg-yellow-400 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
        }`}
      >
        {confirmFinish ? 'Tap again to finish' : 'Finish ride'}
      </button>
    </div>
  );
};
