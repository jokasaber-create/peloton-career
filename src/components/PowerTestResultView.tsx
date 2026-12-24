import React from 'react';
import { CareerState, RiderCalibration } from '../types/game';
import { PowerTestResult } from '../engine/powerTest';
import { RideTelemetryPanel } from './RideTelemetryPanel';
import { ActivitySyncBar } from './ActivitySyncBar';
import { Page, Panel } from './ui';

export interface PowerTestSummary {
  before: RiderCalibration;
  after: RiderCalibration;
  testRes: PowerTestResult;
  activityId: string | null;
}

interface PowerTestResultViewProps {
  result: PowerTestSummary;
  career: CareerState;
  onContinue: () => void;
  onOpenStrava: () => void;
}

const BADGE_META: Record<'measured' | 'estimated' | 'kept', { label: string; cls: string }> = {
  measured: { label: 'Measured', cls: 'bg-good/20 text-good border-good/50' },
  estimated: { label: 'Estimated', cls: 'bg-warn/20 text-warn border-warn/50' },
  kept: { label: 'Kept', cls: 'bg-raised text-mid border-rule' },
};

export const PowerTestResultView: React.FC<PowerTestResultViewProps> = ({
  result,
  career,
  onContinue,
  onOpenStrava,
}) => {
  const { before, after, testRes, activityId } = result;
  const wkgBefore = before.ftp / Math.max(1, before.weightKg);
  const wkgAfter = after.ftp / Math.max(1, after.weightKg);
  const changed = testRes.calibration !== null;
  const twentyBadge = BADGE_META[testRes.twentyMin];
  const sprintBadge = BADGE_META[testRes.sprint];
  const continueLabel = career.contract ? 'Back to season' : 'Continue to contracts';

  const rows: Array<{
    label: string;
    from: string;
    to: string;
    badge?: { label: string; cls: string };
  }> = [
    {
      label: 'FTP',
      from: `${before.ftp} W`,
      to: `${after.ftp} W`,
      badge: twentyBadge,
    },
    {
      label: 'FTP per kilo',
      from: `${wkgBefore.toFixed(2)} W/kg`,
      to: `${wkgAfter.toFixed(2)} W/kg`,
    },
    {
      label: '20-min power',
      from: `${before.power20m} W`,
      to: `${after.power20m} W`,
      badge: twentyBadge,
    },
    {
      label: '6-sec sprint',
      from: `${before.power6s} W`,
      to: `${after.power6s} W`,
      badge: sprintBadge,
    },
    {
      label: "W' capacity",
      from: `${(before.wPrimeMax / 1000).toFixed(1)} kJ`,
      to: `${(after.wPrimeMax / 1000).toFixed(1)} kJ`,
    },
  ];

  return (
    <Page narrow>
      <section className="paper on-paper px-6 sm:px-9 py-7 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-x-10 gap-y-6 items-end">
        <div>
          <p className="font-semibold text-print-mid">Guided power test</p>
          <h1 className="font-display text-hero font-extrabold mt-1">
            {changed ? `FTP ${after.ftp} W` : 'Test saved'}
          </h1>
          <p className="text-lead mt-3 max-w-[60ch]">
            {changed
              ? 'Your rider profile has been updated from this test. Future race pacing and workout targets now use these numbers.'
              : 'Stopped before a new sprint or 20-minute mark was recorded, so your previous profile stays unchanged. Your ride file is still saved below.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="btn btn-primary w-full !min-h-18 border-2 border-print"
        >
          {continueLabel}
        </button>
      </section>

      <Panel title="Profile comparison" aside={`${after.weightKg} kg`}>
        <dl className="divide-y divide-raised -mt-2 tabular-nums">
          {rows.map((row) => (
            <div key={row.label} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <dt className="font-semibold">{row.label}</dt>
                {row.badge && (
                  <span className={`text-[11px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${row.badge.cls}`}>
                    {row.badge.label}
                  </span>
                )}
              </div>
              <dd className="flex items-baseline gap-2.5 font-mono">
                <span className="text-mid">{row.from}</span>
                <span className="text-mid">→</span>
                <span className="font-display text-title font-bold">{row.to}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      {activityId && (
        <Panel title="Ride telemetry and Strava">
          <div className="-mt-4">
            <RideTelemetryPanel activityId={activityId} ftp={after.ftp} />
            <div className="mt-4 pt-4 border-t-2 border-raised">
              <ActivitySyncBar activityId={activityId} onOpenStrava={onOpenStrava} embedded />
            </div>
          </div>
        </Panel>
      )}
    </Page>
  );
};
