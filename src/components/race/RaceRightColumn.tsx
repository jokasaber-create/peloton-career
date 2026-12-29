import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Menu, Pause, Play, Radio, Sliders, Volume2, VolumeX, Wind, X } from 'lucide-react';
import { CameraMode, StageDefinition } from '../../types/game';
import { ResolvedFreeRideSegment } from '../../engine/freeRideSegments';
import { formatClockGap, formatWindKmh } from '../../utils/format';
import { ElevationProfile } from '../ElevationProfile';
import { HudState, NearbyRider } from './hudState';
import { RideLine } from './RideLine';

interface RaceRightColumnProps {
  hud: HudState;
  stage: StageDefinition;
  scaleFactor: number;
  isRace: boolean;
  isFreeRide?: boolean;
  freeRideSegments?: ReadonlyArray<ResolvedFreeRideSegment>;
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

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Behind you',
  peloton: 'Bunch',
  heli: 'Helicopter',
  moto: 'Motorbike',
  fpv: 'Your eyes',
};

/** Kept exported for unit tests and compact fallbacks. */
export function nearestThree(riders: NearbyRider[]): NearbyRider[] {
  const at = riders.findIndex((r) => r.isPlayer);
  const from = Math.max(0, Math.min(riders.length - 3, at - 1));
  return riders.slice(from, from + 3);
}

/** Exact short gap formatting: decimal seconds under 3 s so breaking away/closing is immediately clear. */
export function formatLeaderboardGap(relGapSec: number, distDeltaM: number): string {
  if (Math.abs(relGapSec) < 0.35 && Math.abs(distDeltaM) < 4) return 'S.T.';
  const sign = relGapSec < 0 ? '-' : '+';
  if (Math.abs(relGapSec) < 3.0) return `${sign}${Math.abs(relGapSec).toFixed(1)}s`;
  return formatClockGap(Math.abs(relGapSec), sign);
}

export type LeaderboardItem =
  | { kind: 'rider'; rider: NearbyRider }
  | { kind: 'split'; label: string; gapSec: number; distM: number };

/** Builds up to maxRows rider entries and inserts a clear split divider when a real gap opens between groups. */
export function buildLeaderboardItems(riders: NearbyRider[], maxRows = 10): LeaderboardItem[] {
  if (riders.length === 0) return [];
  // Many chasers up the road must not push the player off the list, or leave nobody behind him
  const playerIdx = riders.findIndex((r) => r.isPlayer);
  const from = Math.max(0, Math.min(riders.length - maxRows, playerIdx - (maxRows - 2)));
  const list = riders.slice(from, from + maxRows);
  const out: LeaderboardItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const curr = list[i];
    if (i > 0) {
      const prev = list[i - 1];
      const dGap = curr.relGapSec - prev.relGapSec;
      const dDist = curr.distDeltaM - prev.distDeltaM;
      if (dGap >= 1.8 || dDist >= 18) {
        const label =
          curr.groupLabel === 'Peloton'
            ? 'PELOTON'
            : curr.groupLabel === 'Chase'
            ? 'CHASE'
            : curr.groupLabel === 'Dropped'
            ? 'DROPPED'
            : 'GAP';
        out.push({
          kind: 'split',
          label,
          gapSec: Math.max(0, dGap),
          distM: Math.max(0, Math.round(dDist)),
        });
      }
    }
    out.push({ kind: 'rider', rider: curr });
  }
  return out;
}

export const RaceRightColumn: React.FC<RaceRightColumnProps> = ({
  hud,
  stage,
  scaleFactor,
  isRace,
  isFreeRide = false,
  freeRideSegments,
  showNearby,
  cameraMode,
  muted,
  coachVoice,
  paused,
  showLiveFps,
  liveFpsRef,
  onCamera,
  onMute,
  onCoachVoice,
  onOpenTrainer,
  onPause,
  onExit,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setToolsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [toolsOpen]);

  const items = buildLeaderboardItems(hud.nearbyRiders, 10);
  const hasPelotonInList = hud.nearbyRiders.some((r) => !r.isPlayer && r.groupLabel === 'Peloton');

  return (
    <>
      <div className="flex items-center gap-2">
      {/* No room for the nearby list means a low screen, where the dock is full too: the top edge is free. */}
      {isRace && !showNearby && !hud.isWaiting && !hud.startBox && <RideLine hud={hud} />}
      <div
        ref={menuRef}
        className={`relative flex items-center gap-1.5 transition-opacity duration-200 ${
          toolsOpen || paused ? 'opacity-100' : 'opacity-45 hover:opacity-100 focus-within:opacity-100'
        }`}
      >
        {showLiveFps && (
          <div
            ref={liveFpsRef}
            title="Live frame rate (press F to hide)"
            className="hidden sm:block px-2 py-1 rounded-lg bg-slate-950/92 border border-slate-800 text-[11px] font-mono text-slate-400 tabular-nums"
          >
            – FPS
          </div>
        )}
        <button
          type="button"
          onClick={onPause}
          className="p-2 rounded-lg bg-slate-950/90 border border-slate-700 text-slate-200 hover:border-yellow-400 cursor-pointer"
          title="Pause (P)"
          aria-label={paused ? 'Resume' : 'Pause'}
        >
          {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
        </button>
        <button
          type="button"
          aria-expanded={toolsOpen}
          aria-label="Race controls menu"
          onClick={() => setToolsOpen((o) => !o)}
          className={`p-2 rounded-lg bg-slate-950/90 border text-slate-200 cursor-pointer ${
            toolsOpen ? 'border-yellow-400 text-yellow-300' : 'border-slate-700 hover:border-yellow-400'
          }`}
          title="Race controls (Camera, Audio, Trainer, Exit)"
        >
          <Menu className="w-4 h-4" />
        </button>

        {toolsOpen && (
          <div className="absolute right-0 top-full mt-2 z-40 w-52 rounded-xl bg-slate-950/95 border border-slate-700 p-1.5 shadow-2xl space-y-1">
            <button
              type="button"
              onClick={onCamera}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-800 text-xs font-semibold text-white flex items-center justify-between gap-2 cursor-pointer"
              title="Switch Camera (C)"
            >
              <span className="flex items-center gap-2">
                <Camera className="w-3.5 h-3.5 text-yellow-400" />
                Camera
              </span>
              <span className="text-slate-300">{CAMERA_LABELS[cameraMode]}</span>
            </button>
            <button
              type="button"
              onClick={onMute}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {muted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                Sound
              </span>
              <span className="font-mono text-[11px] text-slate-400">{muted ? 'Muted' : 'On'}</span>
            </button>
            <button
              type="button"
              onClick={onCoachVoice}
              aria-pressed={coachVoice}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-between gap-2 cursor-pointer"
              title="Coach voice (V)"
            >
              <span className="flex items-center gap-2">
                <Radio className={`w-3.5 h-3.5 ${coachVoice ? 'text-sky-400' : 'text-slate-500'}`} />
                Coach voice
              </span>
              <span className={`font-mono text-[11px] ${coachVoice ? 'text-sky-300' : 'text-slate-500'}`}>
                {coachVoice ? 'On' : 'Off'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setToolsOpen(false);
                onOpenTrainer();
              }}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              Trainer settings
            </button>
            <div className="pt-1 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onExit();
                }}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-500/20 text-xs font-semibold text-rose-300 flex items-center gap-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Exit stage
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {(isRace || isFreeRide) && (
        <>
          <div className="hidden sm:block w-[296px] rounded-2xl bg-slate-950/92 border border-slate-700/80 p-2 shadow-xl">
            <div className="h-5 mb-0.5 flex items-center justify-end gap-1.5">
              {isRace && hud.crosswind > 0.35 && (
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold uppercase tracking-wide leading-none ${
                    hud.isInGutter
                      ? 'bg-rose-500/25 border-rose-400/60 text-rose-300'
                      : 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                  }`}
                >
                  {hud.isInGutter ? 'GUTTER' : 'ECHELON'}
                </span>
              )}
              {hud.climbAheadPct !== null && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[10px] font-mono font-bold uppercase tracking-wide leading-none">
                  CLIMB +{hud.climbAheadPct.toFixed(1)}%
                </span>
              )}
            </div>
            <ElevationProfile
              stage={stage}
              scaleFactor={scaleFactor}
              height={50}
              compact
              showLocalZoom
              playerDistM={hud.player.distanceM}
              markerDots={isRace ? hud.markerDots : undefined}
              freeRideSegments={isFreeRide ? freeRideSegments : undefined}
            />
            <div className="flex justify-end items-center text-xs font-mono text-slate-300 px-1 mt-0.5">
              <span className="flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-sky-400" />
                <ArrowUp
                  className="w-3.5 h-3.5 text-slate-200"
                  style={{ transform: `rotate(${hud.windArrowDeg}deg)` }}
                />
                {formatWindKmh(hud.windMs)}
                <span className={hud.windRelLabel === 'HEAD' ? 'text-amber-300' : hud.windRelLabel === 'TAIL' ? 'text-emerald-300' : 'text-slate-300'}>
                  {hud.windRelLabel}
                </span>
              </span>
            </div>
          </div>

          {/* Zwift-style Expanded 9-10 Rider Leaderboard with Live Gap Dividers */}
          {isRace && hud.nearbyRiders.length > 0 && showNearby && (
            <div className="hidden sm:block w-[296px] rounded-2xl bg-slate-950/92 border border-slate-700/80 overflow-hidden tabular-nums shadow-2xl">
              {(() => {
                const isFinalKm = hud.distanceTotalM - hud.player.distanceM <= 1000;
                const posCls =
                  isFinalKm && hud.player.position === 1
                    ? 'text-yellow-300'
                    : isFinalKm && hud.player.position === 2
                    ? 'text-slate-100'
                    : isFinalKm && hud.player.position === 3
                    ? 'text-amber-400'
                    : 'text-white';
                return (
                  <div className="flex items-baseline justify-between gap-2 px-2.5 py-1.5 bg-slate-900/95 border-b border-slate-800">
                    <span className={`font-display text-lg font-extrabold leading-none shrink-0 ${posCls}`}>
                      P{hud.player.position}
                      <span className="text-xs font-sans font-semibold text-slate-400 ml-0.5">/ {hud.riderCount}</span>
                    </span>
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isFinalKm && hud.player.position <= 3 && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-yellow-400 text-slate-950 font-mono text-[9.5px] font-extrabold tracking-wide leading-none">
                          FINAL KM
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-slate-300 truncate">{stage.name}</span>
                    </span>
                  </div>
                );
              })()}

              <div className="p-1 space-y-0.5">
                {items.map((item, idx) => {
                  if (item.kind === 'split') {
                    return (
                      <div
                        key={`split-${idx}`}
                        className="flex items-center gap-1.5 px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300"
                      >
                        <span className="flex-1 h-px bg-amber-400/40" />
                        <span>
                          {item.label} +{item.gapSec < 3 ? `${item.gapSec.toFixed(1)}s` : `${Math.round(item.gapSec)}s`}
                          {item.distM >= 8 ? ` · ${item.distM}m` : ''}
                        </span>
                        <span className="flex-1 h-px bg-amber-400/40" />
                      </div>
                    );
                  }
                  const nr = item.rider;
                  const gapStr = formatLeaderboardGap(nr.relGapSec, nr.distDeltaM);
                  const jerseyTag =
                    nr.jersey === 'yellow'
                      ? { label: 'YEL', cls: 'bg-yellow-400 text-slate-950' }
                      : nr.jersey === 'green'
                      ? { label: 'GRN', cls: 'bg-emerald-500 text-slate-950' }
                      : nr.jersey === 'polka'
                      ? { label: 'KOM', cls: 'bg-rose-500 text-white' }
                      : nr.jersey === 'leader'
                      ? { label: 'LDR', cls: 'bg-violet-700 text-white' }
                      : null;
                  return (
                    <div
                      key={nr.id}
                      className={`flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded font-mono text-[12.5px] leading-tight ${
                        nr.isPlayer
                          ? 'bg-sky-400 text-slate-950 font-extrabold'
                          : nr.isRival
                          ? 'bg-rose-500/20 border border-rose-500/40 text-rose-100'
                          : nr.isTeammate
                          ? 'bg-sky-500/12 text-sky-200'
                          : 'text-slate-200'
                      }`}
                    >
                      <span className="truncate min-w-0 flex items-center gap-1">
                        <span className={`text-[11px] w-5 shrink-0 ${nr.isPlayer ? 'text-slate-900' : 'text-slate-400'}`}>
                          {nr.position}
                        </span>
                        <span className={`text-[10.5px] font-bold shrink-0 ${nr.isPlayer ? 'text-slate-900/80' : 'text-slate-400'}`}>
                          {nr.teamCode}
                        </span>
                        <span className="truncate">{nr.isPlayer ? 'YOU' : nr.lastName}</span>
                        {nr.isRival && !nr.isPlayer && (
                          <span className="shrink-0 px-1 rounded bg-rose-500 text-white text-[9.5px] font-extrabold leading-tight">
                            RVL
                          </span>
                        )}
                        {jerseyTag && (
                          <span className={`shrink-0 px-1 rounded text-[9.5px] font-extrabold leading-tight ${jerseyTag.cls}`}>
                            {jerseyTag.label}
                          </span>
                        )}
                        {nr.isPulling && !nr.isPlayer && (
                          <span className="shrink-0 px-1 rounded bg-emerald-400 text-slate-950 text-[9.5px] font-extrabold leading-tight">
                            PUL
                          </span>
                        )}
                        {!nr.isPulling && nr.isLeadout && !nr.isPlayer && (
                          <span className="shrink-0 px-1 rounded bg-yellow-400 text-slate-950 text-[9.5px] font-extrabold leading-tight">
                            LD
                          </span>
                        )}
                        {!nr.isPulling && !nr.isLeadout && nr.isBreakaway && !nr.isPlayer && (
                          <span className="shrink-0 px-1 rounded bg-sky-400 text-slate-950 text-[9.5px] font-extrabold leading-tight">
                            BRK
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 whitespace-nowrap text-[11.5px]">
                        <span
                          className={
                            nr.isPlayer
                              ? 'text-slate-900 font-bold'
                              : nr.relGapSec < -0.35
                              ? 'text-sky-300'
                              : nr.relGapSec > 0.35
                              ? 'text-slate-400'
                              : 'text-yellow-300'
                          }
                        >
                          {gapStr}
                        </span>
                        <span className={`w-7 text-right ${nr.isPlayer ? 'text-slate-900' : 'text-slate-300'}`}>
                          {nr.isPlayer && hud.isWaiting ? '–' : nr.wkg.toFixed(1)}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>

              {hud.chaserSummary && !hasPelotonInList && (
                <div className="px-2.5 py-1 border-t border-slate-800 bg-slate-900/90 text-[11px] font-mono font-bold text-amber-300 flex items-center justify-between gap-2">
                  <span>◀ {hud.chaserSummary.label} ({hud.chaserSummary.count})</span>
                  <span>
                    +{hud.chaserSummary.gapSec < 3 ? `${hud.chaserSummary.gapSec.toFixed(1)}s` : `${Math.round(hud.chaserSummary.gapSec)}s`} · {hud.chaserSummary.distM}m
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
};
