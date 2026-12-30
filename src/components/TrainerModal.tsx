import React, { useEffect, useState } from 'react';
import { bleTrainer } from '../hardware/bleTrainer';
import { cx, Modal, Panel } from './ui';

interface TrainerModalProps {
  open: boolean;
  onClose: () => void;
  trainerDifficulty: number;
  onChangeDifficulty: (val: number) => void;
  useVirtualTrainer: boolean;
  onToggleVirtual: (useVirtual: boolean) => void;
}

const WAKE_IT = 'Wake the device first: pedal, or put the strap on. Then try again.';

/** Closing the browser's list of devices is not a fault, and a browser's own words help nobody. */
export const errorText = (e: unknown): string => {
  const text = e instanceof Error ? e.message : String(e);
  if (/cancel/i.test(text)) return `Nothing was picked. Not in the list? ${WAKE_IT}`;
  if (/adapter|not available|turned off|powered/i.test(text)) return 'Bluetooth is off on this device. Turn it on and try again.';
  if (/permission|denied|blocked|not allowed|globally disabled/i.test(text)) return 'The browser may not use Bluetooth. Allow it in the browser settings for this page and try again.';
  return `It did not connect. Close other apps that use the trainer. ${WAKE_IT}`;
};

/** Every browser on an iPhone or iPad is Safari inside, so another browser is no way out there. */
export const noBluetoothText = (userAgent: string): string =>
  /iPhone|iPad|iPod/.test(userAgent)
    ? 'An iPhone or iPad cannot reach a trainer from the browser. Use a computer or an Android phone with Chrome.'
    : 'This browser cannot reach a trainer. Open this page in Chrome or Edge.';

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
  // A phone has no keyboard, only the slider on the race screen
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const byHand = isTouch ? 'the slider on the screen' : 'the keyboard';
  const choice = (active: boolean) =>
    cx('rounded-lg border-2 px-4 py-3 text-left transition-colors', active ? 'border-maillot bg-raised' : 'border-rule bg-card hover:border-mid');

  return (
    <Modal onClose={onClose} title="Trainer" ariaLabel="Trainer" maxWidth="md">
      {!supported && (
        <p className="border-l-4 border-warn pl-4">
          {noBluetoothText(navigator.userAgent)} You can still ride here with {byHand}.
        </p>
      )}
      {error && <p role="alert" className="border-l-4 border-bad pl-4">{error}</p>}

      {supported && <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Panel title="Smart trainer" aside={bleTrainer.link === 'reconnecting' ? 'Reconnecting' : connected ? 'Connected' : 'Not connected'}>
          <p className={cx('text-mid mb-3', connected && 'truncate')}>{connected ?? 'Pedal for a moment so it wakes up. Without one you ride with ' + byHand + '.'}</p>
          {connected && (
            <p className="mb-3">
              <span className="font-display text-head font-extrabold tabular-nums">{bleTrainer.powerW} W</span>
              <span className="text-mid"> {bleTrainer.cadenceRpm > 0 && `at ${bleTrainer.cadenceRpm} rpm. `}{bleTrainer.hasControlPoint ? 'It follows the hills.' : 'It only sends power, so set the resistance yourself.'}</span>
            </p>
          )}
          {connected && bleTrainer.hasSteering && (
            <div className="mb-3 space-y-2 rounded-lg border border-rule bg-well px-3 py-2.5 text-meta">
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
                      'rounded px-2 py-0.5 border text-[14px] cursor-pointer',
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
              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-mid">
                <span className="truncate font-mono" aria-live="polite">
                  {bleTrainer.lastButtonLabel
                    ? `Last: ${bleTrainer.lastButtonLabel}${bleTrainer.lastButtonHex ? ` (${bleTrainer.lastButtonHex})` : ''}`
                    : 'Right top buttons: Team radio & camera.'}
                </span>
                {bleTrainer.gear && (
                  <span className="shrink-0 rounded border border-rule px-1.5 py-0.5 font-mono font-semibold text-maillot tabular-nums">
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
      </div>}

      {connected && <Panel title="Ride with">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button type="button" aria-pressed={!useVirtualTrainer} onClick={() => onToggleVirtual(false)} className={choice(!useVirtualTrainer)}>
            <span className="font-semibold block">Your trainer</span>
            <span className="text-meta text-mid">Your own watts move the rider.</span>
          </button>
          <button type="button" aria-pressed={useVirtualTrainer} onClick={() => onToggleVirtual(true)} className={choice(useVirtualTrainer)}>
            <span className="font-semibold block">{isTouch ? 'The screen' : 'The keyboard'}</span>
            <span className="text-meta text-mid">{isTouch ? 'The slider sets your watts.' : 'The up and down arrows change watts, Space sprints, A and D steer.'}</span>
          </button>
        </div>
      </Panel>}

      {connected && <Panel title="How much of the hills you feel" aside={`${trainerDifficulty}%`}>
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
      </Panel>}

      {supported && <details
        className="panel"
        open={logOpen}
        onToggle={(e) => setLogOpen(e.currentTarget.open)}
      >
        <summary className="font-semibold cursor-pointer py-1">Connection log</summary>
        {connected && (
          <button type="button" onClick={() => bleTrainer.disconnectAll()} className="btn btn-secondary btn-sm mt-3">Disconnect everything</button>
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
      </details>}
    </Modal>
  );
};
