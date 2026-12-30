import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bluetooth, Download, Home, Menu, RotateCcw, Upload } from 'lucide-react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { ABILITY_META, EQUIPMENT_CATALOG } from '../data/equipmentAndSkills';
import { canRaiseSkill } from '../engine/upgrades';
import { partPrice } from '../engine/teamPerks';
import type { AppView } from '../App';
import { CareerSlotId, CareerSlotSummary, slotLabel } from '../storage/careerStorage';
import { cx, formatEuro, formatEuroShort, TeamBadge } from './ui';

/** Returns whether the player can afford at least one unowned bike upgrade or skill upgrade. */
export function getUpgradeIndicators(career: CareerState): { bikeReady: boolean; skillReady: boolean } {
  const skillReady = ABILITY_META.some((a) => canRaiseSkill(career, a.key));
  const bikeReady = EQUIPMENT_CATALOG.some(
    (item) => !career.ownedEquipment.includes(item.id) && career.cash >= partPrice(career, item)
  );
  return { bikeReady, skillReady };
}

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
  { id: 'hub', label: 'Base', also: ['briefing', 'postrace', 'seasonreview', 'workoutresult'] },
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
  // Before the first contract there is nowhere else to go, and before the first race nothing to spend
  const isFirstRace = career.seasonNumber === 1 && career.totals.races === 0;
  const settingUp = !career.calibrated || (isFirstRace && (!career.contract || activeView === 'briefing'));
  const { bikeReady, skillReady } = getUpgradeIndicators(career);
  const raceLabel = career.contract && !career.seasonCompleted ? ` · R${Math.min(career.calendarIndex + 1, 5)}/5` : '';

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
              'min-h-12 px-2.5 xl:px-3 min-[1400px]:px-3.5 text-[15px] min-[1400px]:text-base font-semibold whitespace-nowrap border-b-4 border-t-4 border-t-transparent inline-flex items-center cursor-pointer transition-colors',
              active ? 'border-b-maillot text-hi' : 'border-b-transparent text-mid hover:text-hi hover:border-b-rule'
            )}
          >
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <header className="sticky top-0 z-30 bg-chrome border-b border-rule/60 shadow-[0_10px_28px_-10px_rgba(0,0,0,0.65)]">
      <div
        className="h-[3px] w-full"
        style={{
          background: career.contract
            ? `linear-gradient(90deg, ${team.kit.primary} 0%, ${team.kit.accent} 42%, transparent 90%)`
            : 'linear-gradient(90deg, var(--color-maillot), rgba(255,210,26,0.35), transparent)',
        }}
        aria-hidden
      />
      <div className="max-w-[1480px] mx-auto px-3 sm:px-5 min-[1400px]:px-7 min-h-17 flex items-center justify-between gap-2 min-[1400px]:gap-3">
        <div className="flex items-center gap-2 min-w-0 sm:shrink-0">
          {settingUp ? (
            <button type="button" onClick={onOpenWelcome} className="font-display text-title font-extrabold hover:text-maillot whitespace-nowrap cursor-pointer">
              Peloton Career
            </button>
          ) : (
            <>
              <TeamBadge team={team} />
              <div className="leading-tight whitespace-nowrap min-w-0">
                <div className={cx('font-display font-bold leading-none max-w-36 min-[1400px]:max-w-44', career.riderName.length > 14 ? 'text-[15px] max-sm:text-[13px] whitespace-normal line-clamp-2' : 'text-lead truncate')}>{career.riderName}</div>
                <div className="text-[14px] text-mid max-w-40 min-[1400px]:max-w-48 truncate tabular-nums">
                  {career.contract ? <><span className="max-sm:hidden">{team.shortName}{raceLabel}</span><span className="sm:hidden">{raceLabel ? raceLabel.replace(' · R', 'Race ') : team.code}</span></> : 'No contract'}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="hidden lg:block">{nav}</div>

        <div className="flex items-center gap-1 sm:gap-1.5 min-[1400px]:gap-2.5 shrink-0">
          {!settingUp && (
            <div
              className="flex items-center rounded-lg border border-rule/75 bg-card overflow-hidden text-[14px] sm:text-[15px] font-mono tabular-nums whitespace-nowrap shadow-sm"
              role="group"
              aria-label="Cash and skill points"
            >
              <button
                type="button"
                onClick={() => onNavigate('garage')}
                title={bikeReady ? 'You can afford a bike upgrade. Open the garage' : 'Cash. Open the garage'}
                className={cx(
                  'min-h-10 px-1.5 sm:px-3 flex items-center gap-1.5 hover:bg-card-hover transition-colors cursor-pointer',
                  bikeReady ? 'text-good font-bold' : 'text-hi font-semibold'
                )}
              >
                {bikeReady && <span className="max-sm:hidden w-2 h-2 rounded-full bg-good shrink-0" aria-hidden />}
                <span className="max-sm:hidden">{formatEuro(career.cash)}</span>
                <span className="sm:hidden">{formatEuroShort(career.cash)}</span>
              </button>
              <span className="w-px h-5 bg-rule/55 shrink-0" aria-hidden />
              <button
                type="button"
                onClick={() => onNavigate('skills')}
                title={skillReady ? 'A skill upgrade is ready. Open the skills' : 'Skill points. Open the skills'}
                className={cx(
                  'min-h-10 px-1.5 sm:px-3 flex items-center gap-1.5 hover:bg-card-hover transition-colors cursor-pointer',
                  skillReady ? 'text-maillot font-bold' : 'text-hi font-semibold'
                )}
              >
                {skillReady && <span className="max-sm:hidden w-2 h-2 rounded-full bg-maillot shrink-0" aria-hidden />}
                <span>
                  {career.skillPoints} <span className={skillReady ? 'text-maillot/85 text-[13px]' : 'text-mid text-[13px]'}>SP</span>
                </span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenStrava}
            className="max-sm:!hidden btn btn-secondary btn-sm"
            title={stravaConnectedName ? `Strava (${stravaConnectedName})` : 'Strava sync and .FIT downloads'}
            aria-label="Strava"
          >
            <Activity className={cx('w-5 h-5', stravaConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden min-[1360px]:inline max-w-28 truncate">Strava</span>
          </button>
          <button type="button" onClick={onOpenTrainer} className="btn btn-secondary btn-sm max-sm:!px-2.5" title="Trainer and heart rate">
            <Bluetooth className={cx('w-5 h-5', bleConnectedName ? 'text-good' : 'text-mid')} aria-hidden />
            <span className="hidden sm:inline max-w-24 min-[1400px]:max-w-36 truncate">{bleConnectedName ?? 'Trainer'}</span>
          </button>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              className="btn btn-secondary btn-sm max-sm:!px-2.5"
              aria-label="Save file menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu className="w-5 h-5" aria-hidden />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-84 rounded-xl bg-well border-2 border-rule p-3.5 space-y-2.5 z-40 shadow-2xl">
                <div className="px-1 pb-2 border-b border-rule/50">
                  <div className="text-[13.5px] font-bold uppercase tracking-wider text-maillot">
                    Active: {activeLabel} · {career.riderName}
                  </div>
                  <p className="text-[14px] text-mid mt-0.5">Saved automatically in this browser.</p>
                </div>

                <div className="space-y-1.5" role="group" aria-label="Switch career slot">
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
                          'w-full text-left px-3 py-2.5 rounded-lg border-2 flex items-center gap-2.5 transition-colors cursor-pointer',
                          isCurrent
                            ? 'border-maillot/80 bg-maillot/12 text-hi'
                            : 'border-rule/45 bg-card hover:border-mid hover:bg-card-hover text-mid hover:text-hi'
                        )}
                      >
                        <span
                          className={cx(
                            'w-2.5 h-2.5 rounded-full shrink-0',
                            isCurrent ? 'bg-maillot' : slot.occupied ? 'bg-good/75' : 'bg-rule'
                          )}
                          aria-hidden
                        />
                        <span className="font-mono text-[13px] uppercase tracking-wider text-mid shrink-0">{label}</span>
                        <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">
                          {slot.occupied && slot.career ? (
                            <>
                              <span className="text-hi">{slot.career.riderName}</span>
                              {slotTeam && (
                                <span className="text-mid font-normal"> · {slot.career.contract ? slotTeam.shortName : 'Free'}</span>
                              )}
                            </>
                          ) : (
                            <span className="text-mid font-normal">Empty, new rider</span>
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
                  <button type="button" className="sm:!hidden btn btn-secondary w-full !justify-start" onClick={() => { setMenuOpen(false); onOpenStrava(); }}>
                    <Activity className="w-5 h-5" aria-hidden /> Strava and .FIT files
                  </button>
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
