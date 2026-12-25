import React, { useMemo, useState } from 'react';
import { CareerState, RiderCalibration } from '../types/game';
import { referenceTimes } from '../engine/courseInsight';
import { buildCalibrationFromFtp } from '../engine/physiology';
import { SetupSteps } from './SetupSteps';
import { Page, Panel, useEnterKey } from './ui';

interface CalibrationViewProps {
  career: CareerState;
  onSaveCalibration: (cal: RiderCalibration, riderName: string, nationality: string) => void;
  onStartGuidedTest: () => void;
  onOpenLook?: () => void;
}

const NATIONS = ['DEN', 'NOR', 'SWE', 'BEL', 'NED', 'FRA', 'GBR', 'GER', 'ESP', 'ITA', 'SLO', 'USA'];

const PowerInput: React.FC<{
  id: string;
  label: string;
  help: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}> = ({ id, label, help, unit, value, min, max, step = 1, onChange }) => {
  // What is being typed, so the field can be empty for a moment
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== '') onChange(Math.min(max, Math.max(min, Number(draft))));
    setDraft(null);
  };
  return (
  <div>
    <div className="flex items-end justify-between gap-4">
      <label htmlFor={id}>
        <span className="font-display text-lead font-bold block">{label}</span>
        <span className="text-meta text-mid">{help}</span>
      </label>
      <span className="flex items-center gap-2 shrink-0">
        <input id={id} type="number" min={min} max={max} step={step} value={draft ?? value}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value);
            if (n >= min && n <= max) onChange(n);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="field !w-28 text-right font-bold" />
        <span className="w-6 text-mid">{unit}</span>
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-8 accent-hi mt-1"
    />
  </div>
  );
};

export const CalibrationView: React.FC<CalibrationViewProps> = ({ career, onSaveCalibration, onStartGuidedTest, onOpenLook }) => {
  const isNew = !career.calibrated;
  const [riderName, setRiderName] = useState(career.riderName);
  const [nationality, setNationality] = useState(career.nationality);
  const [ftp, setFtp] = useState(career.calibration.ftp);
  const [weightKg, setWeightKg] = useState(career.calibration.weightKg);

  const preview = useMemo(() => buildCalibrationFromFtp(ftp, weightKg, career.calibration), [ftp, weightKg, career.calibration]);
  const ref = useMemo(() => referenceTimes(preview, career.equipped, career.abilities), [preview, career.equipped, career.abilities]);

  const save = () => onSaveCalibration(preview, riderName.trim() || 'Alex Mercer', nationality);
  useEnterKey(save);

  return (
    <Page narrow>
      {isNew && <SetupSteps current={0} />}
      {!isNew && onOpenLook && (
        <div className="inline-flex rounded-lg border-2 border-rule bg-road/80 p-0.5 self-start" role="tablist" aria-label="Rider sections">
          <button type="button" role="tab" aria-selected={false} onClick={onOpenLook} className="min-h-10 px-4 rounded-md text-mid hover:text-hi font-semibold cursor-pointer">
            Appearance &amp; Style
          </button>
          <button type="button" role="tab" aria-selected className="min-h-10 px-4 rounded-md bg-hi text-print font-semibold cursor-default">
            Power &amp; FTP ({career.calibration.ftp} W)
          </button>
        </div>
      )}
      <div>
        <h1 className="font-display text-hero font-extrabold">{isNew ? 'How strong are you on the bike?' : 'Your power profile'}</h1>
        <p className="text-lead text-mid mt-1.5 max-w-[70ch]">
          The race field scales to your FTP so every climb and finish stays competitive. {isNew ? 'You can adjust it anytime — and the game will suggest tweaks after races.' : 'Update it whenever your fitness changes.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <Panel className="space-y-5">
          <div className="grid grid-cols-[1fr_7.5rem] gap-3">
            <div>
              <label htmlFor="rider-name" className="font-display text-lead font-bold block mb-1">Rider name</label>
              <input id="rider-name" value={riderName} onChange={(e) => setRiderName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} maxLength={28} className="field" />
            </div>
            <div>
              <label htmlFor="nation" className="font-display text-lead font-bold block mb-1">Nation</label>
              <select id="nation" value={nationality} onChange={(e) => setNationality(e.target.value)} className="field">
                {(NATIONS.includes(nationality) ? NATIONS : [nationality, ...NATIONS]).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <PowerInput id="weight" label="Weight" help="Decides how fast you climb." unit="kg" value={weightKg} min={42} max={130} step={0.5} onChange={setWeightKg} />

          <PowerInput id="ftp" label="FTP" help="Your sustainable 1-hour power. Sets the race field to your level." unit="W" value={ftp} min={75} max={550} onChange={setFtp} />

          <p className="text-meta text-mid">
            Not sure what your FTP is?{' '}
            <button type="button" onClick={onStartGuidedTest} className="text-maillot font-semibold underline underline-offset-4 cursor-pointer">
              Take the 11-min calibration ride
            </button>{' '}
            instead — it stays comfortably hard so your legs are still fresh to race.
          </p>

          <button type="button" className="btn btn-primary w-full" onClick={save}>
            {isNew ? 'Save and choose a team' : 'Save FTP'}
          </button>
        </Panel>

        <div className="space-y-4">
          <Panel title="Your riding profile">
            <dl className="space-y-2.5">
              {[
                ['FTP', `${preview.ftp} W`],
                ['FTP per kilo', `${(preview.ftp / preview.weightKg).toFixed(2)} W/kg`],
                ['Alone on a flat road at FTP', `${(36000 / ref.flatSec).toFixed(1)} km/h`],
                ['On an 8% climb at FTP', `${(18000 / ref.climbSec).toFixed(1)} km/h`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-4">
                  <dt className="text-mid">{k}</dt>
                  <dd className="font-display text-title font-bold whitespace-nowrap">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Don't know your FTP?">
            <p className="text-mid">
              Ride a gentle 11-minute calibration: 3 minutes easy warm-up, then 8 minutes comfortably hard (7/10 RPE — not all-out). We estimate your FTP conservatively so your first race feels great.
            </p>
            <button type="button" className="btn btn-secondary w-full mt-3" onClick={onStartGuidedTest}>
              Take 11-min calibration ride
            </button>
          </Panel>
        </div>
      </div>
    </Page>
  );
};
