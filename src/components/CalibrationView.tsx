import React, { useMemo, useState } from 'react';
import { CareerState, RiderCalibration } from '../types/game';
import { referenceTimes } from '../engine/courseInsight';
import { buildCalibration, classifyRiderArchetype } from '../engine/physiology';
import { SetupSteps } from './SetupSteps';
import { Page, Panel, useEnterKey } from './ui';

interface CalibrationViewProps {
  career: CareerState;
  onSaveCalibration: (cal: RiderCalibration, riderName: string, nationality: string) => void;
  onStartGuidedTest: () => void;
  onOpenLook?: () => void;
}

/** Rough starting points per kilo for riders who have never measured their power. */
const ESTIMATES = [
  { label: 'I ride now and then', perKg20: 2.3, perKg6: 9 },
  { label: 'I train every week', perKg20: 3.1, perKg6: 11.5 },
  { label: 'I race or train hard', perKg20: 4, perKg6: 14 },
];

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
  const [power20m, setPower20m] = useState(career.calibration.power20m);
  const [ftp, setFtp] = useState(career.calibration.ftp);
  const [power6s, setPower6s] = useState(career.calibration.power6s);
  const [weightKg, setWeightKg] = useState(career.calibration.weightKg);

  const preview = useMemo(() => buildCalibration(power20m, power6s, weightKg), [power20m, power6s, weightKg]);
  const archetype = classifyRiderArchetype(preview);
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
          The whole field is set to your level, so these numbers decide how hard the racing is. {isNew ? 'You can change them at any time.' : 'Update them when you get stronger.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-5 items-start">
        <Panel className="space-y-4">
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

          <div className="pt-3 border-t-2 border-raised">
            <h2 className="font-semibold text-meta text-mid">Not sure about your power? Start from an estimate</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2">
              {ESTIMATES.map((e) => (
                <button
                  key={e.label}
                  type="button"
                  className="btn btn-secondary !min-h-11 !px-3 text-meta"
                  onClick={() => {
                    const p20 = Math.round((e.perKg20 * weightKg) / 5) * 5;
                    setPower20m(p20);
                    setFtp(Math.round(p20 * 0.95));
                    setPower6s(Math.round((e.perKg6 * weightKg) / 10) * 10);
                  }}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <PowerInput id="ftp" label="FTP" help="1-hour sustainable." unit="W" value={ftp} min={76} max={522} onChange={(v) => { setFtp(v); setPower20m(Math.round(v / 0.95)); }} />
            <PowerInput id="p20" label="Best 20 minutes" help="All-out 20m avg." unit="W" value={power20m} min={80} max={550} onChange={(v) => { setPower20m(v); setFtp(Math.round(v * 0.95)); }} />
          </div>
          <PowerInput id="p6" label="Best 6 seconds" help="Your all-out sprint." unit="W" value={power6s} min={200} max={2000} step={10} onChange={setPower6s} />

          <button type="button" className="btn btn-primary w-full" onClick={save}>
            {isNew ? 'Save and choose a team' : 'Save power profile'}
          </button>
        </Panel>

        <div className="space-y-4">
          <Panel title={archetype.label}>
            <p className="text-mid">{archetype.description}</p>
            <dl className="mt-3 space-y-2.5">
              {[
                ['FTP, the power you could hold for an hour', `${preview.ftp} W`],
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
          <Panel title="Measure it on the trainer">
            <p className="text-mid">A guided ride of 26 minutes: warm up, two sprints, then 20 minutes as hard as you can keep even.</p>
            <button type="button" className="btn btn-secondary w-full mt-3" onClick={onStartGuidedTest}>
              Ride the power test
            </button>
          </Panel>
        </div>
      </div>
    </Page>
  );
};
