import React, { useEffect, useState } from 'react';
import { chartIndexForKey, findNearestChartIndex, peakPowersFromChart } from '../engine/rideAnalytics';
import { getActivity, RecordedActivity, subscribeActivities } from '../storage/activityStorage';
import { formatTime, getPowerZone } from '../utils/format';

const ZONE_META = [
  { label: 'Z1', name: 'Recovery', color: '#94a3b8' },
  { label: 'Z2', name: 'Endurance', color: '#38bdf8' },
  { label: 'Z3', name: 'Tempo', color: '#34d399' },
  { label: 'Z4', name: 'Threshold', color: '#facc15' },
  { label: 'Z5', name: 'VO2 Max', color: '#fb923c' },
  { label: 'Z6', name: 'Anaerobic', color: '#f43f5e' },
] as const;

interface RideTelemetryPanelProps {
  activityId: string | null;
  ftp: number;
  isWorkout?: boolean;
  hidesWork?: boolean;
}

export const RideTelemetryPanel: React.FC<RideTelemetryPanelProps> = ({
  activityId,
  ftp,
  isWorkout = false,
  hidesWork = false,
}) => {
  const [activity, setActivity] = useState<RecordedActivity | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (!activityId) {
        setActivity(null);
        return;
      }
      getActivity(activityId).then((rec) => {
        if (alive) setActivity(rec);
      });
    };
    load();
    const unsub = subscribeActivities(load);
    return () => {
      alive = false;
      unsub();
    };
  }, [activityId]);

  if (!activity) return null;

  const np = activity.normalizedPowerW;
  const effFtp = activity.ftpW ?? ftp;
  const ifVal = activity.intensityFactor ?? (np && effFtp > 0 ? np / effFtp : undefined);
  const tssVal =
    activity.trainingStressScore ??
    (np && ifVal !== undefined && effFtp > 0 && activity.movingSec > 0
      ? ((activity.movingSec * np * ifVal) / (effFtp * 3600)) * 100
      : undefined);
  const vi = np && activity.avgWatts > 0 ? np / activity.avgWatts : undefined;

  const metrics: Array<[string, string]> = [
    // A very short ride, or one without watts, has none of these
    ...(np ? ([['Normalized Power', `${np} W`]] as Array<[string, string]>) : []),
    ...(ifVal !== undefined ? ([['Intensity Factor', ifVal.toFixed(2)]] as Array<[string, string]>) : []),
    ...(tssVal !== undefined ? ([['TSS', `${Math.round(tssVal)}`]] as Array<[string, string]>) : []),
    ...(vi !== undefined ? ([['Variability (VI)', vi.toFixed(2)]] as Array<[string, string]>) : []),
    // A race report lists the work with its other totals
    ...(!hidesWork ? ([['Work', `${Math.round(activity.workKj)} kJ`]] as Array<[string, string]>) : []),
    ...(activity.avgHrBpm
      ? ([['Avg / Max HR', `${activity.avgHrBpm}${activity.maxHrBpm ? ` / ${activity.maxHrBpm}` : ''} bpm`]] as Array<[string, string]>)
      : []),
    ...(activity.avgCadenceRpm ? ([['Avg Cadence', `${activity.avgCadenceRpm} rpm`]] as Array<[string, string]>) : []),
  ];

  const zones = activity.zoneSeconds;
  const zoneTotal = zones ? zones.reduce((s, v) => s + v, 0) : 0;

  const series = activity.chartSeries ?? [];
  const hasChart = series.length >= 2;
  const chartW = 600;
  const chartH = 132;
  const padT = 8;
  const padB = 14;
  const innerH = chartH - padT - padB;
  const maxW = hasChart
    ? Math.max(effFtp * 1.25, 220, ...series.map((p) => Math.max(p.watts, p.targetW ?? 0)))
    : 300;
  const minAlt = hasChart ? Math.min(...series.map((p) => p.altM)) : 0;
  const maxAlt = hasChart ? Math.max(...series.map((p) => p.altM)) : 10;
  const altRange = Math.max(10, maxAlt - minAlt);
  const hasTarget = hasChart && series.some((p) => (p.targetW ?? 0) > 0);

  const px = (i: number) => (series.length <= 1 ? 0 : (i / (series.length - 1)) * chartW);
  const pyW = (w: number) => padT + innerH - Math.max(0, Math.min(1, w / maxW)) * innerH;
  const pyAlt = (a: number) => padT + innerH - ((a - minAlt) / altRange) * (innerH * 0.55);

  const elevAreaPath = hasChart
    ? `M0,${padT + innerH} ` +
      series.map((p, i) => `L${px(i).toFixed(1)},${pyAlt(p.altM).toFixed(1)}`).join(' ') +
      ` L${chartW},${padT + innerH} Z`
    : '';
  const powerLinePath = hasChart
    ? series.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${pyW(p.watts).toFixed(1)}`).join(' ')
    : '';
  const targetLinePath = hasTarget
    ? series
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${pyW(p.targetW ?? 0).toFixed(1)}`)
        .join(' ')
    : '';
  const ftpLineY = pyW(effFtp);

  const laps = activity.laps ?? [];
  const showLaps = isWorkout ? laps.length >= 1 : laps.length > 1;
  const hasLapTarget = laps.some((l) => (l.targetWatts ?? 0) > 0);
  const hasLapHr = laps.some((l) => l.avgHrBpm > 0);
  const hasLapCad = laps.some((l) => l.avgCadenceRpm > 0);

  const peaks = activity.peaks ?? peakPowersFromChart(series);
  const peakItems = ([['5 s', peaks.peak5sW], ['1 min', peaks.peak1mW], ['5 min', peaks.peak5mW]] as const).filter(([, w]) => w !== null);

  const hoverPt = hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;
  const hoverLeftPct = hoveredIdx !== null && hoverPt ? (px(hoveredIdx) / chartW) * 100 : 0;
  const hoverZone = hoverPt ? getPowerZone(hoverPt.watts, effFtp) : null;

  const handleChartPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasChart) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const idx = findNearestChartIndex(series, normX);
    setHoveredIdx(idx >= 0 ? idx : null);
  };

  return (
    <div className="space-y-5 mt-5 pt-4 border-t-2 border-raised tabular-nums">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-x-6 gap-y-3">
        {metrics.map(([k, v]) => (
          <div key={k}>
            <dt className="text-meta text-mid">{k}</dt>
            <dd className="font-display text-lead font-bold">{v}</dd>
          </div>
        ))}
      </dl>

      {peakItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-meta font-semibold text-mid mr-1">Best efforts</span>
          {peakItems.map(([label, watts]) => (
            <span
              key={label}
              className="rounded-lg bg-well border border-rule/50 px-3 py-1.5 text-meta flex items-baseline gap-2"
            >
              <span className="text-mid">{label}</span>
              <span className="font-mono font-bold text-hi">{watts} W</span>
            </span>
          ))}
        </div>
      )}

      {hasChart && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-mid mb-1.5">
            <span className="font-semibold text-hi">Power &amp; elevation</span>
            <span className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-maillot inline-block" /> Power
              </span>
              {hasTarget && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 border-t border-dashed border-good inline-block" /> Target
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 border-t border-dashed border-mid inline-block" /> FTP {effFtp} W
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2 bg-rule/70 inline-block rounded-xs" /> Elevation
              </span>
            </span>
          </div>
          <div className="rounded-lg bg-well border border-rule/50 p-2.5">
            <div className="text-[13px] font-mono text-hi leading-none pb-1.5">{Math.round(maxW)} W</div>
            <div
              className="relative h-36 cursor-crosshair touch-pan-y"
              role="slider"
              tabIndex={0}
              aria-label="Power and elevation graph. Arrow keys move along the ride."
              aria-valuemin={0}
              aria-valuemax={series.length - 1}
              aria-valuenow={hoveredIdx ?? 0}
              aria-valuetext={hoverPt ? `${formatTime(hoverPt.tSec)}, ${Math.round(hoverPt.watts)} W` : 'No point picked'}
              onPointerDown={handleChartPointerMove}
              onPointerMove={handleChartPointerMove}
              // A finger leaves the numbers standing when it is lifted, a mouse takes them along
              onPointerLeave={(e) => e.pointerType === 'mouse' && setHoveredIdx(null)}
              onBlur={() => setHoveredIdx(null)}
              onKeyDown={(e) => {
                const to = chartIndexForKey(e.key, hoveredIdx, series.length);
                if (to === null) return;
                e.preventDefault();
                e.stopPropagation();
                setHoveredIdx(to);
              }}
            >
              <svg viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>
                <path d={elevAreaPath} fill="#2f5866" fillOpacity={0.35} />
                <line x1={0} y1={ftpLineY} x2={chartW} y2={ftpLineY} stroke="#b7cdd1" strokeWidth={1} strokeDasharray="4 4" opacity={0.65} vectorEffect="non-scaling-stroke" />
                {hasTarget && (
                  <path d={targetLinePath} fill="none" stroke="#74dda0" strokeWidth={1.8} strokeDasharray="4 3" opacity={0.92} vectorEffect="non-scaling-stroke" />
                )}
                <path d={powerLinePath} fill="none" stroke="#ffd21a" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </svg>
              {hoverPt && (
                <div className="absolute inset-y-0 w-px bg-hi/60 pointer-events-none" style={{ left: `${hoverLeftPct}%` }} aria-hidden>
                  {[[pyAlt(hoverPt.altM), 'bg-mid'], [pyW(hoverPt.watts), 'bg-maillot']].map(([y, cls]) => (
                    <span
                      key={cls}
                      className={`absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full border border-well ${cls}`}
                      style={{ top: `${(Number(y) / chartH) * 100}%` }}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-between text-[13px] font-mono text-mid leading-none pt-1.5">
              <span>0:00</span>
              <span>
                {formatTime(activity.movingSec)} · {(activity.distanceM / 1000).toFixed(1)} km
              </span>
            </div>
          </div>
          {/* Its own line of fixed height, so the graph stays put under the finger */}
          <p className="mt-2 min-h-12 sm:min-h-6 font-mono text-meta text-mid flex flex-wrap items-baseline gap-x-4">
            {hoverPt && hoverZone ? (
              <>
                <span className="font-semibold text-hi">{formatTime(hoverPt.tSec)}</span>
                <span className={hoverZone.colorClass}>{Math.round(hoverPt.watts)} W</span>
                {hoverPt.targetW ? <span>target {Math.round(hoverPt.targetW)} W</span> : null}
                {hoverPt.hr ? <span className="text-rose-300">{hoverPt.hr} bpm</span> : null}
                <span>{(hoverPt.distM / 1000).toFixed(1)} km</span>
                <span>{Math.round(hoverPt.altM)} m high</span>
              </>
            ) : (
              <span className="font-menu">Point at the graph to see the numbers.</span>
            )}
          </p>
        </div>
      )}

      {zones && zoneTotal > 0 && (
        <div>
          <div className="text-meta font-semibold mb-2">Time in power zones (FTP {effFtp} W)</div>
          <div className="space-y-1.5">
            {ZONE_META.map((z, i) => {
              const sec = zones[i];
              const pct = (sec / zoneTotal) * 100;
              return (
                <div key={z.label} className="grid grid-cols-[7.5rem_1fr_8.5rem] gap-3 items-center text-meta">
                  <span className="font-semibold whitespace-nowrap">
                    <span className="inline-block w-6" style={{ color: z.color }}>
                      {z.label}
                    </span>{' '}
                    <span className="text-mid font-normal">{z.name}</span>
                  </span>
                  <div className="h-3 rounded-sm bg-raised overflow-hidden">
                    <div
                      className="h-full rounded-sm transition-all"
                      style={{ width: `${pct.toFixed(1)}%`, backgroundColor: z.color }}
                    />
                  </div>
                  <span className="text-right font-mono whitespace-nowrap text-mid">
                    {formatTime(sec)} · {Math.round(pct)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showLaps && (
        <div>
          <div className="text-meta font-semibold mb-2">
            {isWorkout ? 'Every block' : 'Lap by lap'}
          </div>
          <div className="max-h-60 overflow-y-auto border border-rule/40 rounded">
            <table className="w-full text-left text-meta">
              <thead className="sticky top-0 bg-panel text-mid border-b border-raised">
                <tr>
                  <th className="py-1.5 px-2.5 font-semibold">Split</th>
                  <th className="py-1.5 px-2 font-semibold text-right">Time</th>
                  <th className="py-1.5 px-2 font-semibold text-right">Avg W</th>
                  <th className="py-1.5 px-2 font-semibold text-right">Max W</th>
                  {hasLapTarget && <th className="py-1.5 px-2 font-semibold text-right">Target</th>}
                  {hasLapHr && <th className="py-1.5 px-2 font-semibold text-right">HR</th>}
                  {hasLapCad && <th className="py-1.5 px-2 font-semibold text-right">Cad</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-raised font-mono">
                {laps.map((l, i) => (
                  <tr key={`${l.label}-${i}`}>
                    <td className="py-1.5 px-2.5 font-sans font-semibold">{l.label}</td>
                    <td className="py-1.5 px-2 text-right">{formatTime(l.timerSec)}</td>
                    <td className="py-1.5 px-2 text-right">{l.avgWatts} W</td>
                    <td className="py-1.5 px-2 text-right text-mid">{l.maxWatts} W</td>
                    {hasLapTarget && (
                      <td className="py-1.5 px-2 text-right text-mid">
                        {l.targetWatts ? `${l.targetWatts} W` : '–'}
                      </td>
                    )}
                    {hasLapHr && (
                      <td className="py-1.5 px-2 text-right text-mid">
                        {l.avgHrBpm > 0 ? `${l.avgHrBpm}` : '–'}
                      </td>
                    )}
                    {hasLapCad && (
                      <td className="py-1.5 px-2 text-right text-mid">
                        {l.avgCadenceRpm > 0 ? `${l.avgCadenceRpm}` : '–'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
