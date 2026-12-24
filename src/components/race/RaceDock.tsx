import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Zap } from 'lucide-react';
import { RiderAbilities, StageDefinition } from '../../types/game';
import { formatHrDisplay, getPowerZone } from '../../utils/format';
import { HudState } from './hudState';
import { PaceStrip } from './PaceStrip';
import { isAeroPosition } from '../../renderer/riderPose';

const SteerButton: React.FC<{ dir: -1 | 1; disabled: boolean; onSteer: (dir: number) => void }> = ({ dir, disabled, onSteer }) => (
  <button
    type="button"
    aria-label={dir < 0 ? 'Steer left' : 'Steer right'}
    title={dir < 0 ? 'Hold to steer left (A)' : 'Hold to steer right (D)'}
    disabled={disabled}
    onPointerDown={() => onSteer(dir)}
    onPointerUp={() => onSteer(0)}
    onPointerLeave={() => onSteer(0)}
    onPointerCancel={() => onSteer(0)}
    className="px-3 py-1 rounded-full bg-slate-950/88 border border-slate-700 hover:bg-slate-700 active:bg-sky-400 active:text-slate-950 disabled:opacity-40 text-base font-bold text-slate-200 select-none touch-none"
  >
    {dir < 0 ? '◀' : '▶'}
  </button>
);

interface RaceDockProps {
  hud: HudState;
  stage: StageDefinition;
  isRace: boolean;
  ftp: number;
  peakW: number;
  weightKg: number;
  abilities: RiderAbilities;
  isVirtual: boolean;
  simWatts: number;
  ergFollow: boolean;
  steerDisabled: boolean;
  onSteer: (dir: number) => void;
  onWatts: (watts: number) => void;
  onSprint: () => void;
  onToggleErg: () => void;
}

export const RaceDock: React.FC<RaceDockProps> = ({
  hud, stage, isRace, ftp, peakW, weightKg, abilities, isVirtual, simWatts, ergFollow, steerDisabled,
  onSteer, onWatts, onSprint, onToggleErg,
}) => {
  const [showSimBar, setShowSimBar] = useState(true);
  const pZone = getPowerZone(hud.power3sW, ftp);
  const rideBadge =
    hud.player.effortState === 'tuck'
      ? { label: 'AERO TUCK', cls: 'bg-indigo-500/25 border-indigo-400/50 text-indigo-300' }
      : hud.player.effortState === 'sprint' && abilities.sprintExplosiveness > 1
      ? { label: 'SPRINT BOOST', cls: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-300' }
      : hud.player.effortState === 'sprint'
      ? { label: 'SPRINT', cls: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300' }
      : hud.player.gradePct >= 4.0 && abilities.climbingEfficiency > 1
      ? { label: 'CLIMB BOOST', cls: 'bg-rose-500/25 border-rose-400/50 text-rose-300' }
      : hud.player.powerW >= ftp * 0.85 &&
        hud.player.powerW <= ftp * 1.18 &&
        abilities.enduranceTank > 1
      ? { label: 'TEMPO BOOST', cls: 'bg-sky-500/25 border-sky-400/50 text-sky-300' }
      : hud.player.effortState === 'standing'
      ? { label: 'STANDING', cls: 'bg-amber-500/20 border-amber-400/40 text-amber-300' }
      : isAeroPosition(stage.format === 'tt', hud.player.effortState, hud.player.speedMs, hud.player.gradePct)
      ? { label: 'AERO', cls: 'bg-indigo-500/20 border-indigo-400/40 text-indigo-300' }
      : { label: 'SEATED', cls: 'bg-slate-800/90 border-slate-700 text-slate-300' };

  const trace = hud.powerTrace;
  const maxTraceW = Math.max(ftp * 1.45, 250, ...trace, hud.woInfo?.targetWatts ?? 0);

  return (
    <>
      {hud.pace && !hud.isWaiting && <PaceStrip pace={hud.pace} />}
      {hud.signature && !hud.isWaiting && (
        <div className="px-3.5 py-0.5 rounded-full bg-yellow-400 text-slate-950 text-base font-extrabold tracking-wide shadow-md whitespace-nowrap">{hud.signature}</div>
      )}
      {/* Dynamic Draft / Aero Tuck / Surface Cue Pill */}
      {isRace && !hud.isWaiting &&
        (stage.format === 'road' ||
          hud.player.effortState === 'tuck' ||
          hud.player.surface === 'cobbles') && (
        <div className="flex items-center gap-2">
        {stage.format === 'road' && <SteerButton dir={-1} disabled={steerDisabled} onSteer={onSteer} />}
        <div
          className={`px-4 py-1 rounded-full border text-base font-mono font-extrabold tracking-wide shadow-md whitespace-nowrap tabular-nums ${
            hud.player.effortState === 'tuck'
              ? 'bg-indigo-500/92 border-indigo-200 text-white'
              : hud.player.draftFactor >= 0.25
              ? 'bg-sky-500/90 border-sky-200 text-slate-950'
              : hud.player.draftFactor >= 0.1
              ? 'bg-sky-900/92 border-sky-400/70 text-sky-200'
              : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
              ? 'bg-amber-400/92 border-amber-200 text-slate-950'
              : 'bg-slate-950/88 border-slate-700/80 text-slate-300'
          }`}
        >
          {hud.player.effortState === 'tuck'
            ? 'AERO TUCK · -22% DRAG'
            : hud.player.draftFactor >= 0.25
            ? `IN THE DRAFT · -${hud.player.draftWattsSaved} W (${Math.round(hud.player.draftFactor * 100)}% slip)`
            : hud.player.draftFactor >= 0.1
            ? `PARTIAL DRAFT · -${hud.player.draftWattsSaved} W (${Math.round(hud.player.draftFactor * 100)}% slip)`
            : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
            ? `CLOSE THE GAP · ${hud.nearestAheadM.toFixed(1)}m`
            : stage.format === 'tt'
            ? 'SOLO TT'
            : 'IN THE WIND'}
          {hud.player.surface === 'cobbles' ? ' · COBBLES' : ''}
        </div>
        {stage.format === 'road' && <SteerButton dir={1} disabled={steerDisabled} onSteer={onSteer} />}
        </div>
      )}

      {/* Slim Single-Row Virtual Trainer Simulator */}
      {isVirtual && (
        <div className="w-full rounded-xl bg-slate-950/92 border border-slate-800 px-2.5 py-1 flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-yellow-400 shrink-0 whitespace-nowrap">
            Sim {simWatts}W
          </span>
          {showSimBar ? (
            <>
              <input
                type="range"
                min={0}
                max={Math.max(1000, Math.round(peakW * 1.05))}
                value={simWatts}
                onChange={(e) => onWatts(Number(e.target.value))}
                className="flex-1 min-w-[90px] accent-yellow-400 h-1.5"
              />
              <div className="flex items-center gap-1 shrink-0">
                {([
                  ['Z2', 0.65],
                  ['Z3', 0.85],
                  ['FTP', 1.0],
                  ['VO2', 1.18],
                ] as const).map(([lbl, pct]) => (
                  <button
                    key={lbl}
                    onClick={() => onWatts(Math.round(ftp * pct))}
                    className={`py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[12px] font-bold text-slate-200 border border-slate-700 ${
                      lbl === 'VO2' ? 'px-2 font-sans tracking-wide' : 'px-1.5 font-mono'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  onClick={onSprint}
                  className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-extrabold flex items-center gap-0.5 whitespace-nowrap"
                >
                  <Zap className="w-3 h-3" /> 6S SPRINT
                </button>
                {!isRace && (
                  <button
                    onClick={onToggleErg}
                    className={`px-1.5 py-0.5 rounded text-[12px] font-bold border ${
                      ergFollow
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    ERG
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1" />
          )}
          <button
            onClick={() => setShowSimBar((v) => !v)}
            className="text-slate-400 hover:text-white flex items-center gap-0.5 text-[12px] shrink-0 whitespace-nowrap"
          >
            {showSimBar ? 'Hide' : 'Show'}
            {showSimBar ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          </button>
        </div>
      )}

      {/* Main Slim Telemetry Bar + Always-Mounted 60s Power-Zone Ribbon */}
      <div className="w-full rounded-2xl bg-slate-950/92 border border-slate-700/80 shadow-2xl overflow-hidden tabular-nums">
        <div className="w-full h-5 bg-slate-900/90 border-b border-slate-800/90 px-2 flex items-end" aria-hidden>
          <svg viewBox="0 0 360 20" preserveAspectRatio="none" className="w-full h-full block">
            {trace.map((w, i) => {
              const slot = 60 - trace.length + i;
              const barH = Math.max(2, Math.min(20, Math.round((w / maxTraceW) * 19)));
              return (
                <rect
                  key={i}
                  x={slot * 6 + 0.5}
                  y={20 - barH}
                  width={5}
                  height={barH}
                  rx={0.5}
                  fill={getPowerZone(w, ftp).hexColor}
                />
              );
            })}
            <line
              x1={0}
              y1={20 - Math.min(19, Math.round((ftp / maxTraceW) * 19))}
              x2={360}
              y2={20 - Math.min(19, Math.round((ftp / maxTraceW) * 19))}
              stroke="#f8fafc"
              strokeWidth={0.6}
              strokeDasharray="3 3"
              opacity={0.45}
            />
            {hud.woInfo && hud.woInfo.mode !== 'free' && hud.woInfo.targetWatts > 0 && (
              <line
                x1={0}
                y1={20 - Math.min(19, Math.round((hud.woInfo.targetWatts / maxTraceW) * 19))}
                x2={360}
                y2={20 - Math.min(19, Math.round((hud.woInfo.targetWatts / maxTraceW) * 19))}
                stroke="#34d399"
                strokeWidth={1.1}
                strokeDasharray="4 2"
                opacity={0.95}
              />
            )}
          </svg>
        </div>
        <div className="px-4 py-2 grid grid-cols-4 sm:grid-cols-[1.8fr_1fr_1.15fr_1.3fr_0.8fr_0.8fr_1.2fr] items-center gap-2.5">
          <div className="min-w-0 overflow-hidden">
            <div className="flex items-center gap-1 text-[11px] uppercase text-slate-400 whitespace-nowrap">
              <span>3s Pwr</span>
              {!hud.isWaiting && (
                <span className={`px-1 rounded text-[11px] font-bold leading-tight ${pZone.badgeClass}`}>
                  {pZone.zone}
                </span>
              )}
              {!hud.isWaiting && (
                <span className="font-mono text-[10px] text-slate-400">
                  {Math.round((hud.power3sW / Math.max(1, ftp)) * 100)}%
                </span>
              )}
            </div>
            <div className={`font-mono text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-none ${hud.isWaiting ? 'text-slate-400' : pZone.colorClass}`}>
              {hud.isWaiting ? '–' : hud.power3sW}<span className="text-lg text-slate-400 ml-0.5">W</span>
            </div>
            <div className="text-[12px] font-mono text-slate-300 truncate">
              {hud.isWaiting ? '–' : (hud.power3sW / weightKg).toFixed(1)} W/kg
              {!hud.isWaiting && Math.abs(hud.player.powerW - hud.power3sW) >= 25 && (
                <span
                  title="Live instant power"
                  className={`ml-1 font-bold ${
                    hud.player.powerW > hud.power3sW ? 'text-emerald-300' : 'text-sky-300'
                  }`}
                >
                  · {hud.player.powerW}W
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase text-slate-400">Speed</div>
            <div className="font-mono text-2xl font-bold text-white leading-none">
              {hud.isWaiting ? '–' : (hud.player.speedMs * 3.6).toFixed(1)}
            </div>
            <div className="text-[12px] text-slate-400">km/h</div>
          </div>

          <div>
            <div className="text-[11px] uppercase text-slate-400">Grade</div>
            <div
              className={`font-mono text-2xl font-bold leading-none ${
                hud.player.gradePct >= 6
                  ? 'text-rose-400'
                  : hud.player.gradePct >= 2
                  ? 'text-amber-300'
                  : hud.player.gradePct <= -2
                  ? 'text-sky-400'
                  : 'text-emerald-300'
              }`}
            >
              {hud.player.gradePct >= 0 ? '+' : ''}
              {hud.player.gradePct.toFixed(1)}%
            </div>
            <div className="text-[12px] uppercase text-slate-400">{hud.player.surface}</div>
          </div>

          {hud.woInfo ? (
            <div className="hidden sm:block">
              <div className="text-[11px] uppercase text-slate-400">Target / Delta</div>
              {hud.woInfo.mode === 'free' ? (
                <>
                  <div className="font-mono text-3xl font-extrabold text-amber-300 leading-none">FREE</div>
                  <div className="text-[12px] text-slate-400">min {Math.round(hud.woInfo.targetWatts * 0.85)} W</div>
                </>
              ) : (() => {
                const deltaW = hud.rawPower3sW - hud.woInfo.targetWatts;
                return (
                  <>
                    <div
                      className={`font-mono text-3xl font-extrabold leading-none ${
                        hud.woInfo.inZone ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {hud.isWaiting ? '–' : `${deltaW >= 0 ? '+' : ''}${deltaW}`}
                      {!hud.isWaiting && <span className="text-xs ml-0.5">W</span>}
                    </div>
                    <div className="text-[12px] text-slate-400">goal {hud.woInfo.targetWatts} W (3s)</div>
                  </>
                );
              })()}
            </div>
          ) : stage.format === 'tt' && isRace ? (
            <div className="hidden sm:block">
              <div className="text-[11px] uppercase text-slate-400">To Best Time</div>
              <div
                className={`font-mono text-3xl font-extrabold leading-none ${
                  hud.gapToBestSec !== null && hud.gapToBestSec <= 0 ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {hud.gapToBestSec === null
                  ? '–'
                  : `${hud.gapToBestSec > 0 ? '+' : '-'}${Math.abs(hud.gapToBestSec).toFixed(1)}`}
                {hud.gapToBestSec !== null && <span className="text-xs ml-0.5">s</span>}
              </div>
              <div className="text-[12px] text-slate-400">
                {hud.gapToBestSec === null ? 'after the start' : hud.gapToBestSec <= 0 ? 'you lead' : 'behind'}
              </div>
            </div>
          ) : (
            <div className="hidden sm:block">
              <div className="text-[11px] uppercase text-slate-400">Draft Saved</div>
              <div className="font-mono text-3xl font-extrabold text-sky-400 leading-none">
                {hud.isWaiting ? '–' : `${hud.player.draftWattsSaved > 0 ? '-' : ''}${hud.player.draftWattsSaved}`}<span className="text-xs ml-0.5">W</span>
              </div>
              <div className="text-[12px] text-slate-400">{hud.isWaiting ? '–' : Math.round(hud.player.draftFactor * 100)}% slip</div>
            </div>
          )}

          <div>
            <div className="text-[11px] uppercase text-slate-400">Cadence</div>
            <div className="font-mono text-xl font-bold text-white leading-none">{hud.isWaiting ? '–' : Math.round(hud.player.cadenceRpm)}</div>
            <div className="text-[12px] text-slate-400">rpm</div>
          </div>

          <div className="hidden sm:block">
            <div className="text-[11px] uppercase text-slate-400">Heart Rate</div>
            <div className="font-mono text-xl font-bold text-rose-400 leading-none">
              {formatHrDisplay(hud.player.hrBpm, hud.isWaiting)}
            </div>
            <div className="text-[12px] text-slate-400">bpm</div>
          </div>

          {/* Bike-Computer Telemetry: AVG / NP / WORK + Live State / Boost Badge */}
          <div className="hidden sm:flex flex-col items-end justify-center gap-0.5 min-w-0 overflow-hidden">
            <div className="text-[11px] uppercase text-slate-400 leading-none truncate max-w-full">Avg / NP</div>
            <div className="font-mono text-sm font-bold text-white leading-tight whitespace-nowrap truncate max-w-full">
              {hud.isWaiting && hud.avgPowerW === 0 ? '–' : hud.avgPowerW}
              <span className="text-emerald-400">W</span>
              {hud.liveNpW !== null && (
                <span className="text-yellow-300 ml-1">· NP {hud.liveNpW}W</span>
              )}
            </div>
            <div className="font-mono text-[12px] text-slate-300 leading-none whitespace-nowrap truncate max-w-full">
              {hud.workKj} kJ
            </div>
            <span
              className={`mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide leading-none whitespace-nowrap truncate max-w-full ${rideBadge.cls}`}
            >
              {hud.isWaiting ? 'READY' : rideBadge.label}
            </span>
          </div>
        </div>
      </div>
    </>
  );
};
