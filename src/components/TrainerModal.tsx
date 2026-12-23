import React, { useEffect, useState } from 'react';
import { Bluetooth, Heart, Radio, Sliders, X, AlertCircle } from 'lucide-react';
import { bleTrainer } from '../hardware/bleTrainer';

interface TrainerModalProps {
  open: boolean;
  onClose: () => void;
  trainerDifficulty: number;
  onChangeDifficulty: (val: number) => void;
  useVirtualTrainer: boolean;
  onToggleVirtual: (useVirtual: boolean) => void;
}

export const TrainerModal: React.FC<TrainerModalProps> = ({
  open,
  onClose,
  trainerDifficulty,
  onChangeDifficulty,
  useVirtualTrainer,
  onToggleVirtual,
}) => {
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    bleTrainer.setListener(() => setTick((t) => t + 1));
    return () => bleTrainer.setListener(() => {});
  }, [open]);

  if (!open) return null;

  const supported = bleTrainer.isSupported();

  const handlePairTrainer = async () => {
    setError(null);
    setBusy(true);
    try {
      await bleTrainer.connectSmartTrainer();
      onToggleVirtual(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  };

  const handlePairHr = async () => {
    setError(null);
    setBusy(true);
    try {
      await bleTrainer.connectHeartRate();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0e1522] border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Bluetooth className="w-5 h-5 text-sky-400" />
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              SMART TRAINER & SIMULATOR
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {!supported && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                Direct Bluetooth pairing requires Chrome, Edge, or Brave over HTTPS or localhost. You can use the built-in Virtual Trainer Simulator anytime.
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs">
              {error}
            </div>
          )}

          {/* Device cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Smart Trainer (FTMS / Power)
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    bleTrainer.connectedTrainerName
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {bleTrainer.connectedTrainerName ? 'Connected' : 'Standby'}
                </span>
              </div>
              <div className="text-sm font-medium text-white truncate">
                {bleTrainer.connectedTrainerName ?? 'No BLE Trainer Paired'}
              </div>
              <button
                onClick={handlePairTrainer}
                disabled={busy || !supported}
                className="w-full py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Bluetooth className="w-4 h-4" />
                {bleTrainer.connectedTrainerName ? 'Pair Another Trainer' : 'Connect Bluetooth Trainer'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Heart Rate Monitor (HRS)
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    bleTrainer.connectedHrName
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {bleTrainer.connectedHrName ? `${bleTrainer.hrBpm || '--'} bpm` : 'Optional'}
                </span>
              </div>
              <div className="text-sm font-medium text-white truncate">
                {bleTrainer.connectedHrName ?? 'No HR Strap Paired'}
              </div>
              <button
                onClick={handlePairHr}
                disabled={busy || !supported}
                className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 border border-slate-700 transition-colors"
              >
                <Heart className="w-4 h-4 text-rose-400" />
                Connect HR Monitor
              </button>
            </div>
          </div>

          {/* Input Source & Trainer Difficulty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" /> Active Input Mode
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => onToggleVirtual(true)}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    useVirtualTrainer
                      ? 'bg-yellow-400 text-slate-950 border-yellow-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  Virtual Simulator
                </button>
                <button
                  onClick={() => onToggleVirtual(false)}
                  disabled={!bleTrainer.connectedTrainerName}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 ${
                    !useVirtualTrainer && bleTrainer.connectedTrainerName
                      ? 'bg-sky-500 text-slate-950 border-sky-500'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  Live BLE Trainer
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Simulator keys: <kbd className="px-1 bg-slate-800 rounded">W/S</kbd> Watts,{' '}
                <kbd className="px-1 bg-slate-800 rounded">Space</kbd> 6s Sprint,{' '}
                <kbd className="px-1 bg-slate-800 rounded">A/D</kbd> Steer draft.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Trainer Difficulty (Slope Feel)
                </span>
                <span className="font-mono text-sm font-bold text-yellow-400">{trainerDifficulty}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={trainerDifficulty}
                onChange={(e) => onChangeDifficulty(Number(e.target.value))}
                className="w-full accent-yellow-400"
              />
              <p className="text-[11px] text-slate-400">
                Scales resistance sent to FTMS trainers on gradients. Does not alter race physics or watts.
              </p>
            </div>
          </div>

          {/* Live BLE Diagnostics Ring Buffer */}
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/80">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-400" /> BLE Diagnostics Log
              </span>
              {bleTrainer.connectedTrainerName && (
                <button
                  onClick={() => bleTrainer.disconnectAll()}
                  className="text-[11px] text-rose-400 hover:underline"
                >
                  Disconnect All
                </button>
              )}
            </div>
            <div className="p-3 h-36 overflow-y-auto font-mono text-[11px] space-y-1">
              {bleTrainer.logs.length === 0 ? (
                <div className="text-slate-500">No Bluetooth frames yet. Pair a trainer to inspect live RX/TX packets.</div>
              ) : (
                bleTrainer.logs.map((l, idx) => (
                  <div key={idx} className="flex gap-2 text-slate-300">
                    <span className="text-slate-500 shrink-0">{l.timestamp}</span>
                    <span
                      className={`shrink-0 font-bold ${
                        l.dir === 'RX' ? 'text-emerald-400' : l.dir === 'TX' ? 'text-sky-400' : 'text-amber-400'
                      }`}
                    >
                      {l.dir}
                    </span>
                    <span className="text-slate-400 shrink-0">{l.service}</span>
                    <span className="text-white truncate">{l.summary}</span>
                    <span className="text-slate-600 ml-auto hidden sm:inline truncate">{l.hex}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
