import React, { useEffect, useRef, useState } from 'react';
import { bleTrainer } from '../hardware/bleTrainer';
import { cx, Panel } from './ui';

interface TrainerModalProps {
  open: boolean;
  onClose: () => void;
  trainerDifficulty: number;
  onChangeDifficulty: (val: number) => void;
  useVirtualTrainer: boolean;
  onToggleVirtual: (useVirtual: boolean) => void;
}

/** Closing the browser's list of devices is not a fault. */
const errorText = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  return /cancel/i.test(text) ? 'Nothing was picked.' : `The connection did not work: ${text.replace(/\.?$/, '.')}`;
};

export const TrainerModal: React.FC<TrainerModalProps> = ({
  open,
  onClose,
  trainerDifficulty,
  onChangeDifficulty,
  useVirtualTrainer,
  onToggleVirtual,
}) => {
  const [, setTick] = useState(0);
  const [logOpen, setLogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const stopLink = bleTrainer.subscribeLink(() => setTick((t) => t + 1));
    const stopSteer = bleTrainer.subscribeSteering(() => setTick((t) => t + 1));
    const timer = window.setInterval(() => setTick((t) => t + 1), 350);
    return () => {
      stopLink();
      stopSteer();
      window.clearInterval(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !logOpen) {
      bleTrainer.setLoggingEnabled(false);
      return;
    }
    bleTrainer.setLoggingEnabled(true);
    const stop = bleTrainer.subscribe(() => setTick((t) => t + 1));
    return () => {
      bleTrainer.setLoggingEnabled(false);
      stop();
    };
  }, [open, logOpen]);

  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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
      setError(errorText(e));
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
      setError(errorText(e));
    } finally {
      setBusy(false);
      setTick((t) => t + 1);
    }
  };

  const connected = bleTrainer.connectedTrainerName;
  const choice = (active: boolean) =>
    cx('rounded border-2 px-4 py-3 text-left disabled:cursor-not-allowed', active ? 'border-hi bg-raised' : 'border-rule enabled:hover:border-mid');

  return (
    <div
      className="menus fixed inset-0 z-50 flex items-center justify-center !bg-black/75 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="trainer-title" className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-md bg-road border-2 border-rule">
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-raised">
          <h2 id="trainer-title" className="font-display text-head font-extrabold">Trainer</h2>
          <button ref={closeRef} type="button" onClick={onClose} className="btn btn-secondary">
            Close
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!supported && (
            <p className="border-l-4 border-warn pl-4">
              This browser cannot reach a trainer over Bluetooth. Open the game in Chrome or Edge, or ride with the keyboard.
            </p>
          )}
          {error && <p role="alert" className="border-l-4 border-bad pl-4">{error} Wake the device first: pedal, or put the strap on. Then try again.</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Panel title="Smart trainer" aside={bleTrainer.link === 'reconnecting' ? 'Reconnecting' : connected ? 'Connected' : 'Not connected'}>
              <p className="text-mid mb-3 truncate">{connected ?? 'Pedal for a moment so it wakes up.'}</p>
              {connected && (
                <p className="mb-3">
                  <span className="font-display text-head font-extrabold tabular-nums">{bleTrainer.powerW} W</span>
                  <span className="text-mid"> {bleTrainer.cadenceRpm > 0 && `at ${bleTrainer.cadenceRpm} rpm. `}{bleTrainer.hasControlPoint ? 'It follows the hills.' : 'It only sends power, so set the resistance yourself.'}</span>
                </p>
              )}
              {connected && bleTrainer.hasSteering && (
                <div className="mb-3 space-y-2 rounded border border-rule bg-road/60 px-3 py-2 text-meta">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-mid">Steering buttons ready</span>
                    <div className="flex items-center gap-1.5 font-semibold" aria-live="polite">
                      <span
                        className={cx(
                          'rounded px-2 py-0.5 border',
                          bleTrainer.steerInput < 0 ? 'bg-maillot text-print border-maillot' : 'border-rule text-mid'
                        )}
                      >
                        ◀ Left
                      </span>
                      <span
                        className={cx(
                          'rounded px-2 py-0.5 border',
                          bleTrainer.steerInput > 0 ? 'bg-maillot text-print border-maillot' : 'border-rule text-mid'
                        )}
                      >
                        Right ▶
                      </span>
                      <button
                        type="button"
                        aria-pressed={bleTrainer.invertSteering}
                        onClick={() => bleTrainer.setInvertSteering(!bleTrainer.invertSteering)}
                        className={cx(
                          'rounded px-2 py-0.5 border text-[12px] cursor-pointer',
                          bleTrainer.invertSteering
                            ? 'border-hi bg-raised text-hi'
                            : 'border-rule text-mid hover:border-mid hover:text-hi'
                        )}
                        title="Swap left and right steering buttons"
                      >
                        Swap L/R
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-mid">
                    <span className="truncate font-mono" aria-live="polite">
                      {bleTrainer.lastButtonLabel
                        ? `Last: ${bleTrainer.lastButtonLabel}${bleTrainer.lastButtonHex ? ` (${bleTrainer.lastButtonHex})` : ''}`
                        : 'Right top buttons: Team radio & camera.'}
                    </span>
                    {bleTrainer.gear && (
                      <span className="shrink-0 rounded border border-rule px-1.5 py-0.5 font-mono font-semibold text-yellow-300 tabular-nums">
                        Gear {bleTrainer.gear.frontCount > 1 ? `${bleTrainer.gear.front}–${bleTrainer.gear.rear}` : `${bleTrainer.gear.rear}`}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <button type="button" onClick={handlePairTrainer} disabled={busy || !supported} className={cx('btn w-full', connected ? 'btn-secondary' : 'btn-primary')}>
                {busy ? 'Connecting' : connected ? 'Connect another' : 'Connect trainer'}
              </button>
            </Panel>
            <Panel title="Heart rate" aside={bleTrainer.connectedHrName ? `${bleTrainer.hrBpm || 'No'} bpm` : 'Optional'}>
              <p className="text-mid mb-3 truncate">{bleTrainer.connectedHrName ?? 'A chest strap or armband.'}</p>
              <button type="button" onClick={handlePairHr} disabled={busy || !supported} className="btn btn-secondary w-full">
                Connect heart rate
              </button>
            </Panel>
          </div>

          <Panel title="Ride with">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button" aria-pressed={!useVirtualTrainer && Boolean(connected)} disabled={!connected} onClick={() => onToggleVirtual(false)} className={choice(!useVirtualTrainer && Boolean(connected))}>
                <span className="font-semibold block">Your trainer</span>
                <span className="text-meta text-mid">{connected ? 'Your own watts move the rider.' : 'Connect one first.'}</span>
              </button>
              <button type="button" aria-pressed={useVirtualTrainer || !connected} onClick={() => onToggleVirtual(true)} className={choice(useVirtualTrainer || !connected)}>
                <span className="font-semibold block">The keyboard</span>
                <span className="text-meta text-mid">The up and down arrows change watts, Space sprints, A and D steer.</span>
              </button>
            </div>
          </Panel>

          <Panel title="How much of the hills you feel" aside={`${trainerDifficulty}%`}>
            <input
              type="range"
              aria-label="How much of the hills you feel"
              min={0}
              max={100}
              value={trainerDifficulty}
              onChange={(e) => onChangeDifficulty(Number(e.target.value))}
              className="w-full h-8 accent-hi"
            />
            <p className="text-mid">Changes the resistance on climbs. Your speed for the same watts stays the same.</p>
          </Panel>

          <details
            className="panel"
            open={logOpen}
            onToggle={(e) => setLogOpen(e.currentTarget.open)}
          >
            <summary className="font-semibold cursor-pointer py-1">Connection log</summary>
            {connected && (
              <button type="button" onClick={() => bleTrainer.disconnectAll()} className="btn btn-secondary mt-3">Disconnect everything</button>
            )}
            <div className="mt-3 h-44 overflow-y-auto text-meta space-y-1" tabIndex={0} role="region" aria-label="Connection log">
              {bleTrainer.logs.length === 0 ? (
                <p className="text-mid">Nothing yet. Messages show up here once a device is connected.</p>
              ) : (
                bleTrainer.logs.map((l, idx) => (
                  <div key={idx} className="flex gap-3">
                    <span className="text-mid shrink-0">{l.timestamp}</span>
                    <span className="shrink-0 w-8">{l.dir}</span>
                    <span className="text-mid shrink-0">{l.service}</span>
                    <span className="truncate" title={l.hex}>{l.summary}</span>
                  </div>
                ))
              )}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};
