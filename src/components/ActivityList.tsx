import React, { useEffect, useState } from 'react';
import { Activity, ChevronUp, Download, ExternalLink, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import {
  deleteActivity,
  downloadActivityFit,
  RecordedActivity,
} from '../storage/activityStorage';
import { formatTime } from '../utils/format';
import { RideTelemetryPanel } from './RideTelemetryPanel';
import { Empty } from './ui';

interface ActivityListProps {
  activities: RecordedActivity[];
  connected: boolean;
  uploadingId: string | null;
  maxHeightClass?: string;
  ftp?: number;
  onUpload: (activity: RecordedActivity) => void;
  onOpenStrava?: () => void;
}

export const ActivityList: React.FC<ActivityListProps> = ({
  activities,
  connected,
  uploadingId,
  maxHeightClass = 'max-h-72',
  ftp = 250,
  onUpload,
  onOpenStrava,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  if (activities.length === 0) {
    return <Empty>Finish a race, Free Ride, or power test to save a .FIT ride file here.</Empty>;
  }

  return (
    <ul className={`divide-y divide-raised -mt-2 overflow-y-auto ${maxHeightClass}`}>
      {activities.map((a) => {
        const isUp = uploadingId === a.id || a.stravaStatus === 'uploading';
        const isConfirming = confirmDeleteId === a.id;
        const canInspect = (a.chartSeries?.length ?? 0) >= 2 || Boolean(a.zoneSeconds);
        const isExpanded = expandedId === a.id;
        const stravaUrl = a.stravaActivityId
          ? `https://www.strava.com/activities/${a.stravaActivityId}`
          : null;
        return (
          <li key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-semibold truncate">{a.title}</div>
              <div className="text-meta text-mid flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                <span>
                  {new Date(a.startedAtMs).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <span>· {(a.distanceM / 1000).toFixed(1)} km</span>
                <span>· {formatTime(a.movingSec)}</span>
                <span>· {a.avgWatts} W raw</span>
                {a.normalizedPowerW ? <span>· NP {a.normalizedPowerW} W</span> : null}
                {a.intensityFactor !== undefined ? <span>· IF {a.intensityFactor.toFixed(2)}</span> : null}
                {a.trainingStressScore !== undefined ? <span>· TSS {Math.round(a.trainingStressScore)}</span> : null}
                {a.source === 'virtual' ? <span className="text-mid">· Simulator</span> : null}
              </div>
              {a.stravaStatus === 'failed' && a.stravaError && (
                <div className="text-meta text-bad">{a.stravaError}</div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canInspect && (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedId(isExpanded ? null : a.id)}
                  className="btn btn-secondary !px-3"
                  title={isExpanded ? 'Hide ride telemetry' : 'Inspect ride power & zones'}
                >
                  {isExpanded ? <ChevronUp className="w-4 h-4" aria-hidden /> : <Activity className="w-4 h-4" aria-hidden />}
                  {isExpanded ? 'Close' : 'Inspect'}
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadActivityFit(a)}
                className="btn btn-secondary !px-3"
                title="Download Garmin .FIT 2.0 file"
              >
                <Download className="w-4 h-4" aria-hidden /> .FIT
              </button>
              {a.stravaStatus === 'synced' && stravaUrl ? (
                <a
                  href={stravaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary !px-3 text-good"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden /> Strava
                </a>
              ) : connected ? (
                <button
                  type="button"
                  onClick={() => onUpload(a)}
                  disabled={isUp}
                  className="btn btn-primary !px-3"
                >
                  {a.stravaStatus === 'failed' ? (
                    <RefreshCw className="w-4 h-4" aria-hidden />
                  ) : (
                    <UploadCloud className="w-4 h-4" aria-hidden />
                  )}
                  {isUp ? 'Sending...' : a.stravaStatus === 'failed' ? 'Retry' : 'Upload'}
                </button>
              ) : onOpenStrava ? (
                <button type="button" onClick={onOpenStrava} className="btn btn-secondary !px-3">
                  Strava
                </button>
              ) : null}
              {isConfirming ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    if (expandedId === a.id) setExpandedId(null);
                    void deleteActivity(a.id);
                  }}
                  className="btn btn-secondary !px-2.5 text-bad border-bad"
                >
                  Confirm
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(a.id)}
                  className="btn btn-secondary !px-2.5 text-mid hover:text-bad"
                  aria-label={`Delete ${a.title}`}
                  title="Delete recorded ride"
                >
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              )}
            </div>
            {isExpanded && (
              <div className="w-full pt-2">
                <RideTelemetryPanel activityId={a.id} ftp={a.ftpW ?? ftp} isWorkout={a.kind === 'workout'} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
