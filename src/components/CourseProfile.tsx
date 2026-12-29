import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StageDefinition } from '../types/game';
import { Course } from '../engine/courseInsight';
import { sentenceCase } from '../utils/format';

/** Printed roadbook colours: the steeper, the darker. */
const STEEPNESS = [
  { min: 9, color: '#5b1220', label: '9% or more' },
  { min: 6, color: '#c22f2f', label: '6 to 9%' },
  { min: 3, color: '#ee8f2d', label: '3 to 6%' },
  { min: -Infinity, color: '#a9c08a', label: 'Under 3%' },
];
const colorOf = (gradePct: number) => STEEPNESS.find((s) => gradePct >= s.min)!.color;

interface CourseProfileProps {
  stage: StageDefinition;
  course: Course;
  height: number;
  /** Lower where the profile itself is narrow */
  phoneHeight?: number;
  /** Names the key points and shows the legend */
  detailed?: boolean;
}

interface KeyPoint {
  id: string;
  distM: number;
  label: string;
  sub: string;
}

const SLICES = 30;

export const CourseProfile: React.FC<CourseProfileProps> = ({ stage, course, height: fullHeight, phoneHeight = fullHeight, detailed = false }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const height = width < 480 ? phoneHeight : fullHeight;

  // Drawn at real pixel size, so the lettering never scales down with the screen
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { points, totalM } = course;
  const elevs = points.map((p) => p.elevM);
  const minE = Math.min(...elevs);
  // Low enough for the small rises of a flat course to show, and its colours still say that it is flat
  const spanE = Math.max(40, Math.max(...elevs) - minE);
  const bottom = 26;
  const baseY = height - bottom;
  const toX = (m: number) => (m / totalM) * width;
  const toYFrom = (top: number, e: number) => baseY - 10 - ((e - minE) / spanE) * (baseY - 10 - top);
  const elevAt = (m: number) => {
    const f = Math.min(points.length - 1, Math.max(0, (m / totalM) * (points.length - 1)));
    const i = Math.min(points.length - 2, Math.floor(f));
    return points[i].elevM + (points[i + 1].elevM - points[i].elevM) * (f - i);
  };

  const slices = useMemo(() => {
    const per = (points.length - 1) / SLICES;
    return Array.from({ length: SLICES }, (_, i) => {
      const seg = points.slice(Math.round(i * per), Math.round((i + 1) * per) + 1);
      const a = seg[0];
      const b = seg[seg.length - 1];
      return { seg, gradePct: ((b.elevM - a.elevM) / Math.max(1, b.distM - a.distM)) * 100 };
    });
  }, [points]);

  const cobbles = useMemo(() => {
    const out: { from: number; to: number }[] = [];
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1].surface !== 'cobbles') continue;
      const last = out[out.length - 1];
      if (last && last.to === points[i - 1].distM) last.to = points[i].distM;
      else out.push({ from: points[i - 1].distM, to: points[i].distM });
    }
    return out;
  }, [points]);

  const { crosswind } = course;
  const scale = totalM / 1000 / stage.baseDistanceKm;
  const keyPoints: KeyPoint[] = stage.lines
    .filter((l) => l.type !== 'flamme')
    .map((l) => ({
      id: l.id,
      distM: l.distKm * 1000 * scale,
      label: l.label.replace(/^Check \d+ — /, '').replace(/ — /, ', '),
      sub: `${l.type === 'kom' ? 'Climb' : l.type === 'sprint' ? 'Sprint' : 'Time check'}, km ${(l.distKm * scale).toFixed(1)}`,
    }));

  // Two rows of labels are enough to keep neighbours apart
  let lastRight = [-Infinity, -Infinity];
  const labels = keyPoints.map((k) => {
    const w = Math.max(k.label.length * 9, k.sub.length * 7.6) + 12;
    const x = Math.max(w / 2, Math.min(width - w / 2, toX(k.distM)));
    const row = x - w / 2 > lastRight[0] ? 0 : 1;
    lastRight = lastRight.map((r, i) => (i === row ? x + w / 2 : r));
    return { ...k, x, row };
  });

  const top = !detailed ? 12 : labels.some((l) => l.row === 1) ? 84 : 48;
  const toY = (e: number) => toYFrom(top, e);

  const stepKm = [0.5, 1, 2, 5].find((s) => (s / (totalM / 1000)) * width > 58) ?? 5;
  const ticks = Array.from({ length: Math.floor(totalM / 1000 / stepKm) + 1 }, (_, i) => i * stepKm).filter(
    (km) => toX(km * 1000) < width - 74
  );
  const used = STEEPNESS.filter((s) => slices.some((sl) => colorOf(sl.gradePct) === s.color)).reverse();

  return (
    <div ref={boxRef} className="w-full">
      <svg
        width={width}
        height={height}
        className="block"
        role="img"
        aria-label={`Course profile, ${(totalM / 1000).toFixed(1)} km. ${keyPoints.map((k) => `${k.label}: ${k.sub}`).join('. ')}`}
        fontFamily="var(--font-menu)"
      >
        {slices.map(({ seg, gradePct }, i) => (
          <path
            key={i}
            d={`M ${toX(seg[0].distM)},${baseY} L ${seg.map((p) => `${toX(p.distM).toFixed(1)},${toY(p.elevM).toFixed(1)}`).join(' L ')} L ${toX(seg[seg.length - 1].distM)},${baseY} Z`}
            fill={colorOf(gradePct)}
            stroke={colorOf(gradePct)}
          />
        ))}
        <path
          d={`M ${points.map((p) => `${toX(p.distM).toFixed(1)},${toY(p.elevM).toFixed(1)}`).join(' L ')}`}
          fill="none"
          stroke="#12262c"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        {crosswind.map((c) => (
          <g key={c.startM} fill="#2f86b8">
            <rect x={toX(c.startM)} width={toX(c.endM) - toX(c.startM)} y={baseY - (detailed ? 44 : 26)} height={detailed ? 44 : 26} opacity={0.3} />
            <rect x={toX(c.startM)} width={toX(c.endM) - toX(c.startM)} y={baseY - (detailed ? 47 : 29)} height={4} />
          </g>
        ))}
        {cobbles.map((c) => (
          <line
            key={c.from}
            x1={toX(c.from)}
            x2={toX(c.to)}
            y1={baseY - 4}
            y2={baseY - 4}
            stroke="#12262c"
            strokeWidth={6}
            strokeDasharray="4 3"
          />
        ))}
        <line x1={0} x2={width} y1={baseY} y2={baseY} stroke="#12262c" strokeWidth={2} />

        {labels.map((k) => {
          const px = toX(k.distM);
          const py = toY(elevAt(k.distM));
          const ty = detailed ? 18 + k.row * 38 : 0;
          return (
            <g key={k.id}>
              {detailed && <line x1={px} x2={px} y1={ty + 22} y2={py} stroke="#12262c" strokeWidth={1.5} />}
              <circle cx={px} cy={py} r={5} fill="#f1f4ea" stroke="#12262c" strokeWidth={2.5} />
              {detailed && (
                <text x={k.x} y={ty} textAnchor="middle" fill="#12262c" stroke="#f1f4ea" strokeWidth={4} paintOrder="stroke">
                  <tspan fontSize={16} fontWeight={700}>{k.label}</tspan>
                  <tspan x={k.x} dy={17} fontSize={15} fill="#48606a">{k.sub}</tspan>
                </text>
              )}
            </g>
          );
        })}

        {ticks.map((km) => (
          <text key={km} x={Math.max(1, toX(km * 1000))} y={height - 6} fontSize={15} fill="#48606a" textAnchor={km === 0 ? 'start' : 'middle'}>
            {km}
          </text>
        ))}
        <text x={width - 1} y={height - 6} fontSize={15} fontWeight={700} fill="#12262c" textAnchor="end">
          {(totalM / 1000).toFixed(1)} km
        </text>
      </svg>
      {detailed && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-meta text-print-mid">
          {used.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
          {crosswind.length > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded-sm bg-[#2f86b8]/60" />
              Crosswind
            </span>
          )}
          {cobbles.length > 0 && (
            <span className="inline-flex items-center gap-2">
              <svg width={26} height={6} aria-hidden>
                <line x1={0} x2={26} y1={3} y2={3} stroke="#12262c" strokeWidth={6} strokeDasharray="4 3" />
              </svg>
              {stage.roughWord ? sentenceCase(stage.roughWord) : 'Cobbles'}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
