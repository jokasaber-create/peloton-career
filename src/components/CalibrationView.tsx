import React, { useMemo, useState } from 'react';
import { Activity, ArrowRight, CheckCircle2, Flame, Play, Scale, Zap } from 'lucide-react';
import { CareerState, RiderCalibration } from '../types/game';
import { buildCalibration, classifyRiderArchetype } from '../engine/physiology';
import { stepRiderPhysics } from '../engine/physics';

interface CalibrationViewProps {
  career: CareerState;
  onSaveCalibration: (cal: RiderCalibration, riderName: string, nationality: string) => void;
  onStartGuidedTest: () => void;
}

export const CalibrationView: React.FC<CalibrationViewProps> = ({
  career,
  onSaveCalibration,
  onStartGuidedTest,
}) => {
  const [riderName, setRiderName] = useState(career.riderName);
  const [nationality, setNationality] = useState(career.nationality);
  const [power20m, setPower20m] = useState(career.calibration.power20m);
  const [power6s, setPower6s] = useState(career.calibration.power6s);
  const [weightKg, setWeightKg] = useState(career.calibration.weightKg);

  const preview = useMemo(
    () => buildCalibration(power20m, power6s, weightKg),
    [power20m, power6s, weightKg]
  );
  const archetype = useMemo(() => classifyRiderArchetype(preview), [preview]);

  const ftpWkg = (preview.ftp / preview.weightKg).toFixed(2);
  const peakWkg = (preview.power6s / preview.weightKg).toFixed(1);
  const soloFlatKmh = useMemo(() => {
    let speedMs = 10.0;
    for (let i = 0; i < 300; i++) {
      speedMs = stepRiderPhysics({
        speedMs,
        powerW: preview.ftp,
        riderWeightKg: preview.weightKg,
        bikeWeightKg: 9.18,
        grade: 0,
        surface: 'asphalt',
        altitudeM: 10,
        baseCda: 0.295,
        cdaMult: 1,
        cdaDelta: 0,
        crr: 0.004,
        draftFactor: 0,
        windHeadwindMs: 0,
        inTuck: false,
        curvatureRadPerM: 0,
        dtSec: 0.1,
      }).speedMs;
    }
    return (speedMs * 3.6).toFixed(1);
  }, [preview.ftp, preview.weightKg]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-[#101929] to-slate-900 border border-slate-800 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-yellow-400/15 border border-yellow-400/30 text-yellow-300 text-xs font-semibold uppercase tracking-wider">
            <Activity className="w-3.5 h-3.5" /> Rider Calibration
          </div>
          <h1 className="font-display text-4xl font-extrabold text-white tracking-wide">
            SET YOUR 20-MIN & 6-SEC POWER
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            Every peloton — from Danish Continental squads to Tadej Pogačar and Jonas Vingegaard at the Tour de France — is balanced directly around your real-world 20-minute endurance power and 6-second sprint peak.
          </p>
        </div>

        <button
          onClick={onStartGuidedTest}
          className="shrink-0 flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold text-sm transition-all"
        >
          <Play className="w-4 h-4 text-emerald-400 fill-emerald-400" />
          Ride Guided 3D CP Test
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Input Form */}
        <div className="lg:col-span-3 rounded-2xl bg-[#0e1522] border border-slate-800 p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Rider Name
              </label>
              <input
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
                maxLength={28}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:border-yellow-400 focus:outline-none text-sm"
                placeholder="Alex Mercer"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Nation
              </label>
              <select
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:border-yellow-400 focus:outline-none text-sm"
              >
                {['DEN', 'NOR', 'SWE', 'BEL', 'NED', 'FRA', 'GBR', 'GER', 'ESP', 'ITA', 'SLO', 'USA'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-5">
            {/* 20-Min Power */}
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Flame className="w-4 h-4 text-orange-400" />
                  Best 20-Minute Power
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={80}
                    max={550}
                    value={power20m}
                    onChange={(e) => setPower20m(Number(e.target.value))}
                    className="w-20 text-right font-mono font-bold text-lg bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  />
                  <span className="text-xs text-slate-400 font-mono">W</span>
                </div>
              </div>
              <input
                type="range"
                min={120}
                max={460}
                value={power20m}
                onChange={(e) => setPower20m(Number(e.target.value))}
                className="w-full accent-orange-400"
              />
              <p className="text-xs text-slate-400 mt-1">
                Sets your FTP at 95% ({preview.ftp} W) and anchors pack tempo across all 3 tiers.
              </p>
            </div>

            {/* 6-Sec Power */}
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  Max 6-Second Sprint Power
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={250}
                    max={2000}
                    value={power6s}
                    onChange={(e) => setPower6s(Number(e.target.value))}
                    className="w-20 text-right font-mono font-bold text-lg bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  />
                  <span className="text-xs text-slate-400 font-mono">W</span>
                </div>
              </div>
              <input
                type="range"
                min={400}
                max={1600}
                step={10}
                value={power6s}
                onChange={(e) => setPower6s(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
              <p className="text-xs text-slate-400 mt-1">
                Calibrates your rider archetype and bunch-sprint pacing across all tiers.
              </p>
            </div>

            {/* Weight */}
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Scale className="w-4 h-4 text-sky-400" />
                  Rider Weight
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={45}
                    max={120}
                    step={0.5}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                    className="w-20 text-right font-mono font-bold text-lg bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  />
                  <span className="text-xs text-slate-400 font-mono">kg</span>
                </div>
              </div>
              <input
                type="range"
                min={50}
                max={110}
                step={0.5}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </div>
          </div>

          <button
            onClick={() => onSaveCalibration(preview, riderName.trim() || 'Alex Mercer', nationality)}
            className="w-full py-3.5 px-6 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-yellow-400/20 transition-all"
          >
            {career.calibrated ? (
              <>
                <CheckCircle2 className="w-5 h-5" />
                UPDATE PERFORMANCE PROFILE
              </>
            ) : (
              <>
                LOCK PROFILE & NEGOTIATE CONTRACT
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </div>

        {/* Derived Profile Card */}
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl bg-[#0e1522] border border-slate-800 p-6 space-y-5">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Detected Rider Archetype
              </div>
              <div
                className="font-display text-3xl font-extrabold mt-1"
                style={{ color: archetype.color }}
              >
                {archetype.label}
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{archetype.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Derived FTP</div>
                <div className="font-mono text-2xl font-bold text-white mt-0.5">{preview.ftp} W</div>
                <div className="text-xs text-yellow-400 font-medium">{ftpWkg} W/kg</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">6s Sprint Peak</div>
                <div className="font-mono text-2xl font-bold text-emerald-400 mt-0.5">{preview.power6s} W</div>
                <div className="text-xs text-slate-400">{peakWkg} W/kg</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Solo Flat @ FTP</div>
                <div className="font-mono text-xl font-bold text-sky-400 mt-0.5">
                  {soloFlatKmh} km/h
                </div>
                <div className="text-[11px] text-slate-500">Estimated solo flat speed</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Sprint / 20m</div>
                <div className="font-mono text-xl font-bold text-white mt-0.5">
                  {(preview.power6s / Math.max(1, preview.power20m)).toFixed(2)}×
                </div>
                <div className="text-[11px] text-slate-500">Explosive ratio</div>
              </div>
            </div>

            {/* Balance Preview */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Expected Peloton Challenge
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-300">Continental (Start)</span>
                  <span className="font-mono text-emerald-400">
                    ~{Math.round(preview.ftp * 1.02)} W pack pace · Tough Top 10
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-300">ProTeam (Mid Career)</span>
                  <span className="font-mono text-amber-400">
                    ~{Math.round(preview.ftp * 1.11)} W pack pace
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-300">WorldTour / TdF</span>
                  <span className="font-mono text-rose-400">
                    ~{Math.round(preview.ftp * 1.20)} W · Superstars higher
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
