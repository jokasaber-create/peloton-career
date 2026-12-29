import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { Team } from '../types/game';
import { useBikeButtons } from './bikeButtons';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`;

/** The same where there is hardly room for it. Rounded down, so it never promises more than there is. */
export function formatEuroShort(n: number): string {
  if (n < 10000) return formatEuro(n);
  const [size, unit] = n >= 1e6 ? [1e6, 'M'] : [1000, 'k'];
  const v = n / size;
  return `€${unit === 'M' ? Math.floor(v * 10) / 10 : Math.floor(v)}${unit}`;
}

/** Dark or light lettering, whichever reads better on the team colour. */
export function letteringOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 140 ? '#12262c' : '#ffffff';
}

export const TeamBadge: React.FC<{ team: Team; large?: boolean }> = ({ team, large }) => {
  const { primary, secondary, accent } = team.kit;
  const ink = letteringOn(primary);
  return (
    <span
      className={cx(
        'inline-flex items-center justify-center shrink-0 relative select-none',
        large ? 'w-16 h-14' : 'w-12 h-10'
      )}
      aria-label={team.shortName}
      title={team.name}
    >
      <svg viewBox="0 0 64 56" className="w-full h-full block" aria-hidden>
        {/* Jersey body + sleeves */}
        <path
          d="M21 5 L8 12 L2 25 L13 30 L17 21 L17 51 C17 52.5 18 53 19.5 53 L44.5 53 C46 53 47 52.5 47 51 L47 21 L51 30 L62 25 L56 12 L43 5 C40 9.5 24 9.5 21 5 Z"
          fill={primary}
          stroke={secondary}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Chest stripe */}
        <rect x="18" y="29" width="28" height="6" fill={secondary} opacity="0.92" />
        <rect x="18" y="35" width="28" height="2.8" fill={accent} />
        {/* Sleeve cuffs */}
        <path d="M2 25 L13 30 L14.8 26.2 L3.8 21.2 Z" fill={accent} />
        <path d="M62 25 L51 30 L49.2 26.2 L60.2 21.2 Z" fill={accent} />
        {/* Collar */}
        <path d="M21.5 5.4 C24.5 10.6 39.5 10.6 42.5 5.4" fill="none" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        {/* Team code */}
        <text
          x="32"
          y="23"
          textAnchor="middle"
          dominantBaseline="middle"
          fill={ink}
          fontFamily="var(--font-display)"
          fontWeight="800"
          fontSize="13.5"
          letterSpacing="0.5"
        >
          {team.code}
        </text>
      </svg>
    </span>
  );
};

interface PanelProps {
  title?: string;
  aside?: React.ReactNode;
  className?: string;
  /** Closer together on a phone */
  compact?: boolean;
  children: React.ReactNode;
}

export const Panel: React.FC<PanelProps> = ({ title, aside, className, compact, children }) => (
  <section className={cx('panel', compact && 'max-sm:px-4 max-sm:py-3', className)}>
    {title && (
      <div className={cx('flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule/45', compact ? 'mb-4 pb-2.5 max-sm:mb-2 max-sm:pb-1.5' : 'mb-4 pb-2.5')}>
        <h2 className="font-display text-title font-bold flex items-center gap-2.5">
          <span className="w-1.5 h-5 rounded-full bg-maillot/85 shrink-0" aria-hidden />
          <span>{title}</span>
        </h2>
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
        className="mt-1.5 h-3 rounded-full bg-road/90 ring-1 ring-inset ring-rule/40 relative overflow-hidden"
        role="img"
        aria-label={`${label} ${now} of 100${then !== now ? `, changes to ${then}` : ''}`}
      >
        <div className={cx('absolute inset-y-0 left-0 rounded-full', tone)} style={{ width: `${low}%` }} />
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
export const Change: React.FC<{ label: string; from: number; to: number; format?: (n: number) => string }> = ({ label, from, to, format }) => {
  const a = Math.round(from);
  const b = Math.round(to);
  const fmt = format ?? String;
  return (
    <span className="whitespace-nowrap">
      <span className="text-mid">{label} </span>
      <span className={cx('font-semibold', b > a ? 'text-good' : b < a ? 'text-warn' : 'text-hi')}>
        {b > a ? <ArrowUp className="inline w-4 h-4 mr-1 align-[-2px]" aria-hidden /> : b < a ? <ArrowDown className="inline w-4 h-4 mr-1 align-[-2px]" aria-hidden /> : null}
        {b === a ? `stays ${fmt(a)}` : `${fmt(a)} to ${fmt(b)}`}
      </span>
    </span>
  );
};

export const ProgressLine: React.FC<{ pct: number; done?: boolean; label: string }> = ({ pct, done, label }) => (
  <div className="h-2.5 rounded-full bg-road/90 ring-1 ring-inset ring-rule/40 overflow-hidden" role="img" aria-label={label}>
    <div className={cx('h-full rounded-full transition-[width] duration-300', done ? 'bg-good' : 'bg-maillot/80')} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
  </div>
);

/** Something reached that deserves its own card. */
export const TitleCard: React.FC<{ title: string; text: string }> = ({ title, text }) => (
  <div className="rounded-xl px-5 py-4 bg-card border border-rule/60 border-l-4 border-l-good text-hi">
    <div className="font-display text-title font-bold text-good">{title}</div>
    <div className="text-mid">{text}</div>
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
  <aside className="rounded-xl bg-panel/85 border-2 border-maillot/65 px-5 py-4 flex flex-wrap items-start gap-x-8 gap-y-3 shadow-lg">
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

/** `compact` is for a page that has to be read quickly on a phone. */
export const Page: React.FC<{ children: React.ReactNode; narrow?: boolean; compact?: boolean }> = ({ children, narrow, compact }) => (
  <div className={cx('menu-enter mx-auto px-5 sm:px-8 py-7 space-y-7', compact && 'max-sm:px-3 max-sm:py-3 max-sm:space-y-3', narrow ? 'max-w-[1120px]' : 'max-w-[1480px]')}>{children}</div>
);

/** Dialogs and menus take the keys before the page under them does. */
const OPEN_LAYER = '[role="dialog"], [role="menu"], [aria-label="Save file menu"][aria-expanded="true"]';

/** Escape goes one step back, unless it is needed to close a dialog or menu. */
export function useEscapeKey(onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useBikeButtons(null, () => !document.querySelector(OPEN_LAYER) && latest.current());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat && !document.querySelector(OPEN_LAYER)) latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Enter presses the one main button of a page, unless something else has the focus or a dialog is open. */
export function useEnterKey(onEnter: (() => void) | null, bikeGuardMs?: number) {
  const latest = useRef(onEnter);
  latest.current = onEnter;
  useBikeButtons(() => !document.querySelector(OPEN_LAYER) && latest.current?.(), null, bikeGuardMs);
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

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Where Tab goes when it would leave the dialog: round to the other end. Null lets the browser move on its own. */
export function wrapTab<T>(stops: ReadonlyArray<T>, focused: T | null, isBackwards: boolean): T | null {
  if (stops.length === 0) return null;
  const at = focused === null ? -1 : stops.indexOf(focused);
  if (isBackwards) return at <= 0 ? stops[stops.length - 1] : null;
  return at === stops.length - 1 ? stops[0] : null;
}

const MODAL_WIDTH = {
  md: 'max-w-3xl',
  lg: 'max-w-4xl',
  xl: 'max-w-5xl',
} as const;

export interface ModalProps {
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidth?: 'md' | 'lg' | 'xl';
  ariaLabel?: string;
  footer?: React.ReactNode;
  /** What the front button on the bars does here. The back one always closes. */
  onBikeFront?: () => void;
  children: React.ReactNode;
}

/** Shared portaled dialog that preserves the .menus font, focus rings, and solid opaque overlay (no CSS blur). */
export const Modal: React.FC<ModalProps> = ({
  onClose,
  title,
  subtitle,
  icon,
  maxWidth = 'lg',
  ariaLabel,
  footer,
  onBikeFront,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useBikeButtons(onBikeFront ?? null, onClose);

  useEffect(() => {
    const panel = panelRef.current;
    const opener = document.activeElement as HTMLElement | null;
    if (!panel?.contains(opener)) panel?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        latestClose.current();
      } else if (e.key === 'Tab' && panel) {
        const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
        const focused = document.activeElement as HTMLElement | null;
        // From the panel itself, or from a button that just vanished, forwards is the first stop
        const isInside = focused !== panel && panel.contains(focused);
        const to = isInside || e.shiftKey ? wrapTab(stops, focused, e.shiftKey) : stops[0];
        if (!to) return;
        e.preventDefault();
        to.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className="menus fixed inset-0 z-50 !bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cx(
          'w-full max-h-[90vh] flex flex-col overflow-hidden outline-none rounded-xl bg-well border-2 border-rule shadow-2xl',
          MODAL_WIDTH[maxWidth]
        )}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-rule/60 bg-chrome shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon ? (
              <span className="shrink-0 text-maillot">{icon}</span>
            ) : (
              <span className="w-1 h-6 rounded-full bg-maillot shrink-0" aria-hidden />
            )}
            <div className="min-w-0">
              {subtitle && (
                <div className="text-[13.5px] font-bold uppercase tracking-wider text-maillot truncate">
                  {subtitle}
                </div>
              )}
              <h2 className="font-display text-title font-extrabold truncate leading-tight text-hi">
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-w-11 min-h-11 rounded-lg inline-flex items-center justify-center text-mid hover:text-hi hover:bg-raised transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-rule/60 bg-chrome shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

