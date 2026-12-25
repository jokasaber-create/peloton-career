import React, { useId } from 'react';
import { TrophyGrade, TrophyId } from '../types/game';

/** Highlight, body, shade and deep shade of each metal. */
const METAL: Record<TrophyGrade, [string, string, string, string]> = {
  gold: ['#fff6cf', '#f4c63a', '#b57d12', '#6e4606'],
  silver: ['#ffffff', '#ccd6da', '#839299', '#465359'],
  bronze: ['#ffe2c4', '#cf8a4d', '#8a4f22', '#4e290e'],
};

/** Each race has its own shape, made from its road: cobbles, a windmill, two hills, the wall, and a road that winds up a cup. */
const BODY: Record<TrophyId, string[]> = {
  cobbles: ['M60 18 C82 18 95 34 95 55 C95 78 80 92 66 96 L66 118 L54 118 L54 96 C40 92 25 78 25 55 C25 34 38 18 60 18 Z'],
  dyke: ['M50 60 L70 60 L77 118 L43 118 Z M49 60 C49 50 71 50 71 60 Z', 'M57 50 L63 50 L66 8 L52 10 Z M64 51 L64 57 L105 66 L104 52 Z M56 51 L56 57 L15 66 L16 52 Z'],
  fens: ['M10 118 L46 34 L62 70 L74 50 L110 118 Z'],
  wall: ['M28 118 L28 98 L44 98 L44 78 L60 78 L60 58 L76 58 L76 36 L92 36 L92 118 Z'],
  tour: ['M28 16 L92 16 C92 52 84 74 66 82 L66 104 L80 118 L40 118 L54 104 L54 82 C36 74 28 52 28 16 Z', 'M28 24 C8 22 8 56 36 60 L34 52 C20 48 20 32 29 33 Z M92 24 C112 22 112 56 84 60 L86 52 C100 48 100 32 91 33 Z'],
};

/** Lines cut into the metal. */
const CUT: Record<TrophyId, string> = {
  cobbles: 'M28 42 H92 M25 56 H95 M29 70 H91 M39 84 H81 M44 28 V42 M62 19 V42 M79 28 V42 M36 42 V56 M53 42 V56 M70 42 V56 M86 42 V56 M44 56 V70 M61 56 V70 M78 56 V70 M52 70 V84 M69 70 V84',
  dyke: 'M46 92 H74 M48 76 H72 M57 118 V104 Q60 99 63 104 V118 M59 45 L59 14 M69 56 L100 60 M51 56 L20 60',
  fens: 'M46 34 L42 60 L54 82 L40 118 M74 50 L70 74 L84 92 L78 118 M24 86 L36 92 M92 86 L84 82',
  wall: 'M28 108 H92 M44 88 H92 M60 68 H92 M76 47 H92 M52 98 V108 M72 98 V108 M64 78 V88 M80 78 V88 M76 58 V68',
  tour: 'M34 30 Q60 42 86 30 M35 46 Q62 34 85 46 M40 60 Q60 72 80 60 M50 74 Q62 66 72 74',
};

export const TrophySvg: React.FC<{ id: TrophyId; grade: TrophyGrade | null; className?: string }> = ({ id, grade, className }) => {
  const uid = useId().replace(/:/g, '');
  if (!grade)
    return (
      <svg viewBox="0 0 120 150" className={className} aria-hidden>
        <defs>
          <linearGradient id={`${uid}lm`} x1="0" x2="1" y1="0" y2="0.3">
            <stop offset="0" stopColor="#0f2027" />
            <stop offset="0.35" stopColor="#26434e" />
            <stop offset="0.55" stopColor="#1b323b" />
            <stop offset="1" stopColor="#0c191e" />
          </linearGradient>
          <linearGradient id={`${uid}lb`} x1="0" x2="1">
            <stop offset="0" stopColor="#0d1519" />
            <stop offset="0.4" stopColor="#22323a" />
            <stop offset="1" stopColor="#0d1519" />
          </linearGradient>
        </defs>
        {[...BODY[id]].reverse().map((d) => (
          <path key={d} d={d} fill={`url(#${uid}lm)`} stroke="#365764" strokeWidth="1.2" strokeLinejoin="round" />
        ))}
        <path d={CUT[id]} fill="none" stroke="#4c707d" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" opacity="0.28" />
        <path d="M36 118 H84 L86 124 H34 Z" fill="#1b323b" stroke="#365764" strokeWidth="0.8" />
        <path d="M34 124 H86 L92 148 H28 Z" fill={`url(#${uid}lb)`} stroke="#28424d" strokeWidth="0.8" />
        <rect x="42" y="130" width="36" height="11" rx="1.5" fill="#162930" stroke="#365764" strokeWidth="0.8" />
      </svg>
    );
  const [hi, mid, low, deep] = METAL[grade];
  return (
    <svg viewBox="0 0 120 150" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${uid}m`} x1="0" x2="1" y1="0" y2="0.25">
          <stop offset="0" stopColor={low} /><stop offset="0.22" stopColor={mid} /><stop offset="0.38" stopColor={hi} /><stop offset="0.55" stopColor={mid} /><stop offset="0.85" stopColor={low} /><stop offset="1" stopColor={mid} />
        </linearGradient>
        <linearGradient id={`${uid}b`} x1="0" x2="1"><stop offset="0" stopColor="#120c08" /><stop offset="0.35" stopColor="#553522" /><stop offset="1" stopColor="#1c110a" /></linearGradient>
      </defs>
      {[...BODY[id]].reverse().map((d) => <path key={d} d={d} fill={`url(#${uid}m)`} stroke={deep} strokeWidth="1.2" strokeLinejoin="round" />)}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={CUT[id]} stroke={hi} strokeWidth="1.4" opacity="0.7" transform="translate(0.9 1.2)" />
        <path d={CUT[id]} stroke={deep} strokeWidth="1.5" opacity="0.75" />
      </g>
      <path d="M36 118 H84 L86 124 H34 Z" fill={`url(#${uid}m)`} stroke={deep} strokeWidth="0.8" />
      <path d="M34 124 H86 L92 148 H28 Z" fill={`url(#${uid}b)`} />
      <rect x="42" y="130" width="36" height="11" rx="1.5" fill={mid} stroke={deep} strokeWidth="0.8" />
      <path d="M47 134 H73 M52 137.5 H68" stroke={deep} strokeWidth="1.1" />
    </svg>
  );
};
