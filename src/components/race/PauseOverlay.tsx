import React from 'react';
import { Flag } from 'lucide-react';

const CONTROLS: ReadonlyArray<readonly [string, string, string]> = [
  ['A / D · ◀ / ▶', 'Steer', 'text-yellow-300'],
  ['1 / 2 / 3 / 4', 'Team Radio', 'text-sky-300'],
  ['[ / ] · E', 'Workout Bias / ERG', 'text-emerald-300'],
  ['C / F', 'Camera / Live FPS', 'text-slate-200'],
  ['V', 'Coach voice on / off', 'text-sky-300'],
  ['P / Esc', 'Pause', 'text-slate-200'],
  ['W / S / Space', 'Sim Power & Sprint', 'text-emerald-300'],
];

const ORDER_HELP: ReadonlyArray<readonly [string, string]> = [
  ['1 Sit In', 'Mates save their legs, and one drops back if you lose the bunch'],
  ['2 Chase', 'Mates pull towards the break. A leader gets the whole team, others two or three men'],
  ['3 Leadout', 'The train goes at once, one man at a time until his punch is gone. Too early and nobody is left for the sprint'],
  ['4 Attack', 'The best mate goes up the road, so the others must chase'],
];

export const PauseOverlay: React.FC<{
  showOrders: boolean;
  canSavePartial?: boolean;
  fpsRef: React.RefObject<HTMLDivElement | null>;
  onResume: () => void;
  onSaveAndExit?: () => void;
  onExit: () => void;
}> = ({ showOrders, canSavePartial = false, fpsRef, onResume, onSaveAndExit, onExit }) => (
  <div className="absolute inset-0 z-40 bg-black/70 pointer-events-auto flex items-center justify-center px-4">
    <div className="rounded-2xl bg-[#0e1522] border border-slate-700 p-6 text-center space-y-4 w-[380px] shadow-2xl">
      <Flag className="w-8 h-8 text-yellow-400 mx-auto" />
      <h2 className="font-display text-3xl font-extrabold text-white">PAUSED</h2>
      <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-left space-y-1.5 text-[13px]">
        <div className="text-[12px] font-bold uppercase tracking-wider text-slate-400 pb-0.5">Controls</div>
        {CONTROLS.map(([keys, what, cls]) => (
          <div key={what} className="flex items-center justify-between gap-2">
            <span className={`font-mono font-semibold whitespace-nowrap ${cls}`}>{keys}</span>
            <span className="text-slate-300">{what}</span>
          </div>
        ))}
      </div>
      {showOrders && (
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-left space-y-1.5 text-[13px]">
          {ORDER_HELP.map(([name, what]) => (
            <div key={name} className="flex gap-2">
              <span className="w-20 shrink-0 font-semibold text-sky-300">{name}</span>
              <span className="text-slate-300 leading-snug">{what}</span>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <button onClick={onResume} className="w-full py-2.5 rounded-xl bg-yellow-400 text-slate-950 font-bold">
          Resume Riding
        </button>
        {canSavePartial && onSaveAndExit && (
          <button
            onClick={onSaveAndExit}
            className="w-full py-2.5 rounded-xl bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-400/50 hover:bg-emerald-500/30"
          >
            Save &amp; Finish Ride (.FIT)
          </button>
        )}
        <button onClick={onExit} className="w-full py-2.5 rounded-xl bg-slate-800 text-rose-300 font-semibold border border-slate-700">
          {canSavePartial ? 'Discard & Exit' : 'Exit to Calendar'}
        </button>
      </div>
      <div ref={fpsRef} className="text-[11px] font-mono text-slate-500 tabular-nums" />
    </div>
  </div>
);
