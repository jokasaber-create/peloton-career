import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { Team } from '../types/game';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`;

/** Dark or light lettering, whichever reads better on the team colour. */
export function letteringOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 140 ? '#12262c' : '#ffffff';
}

export const TeamBadge: React.FC<{ team: Team; large?: boolean }> = ({ team, large }) => (
  <span
    className={cx(
      'inline-flex items-center justify-center shrink-0 rounded font-display font-bold border-b-4',
      large ? 'w-18 h-12 text-2xl' : 'w-14 h-8 text-lg'
    )}
    style={{ backgroundColor: team.kit.primary, color: letteringOn(team.kit.primary), borderColor: team.kit.accent }}
  >
    {team.code}
  </span>
);

interface PanelProps {
  title?: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export const Panel: React.FC<PanelProps> = ({ title, aside, className, children }) => (
  <section className={cx('panel', className)}>
    {title && (
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
        <h2 className="font-display text-title font-bold">{title}</h2>
        {aside && <div className="text-meta text-mid">{aside}</div>}
      </div>
    )}
    {children}
  </section>
);

/** A value from 0 to 100, with what a choice would do to it. */
export const ConditionBar: React.FC<{ label: string; value: number; after?: number; hint?: string }> = ({
  label,
  value,
  after,
  hint,
}) => {
  const now = Math.round(value);
  const then = after === undefined ? now : Math.round(after);
  const low = Math.min(now, then);
  const tone = label !== 'Form' && low < 50 ? 'bg-warn' : 'bg-good';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="font-display text-title font-bold">
          {now}
          {then !== now && (
            <span className={then > now ? 'text-good' : 'text-warn'}>
              {' '}
              <span className="text-lead font-semibold">to</span> {then}
            </span>
          )}
        </span>
      </div>
      <div
        className="mt-1 h-3 rounded-sm bg-road relative overflow-hidden"
        role="img"
        aria-label={`${label} ${now} of 100${then !== now ? `, changes to ${then}` : ''}`}
      >
        <div className={cx('absolute inset-y-0 left-0', tone)} style={{ width: `${low}%` }} />
        {then !== now && (
          <div
            className={cx('absolute inset-y-0', then > now ? 'bar-gain' : 'bar-loss')}
            style={{ left: `${low}%`, width: `${Math.abs(then - now)}%` }}
          />
        )}
      </div>
      {hint && <p className="text-meta text-mid mt-1">{hint}</p>}
    </div>
  );
};

/** Before and after in one short line, e.g. for a list of choices. */
export const Change: React.FC<{ label: string; from: number; to: number }> = ({ label, from, to }) => {
  const a = Math.round(from);
  const b = Math.round(to);
  return (
    <span className="whitespace-nowrap">
      <span className="text-mid">{label} </span>
      <span className={cx('font-semibold', b > a ? 'text-good' : b < a ? 'text-warn' : 'text-hi')}>
        {b > a ? <ArrowUp className="inline w-4 h-4 mr-1 align-[-2px]" aria-hidden /> : b < a ? <ArrowDown className="inline w-4 h-4 mr-1 align-[-2px]" aria-hidden /> : null}
        {b === a ? `stays ${a}` : `${a} to ${b}`}
      </span>
    </span>
  );
};

export const ProgressLine: React.FC<{ pct: number; done?: boolean; label: string }> = ({ pct, done, label }) => (
  <div className="h-2 rounded-sm bg-road overflow-hidden" role="img" aria-label={label}>
    <div className={cx('h-full', done ? 'bg-good' : 'bg-mid')} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
  </div>
);

export const DoneMark: React.FC<{ done: boolean }> = ({ done }) => (
  <span
    className={cx(
      'mt-0.5 w-6 h-6 shrink-0 rounded-full inline-flex items-center justify-center border-2',
      done ? 'bg-good border-good text-print' : 'border-rule'
    )}
  >
    {done && <Check className="w-4 h-4" strokeWidth={3} aria-hidden />}
    <span className="sr-only">{done ? 'Done' : 'Not done'}</span>
  </span>
);

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-mid border-l-4 border-rule pl-4 py-1">{children}</p>
);

/** One short explanation at the moment it is needed. Goes away for good once read. */
export const Tip: React.FC<{ title: string; onClose?: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <aside className="rounded-md border-2 border-maillot/70 px-5 py-4 flex flex-wrap items-start gap-x-8 gap-y-3">
    <div className="flex-1 min-w-72">
      <h2 className="font-display text-title font-bold">{title}</h2>
      <div className="text-mid max-w-[75ch] mt-1 space-y-1">{children}</div>
    </div>
    {onClose && (
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Got it
      </button>
    )}
  </aside>
);

/** What hangs on the next race, on roadbook paper. Shown only when something does. */
export const Stakes: React.FC<{ text: string }> = ({ text }) => (
  <p className="mt-3 self-start border-l-[6px] border-maillot pl-3 font-semibold">{text}</p>
);

export const Page: React.FC<{ children: React.ReactNode; narrow?: boolean }> = ({ children, narrow }) => (
  <div className={cx('mx-auto px-5 sm:px-8 py-7 space-y-7', narrow ? 'max-w-[1120px]' : 'max-w-[1480px]')}>{children}</div>
);

/** Escape goes one step back, unless it is needed to close a dialog or menu. */
export function useEscapeKey(onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat && !document.querySelector('[role="dialog"], [role="menu"], [aria-label="Save file menu"][aria-expanded="true"]')) latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Enter presses the one main button of a page, unless something else has the focus or a dialog is open. */
export function useEnterKey(onEnter: (() => void) | null) {
  const latest = useRef(onEnter);
  latest.current = onEnter;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !latest.current) return;
      if ((e.target as HTMLElement | null)?.closest?.('button, a, input, select, textarea, summary')) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
