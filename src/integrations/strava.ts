import {
  buildFitFilename,
  getActivity,
  RecordedActivity,
  updateActivitySync,
} from '../storage/activityStorage';
import { CoachObjective, RaceResultRecord, StageDefinition, WorkoutDefinition } from '../types/game';

const STRAVA_STORAGE_KEY = 'peloton-career-strava-v1';
const STRAVA_STATE_SESSION_KEY = 'peloton-career-strava-oauth-state';
const MIN_AUTO_SYNC_SEC = 60;
const UPLOAD_POLL_MAX = 12;
const UPLOAD_POLL_MS = 1500;

export interface StravaAthlete {
  id: number;
  name: string;
}

export interface StravaConfig {
  proxyUrl: string;
  clientId: string;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number; // Unix seconds
  athlete: StravaAthlete | null;
  autoSyncBle: boolean;
  autoSyncVirtual: boolean;
}

export interface StravaProxyStatus {
  ok: boolean;
  configured: boolean;
  clientId: string | null;
  error?: string;
}

export interface StravaAuthResult {
  ok: boolean;
  athleteName?: string;
  error?: string;
}

function defaultProxyUrl(): string {
  const envUrl = import.meta.env?.VITE_STRAVA_PROXY_URL;
  return typeof envUrl === 'string' ? envUrl.trim().replace(/\/+$/, '') : '';
}

function createDefaultConfig(): StravaConfig {
  return {
    proxyUrl: defaultProxyUrl(),
    clientId: '',
    accessToken: null,
    refreshToken: null,
    expiresAt: 0,
    athlete: null,
    autoSyncBle: true,
    autoSyncVirtual: false,
  };
}

function normalizeProxyUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function encodeBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function buildRedirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function parseDuplicateActivityId(errorText: string | undefined): number | null {
  if (!errorText) return null;
  const match = errorText.match(/duplicate of activity\s+(\d+)/i);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function shouldAutoSyncActivity(
  config: Pick<StravaConfig, 'accessToken' | 'refreshToken' | 'autoSyncBle' | 'autoSyncVirtual'>,
  activity: Pick<RecordedActivity, 'source' | 'movingSec'>
): boolean {
  const connected = Boolean(config.accessToken || config.refreshToken);
  if (!connected) return false;
  if (activity.movingSec < MIN_AUTO_SYNC_SEC) return false;
  return activity.source === 'ble' ? config.autoSyncBle : config.autoSyncVirtual;
}

export function formatRideForStrava(opts: {
  kind: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  teamName?: string;
  record?: RaceResultRecord;
  objectives?: CoachObjective[];
  workout?: WorkoutDefinition;
  compliancePct?: number;
  ftp?: number;
  source: 'ble' | 'virtual';
}): { title: string; description: string } {
  const sourceNote = opts.source === 'ble' ? 'Recorded with smart trainer' : 'Recorded with keyboard simulator';

  if (opts.kind === 'race' && opts.record) {
    const r = opts.record;
    const title = `Peloton Career — ${opts.stage.name} (P${r.position}/${r.totalRiders})`;
    const parts: string[] = [];
    if (opts.teamName) parts.push(`Team: ${opts.teamName}`);
    parts.push(`Result: P${r.position} of ${r.totalRiders}`);
    if (r.avgDraftPct !== undefined && opts.stage.format !== 'tt') {
      parts.push(`Avg draft: ${r.avgDraftPct}%`);
    }
    if (r.frontKm !== undefined && r.frontKm >= 0.2) {
      parts.push(`Breakaway: ${r.frontKm.toFixed(1)} km`);
    }
    if (opts.objectives && opts.objectives.length > 0) {
      const done = opts.objectives.filter((o) => o.completed).length;
      parts.push(`Objectives: ${done}/${opts.objectives.length}`);
    }
    parts.push(sourceNote);
    return { title, description: parts.join(' | ') };
  }

  if (opts.kind === 'workout' && opts.workout) {
    const title = `Peloton Career — ${opts.workout.name}`;
    const parts = [
      'Structured workout',
      ...(opts.compliancePct !== undefined ? [`In target zone: ${Math.round(opts.compliancePct)}%`] : []),
      sourceNote,
    ];
    return { title, description: parts.join(' | ') };
  }

  return {
    title: 'Peloton Career — Power Test',
    description: [
      ...(opts.ftp ? [`FTP: ${opts.ftp} W`] : []),
      'Guided 6-second & 20-minute power test',
      sourceNote,
    ].join(' | '),
  };
}

class StravaClient {
  private state: StravaConfig;
  private readonly listeners = new Set<() => void>();
  private refreshInFlight: Promise<string> | null = null;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): StravaConfig {
    const base = createDefaultConfig();
    if (typeof localStorage === 'undefined') return base;
    try {
      const raw = localStorage.getItem(STRAVA_STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<StravaConfig>;
      return {
        proxyUrl: typeof parsed.proxyUrl === 'string' ? normalizeProxyUrl(parsed.proxyUrl) : base.proxyUrl,
        clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
        accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : null,
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
        expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
        athlete:
          parsed.athlete && typeof parsed.athlete.id === 'number' && typeof parsed.athlete.name === 'string'
            ? parsed.athlete
            : null,
        autoSyncBle: typeof parsed.autoSyncBle === 'boolean' ? parsed.autoSyncBle : true,
        autoSyncVirtual: typeof parsed.autoSyncVirtual === 'boolean' ? parsed.autoSyncVirtual : false,
      };
    } catch {
      return base;
    }
  }

  private saveState(next: StravaConfig) {
    this.state = next;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STRAVA_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  getState(): StravaConfig {
    return this.state;
  }

  isConnected(): boolean {
    return Boolean(this.state.accessToken || this.state.refreshToken);
  }

  setProxyUrl(url: string) {
    this.saveState({ ...this.state, proxyUrl: normalizeProxyUrl(url), clientId: '' });
  }

  setPreferences(prefs: { autoSyncBle?: boolean; autoSyncVirtual?: boolean }) {
    this.saveState({
      ...this.state,
      ...(prefs.autoSyncBle !== undefined ? { autoSyncBle: prefs.autoSyncBle } : {}),
      ...(prefs.autoSyncVirtual !== undefined ? { autoSyncVirtual: prefs.autoSyncVirtual } : {}),
    });
  }

  shouldAutoSync(activity: Pick<RecordedActivity, 'source' | 'movingSec'>): boolean {
    return shouldAutoSyncActivity(this.state, activity);
  }

  private apiBase(overrideProxyUrl?: string): string {
    return normalizeProxyUrl(overrideProxyUrl !== undefined ? overrideProxyUrl : this.state.proxyUrl);
  }

  async probeProxy(overrideProxyUrl?: string): Promise<StravaProxyStatus> {
    const base = this.apiBase(overrideProxyUrl);
    const url = `${base}/api/strava/config`;
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        return {
          ok: false,
          configured: false,
          clientId: null,
          error: `Sync server returned HTTP ${res.status}.`,
        };
      }
      const json = (await res.json()) as { configured?: boolean; clientId?: string | null };
      const configured = Boolean(json.configured && json.clientId);
      const clientId = json.clientId ? String(json.clientId) : null;
      if (configured && clientId && (overrideProxyUrl === undefined || base === this.state.proxyUrl)) {
        this.saveState({ ...this.state, proxyUrl: base, clientId });
      }
      return { ok: true, configured, clientId };
    } catch (err) {
      return {
        ok: false,
        configured: false,
        clientId: null,
        error: err instanceof Error ? err.message : 'Could not reach the sync server.',
      };
    }
  }

  async startAuth(): Promise<void> {
    let clientId = this.state.clientId;
    if (!clientId) {
      const status = await this.probeProxy();
      if (!status.ok) {
        if (!this.state.proxyUrl) {
          throw new Error('Enter your Strava sync server URL below first (see workers/strava-proxy/README.md).');
        }
        throw new Error(status.error || 'Could not reach the Strava sync server.');
      }
      if (!status.configured || !status.clientId) {
        throw new Error('The Strava sync server is missing STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET.');
      }
      clientId = status.clientId;
    }

    const stateBytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(stateBytes);
    } else {
      for (let i = 0; i < stateBytes.length; i++) stateBytes[i] = Math.floor(Math.random() * 256);
    }
    const oauthState = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(STRAVA_STATE_SESSION_KEY, oauthState);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: buildRedirectUri(),
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'activity:write,read',
      state: oauthState,
    });
    window.location.href = `https://www.strava.com/oauth/authorize?${params.toString()}`;
  }

  async completeAuthFromUrl(): Promise<StravaAuthResult | null> {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const error = params.get('error');
    const returnedState = params.get('state');

    if (!code && !error) return null;

    const cleanUrl = () => {
      params.delete('code');
      params.delete('scope');
      params.delete('state');
      params.delete('error');
      const qs = params.toString();
      const next = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', next);
    };

    const expectedState = sessionStorage.getItem(STRAVA_STATE_SESSION_KEY);
    sessionStorage.removeItem(STRAVA_STATE_SESSION_KEY);
    cleanUrl();

    if (error) {
      return { ok: false, error: error === 'access_denied' ? 'Strava access was cancelled.' : error };
    }
    if (!code) {
      return { ok: false, error: 'Missing authorization code from Strava.' };
    }
    if (!expectedState || returnedState !== expectedState) {
      return { ok: false, error: 'Strava sign-in check failed. Please try connecting again.' };
    }

    try {
      const res = await fetch(`${this.apiBase()}/api/strava/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const json = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_at?: number;
        athlete?: { id?: number; firstname?: string; lastname?: string; username?: string };
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.access_token || !json.refresh_token) {
        return { ok: false, error: json.error || json.message || `Token exchange failed (HTTP ${res.status}).` };
      }
      const athleteName =
        [json.athlete?.firstname, json.athlete?.lastname].filter(Boolean).join(' ').trim() ||
        json.athlete?.username ||
        'Strava athlete';
      const athlete: StravaAthlete = {
        id: typeof json.athlete?.id === 'number' ? json.athlete.id : 0,
        name: athleteName,
      };
      this.saveState({
        ...this.state,
        accessToken: json.access_token,
        refreshToken: json.refresh_token,
        expiresAt: typeof json.expires_at === 'number' ? json.expires_at : Math.floor(Date.now() / 1000) + 18000,
        athlete,
      });
      return { ok: true, athleteName };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error during Strava sign-in.' };
    }
  }

  disconnect() {
    this.saveState({
      ...this.state,
      accessToken: null,
      refreshToken: null,
      expiresAt: 0,
      athlete: null,
    });
  }

  private async ensureFreshToken(): Promise<string> {
    const nowSec = Math.floor(Date.now() / 1000);
    if (this.state.accessToken && this.state.expiresAt - 120 > nowSec) {
      return this.state.accessToken;
    }
    if (!this.state.refreshToken) {
      throw new Error('Strava is not connected.');
    }
    if (this.refreshInFlight) return this.refreshInFlight;

    this.refreshInFlight = (async () => {
      try {
        const res = await fetch(`${this.apiBase()}/api/strava/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: this.state.refreshToken }),
        });
        const json = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_at?: number;
          error?: string;
          message?: string;
        };
        if (!res.ok || !json.access_token) {
          throw new Error(json.error || json.message || `Could not refresh Strava sign-in (HTTP ${res.status}).`);
        }
        this.saveState({
          ...this.state,
          accessToken: json.access_token,
          refreshToken: json.refresh_token ?? this.state.refreshToken,
          expiresAt: typeof json.expires_at === 'number' ? json.expires_at : nowSec + 18000,
        });
        return json.access_token;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  async uploadActivity(activityOrId: RecordedActivity | string): Promise<RecordedActivity | null> {
    const activity = typeof activityOrId === 'string' ? await getActivity(activityOrId) : activityOrId;
    if (!activity) return null;

    await updateActivitySync(activity.id, { stravaStatus: 'uploading', stravaError: undefined });

    try {
      const accessToken = await this.ensureFreshToken();
      const base = this.apiBase();
      const uploadRes = await fetch(`${base}/api/strava/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken,
          filename: buildFitFilename(activity),
          fitBase64: encodeBase64(activity.fitBytes),
          name: activity.title,
          description: activity.description,
          externalId: `peloton-career-${activity.id}`,
          sportType: 'VirtualRide',
          trainer: 1,
        }),
      });
      const initial = (await uploadRes.json()) as {
        id?: number;
        activity_id?: number | null;
        status?: string;
        error?: string | null;
        message?: string;
      };

      if (!uploadRes.ok) {
        const dupId = parseDuplicateActivityId(initial.error ?? initial.message);
        if (dupId) {
          return updateActivitySync(activity.id, {
            stravaStatus: 'synced',
            stravaActivityId: dupId,
            stravaError: undefined,
            syncedAtMs: Date.now(),
          });
        }
        throw new Error(initial.error || initial.message || `Strava upload failed (HTTP ${uploadRes.status}).`);
      }

      if (initial.activity_id) {
        return updateActivitySync(activity.id, {
          stravaStatus: 'synced',
          stravaActivityId: initial.activity_id,
          stravaUploadId: initial.id,
          stravaError: undefined,
          syncedAtMs: Date.now(),
        });
      }

      if (initial.error) {
        const dupId = parseDuplicateActivityId(initial.error);
        if (dupId) {
          return updateActivitySync(activity.id, {
            stravaStatus: 'synced',
            stravaActivityId: dupId,
            stravaUploadId: initial.id,
            stravaError: undefined,
            syncedAtMs: Date.now(),
          });
        }
        throw new Error(initial.error);
      }

      const uploadId = initial.id;
      if (!uploadId) {
        throw new Error('Strava did not return an upload ID.');
      }

      await updateActivitySync(activity.id, { stravaStatus: 'uploading', stravaUploadId: uploadId });

      for (let attempt = 0; attempt < UPLOAD_POLL_MAX; attempt++) {
        await new Promise((r) => setTimeout(r, UPLOAD_POLL_MS));
        const pollRes = await fetch(`${base}/api/strava/upload/${uploadId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!pollRes.ok) continue;
        const poll = (await pollRes.json()) as {
          activity_id?: number | null;
          error?: string | null;
          status?: string;
        };
        if (poll.activity_id) {
          return updateActivitySync(activity.id, {
            stravaStatus: 'synced',
            stravaActivityId: poll.activity_id,
            stravaUploadId: uploadId,
            stravaError: undefined,
            syncedAtMs: Date.now(),
          });
        }
        if (poll.error) {
          const dupId = parseDuplicateActivityId(poll.error);
          if (dupId) {
            return updateActivitySync(activity.id, {
              stravaStatus: 'synced',
              stravaActivityId: dupId,
              stravaUploadId: uploadId,
              stravaError: undefined,
              syncedAtMs: Date.now(),
            });
          }
          throw new Error(poll.error);
        }
      }

      return updateActivitySync(activity.id, {
        stravaStatus: 'failed',
        stravaUploadId: uploadId,
        stravaError: 'Strava is still processing the file. Check Strava or retry in a moment.',
      });
    } catch (err) {
      return updateActivitySync(activity.id, {
        stravaStatus: 'failed',
        stravaError: err instanceof Error ? err.message : 'Strava upload failed.',
      });
    }
  }
}

export const stravaClient = new StravaClient();
