import React from 'react';

export interface WorkoutProfileInterval {
  durationSec: number;
  pct: number;
  pctEnd?: number;
  mode?: 'erg' | 'free';
}

export function intervalZoneColor(pct: number, isFree: boolean): string {
  if (isFree) return '#f59e0b';
  if (pct < 0.56) return '#94a3b8';
  if (pct < 0.76) return '#38bdf8';
  if (pct < 0.91) return '#34d399';
  if (pct < 1.06) return '#facc15';
  if (pct < 1.21) return '#fb923c';
  return '#f43f5e';
}

interface WorkoutProfileSvgProps {
  intervals: WorkoutProfileInterval[];
  activeIdx?: number;
  progressPct?: number;
  biasPct?: number;
  height?: number;
  className?: string;
}

/**
 * Shared colored SVG workout silhouette using cumulative time coordinates so
 * interval blocks never drift out of sync with the playhead on dense workouts.
 */
export const WorkoutProfileSvg: React.FC<WorkoutProfileSvgProps> = ({
  intervals,
  activeIdx,
  progressPct,
  biasPct = 100,
  height = 36,
  className = '',
}) => {
  const W = 360;
  const H = Math.max(20, height);
  const totalSec = Math.max(
    1,
    intervals.reduce((sum, iv) => sum + iv.durationSec, 0)
  );
  const biasScale = biasPct / 100;
  const maxPct =
    Math.max(
      1.25,
      ...intervals.map((iv) => Math.max(iv.pct, iv.pctEnd ?? iv.pct) * biasScale)
    ) * 1.06;

  let elapsedStart = 0;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={`w-full block ${className}`}
      style={{ height: H }}
      aria-hidden
    >
      {intervals.map((iv, i) => {
        const startSec = elapsedStart;
        const endSec = startSec + iv.durationSec;
        elapsedStart = endSec;
        const x0 = (startSec / totalSec) * W;
        const x1 = (endSec / totalSec) * W;
        const xRight = Math.max(x0 + 0.6, x1 - (x1 - x0 > 1.8 ? 0.6 : 0));
        const p0 = iv.pct * biasScale;
        const p1 = (iv.pctEnd ?? iv.pct) * biasScale;
        const y0 = H - Math.max(3, Math.min(H - 1, (p0 / maxPct) * (H - 2)));
        const y1 = H - Math.max(3, Math.min(H - 1, (p1 / maxPct) * (H - 2)));
        const fill = intervalZoneColor((p0 + p1) * 0.5, iv.mode === 'free');
        const isActive = activeIdx !== undefined && i === activeIdx;
        const isDone = activeIdx !== undefined && i < activeIdx;
        const opacity =
          activeIdx === undefined ? 0.88 : isActive ? 0.96 : isDone ? 0.3 : 0.58;
        return (
          <polygon
            key={i}
            points={`${x0.toFixed(2)},${H} ${x0.toFixed(2)},${y0.toFixed(2)} ${xRight.toFixed(2)},${y1.toFixed(2)} ${xRight.toFixed(2)},${H}`}
            fill={fill}
            fillOpacity={opacity}
            stroke={isActive ? '#f8fafc' : 'none'}
            strokeWidth={isActive ? 1 : 0}
          />
        );
      })}
      {progressPct !== undefined && (
        <line
          x1={(Math.max(0, Math.min(100, progressPct)) / 100) * W}
          y1={0}
          x2={(Math.max(0, Math.min(100, progressPct)) / 100) * W}
          y2={H}
          stroke="#f8fafc"
          strokeWidth={1.6}
        />
      )}
    </svg>
  );
};
