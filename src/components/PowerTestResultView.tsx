import React from 'react';
import { CareerState, RiderCalibration } from '../types/game';
import { PowerTestResult } from '../engine/powerTest';
import { RideTelemetryPanel } from './RideTelemetryPanel';
import { ActivitySyncBar } from './ActivitySyncBar';
import { cx, Page, Panel, useEnterKey } from './ui';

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
  /** Goes back to the FTP from before the test. */
  onKeepOld: () => void;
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
  onKeepOld,
  onOpenStrava,
}) => {
  useEnterKey(onContinue);
  const { before, after, testRes, activityId } = result;
  const wkgBefore = before.ftp / Math.max(1, before.weightKg);
  const wkgAfter = after.ftp / Math.max(1, after.weightKg);
  const changed = testRes.calibration !== null;
  const ftpDelta = after.ftp - before.ftp;
  const testBadge = BADGE_META[testRes.twentyMin];
  const continueLabel = career.contract ? 'Back to season' : career.calibrated ? 'Choose a team' : 'Back to your power';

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
      badge: testBadge,
    },
    {
      label: 'FTP per kilo',
      from: `${wkgBefore.toFixed(2)} W/kg`,
      to: `${wkgAfter.toFixed(2)} W/kg`,
    },
  ];

  return (
    <Page narrow>
      <section className="paper on-paper px-6 sm:px-9 py-7 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-x-10 gap-y-6 items-end">
        <div>
          <p className="font-semibold text-print-mid">11-min calibration ride</p>
          <div className="flex flex-wrap items-baseline gap-3 mt-1">
            <h1 className="font-display text-hero font-extrabold">
              {changed ? `FTP ${after.ftp} W` : 'Ride saved'}
            </h1>
            {changed && ftpDelta !== 0 && (
              <span className={cx('px-2.5 py-0.5 rounded-md border-2 border-print font-mono text-[15px] font-bold tabular-nums', ftpDelta > 0 ? 'bg-good text-print' : 'bg-warn text-print')}>
                {ftpDelta > 0 ? '+' : ''}{ftpDelta} W
              </span>
            )}
          </div>
          <p className="text-lead mt-3 max-w-[60ch]">
            {changed
              ? 'Worked out from your steady effort, a little on the careful side. Every race field is now set to this number, so races ask the same share of your legs as before.'
              : 'You stopped before 5 minutes of the steady effort, so your FTP stays as it was. The ride itself is saved below.'}
          </p>
        </div>
        <div className="space-y-2">
          <button
            type="button"
            onClick={onContinue}
            className="btn btn-primary btn-hero w-full border-2 border-print"
          >
            {continueLabel}
          </button>
          {/* The test is careful by design, so it must not take away a number the rider knows to be right */}
          {changed && ftpDelta < 0 && career.contract && (
            <button type="button" onClick={onKeepOld} className="btn btn-on-paper w-full">
              Keep {before.ftp} W instead
            </button>
          )}
        </div>
      </section>

      {changed && (
        <Panel title="Before and after" aside={`${after.weightKg} kg`}>
          <dl className="divide-y divide-raised -mt-2 tabular-nums">
            {rows.map((row) => (
              <div key={row.label} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <dt className="font-semibold">{row.label}</dt>
                  {row.badge && (
                    <span className={`text-[13px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${row.badge.cls}`}>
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
      )}

      {activityId && (
        <Panel title="Your ride">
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
