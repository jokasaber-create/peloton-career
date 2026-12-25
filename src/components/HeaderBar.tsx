import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bluetooth, Download, Home, Menu, RotateCcw, Upload } from 'lucide-react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import type { AppView } from '../App';
import { CareerSlotId, CareerSlotSummary, slotLabel } from '../storage/careerStorage';
import { cx, formatEuro, TeamBadge } from './ui';

interface HeaderBarProps {
  career: CareerState;
  slots: CareerSlotSummary[];
  activeSlotId: CareerSlotId;
  activeView: AppView;
  bleConnectedName: string | null;
  stravaConnectedName: string | null;
  onNavigate: (view: AppView) => void;
  onSwitchSlot: (slotId: CareerSlotId) => void;
  onOpenWelcome?: () => void;
  onNewCareer?: () => void;
  onOpenTrainer: () => void;
  onOpenStrava: () => void;
  onExportSave: () => void;
  onImportSave: (file: File) => void;
}

const NAV: { id: AppView; label: string; also?: AppView[] }[] = [
  { id: 'hub', label: 'Team base', also: ['briefing', 'postrace', 'seasonreview', 'workoutresult'] },
  { id: 'garage', label: 'Bike' },
  { id: 'skills', label: 'Skills' },
  { id: 'look', label: 'Rider', also: ['calibration', 'calibrationresult'] },
  { id: 'contracts', label: 'Team' },
  { id: 'rider', label: 'Palmares' },
  { id: 'quickrace', label: 'Quick race' },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  career,
  slots,
  activeSlotId,
  activeView,
  bleConnectedName,
  stravaConnectedName,
  onNavigate,
  onSwitchSlot,
  onOpenWelcome,
  onNewCareer,
  onOpenTrainer,
  onOpenStrava,
  onExportSave,
  onImportSave,
}) => {
  const team = getTeamById(career.teamId);
  const activeLabel = slotLabel(activeSlotId);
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
                <div className="px-1 pb-1.5 border-b border-rule/50">
                  <div className="text-[12px] font-bold uppercase tracking-wider text-maillot">
                    Active: {activeLabel} · {career.riderName}
                  </div>
                  <p className="text-[12px] text-mid mt-0.5">Saved automatically in this browser.</p>
                </div>

                <div className="space-y-1" role="group" aria-label="Switch career slot">
                  {slots.map((slot) => {
                    const isCurrent = slot.slotId === activeSlotId;
                    const label = slotLabel(slot.slotId);
                    const slotTeam = slot.career ? getTeamById(slot.career.teamId) : null;
                    return (
                      <button
                        key={slot.slotId}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          if (!isCurrent) onSwitchSlot(slot.slotId);
                        }}
                        className={cx(
                          'w-full text-left px-2.5 py-2 rounded-md border flex items-center gap-2.5 transition-colors cursor-pointer',
                          isCurrent
                            ? 'border-maillot/75 bg-[#0e2731] text-hi'
                            : 'border-rule/45 bg-[#0a1d24]/70 hover:border-rule hover:bg-[#0d232c] text-mid hover:text-hi'
                        )}
                      >
                        <span
                          className={cx(
                            'w-2 h-2 rounded-full shrink-0',
                            isCurrent ? 'bg-maillot' : slot.occupied ? 'bg-good/70' : 'bg-rule'
                          )}
                          aria-hidden
                        />
                        <span className="font-mono text-[11px] uppercase tracking-wider text-mid shrink-0">{label}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                          {slot.occupied && slot.career ? (
                            <>
                              <span className="text-hi">{slot.career.riderName}</span>
                              {slotTeam && (
                                <span className="text-mid font-normal"> · {slot.career.contract ? slotTeam.shortName : 'Free'}</span>
                              )}
                            </>
                          ) : (
                            <span className="text-mid font-normal">Empty — new rider</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-rule/60 space-y-2">
                  {onOpenWelcome && (
                    <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onOpenWelcome(); }}>
                      <Home className="w-5 h-5" aria-hidden /> Title screen &amp; manage slots
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onExportSave(); }}>
                    <Download className="w-5 h-5" aria-hidden /> Save a copy to a file
                  </button>
                  <button type="button" className="btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>
                    <Upload className="w-5 h-5" aria-hidden /> Load file into {activeLabel}
                  </button>
                </div>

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
                        <RotateCcw className="w-5 h-5" aria-hidden /> Confirm: wipe {activeLabel}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary w-full !justify-start text-mid hover:text-bad"
                        onClick={() => setConfirmReset(true)}
                      >
                        <RotateCcw className="w-5 h-5" aria-hidden /> Reset {activeLabel}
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
    </header>
  );
};
