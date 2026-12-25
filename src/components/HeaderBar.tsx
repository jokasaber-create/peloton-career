import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bluetooth, Download, Home, Menu, RotateCcw, Upload } from 'lucide-react';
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
  onOpenWelcome?: () => void;
  onNewCareer?: () => void;
  onOpenTrainer: () => void;
  onOpenStrava: () => void;
  onExportSave: () => void;
  onImportSave: (file: File) => void;
}

const NAV: { id: AppView; label: string; also?: AppView[] }[] = [
  { id: 'hub', label: 'Season', also: ['briefing', 'postrace', 'seasonreview', 'workoutresult'] },
  { id: 'quickrace', label: 'Quick race' },
  { id: 'rider', label: 'Palmares' },
  { id: 'look', label: 'Rider' },
  { id: 'garage', label: 'Bike & skills' },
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
  onOpenWelcome,
  onNewCareer,
  onOpenTrainer,
  onOpenStrava,
  onExportSave,
  onImportSave,
}) => {
  const team = getTeamById(career.teamId);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  // Before the first contract there is nowhere else to go
  const settingUp = !career.calibrated || (!career.contract && career.seasonNumber === 1);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmReset(false);
      return;
    }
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
    <nav aria-label="Main" className="flex gap-0.5 xl:gap-1 overflow-x-auto">
      {NAV.map((item) => {
        const active = activeView === item.id || item.also?.includes(activeView);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={active ? 'page' : undefined}
              className={cx(
                'min-h-12 px-2 xl:px-2.5 min-[1400px]:px-3.5 text-[15px] min-[1400px]:text-base font-semibold whitespace-nowrap border-b-4 border-t-4 border-t-transparent',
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
    <header className="sticky top-0 z-30 bg-[#081920] border-b border-rule/60 shadow-[0_10px_28px_-10px_rgba(0,0,0,0.65)]">
      <div className="h-[2px] w-full bg-gradient-to-r from-maillot via-maillot/40 to-transparent" aria-hidden />
      <div className="max-w-[1480px] mx-auto px-3 sm:px-5 min-[1400px]:px-7 min-h-17 flex items-center justify-between gap-2 min-[1400px]:gap-3">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          {settingUp ? (
            <button type="button" onClick={onOpenWelcome} className="font-display text-title font-extrabold hover:text-maillot whitespace-nowrap">
              Peloton Career
            </button>
          ) : (
            <>
              <TeamBadge team={team} />
              <div className="leading-tight whitespace-nowrap">
                <div className="font-display text-lead font-bold leading-none max-w-40 min-[1400px]:max-w-44 truncate">{career.riderName}</div>
                <div className="text-meta text-mid max-w-40 min-[1400px]:max-w-44 truncate">{career.contract ? team.shortName : 'No contract'}</div>
              </div>
            </>
          )}
        </div>

        <div className="hidden lg:block">{nav}</div>

        <div className="flex items-center gap-1.5 min-[1400px]:gap-3 shrink-0">
          {!settingUp && (
            <div className="hidden sm:flex lg:hidden min-[1400px]:flex gap-4 text-meta whitespace-nowrap">
              <span><b className="text-body">{formatEuro(career.cash)}</b></span>
              <span><b className="text-body">{career.skillPoints}</b> <span className="text-mid">SP</span></span>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenStrava}
            className="btn btn-secondary !px-2.5 min-[1400px]:!px-3"
            title={stravaConnectedName ? `Strava (${stravaConnectedName})` : 'Strava sync and .FIT downloads'}
          >
            <Activity className={cx('w-5 h-5', stravaConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden sm:inline max-w-28 truncate">Strava</span>
          </button>
          <button type="button" onClick={onOpenTrainer} className="btn btn-secondary !px-2.5 min-[1400px]:!px-3" title="Trainer and heart rate">
            <Bluetooth className={cx('w-5 h-5', bleConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden sm:inline max-w-28 min-[1400px]:max-w-36 truncate">{bleConnectedName ?? 'Trainer'}</span>
          </button>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              className="btn btn-secondary !px-2.5 min-[1400px]:!px-3"
              aria-label="Save file menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu className="w-5 h-5" aria-hidden />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 rounded-md bg-raised border-2 border-rule p-3 space-y-2 z-40 shadow-2xl">
                <p className="text-meta text-mid px-1">Your career is saved in this browser after every step. Keep a copy if you change computer.</p>
                {onOpenWelcome && (
                  <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onOpenWelcome(); }}>
                    <Home className="w-5 h-5" aria-hidden /> Title screen
                  </button>
                )}
                <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onExportSave(); }}>
                  <Download className="w-5 h-5" aria-hidden /> Save a copy to a file
                </button>
                <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>
                  <Upload className="w-5 h-5" aria-hidden /> Load a career from a file
                </button>
                {onNewCareer && (
                  <div className="pt-2 border-t border-rule/60">
                    {confirmReset ? (
                      <button
                        type="button"
                        className="btn btn-secondary w-full !justify-start border-bad text-bad"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmReset(false);
                          onNewCareer();
                        }}
                      >
                        <RotateCcw className="w-5 h-5" aria-hidden /> Confirm: wipe &amp; start over
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary w-full !justify-start text-mid hover:text-bad"
                        onClick={() => setConfirmReset(true)}
                      >
                        <RotateCcw className="w-5 h-5" aria-hidden /> Start new career
                      </button>
                    )}
                  </div>
                )}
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
      {/* Positioned neatly beneath the header without clipping its border or blocking clicks. */}
      {toast && (
        <div className="fixed top-20 inset-x-0 z-50 flex justify-center px-5 pointer-events-none" role="status" aria-live="polite">
          <div className="px-5 py-2 rounded-md bg-hi text-print font-semibold text-center shadow-2xl border-2 border-print/15 max-w-xl">
            {toast}
          </div>
        </div>
      )}
    </header>
  );
};
