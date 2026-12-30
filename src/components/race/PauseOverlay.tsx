import React from 'react';
import type { SoundLevel } from '../../renderer/AudioEngine';
import type { GraphicsQuality } from '../../renderer/RaceScene';

const LEVELS: ReadonlyArray<readonly [SoundLevel, string]> = [['low', 'Low'], ['normal', 'Normal'], ['loud', 'Loud']];
const GFX_LEVELS: ReadonlyArray<readonly [GraphicsQuality, string]> = [
  ['auto', 'Auto'],
  ['high', 'High'],
  ['balanced', 'Balanced'],
  ['performance', 'Fast'],
];

/** `only` keeps a key off the list where it does nothing. */
const CONTROLS: ReadonlyArray<readonly [keys: string, what: string, cls: string, only?: 'orders' | 'race' | 'workout']> = [
  ['A / D · ◀ / ▶', 'Steer', 'text-yellow-300'],
  ['Q W E R · 1-4', 'Team radio', 'text-sky-300', 'orders'],
  ['[ / ] · E', 'Easier, harder / ERG', 'text-emerald-300', 'workout'],
  ['H', 'More / less on screen', 'text-yellow-300', 'race'],
  ['C / F', 'Camera / Frames per second', 'text-slate-200'],
  ['V', 'Coach voice on / off', 'text-sky-300'],
  ['P / Esc', 'Pause', 'text-slate-200'],
  ['↑ / ↓ / Space', 'Keyboard power, sprint', 'text-emerald-300'],
];

const ORDER_HELP: ReadonlyArray<readonly [key: string, name: string, what: string]> = [
  ['Q', 'Sit In', 'Mates save their legs, and one drops back if you lose the bunch'],
  ['W', 'Chase', 'Mates pull towards the break. A leader gets the whole team, others two or three men'],
  ['E', 'Move up, Leadout', 'A teammate brings you to the front, and in the finale the train leads you out, one man at a time until his punch is gone'],
  ['R', 'Attack', 'The best mate goes up the road, so the others must chase'],
];

export const PauseOverlay: React.FC<{
  mode: 'race' | 'workout' | 'calibration';
  isFreeRide?: boolean;
  showOrders: boolean;
  avgPowerW: number;
  liveNpW: number | null;
  canSavePartial?: boolean;
  soundLevel: SoundLevel;
  onSoundLevel: (level: SoundLevel) => void;
  graphicsQuality?: GraphicsQuality;
  onGraphicsQuality?: (q: GraphicsQuality) => void;
  fpsRef: React.RefObject<HTMLDivElement | null>;
  onResume: () => void;
  onSaveAndExit?: () => void;
  onExit: () => void;
}> = ({ mode, isFreeRide = false, showOrders, avgPowerW, liveNpW, canSavePartial = false, soundLevel, onSoundLevel, graphicsQuality = 'auto', onGraphicsQuality, fpsRef, onResume, onSaveAndExit, onExit }) => (
  <div className="absolute inset-0 z-50 bg-black/70 pointer-events-auto flex items-center justify-center p-4">
    <div className={`rounded-2xl bg-[#0e1522] border border-slate-700 p-6 phone:p-4 text-center flex flex-col gap-4 w-full ${showOrders ? 'max-w-[800px]' : 'max-w-[420px]'} max-h-full overflow-y-auto shadow-2xl`}>
      <h2 className="font-display text-3xl font-extrabold text-white">PAUSED</h2>
      {avgPowerW > 0 && (
        <div className="flex justify-center gap-6 text-lg text-slate-300 tabular-nums">
          <span>Average <b className="text-white">{avgPowerW} W</b></span>
          {liveNpW !== null && <span>NP <b className="text-white">{liveNpW} W</b></span>}
        </div>
      )}
      {/* A finger needs no keys, and the way back to the ride comes before the help */}
      <div className={`pointer-coarse:order-last ${showOrders ? 'grid sm:grid-cols-2 pointer-coarse:grid-cols-1 gap-3 items-start' : 'pointer-coarse:hidden'}`}>
        <div className="pointer-coarse:hidden rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-left space-y-1.5 text-[15px]">
          <div className="text-[12px] font-bold uppercase tracking-wider text-slate-400 pb-0.5">Controls</div>
          {CONTROLS.filter(([, , , only]) => !only || (only === mode && !isFreeRide) || (only === 'orders' && showOrders)).map(([keys, what, cls]) => (
            <div key={what} className="flex items-center justify-between gap-2">
              <span className={`font-mono font-semibold whitespace-nowrap ${cls}`}>{keys}</span>
              <span className="text-slate-300">{what}</span>
            </div>
          ))}
        </div>
        {showOrders && (
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-left space-y-1.5 text-[15px]">
            {ORDER_HELP.map(([key, name, what]) => (
              <div key={name} className="flex gap-2">
                <span className="w-[88px] shrink-0 font-semibold text-sky-300"><span className="pointer-coarse:hidden">{key} </span>{name}</span>
                <span className="text-slate-300 leading-snug">{what}</span>
              </div>
            ))}
            <div className="flex items-center gap-4 pt-1 text-slate-300">
              <span className="flex items-center gap-1.5"><span className="w-5 h-[6px] rounded-full bg-emerald-400" />Engine: all day</span>
              <span className="flex items-center gap-1.5"><span className="w-5 h-[6px] rounded-full bg-violet-400" />Punch: hard pulls</span>
            </div>
          </div>
        )}
      </div>
      <div className="space-y-2.5 w-full max-w-[400px] mx-auto pointer-coarse:order-1">
        <div className="flex items-center justify-between gap-3 phone:gap-x-2 phone:gap-y-1 max-sm:flex-wrap">
          <span className="text-[15px] text-slate-300">Race sound</span>
          <div className="flex gap-1" role="group" aria-label="Race sound">
            {LEVELS.map(([level, name]) => (
              <button
                key={level}
                type="button"
                onClick={() => onSoundLevel(level)}
                aria-pressed={soundLevel === level}
                className={`min-h-[38px] pointer-coarse:min-h-11 px-3 rounded-lg text-[14px] font-semibold border cursor-pointer ${soundLevel === level ? 'bg-sky-400 text-slate-950 border-sky-400' : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'}`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {onGraphicsQuality && (
          <div className="flex items-center justify-between gap-3 phone:gap-x-2 phone:gap-y-1 max-sm:flex-wrap">
            <span className="text-[15px] text-slate-300">Graphics</span>
            <div className="flex gap-1" role="group" aria-label="Graphics quality">
              {GFX_LEVELS.map(([q, name]) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onGraphicsQuality(q)}
                  aria-pressed={graphicsQuality === q}
                  className={`min-h-[38px] pointer-coarse:min-h-11 px-2 sm:px-2.5 rounded-lg text-[14px] font-semibold border cursor-pointer ${graphicsQuality === q ? 'bg-yellow-400 text-slate-950 border-yellow-400' : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'}`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="space-y-2 w-full max-w-[372px] mx-auto">
        <button type="button" onClick={onResume} className="w-full py-2.5 pointer-coarse:min-h-12 shrink-0 rounded-xl bg-yellow-400 text-slate-950 font-bold cursor-pointer">
          Ride on
        </button>
        {canSavePartial && onSaveAndExit && (
          <button
            type="button"
            onClick={onSaveAndExit}
            className="w-full py-2.5 pointer-coarse:min-h-12 shrink-0 rounded-xl bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-400/50 hover:bg-emerald-500/30 cursor-pointer"
          >
            Finish and save
          </button>
        )}
        <button type="button" onClick={onExit} className="w-full py-2.5 pointer-coarse:min-h-12 shrink-0 rounded-xl bg-slate-800 text-rose-300 font-semibold border border-slate-700 cursor-pointer">
          {canSavePartial ? 'Leave without saving' : mode === 'race' ? 'Leave the race' : 'Leave'}
        </button>
      </div>
      <div ref={fpsRef} className="text-[11px] font-mono text-slate-500 tabular-nums" />
    </div>
  </div>
);
