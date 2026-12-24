import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, UploadCloud } from 'lucide-react';
import {
  downloadActivityFit,
  getActivity,
  RecordedActivity,
  subscribeActivities,
} from '../storage/activityStorage';
import { stravaClient } from '../integrations/strava';

interface ActivitySyncBarProps {
  activityId: string | null;
  onOpenStrava: () => void;
  embedded?: boolean;
}

export const ActivitySyncBar: React.FC<ActivitySyncBarProps> = ({ activityId, onOpenStrava, embedded = false }) => {
  const [activity, setActivity] = useState<RecordedActivity | null>(null);
  const [stravaConnected, setStravaConnected] = useState(() => stravaClient.isConnected());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (!activityId) {
        setActivity(null);
        return;
      }
      getActivity(activityId).then((rec) => {
        if (alive) setActivity(rec);
      });
    };
    load();
    const unsubAct = subscribeActivities(load);
    const unsubStrava = stravaClient.subscribe(() => setStravaConnected(stravaClient.isConnected()));
    return () => {
      alive = false;
      unsubAct();
      unsubStrava();
    };
  }, [activityId]);

  if (!activity) return null;

  const handleUpload = async () => {
    setBusy(true);
    try {
      await stravaClient.uploadActivity(activity);
    } finally {
      setBusy(false);
    }
  };

  const isUploading = busy || activity.stravaStatus === 'uploading';
  const stravaUrl = activity.stravaActivityId ? `https://www.strava.com/activities/${activity.stravaActivityId}` : null;

  return (
    <div
      className={
        embedded
          ? 'flex flex-wrap items-center justify-between gap-4'
          : 'mt-5 pt-4 border-t-2 border-raised flex flex-wrap items-center justify-between gap-4'
      }
    >
      <div className="space-y-0.5 min-w-0">
        {activity.stravaStatus === 'synced' && (
          <p className="font-semibold text-good">On Strava</p>
        )}
        {isUploading && (
          <p className="font-semibold text-mid">Uploading to Strava...</p>
        )}
        {activity.stravaStatus === 'failed' && !isUploading && (
          <p className="text-bad font-semibold">
            Upload failed: <span className="font-normal text-mid">{activity.stravaError || 'Try again.'}</span>
          </p>
        )}
        {activity.stravaStatus === 'unsynced' && !isUploading && (
          <p className="text-meta text-mid">
            {activity.source === 'ble'
              ? 'Saved with the watts from your trainer.'
              : 'Ridden with the keyboard. It goes to Strava only when you send it.'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => downloadActivityFit(activity)} className="btn btn-secondary">
          <Download className="w-4 h-4" aria-hidden /> Download the ride (.FIT)
        </button>

        {activity.stravaStatus === 'synced' && stravaUrl ? (
          <a href={stravaUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
            <ExternalLink className="w-4 h-4" aria-hidden /> View on Strava
          </a>
        ) : !stravaConnected ? (
          <button type="button" onClick={onOpenStrava} className="btn btn-secondary">
            <UploadCloud className="w-4 h-4" aria-hidden /> Connect Strava
          </button>
        ) : (
          <button type="button" onClick={handleUpload} disabled={isUploading} className="btn btn-secondary">
            {activity.stravaStatus === 'failed' ? (
              <RefreshCw className="w-4 h-4" aria-hidden />
            ) : (
              <UploadCloud className="w-4 h-4" aria-hidden />
            )}
            {isUploading
              ? 'Uploading...'
              : activity.stravaStatus === 'failed'
              ? 'Try Strava again'
              : 'Upload to Strava'}
          </button>
        )}
      </div>
    </div>
  );
};
