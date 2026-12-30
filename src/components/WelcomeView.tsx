import React, { useEffect, useRef, useState } from 'react';
import { Award, Bluetooth, Play, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { getSeasonYear } from '../engine/career';
import { computeEquipmentStats } from '../engine/physiology';
import { frameColor } from '../engine/upgrades';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { CareerSlotId, CareerSlotSummary, slotLabel } from '../storage/careerStorage';
import type { RiderStudio, StudioOptions } from '../renderer/RiderStudio';
import { cx, TeamBadge } from './ui';

interface WelcomeViewProps {
  slots: CareerSlotSummary[];
  activeSlotId: CareerSlotId;
  career: CareerState;
  bleConnectedName: string | null;
  onSelectSlot: (slotId: CareerSlotId) => void;
  onStartCareer: (slotId: CareerSlotId) => void;
  onContinueCareer: (slotId: CareerSlotId) => void;
  onQuickRace?: () => void;
  onDeleteSlot: (slotId: CareerSlotId) => void;
  onResetSlot: (slotId: CareerSlotId) => void;
  onOpenTrainer: () => void;
  onImportSave: (file: File, targetSlotId: CareerSlotId) => void;
}

function formatSavedTime(savedAtMs: number | null): string {
  if (!savedAtMs) return 'Saved';
  const diffMs = Date.now() - savedAtMs;
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 3_600_000) return `${Math.max(1, Math.floor(diffMs / 60_000))}m ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return new Date(savedAtMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Full-screen game entry with 4-slot Career Saves selector and interactive 3D rider turntable. */
export const WelcomeView: React.FC<WelcomeViewProps> = ({
  slots,
  activeSlotId,
  career,
  bleConnectedName,
  onSelectSlot,
  onStartCareer,
  onContinueCareer,
  onQuickRace,
  onDeleteSlot,
  onResetSlot,
  onOpenTrainer,
  onImportSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const studioRef = useRef<RiderStudio | null>(null);
  const lastStudioKeyRef = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<CareerSlotId | null>(null);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);

  const selectedSlot = slots.find((s) => s.slotId === activeSlotId);
  const firstEmptySlot = slots.find((s) => !s.occupied) ?? null;
  const hasSave = Boolean(selectedSlot?.occupied && career.calibrated);
  const occupiedCount = slots.filter((s) => s.occupied).length;
  const activeLabel = slotLabel(activeSlotId);

  const team = getTeamById(career.teamId);
  const eqStats = computeEquipmentStats(career.equipped);
  const bikeHex = frameColor(career, eqStats.frameColorHex);
  const lookKey = JSON.stringify(career.look);
  const styleKey = JSON.stringify(career.style);
  const cuffs = hasSave && hasGoldCuffs(career);
  const studioKey = `${activeSlotId}|${hasSave}|${team.id}|${career.contract?.teamId ?? ''}|${bikeHex}|${eqStats.rimDepthMm}|${eqStats.helmetColorHex}|${lookKey}|${styleKey}|${cuffs}`;

  const studioOptions: StudioOptions = {
    kit: team.kit,
    label: hasSave && career.contract ? team.shortName : 'PELOTON',
    frameColor: bikeHex,
    rimDepthMm: eqStats.rimDepthMm,
    helmetColor: eqStats.helmetColorHex,
    look: career.look,
    style: career.style,
    cuffs,
    view: 'all',
  };
  const latestStudio = useRef({ key: studioKey, options: studioOptions });
  latestStudio.current = { key: studioKey, options: studioOptions };

  useEffect(() => {
    setConfirmReset(false);
  }, [activeSlotId]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    if (!confirmDeleteSlot) return;
    const t = window.setTimeout(() => setConfirmDeleteSlot(null), 5000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteSlot]);

  // The question stays until the slot is empty. If the card came back first, it would sit under
  // the mouse and pick the career that is being deleted.
  useEffect(() => {
    if (confirmDeleteSlot && !slots.find((s) => s.slotId === confirmDeleteSlot)?.occupied) setConfirmDeleteSlot(null);
  }, [slots, confirmDeleteSlot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let isGone = false;
    // The page itself does not wait for the 3D engine
    void import('../renderer/RiderStudio')
      .then(({ RiderStudio: Studio }) => {
        if (isGone) return;
        const { key, options } = latestStudio.current;
        studioRef.current = new Studio(canvas, options);
        lastStudioKeyRef.current = key;
      })
      .catch((err) => console.warn('Rider preview not loaded:', err));
    return () => {
      isGone = true;
      studioRef.current?.dispose();
      studioRef.current = null;
      lastStudioKeyRef.current = null;
    };
    // Mount a single WebGL context; subsequent slot/rider changes swap in place via setRider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!studioRef.current || lastStudioKeyRef.current === studioKey) return;
    lastStudioKeyRef.current = studioKey;
    studioRef.current.setRider(studioOptions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioKey]);

  const wkg = (career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2);

  return (
    <div className="menus min-h-screen flex items-center justify-center px-5 sm:px-7 py-5">
      <div className="w-full max-w-[1280px] grid grid-cols-1 lg:grid-cols-[1.18fr_0.96fr] gap-6 items-center">
        {/* Hero copy, Career Saves selector & actions */}
        <section className="space-y-4 min-w-0">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-raised border border-rule text-[13.5px] font-semibold uppercase tracking-wider text-maillot mb-2.5">
              <Award className="w-4 h-4" aria-hidden />
              <span>Single-Player Cycling Career</span>
            </div>
            <h1 className="font-display text-[clamp(2.8rem,5.2vw,4.35rem)] leading-[0.88] font-extrabold tracking-tight text-hi">
              PELOTON <span className="text-maillot">CAREER</span>
            </h1>
            <p className="text-body text-mid mt-2 max-w-[52ch]">
              Ride bike races on your home trainer. Start on a small team and work your way up to the Tour de France.
            </p>
          </div>

          {/* With nothing saved there is one thing to do, and no slots to choose between */}
          {occupiedCount === 0 ? (
            <button type="button" onClick={() => onStartCareer(activeSlotId)} className="btn btn-primary btn-hero w-full sm:w-auto sm:!px-12">
              Start your career
            </button>
          ) : (
          <div className="rounded-xl bg-well border border-rule/60 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_14px_30px_-18px_rgba(0,0,0,0.75)]">
            <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5">
              <div className="flex items-center gap-2">
                <span className="w-1 h-4 rounded-full bg-maillot" aria-hidden />
                <span className="text-[14px] font-bold uppercase tracking-wider text-hi">Career Saves</span>
                <span className="hidden sm:inline text-[14px] text-mid">· Click any slot to play</span>
              </div>
              <span className="font-mono text-[14px] text-mid tabular-nums">
                {occupiedCount} / {slots.length} slots
              </span>
            </div>

            {pendingImportFile && (
              <div className="mb-2.5 rounded-lg border border-maillot/70 bg-panel p-3 text-[14px] space-y-2">
                <div className="text-hi font-semibold">All 4 save slots are full. Choose which slot to replace with {pendingImportFile.name}:</div>
                <div className="flex flex-wrap gap-2">
                  {slots.map((s) => (
                    <button
                      key={s.slotId}
                      type="button"
                      onClick={() => {
                        onImportSave(pendingImportFile, s.slotId);
                        setPendingImportFile(null);
                      }}
                      className="btn btn-secondary btn-sm border-maillot/60 hover:border-maillot"
                    >
                      Replace {slotLabel(s.slotId)}{s.career ? ` (${s.career.riderName})` : ''}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPendingImportFile(null)}
                    className="btn btn-secondary btn-sm text-mid"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Career save slots">
              {slots.map((slot) => {
                const selected = slot.slotId === activeSlotId;
                const confirming = confirmDeleteSlot === slot.slotId;
                const label = slotLabel(slot.slotId);

                if (slot.occupied && slot.career) {
                  const slotTeam = getTeamById(slot.career.teamId);
                  const slotWkg = (slot.career.calibration.ftp / Math.max(1, slot.career.calibration.weightKg)).toFixed(2);
                  return (
                    <div
                      key={slot.slotId}
                      className={cx(
                        'relative rounded-lg border transition-colors min-w-0 overflow-hidden',
                        selected
                          ? 'border-maillot/85 bg-card shadow-[0_0_22px_-10px_rgba(255,210,26,0.45)]'
                          : 'border-rule/55 bg-card/85 hover:border-maillot/70 hover:bg-card-hover'
                      )}
                      style={{ borderLeftWidth: '4px', borderLeftColor: slotTeam.kit.primary }}
                    >
                      {confirming ? (
                        <div className="p-3 space-y-2.5">
                          <div className="text-[14px] font-semibold text-bad truncate">
                            Delete {slot.career.riderName}?
                          </div>
                          <div className="text-[14px] text-mid">
                            Clears {label} permanently. Other slots stay safe.
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSlot(null)}
                              className="btn btn-secondary btn-sm flex-1"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSlot(slot.slotId)}
                              className="btn btn-secondary btn-sm flex-1 border-bad text-bad hover:bg-bad/15"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onMouseEnter={() => {
                              if (!selected) onSelectSlot(slot.slotId);
                            }}
                            onClick={() => onContinueCareer(slot.slotId)}
                            className="w-full text-left p-3 pr-10 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maillot"
                          >
                            <div className="flex items-center gap-2 mb-1.5">
                              <span className="font-mono text-[13.5px] font-semibold uppercase tracking-wider text-mid">
                                {label}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-maillot/15 text-maillot text-[12px] font-bold uppercase tracking-wider leading-none">
                                {slot.career.distanceScale === 'short' ? 'Short' : 'Long'}
                              </span>
                              <span className="ml-auto text-[13.5px] text-mid tabular-nums">
                                {formatSavedTime(slot.savedAtMs)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 min-w-0">
                              <TeamBadge team={slotTeam} />
                              <div className="min-w-0 flex-1">
                                <div className="font-display text-[19px] font-extrabold leading-tight text-hi truncate">
                                  {slot.career.riderName}
                                </div>
                                <div className="text-[14px] text-mid truncate">
                                  {slot.career.contract ? slotTeam.shortName : 'Free agent'} · {getSeasonYear(slot.career.seasonNumber)} · {slot.career.wins}W
                                </div>
                              </div>
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-rule/35 flex items-center justify-between text-[14px] font-mono tabular-nums">
                              <span className="text-hi font-semibold">{slot.career.calibration.ftp} W FTP</span>
                              <span className="text-mid">{slotWkg} W/kg</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${label}`}
                            title={`Delete ${slot.career.riderName} (${label})`}
                            onClick={() => setConfirmDeleteSlot(slot.slotId)}
                            className="absolute top-2.5 right-2.5 w-8 h-8 rounded-md flex items-center justify-center text-mid hover:text-bad hover:bg-bad/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden />
                          </button>
                        </>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={slot.slotId}
                    type="button"
                    onClick={() => onStartCareer(slot.slotId)}
                    className={cx(
                      'w-full text-left p-3 rounded-lg border border-dashed transition-colors cursor-pointer flex flex-col justify-between min-h-[112px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maillot',
                      selected
                        ? 'border-maillot/80 bg-card shadow-[0_0_20px_-10px_rgba(255,210,26,0.4)]'
                        : 'border-rule/45 bg-road/60 hover:border-maillot/70 hover:bg-card-hover'
                    )}
                  >
                    <div className="flex items-center gap-2 w-full">
                      <span className="font-mono text-[13.5px] font-semibold uppercase tracking-wider text-mid">
                        {label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 mt-2">
                      <span
                        className={cx(
                          'w-10 h-10 rounded-full border flex items-center justify-center shrink-0',
                          selected ? 'border-maillot/70 bg-maillot/15 text-maillot' : 'border-rule/60 bg-raised/60 text-mid'
                        )}
                      >
                        <Plus className="w-5 h-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-[19px] font-bold text-hi leading-tight">New career</div>
                        <div className="text-[14px] text-mid">Click to start a rider</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {onQuickRace && (
              <button
                type="button"
                onClick={onQuickRace}
                className="btn btn-secondary btn-md border-maillot/60 text-hi hover:border-maillot"
              >
                <Play className="w-4 h-4 fill-current text-maillot" aria-hidden />
                Quick Race
              </button>
            )}
            <button type="button" onClick={onOpenTrainer} className="btn btn-secondary btn-md">
              <Bluetooth className={`w-4 h-4 ${bleConnectedName ? 'text-good' : 'text-mid'}`} aria-hidden />
              <span>{bleConnectedName ?? 'Connect Trainer'}</span>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-secondary btn-md">
              <Upload className="w-4 h-4" aria-hidden />
              <span>{occupiedCount > 0 && firstEmptySlot ? `Import to ${slotLabel(firstEmptySlot.slotId)}` : 'Import a save'}</span>
            </button>
            {hasSave && (
              confirmReset ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetSlot(activeSlotId);
                  }}
                  className="btn btn-secondary btn-md border-bad text-bad"
                >
                  Confirm Reset {activeLabel}?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="btn btn-secondary btn-md text-mid hover:text-hi"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden />
                  <span>Reset {activeLabel}</span>
                </button>
              )
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Import career save file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  if (firstEmptySlot) onImportSave(f, firstEmptySlot.slotId);
                  else setPendingImportFile(f);
                }
                e.target.value = '';
              }}
            />
          </div>

        </section>

        {/* Interactive 3D Hero Turntable */}
        <section className="panel !p-0 overflow-hidden relative border border-rule">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-rule/50 bg-chrome gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {hasSave && (
                <>
                  <span className="px-2 py-0.5 rounded bg-maillot/15 border border-maillot/40 text-maillot font-mono text-[13px] font-bold uppercase tracking-wider shrink-0">
                    {activeLabel}
                  </span>
                  <TeamBadge team={team} />
                </>
              )}
              <span className="font-semibold truncate">{hasSave ? team.name : 'You'}</span>
            </div>
            <span className="text-[14px] text-mid whitespace-nowrap">Drag to rotate</span>
          </div>
          <div className="studio-stage">
            <canvas
              ref={canvasRef}
              aria-label="Interactive 3D rider preview. Drag to rotate."
              className="w-full h-[min(56vh,460px)] min-h-[320px] cursor-grab active:cursor-grabbing block touch-none"
            />
          </div>
          {hasSave && <div className="px-4 py-2.5 border-t border-rule/50 bg-chrome flex flex-wrap items-center justify-between gap-2 text-meta tabular-nums">
            <span className="text-mid">
              {eqStats.bikeWeightKg.toFixed(2)} kg bike · {eqStats.rimDepthMm} mm wheels
            </span>
            <span className="font-semibold text-hi">
              FTP {career.calibration.ftp} W · {wkg} W/kg
            </span>
          </div>}
        </section>
      </div>
    </div>
  );
};
