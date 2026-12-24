import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, RefreshCw, UploadCloud } from 'lucide-react';
import {
  downloadActivityFit,
  listActivities,
  RecordedActivity,
  subscribeActivities,
} from '../storage/activityStorage';
import { stravaClient, StravaProxyStatus } from '../integrations/strava';
import { formatTime } from '../utils/format';
import { Empty, Panel } from './ui';

interface StravaModalProps {
  open: boolean;
  onClose: () => void;
}

export const StravaModal: React.FC<StravaModalProps> = ({ open, onClose }) => {
  const [config, setConfig] = useState(() => stravaClient.getState());
  const [proxyInput, setProxyInput] = useState(() => stravaClient.getState().proxyUrl);
  const [proxyStatus, setProxyStatus] = useState<StravaProxyStatus | null>(null);
  const [activities, setActivities] = useState<RecordedActivity[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const syncConfig = () => setConfig(stravaClient.getState());
    const loadRides = () => {
      listActivities().then(setActivities);
    };
    syncConfig();
    setProxyInput(stravaClient.getState().proxyUrl);
    loadRides();
    const unsubStrava = stravaClient.subscribe(syncConfig);
    const unsubAct = subscribeActivities(loadRides);
    return () => {
      unsubStrava();
      unsubAct();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const connected = Boolean(config.accessToken || config.refreshToken);

  const handleTestProxy = async () => {
    setError(null);
    setBusy(true);
    try {
      stravaClient.setProxyUrl(proxyInput);
      const status = await stravaClient.probeProxy(proxyInput);
      setProxyStatus(status);
      if (!status.ok) {
        setError(status.error || 'Could not reach the sync server.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    setError(null);
    setBusy(true);
    try {
      if (proxyInput.trim() !== config.proxyUrl) {
        stravaClient.setProxyUrl(proxyInput);
      }
      await stravaClient.startAuth();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const handleUpload = async (activity: RecordedActivity) => {
    setError(null);
    setUploadingId(activity.id);
    try {
      await stravaClient.uploadActivity(activity);
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div
      className="menus fixed inset-0 z-50 flex items-center justify-center !bg-black/75 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="strava-title"
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-md bg-road border-2 border-rule"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-raised">
          <h2 id="strava-title" className="font-display text-head font-extrabold">Strava</h2>
          <button ref={closeRef} type="button" onClick={onClose} className="btn btn-secondary">
            Close
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <p role="alert" className="border-l-4 border-bad pl-4">{error}</p>
          )}

          <Panel title="Strava connection" aside={connected ? 'Connected' : 'Not connected'}>
            {connected ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold">{config.athlete?.name ?? 'Strava athlete'}</p>
                  <p className="text-meta text-mid">Rides are uploaded as Virtual Rides using raw trainer watts.</p>
                </div>
                <button type="button" onClick={() => stravaClient.disconnect()} className="btn btn-secondary">
                  Disconnect
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-mid max-w-[46ch]">
                  Link Strava to sync finished rides automatically. You can always download .FIT files below even without connecting.
                </p>
                <button type="button" onClick={handleConnect} disabled={busy} className="btn btn-primary">
                  {busy ? 'Opening Strava...' : 'Connect with Strava'}
                </button>
              </div>
            )}
          </Panel>

          <Panel title="Auto-sync preferences">
            <div className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoSyncBle}
                  onChange={(e) => stravaClient.setPreferences({ autoSyncBle: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-hi"
                />
                <span>
                  <span className="font-semibold block">Auto-upload smart trainer rides</span>
                  <span className="text-meta text-mid">Uploads rides over 1 minute recorded over Bluetooth automatically.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoSyncVirtual}
                  onChange={(e) => stravaClient.setPreferences({ autoSyncVirtual: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-hi"
                />
                <span>
                  <span className="font-semibold block">Also auto-upload keyboard simulator rides</span>
                  <span className="text-meta text-mid">Off by default so test rides do not skew your Strava power curve.</span>
                </span>
              </label>
            </div>
          </Panel>

          <Panel title="Strava sync server" aside={config.clientId ? 'Configured' : 'Optional for .FIT'}>
            <p className="text-meta text-mid mb-3">
              Static hosting cannot store your Strava client secret. Point this at the included Cloudflare Worker (workers/strava-proxy), or leave blank when running the local Node server with Strava environment variables.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                aria-label="Strava sync server URL"
                placeholder="https://peloton-career-strava-proxy.your-name.workers.dev"
                value={proxyInput}
                onChange={(e) => setProxyInput(e.target.value)}
                className="flex-1 min-w-60 rounded border-2 border-rule bg-panel px-3 py-2 text-body"
              />
              <button type="button" onClick={handleTestProxy} disabled={busy} className="btn btn-secondary">
                {busy ? 'Checking...' : 'Test connection'}
              </button>
            </div>
            {proxyStatus && proxyStatus.ok && (
              <p className={`text-meta mt-2 ${proxyStatus.configured ? 'text-good font-semibold' : 'text-warn'}`}>
                {proxyStatus.configured
                  ? 'Ready — Strava app configured.'
                  : 'Server reached, but STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not set yet. See workers/strava-proxy/README.md.'}
              </p>
            )}
          </Panel>

          <Panel title="Recorded rides" aside={`${activities.length} saved locally`}>
            {activities.length === 0 ? (
              <Empty>Finish a race, workout, or power test to save a .FIT ride file here.</Empty>
            ) : (
              <ul className="divide-y divide-raised -mt-2 max-h-72 overflow-y-auto">
                {activities.map((a) => {
                  const isUp = uploadingId === a.id || a.stravaStatus === 'uploading';
                  const stravaUrl = a.stravaActivityId ? `https://www.strava.com/activities/${a.stravaActivityId}` : null;
                  return (
                    <li key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{a.title}</div>
                        <div className="text-meta text-mid">
                          {new Date(a.startedAtMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          {' · '}
                          {(a.distanceM / 1000).toFixed(1)} km
                          {' · '}
                          {formatTime(a.movingSec)}
                          {' · '}
                          {a.avgWatts} W raw
                          {a.source === 'virtual' ? ' · Simulator' : ''}
                        </div>
                        {a.stravaStatus === 'failed' && a.stravaError && (
                          <div className="text-meta text-bad">{a.stravaError}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button type="button" onClick={() => downloadActivityFit(a)} className="btn btn-secondary !px-3">
                          <Download className="w-4 h-4" aria-hidden /> .FIT
                        </button>
                        {a.stravaStatus === 'synced' && stravaUrl ? (
                          <a href={stravaUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary !px-3 text-good">
                            <ExternalLink className="w-4 h-4" aria-hidden /> Strava
                          </a>
                        ) : connected ? (
                          <button type="button" onClick={() => handleUpload(a)} disabled={isUp} className="btn btn-primary !px-3">
                            {a.stravaStatus === 'failed' ? (
                              <RefreshCw className="w-4 h-4" aria-hidden />
                            ) : (
                              <UploadCloud className="w-4 h-4" aria-hidden />
                            )}
                            {isUp ? 'Sending...' : a.stravaStatus === 'failed' ? 'Retry' : 'Upload'}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
