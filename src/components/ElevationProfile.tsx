import React, { useMemo } from 'react';
import { LiveRiderSimState, StageDefinition } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';

export interface ElevationMarkerDot {
  id: string;
  distanceM: number;
  isBreakaway: boolean;
}

export interface ElevationFreeRideSegment {
  id: string;
  startM: number;
  endM: number;
  kind: 'sprint' | 'kom';
  name: string;
}

interface ElevationProfileProps {
  stage: StageDefinition;
  scaleFactor: number;
  height?: number;
  compact?: boolean;
  playerDistM?: number;
  riders?: LiveRiderSimState[];
  markerDots?: ElevationMarkerDot[];
  freeRideSegments?: ReadonlyArray<ElevationFreeRideSegment>;
  showLocalZoom?: boolean;
  /** The road goes round, so what comes after the line is the start again. */
  isLoop?: boolean;
  /** No room for words: the two drawings only. */
  isLow?: boolean;
}

const gradeColor = (gradePct: number): string => {
  if (gradePct >= 8.5) return '#f43f5e';
  if (gradePct >= 5.5) return '#fb923c';
  if (gradePct >= 2.5) return '#facc15';
  if (gradePct >= -1) return '#34d399';
  return '#38bdf8';
};

export const ElevationProfile: React.FC<ElevationProfileProps> = React.memo(({
  stage,
  scaleFactor,
  height = 104,
  compact = false,
  playerDistM,
  riders,
  markerDots,
  freeRideSegments,
  showLocalZoom = false,
  isLoop = false,
  isLow = false,
}) => {
  const data = useMemo(() => {
    const spline = new CourseSpline(stage, scaleFactor);
    const profile = spline.sampleElevationProfile(80);
    const totalM = spline.totalLengthM;
    const minE = Math.min(...profile.map((p) => p.elevM));
    const maxE = Math.max(...profile.map((p) => p.elevM));
    const spanE = Math.max(25, maxE - minE);
    return { spline, profile, totalM, minE, maxE, spanE };
  }, [stage, scaleFactor]);

  const W = 440;
  const H = height;
  const padX = 10;
  const padTop = 14;
  const padBot = 14;

  const toX = (distM: number) => padX + (distM / Math.max(1, data.totalM)) * (W - padX * 2);
  const toY = (elevM: number) => H - padBot - ((elevM - data.minE) / data.spanE) * (H - padTop - padBot);

  const areaPath = useMemo(() => {
    const pts = data.profile.map((p) => `${toX(p.distM).toFixed(1)},${toY(p.elevM).toFixed(1)}`);
    return `M ${padX},${H - padBot} L ${pts.join(' L ')} L ${W - padX},${H - padBot} Z`;
  }, [data, H]);

  const linePath = useMemo(() => {
    return data.profile.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.distM).toFixed(1)},${toY(p.elevM).toFixed(1)}`).join(' ');
  }, [data, H]);

  const lineColor =
    stage.biome === 'alpine'
      ? '#ef4444'
      : stage.biome === 'hills'
      ? '#f97316'
      : stage.biome === 'boulevard'
      ? '#facc15'
      : '#38bdf8';

  const getElevAt = (distM: number) => {
    const idx = Math.min(
      data.profile.length - 1,
      Math.max(0, Math.round((distM / Math.max(1, data.totalM)) * (data.profile.length - 1)))
    );
    return data.profile[idx].elevM;
  };

  // Quantize to 25m steps so the local zoom bar stays crisp and cheap to recompute
  const zoomStartM = playerDistM !== undefined ? Math.floor(playerDistM / 25) * 25 : -1;
  const localZoom = useMemo(() => {
    if (!showLocalZoom || zoomStartM < 0) return null;
    const BINS = 30;
    const BIN_M = 50;
    const bins: Array<{ elevM: number; gradePct: number }> = [];
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxGrade = -999;
    const scratch = data.spline.sampleAtDistance(0);
    for (let i = 0; i < BINS; i++) {
      let d = zoomStartM + i * BIN_M + BIN_M * 0.5;
      if (d > data.totalM) {
        if (!isLoop) break; // nothing is left to climb after the finish
        d -= data.totalM;
      }
      data.spline.sampleAtDistanceInto(d, scratch);
      bins.push({ elevM: scratch.position.y, gradePct: scratch.gradePct });
      if (scratch.position.y < minZ) minZ = scratch.position.y;
      if (scratch.position.y > maxZ) maxZ = scratch.position.y;
      if (scratch.gradePct > maxGrade) maxGrade = scratch.gradePct;
    }
    if (bins.length === 0) return null;
    const spanZ = Math.max(18, maxZ - minZ);
    return { bins, minZ, spanZ, maxGrade, endsHere: bins.length < BINS };
  }, [showLocalZoom, zoomStartM, data, isLoop]);

  return (
    <div className="relative w-full select-none">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id={`grad-${stage.id}-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor} stopOpacity="0.45" />
            <stop offset="100%" stopColor={lineColor} stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Cobble sector bands */}
        {stage.waypoints.slice(0, -1).map((wp, i) => {
          if (wp.surface !== 'cobbles') return null;
          const next = stage.waypoints[i + 1];
          const x1 = toX(wp.distKm * 1000 * scaleFactor);
          const x2 = toX(next.distKm * 1000 * scaleFactor);
          return (
            <rect
              key={`cob-${i}`}
              x={x1}
              y={H - padBot - 4}
              width={Math.max(2, x2 - x1)}
              height={4}
              fill="#f59e0b"
              opacity={0.85}
            />
          );
        })}

        <path d={areaPath} fill={`url(#grad-${stage.id}-${compact ? 'c' : 'f'})`} />
        <path d={linePath} fill="none" stroke={lineColor} strokeWidth={compact ? 2 : 2.5} />

        {/* Free Ride timed Sprint / KOM highlight bands */}
        {freeRideSegments && freeRideSegments.map((seg) => {
          const x1 = toX(seg.startM);
          const x2 = toX(seg.endM);
          const col = seg.kind === 'kom' ? '#f43f5e' : '#10b981';
          return (
            <g key={seg.id}>
              <rect
                x={x1}
                y={padTop}
                width={Math.max(2, x2 - x1)}
                height={Math.max(1, H - padTop - padBot)}
                fill={col}
                fillOpacity={0.18}
              />
              <line x1={x1} y1={padTop} x2={x1} y2={H - padBot} stroke={col} strokeWidth={1.1} strokeDasharray="3 2" opacity={0.85} />
              <line x1={x2} y1={padTop} x2={x2} y2={H - padBot} stroke={col} strokeWidth={1.1} strokeDasharray="3 2" opacity={0.85} />
              <circle cx={x1} cy={padTop} r={compact ? 2.5 : 3.2} fill={col} stroke="#0f172a" strokeWidth={0.8} />
              <circle cx={x2} cy={padTop} r={compact ? 2.5 : 3.2} fill="#facc15" stroke="#0f172a" strokeWidth={0.8} />
            </g>
          );
        })}

        {/* Sprint / KOM vertical markers */}
        {stage.lines.map((ln) => {
          if (ln.type === 'flamme') return null;
          const lx = toX(ln.distKm * 1000 * scaleFactor);
          const ly = toY(getElevAt(ln.distKm * 1000 * scaleFactor));
          const col = ln.type === 'kom' ? '#ef4444' : ln.type === 'sprint' ? '#10b981' : '#38bdf8';
          return (
            <g key={ln.id}>
              <line x1={lx} y1={ly} x2={lx} y2={H - padBot} stroke={col} strokeWidth={1} strokeDasharray="3 2" opacity={0.7} />
              <circle cx={lx} cy={ly} r={compact ? 3 : 4} fill={col} stroke="#0f172a" strokeWidth={1} />
            </g>
          );
        })}

        {/* Live AI dots */}
        {markerDots
          ? markerDots.slice(0, 6).map((dot) => (
              <circle
                key={dot.id}
                cx={toX(dot.distanceM)}
                cy={toY(getElevAt(dot.distanceM))}
                r={3}
                fill={dot.isBreakaway ? '#38bdf8' : '#e2e8f0'}
                opacity={0.9}
              />
            ))
          : riders &&
            riders
              .filter((r) => !r.isPlayer && (r.groupLabel === 'Breakaway' || r.position === 1 || r.position === 12))
              .slice(0, 6)
              .map((r) => (
                <circle
                  key={r.id}
                  cx={toX(r.distanceM)}
                  cy={toY(getElevAt(r.distanceM))}
                  r={3}
                  fill={r.groupLabel === 'Breakaway' ? '#38bdf8' : '#e2e8f0'}
                  opacity={0.9}
                />
              ))}

        {/* Player live dot */}
        {playerDistM !== undefined && (
          <g>
            <line
              x1={toX(playerDistM)}
              y1={padTop}
              x2={toX(playerDistM)}
              y2={H - padBot}
              stroke="#facc15"
              strokeWidth={1.2}
              opacity={0.55}
            />
            <circle
              cx={toX(playerDistM)}
              cy={toY(getElevAt(playerDistM))}
              r={compact ? 4.5 : 5.5}
              fill="#facc15"
              stroke="#0f172a"
              strokeWidth={1.5}
            />
          </g>
        )}

        {!compact && (
          <>
            <text x={padX} y={H - 2} fill="#94a3b8" fontSize="9" fontFamily="monospace">
              0 km
            </text>
            <text x={W - padX} y={H - 2} fill="#94a3b8" fontSize="9" fontFamily="monospace" textAnchor="end">
              {(data.totalM / 1000).toFixed(1)} km · +{Math.round(stage.elevationGainM * scaleFactor)} m
            </text>
          </>
        )}
      </svg>

      {localZoom && (
        <div className="mt-1 pt-1 border-t border-slate-800/80">
          <div className={isLow ? 'hidden' : 'flex justify-between text-sm font-mono text-slate-400 px-0.5 mb-0.5'}>
            <span>{localZoom.endsHere ? 'To the finish' : 'Next 1.5 km'}</span>
            <span className={localZoom.maxGrade >= 6 ? 'text-rose-400 font-bold' : localZoom.maxGrade >= 3 ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
              max {localZoom.maxGrade >= 0 ? '+' : ''}{localZoom.maxGrade.toFixed(1)}%
            </span>
          </div>
          <svg viewBox="0 0 300 24" className="w-full h-6 block">
            {localZoom.bins.map((b, i) => {
              const barH = Math.max(4, Math.round(4 + ((b.elevM - localZoom.minZ) / localZoom.spanZ) * 19));
              return (
                <rect
                  key={i}
                  x={i * 10 + 0.5}
                  y={24 - barH}
                  width={9}
                  height={barH}
                  rx={1}
                  fill={gradeColor(b.gradePct)}
                  opacity={i === 0 ? 1 : 0.85}
                />
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
});
