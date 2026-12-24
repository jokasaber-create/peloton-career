import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bluetooth, Download, Menu, Upload } from 'lucide-react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import type { AppView } from '../App';
import { cx, formatEuro, TeamBadge } from './ui';

interface HeaderBarProps {
  career: CareerState;
  activeView: AppView;
  bleConnectedName: string | null;
  stravaConnectedName: string | null;
  toast: string | null;
  onNavigate: (view: AppView) => void;
  onOpenTrainer: () => void;
  onOpenStrava: () => void;
  onExportSave: () => void;
  onImportSave: (file: File) => void;
}

const NAV: { id: AppView; label: string; also?: AppView[] }[] = [
  { id: 'hub', label: 'Season', also: ['briefing', 'postrace', 'seasonreview', 'workoutresult'] },
  { id: 'rider', label: 'Palmares' },
  { id: 'look', label: 'Rider' },
  { id: 'garage', label: 'Bike and skills' },
  { id: 'contracts', label: 'Team' },
  { id: 'calibration', label: 'Power' },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  career,
  activeView,
  bleConnectedName,
  stravaConnectedName,
  toast,
  onNavigate,
  onOpenTrainer,
  onOpenStrava,
  onExportSave,
  onImportSave,
}) => {
  const team = getTeamById(career.teamId);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // Before the first contract there is nowhere else to go
  const settingUp = !career.calibrated || (!career.contract && career.seasonNumber === 1);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const nav = !settingUp && (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto">
      {NAV.map((item) => {
        const active = activeView === item.id || item.also?.includes(activeView);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'min-h-12 px-3.5 font-semibold whitespace-nowrap border-b-4 border-t-4 border-t-transparent',
              active ? 'border-b-maillot text-hi' : 'border-b-transparent text-mid hover:text-hi hover:border-b-rule'
            )}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );

  return (
    <header className="sticky top-0 z-30 bg-road border-b-2 border-raised">
      <div className="max-w-[1480px] mx-auto px-5 sm:px-8 min-h-17 flex items-center justify-between gap-3 sm:gap-5">
        <div className="flex items-center gap-3 min-w-0">
          {settingUp ? (
            <span className="font-display text-title font-extrabold">Peloton Career</span>
          ) : (
            <>
              <TeamBadge team={team} />
              <div className="leading-tight min-w-0 whitespace-nowrap">
                <div className="font-display text-lead font-bold leading-none truncate">{career.riderName}</div>
                <div className="text-meta text-mid truncate">{career.contract ? team.shortName : 'No contract'}</div>
              </div>
            </>
          )}
        </div>

        <div className="hidden lg:block">{nav}</div>

        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {!settingUp && (
            <div className="hidden sm:flex lg:hidden min-[1400px]:flex gap-4 text-meta whitespace-nowrap">
              <span><b className="text-body">{formatEuro(career.cash)}</b></span>
              <span><b className="text-body">{career.skillPoints}</b> <span className="text-mid">skill points</span></span>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenStrava}
            className="btn btn-secondary"
            title={stravaConnectedName ? `Strava (${stravaConnectedName})` : 'Strava sync and .FIT downloads'}
          >
            <Activity className={cx('w-5 h-5', stravaConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden sm:inline max-w-32 truncate">Strava</span>
          </button>
          <button type="button" onClick={onOpenTrainer} className="btn btn-secondary" title="Trainer and heart rate">
            <Bluetooth className={cx('w-5 h-5', bleConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden sm:inline max-w-40 truncate">{bleConnectedName ?? 'Trainer'}</span>
          </button>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              className="btn btn-secondary !px-3"
              aria-label="Save file menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu className="w-5 h-5" aria-hidden />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 rounded-md bg-raised border-2 border-rule p-3 space-y-2 z-40">
                <p className="text-meta text-mid px-1">Your career is saved in this browser after every step. Keep a copy if you change computer.</p>
                <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onExportSave(); }}>
                  <Download className="w-5 h-5" aria-hidden /> Save a copy to a file
                </button>
                <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>
                  <Upload className="w-5 h-5" aria-hidden /> Load a career from a file
                </button>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Career file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportSave(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      {nav && <div className="lg:hidden px-3 border-t border-raised">{nav}</div>}
      {/* Hangs from the header into the page margin, so it never sits on a button. Clicks go through it. */}
      <div className="absolute top-full inset-x-0 flex justify-center px-5 pointer-events-none" role="status" aria-live="polite">
        {toast && <div className="px-5 py-1.5 rounded-b-md bg-hi text-print font-semibold text-center">{toast}</div>}
      </div>
    </header>
  );
};
