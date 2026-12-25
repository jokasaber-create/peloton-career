import React, { useEffect, useRef, useState } from 'react';
import { Activity, Award, Bluetooth, Play, RotateCcw, Upload, Zap } from 'lucide-react';
import { CareerState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { getSeasonYear } from '../engine/career';
import { computeEquipmentStats } from '../engine/physiology';
import { frameColor } from '../engine/upgrades';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { RiderStudio } from '../renderer/RiderStudio';
import { TeamBadge } from './ui';

interface WelcomeViewProps {
  career: CareerState;
  bleConnectedName: string | null;
  onStartCareer: () => void;
  onContinueCareer: () => void;
  onQuickRace?: () => void;
  onNewCareer: () => void;
  onOpenTrainer: () => void;
  onImportSave: (file: File) => void;
}

const FEATURES = [
  { icon: Bluetooth, title: 'Smart Trainer & ERG', text: 'FTMS resistance, cobbles, wind, and structured workouts' },
  { icon: Zap, title: 'Real Peloton AI', text: 'Drafting, echelons, breakaways, and team radio 1–4' },
  { icon: Activity, title: '.FIT & Strava Sync', text: 'Raw 1 Hz power export with NP, IF, and TSS' },
] as const;

/** Full-screen game entry with interactive 3D rider turntable and quick-launch controls. */
export const WelcomeView: React.FC<WelcomeViewProps> = ({
  career,
  bleConnectedName,
  onStartCareer,
  onContinueCareer,
  onQuickRace,
  onNewCareer,
  onOpenTrainer,
  onImportSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const hasSave = career.calibrated;
  const team = getTeamById(career.teamId);
  const eqStats = computeEquipmentStats(career.equipped);
  const bikeHex = frameColor(career, eqStats.frameColorHex);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const studio = new RiderStudio(canvasRef.current, {
      kit: team.kit,
      label: hasSave && career.contract ? team.shortName : 'PELOTON',
      frameColor: bikeHex,
      rimDepthMm: eqStats.rimDepthMm,
      helmetColor: eqStats.helmetColorHex,
      look: career.look,
      style: career.style,
      cuffs: hasSave && hasGoldCuffs(career),
      view: 'all',
    });
    return () => studio.dispose();
  }, [team.id, bikeHex, eqStats.rimDepthMm, eqStats.helmetColorHex, hasSave]);

  const wkg = (career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2);

  return (
    <div className="menus min-h-screen flex items-center justify-center px-5 sm:px-8 py-6">
      <div className="w-full max-w-[1280px] grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-center">
        {/* Hero copy & actions */}
        <section className="space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-raised border border-rule text-meta font-semibold text-maillot mb-4">
              <Award className="w-4 h-4" aria-hidden />
              <span>Single-Player Cycling Career</span>
            </div>
            <h1 className="font-display text-[clamp(3.6rem,7vw,5.6rem)] leading-[0.88] font-extrabold tracking-tight text-hi">
              PELOTON
              <span className="block text-maillot">CAREER</span>
            </h1>
            <p className="text-lead text-mid mt-3 max-w-[46ch]">
              Sign with a Continental squad, ride real races on your trainer, earn upgrades, and climb all the way to the Tour de France.
            </p>
          </div>

          {hasSave && (
            <div className="paper on-paper px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <TeamBadge team={team} />
                <div className="min-w-0">
                  <div className="font-display text-title font-extrabold leading-tight truncate">{career.riderName}</div>
                  <div className="text-meta text-print-mid truncate">
                    {career.contract ? team.shortName : 'Free agent'} · {getSeasonYear(career.seasonNumber)} · {career.totals.races} races · {career.wins} {career.wins === 1 ? 'win' : 'wins'}
                  </div>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="font-display text-title font-extrabold leading-tight">{career.calibration.ftp} W</div>
                <div className="text-meta text-print-mid">{wkg} W/kg FTP</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={hasSave ? onContinueCareer : onStartCareer}
              className="btn btn-primary !px-9 !min-h-16 flex-1 sm:flex-none"
            >
              <Play className="w-5 h-5 fill-current" aria-hidden />
              {hasSave ? 'Continue Career' : 'Start Career'}
            </button>
            {onQuickRace && (
              <button
                type="button"
                onClick={onQuickRace}
                className="btn btn-secondary !px-6 !min-h-16 border-hi/40"
              >
                Quick Race
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={onOpenTrainer} className="btn btn-secondary !min-h-11 !px-4 text-meta">
              <Bluetooth className={`w-4 h-4 ${bleConnectedName ? 'text-good' : 'text-mid'}`} aria-hidden />
              <span>{bleConnectedName ?? 'Connect Trainer'}</span>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-secondary !min-h-11 !px-4 text-meta">
              <Upload className="w-4 h-4" aria-hidden />
              <span>Load Career File</span>
            </button>
            {hasSave && (
              confirmReset ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onNewCareer();
                  }}
                  className="btn btn-secondary !min-h-11 !px-4 text-meta border-bad text-bad"
                >
                  Confirm New Career?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="btn btn-secondary !min-h-11 !px-4 text-meta text-mid hover:text-hi"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden />
                  <span>New Career</span>
                </button>
              )
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Load career file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportSave(f);
                e.target.value = '';
              }}
            />
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-raised">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-2.5">
                <Icon className="w-5 h-5 text-maillot shrink-0 mt-0.5" aria-hidden />
                <div>
                  <div className="font-semibold leading-tight text-hi">{title}</div>
                  <div className="text-meta text-mid leading-snug mt-0.5">{text}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Interactive 3D Hero Turntable */}
        <section className="panel !p-0 overflow-hidden relative border-2 border-rule">
          <div className="flex items-center justify-between px-5 py-3 border-b border-raised bg-road/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <TeamBadge team={team} />
              <span className="font-semibold truncate">{hasSave ? team.name : '2026 Pro Peloton Showcase'}</span>
            </div>
            <span className="text-meta text-mid whitespace-nowrap">Drag to rotate</span>
          </div>
          <canvas
            ref={canvasRef}
            aria-label="Interactive 3D rider preview. Drag to rotate."
            className="w-full h-[min(58vh,480px)] min-h-[340px] cursor-grab active:cursor-grabbing block bg-raised touch-none"
          />
          <div className="px-5 py-3 border-t border-raised bg-road/70 flex flex-wrap items-center justify-between gap-2 text-meta tabular-nums">
            <span className="text-mid">
              {eqStats.bikeWeightKg.toFixed(2)} kg bike · {eqStats.rimDepthMm} mm wheels
            </span>
            <span className="font-semibold text-hi">
              {hasSave ? `FTP ${career.calibration.ftp} W · ${wkg} W/kg` : '12 Courses · Conti to WorldTour'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
