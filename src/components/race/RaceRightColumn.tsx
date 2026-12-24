import React from 'react';
import { ArrowUp, Camera, Pause, Play, Radio, Sliders, Volume2, VolumeX, Wind, X } from 'lucide-react';
import { CameraMode, StageDefinition } from '../../types/game';
import { formatClockGap, formatWindKmh } from '../../utils/format';
import { ElevationProfile } from '../ElevationProfile';
import { HudState, NearbyRider } from './hudState';

interface RaceRightColumnProps {
  hud: HudState;
  stage: StageDefinition;
  scaleFactor: number;
  isRace: boolean;
  showNearby: boolean;
  isFull: boolean;
  cameraMode: CameraMode;
  muted: boolean;
  coachVoice: boolean;
  paused: boolean;
  showLiveFps: boolean;
  liveFpsRef: React.RefObject<HTMLDivElement | null>;
  onCamera: () => void;
  onMute: () => void;
  onCoachVoice: () => void;
  onOpenTrainer: () => void;
  onPause: () => void;
  onExit: () => void;
}

/** The rider ahead, you and the one behind; at either end of the race the nearest three. */
export function nearestThree(riders: NearbyRider[]): NearbyRider[] {
  const at = riders.findIndex((r) => r.isPlayer);
  const from = Math.max(0, Math.min(riders.length - 3, at - 1));
  return riders.slice(from, from + 3);
}

export const RaceRightColumn: React.FC<RaceRightColumnProps> = ({
  hud, stage, scaleFactor, isRace, showNearby, isFull, cameraMode, muted, coachVoice, paused, showLiveFps, liveFpsRef,
  onCamera, onMute, onCoachVoice, onOpenTrainer, onPause, onExit,
}) => (
  <>
    <div className="flex items-center gap-1.5">
      {showLiveFps && (
        <div
          ref={liveFpsRef}
          title="Live frame rate (press F to hide)"
          className="hidden sm:block px-2 py-1 rounded-lg bg-slate-950/88 border border-slate-800 text-[11px] font-mono text-slate-400 tabular-nums"
        >
          – FPS
        </div>
      )}
      <button
        onClick={onCamera}
        className="px-2.5 py-1.5 rounded-lg bg-slate-950/92 border border-slate-700 text-xs font-semibold text-white hover:border-yellow-400 flex items-center gap-1"
        title="Switch Camera (C)"
      >
        <Camera className="w-3.5 h-3.5 text-yellow-400" />
        <span className="uppercase">{cameraMode}</span>
      </button>
      <button
        onClick={onMute}
        className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-yellow-400"
        title="Mute / Unmute"
      >
        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      </button>
      <button
        onClick={onCoachVoice}
        aria-pressed={coachVoice}
        className={`p-2 rounded-lg bg-slate-950/80 border ${coachVoice ? 'border-sky-400/70 text-sky-300' : 'border-slate-700 text-slate-500'} hover:border-sky-400`}
        title={`Coach voice ${coachVoice ? 'on' : 'off'} (V)`}
      >
        <Radio className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onOpenTrainer}
        className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-sky-400"
        title="Trainer Settings"
      >
        <Sliders className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onPause}
        className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-yellow-400"
        title="Pause (P)"
      >
        {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
      </button>
      <button
        onClick={onExit}
        className="p-2 rounded-lg bg-slate-950/80 border border-rose-500/40 text-rose-300 hover:bg-rose-500/20"
        title="Exit Stage"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>

    {isRace && (
      <>
        <div className="hidden sm:block w-80 rounded-xl bg-slate-950/92 border border-slate-800 p-2">
          <div className="h-6 mb-1 flex items-center justify-end gap-1.5">
            {hud.crosswind > 0.35 && (
              <span
                className={`px-1.5 py-0.5 rounded border text-sm font-mono font-bold uppercase tracking-wide leading-none ${
                  hud.isInGutter
                    ? 'bg-rose-500/25 border-rose-400/60 text-rose-300'
                    : 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                }`}
              >
                {hud.isInGutter ? 'GUTTER' : 'ECHELON'}
              </span>
            )}
            {hud.climbAheadPct !== null && (
              <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-sm font-mono font-bold uppercase tracking-wide leading-none">
                CLIMB AHEAD +{hud.climbAheadPct.toFixed(1)}%
              </span>
            )}
          </div>
          <ElevationProfile
            stage={stage}
            scaleFactor={scaleFactor}
            height={58}
            compact
            showLocalZoom
            playerDistM={hud.player.distanceM}
            markerDots={hud.markerDots}
          />
          <div className="flex justify-end items-center text-base font-mono text-slate-300 px-1 mt-1">
            <span className="flex items-center gap-1">
              <Wind className="w-4 h-4 text-sky-400" />
              <ArrowUp
                className="w-4 h-4 text-slate-200"
                style={{ transform: `rotate(${hud.windArrowDeg}deg)` }}
              />
              {formatWindKmh(stage.windSpeedMs)}
              <span className={hud.windRelLabel === 'HEAD' ? 'text-amber-300' : hud.windRelLabel === 'TAIL' ? 'text-emerald-300' : 'text-slate-300'}>
                {hud.windRelLabel}
              </span>
            </span>
          </div>
        </div>

        {/* Zwift-Style Nearby Riders Mini-Leaderboard */}
        {hud.nearbyRiders.length > 0 && showNearby && (
          <div className="hidden sm:block w-80 rounded-xl bg-slate-950/92 border border-slate-800 p-1.5 space-y-0.5 tabular-nums shadow-xl">
            <div className="flex justify-between px-1.5 pb-0.5 text-[15px] font-bold text-slate-300">
              <span>Nearby riders</span>
              <span>Gap · W/kg</span>
            </div>
            {(isFull ? hud.nearbyRiders : nearestThree(hud.nearbyRiders)).map((nr) => {
              const gapStr =
                Math.abs(Math.round(nr.relGapSec)) === 0
                  ? 'S.T.'
                  : formatClockGap(Math.abs(nr.relGapSec), nr.relGapSec < 0 ? '-' : '+');
              const jerseyTag =
                nr.jersey === 'yellow'
                  ? { label: 'YEL', cls: 'bg-yellow-400 text-slate-950' }
                  : nr.jersey === 'green'
                  ? { label: 'GRN', cls: 'bg-emerald-500 text-slate-950' }
                  : nr.jersey === 'polka'
                  ? { label: 'KOM', cls: 'bg-rose-500 text-white' }
                  : nr.jersey === 'leader'
                  ? { label: 'LEADER', cls: 'bg-violet-700 text-white' }
                  : null;
              return (
                <div
                  key={nr.id}
                  className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded-md font-mono ${isFull ? 'text-[15px]' : 'text-lg'} ${
                    nr.isPlayer
                      ? 'bg-yellow-400/20 border border-yellow-400/50 text-yellow-200 font-bold'
                      : nr.isRival
                      ? 'bg-rose-500/18 border border-rose-500/45 text-rose-100'
                      : nr.isTeammate
                      ? 'bg-sky-500/12 text-sky-200'
                      : 'text-slate-300'
                  }`}
                >
                  <span className="truncate min-w-0 flex items-center gap-1">
                    <span className="text-sm opacity-80 w-8 shrink-0">P{nr.position}</span>
                    <span className="text-sm font-bold opacity-85 shrink-0">{nr.teamCode}</span>
                    <span className="truncate">{nr.isPlayer ? 'YOU' : nr.lastName}</span>
                    {nr.isRival && (
                      <span className="shrink-0 px-1 rounded bg-rose-500 text-white text-xs font-extrabold leading-tight">
                        RIVAL
                      </span>
                    )}
                    {jerseyTag && (
                      <span className={`shrink-0 px-1 rounded text-xs font-extrabold leading-tight ${jerseyTag.cls}`}>
                        {jerseyTag.label}
                      </span>
                    )}
                    {!nr.isRival && !jerseyTag && nr.isStar && !nr.isPlayer && (
                      <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-amber-300" title="Stage contender" />
                    )}
                    {nr.isPulling && (
                      <span className="shrink-0 px-1 rounded bg-emerald-400 text-slate-950 text-xs font-extrabold leading-tight">
                        PULL
                      </span>
                    )}
                    {!nr.isPulling && nr.isLeadout && (
                      <span className="shrink-0 px-1 rounded bg-yellow-400 text-slate-950 text-xs font-extrabold leading-tight">
                        LEAD
                      </span>
                    )}
                    {!nr.isPulling && !nr.isLeadout && nr.isBreakaway && !nr.isPlayer && (
                      <span className="shrink-0 px-1 rounded bg-sky-400 text-slate-950 text-xs font-extrabold leading-tight">
                        BRK
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                    <span className={nr.relGapSec < -0.5 ? 'text-sky-300' : nr.relGapSec > 0.5 ? 'text-slate-400' : 'text-yellow-300'}>
                      {gapStr}
                    </span>
                    <span className="w-9 text-right">{nr.isPlayer && hud.isWaiting ? '–' : nr.wkg.toFixed(1)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </>
    )}
  </>
);
