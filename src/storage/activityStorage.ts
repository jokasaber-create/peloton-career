import { PeakPowerSummary } from '../engine/rideAnalytics';
import { ActivityChartPoint, ActivityLap } from '../engine/activityRecorder';

export type ActivityKind = 'race' | 'workout' | 'calibration';
export type StravaSyncStatus = 'unsynced' | 'uploading' | 'synced' | 'failed';

export interface RecordedActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  description: string;
  stageId: string;
  stageName: string;
  workoutName?: string;
  startedAtMs: number;
  elapsedSec: number;
  movingSec: number;
  distanceM: number;
  elevationGainM: number;
  avgWatts: number; // raw trainer watts
  maxWatts: number; // raw trainer watts
  normalizedPowerW?: number;
  ftpW?: number;
  intensityFactor?: number;
  trainingStressScore?: number;
  workKj: number;
  avgHrBpm?: number;
  maxHrBpm?: number;
  avgCadenceRpm?: number;
  maxCadenceRpm?: number;
  zoneSeconds?: [number, number, number, number, number, number];
  laps?: ActivityLap[];
  chartSeries?: ActivityChartPoint[];
  /** Best efforts from the full recording. Older rides do not have them. */
  peaks?: PeakPowerSummary;
  source: 'ble' | 'virtual';
  trainerName?: string;
  fitBytes: Uint8Array;
  stravaStatus: StravaSyncStatus;
  stravaActivityId?: number;
  stravaUploadId?: number;
  stravaError?: string;
  syncedAtMs?: number;
}

const DB_NAME = 'peloton_career_activities_v1';
const STORE_NAME = 'activities';
const MAX_STORED_ACTIVITIES = 30;

const memoryFallback = new Map<string, RecordedActivity>();
const listeners = new Set<() => void>();

function notify() {
  for (const cb of listeners) cb();
}

export function subscribeActivities(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function normalizeRecord(rec: RecordedActivity): RecordedActivity {
  if (!(rec.fitBytes instanceof Uint8Array)) {
    const raw = rec.fitBytes as unknown;
    if (raw instanceof ArrayBuffer) {
      return { ...rec, fitBytes: new Uint8Array(raw) };
    }
  }
  return rec;
}

export async function listActivities(): Promise<RecordedActivity[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryFallback.values()).sort((a, b) => b.startedAtMs - a.startedAtMs);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as RecordedActivity[]).map(normalizeRecord) : [];
        items.sort((a, b) => b.startedAtMs - a.startedAtMs);
        resolve(items);
      };
      req.onerror = () => resolve(Array.from(memoryFallback.values()).sort((a, b) => b.startedAtMs - a.startedAtMs));
    } catch {
      resolve(Array.from(memoryFallback.values()).sort((a, b) => b.startedAtMs - a.startedAtMs));
    }
  });
}

export async function getActivity(id: string): Promise<RecordedActivity | null> {
  const db = await openDb();
  if (!db) return memoryFallback.get(id) ?? null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result ? normalizeRecord(req.result as RecordedActivity) : null);
      req.onerror = () => resolve(memoryFallback.get(id) ?? null);
    } catch {
      resolve(memoryFallback.get(id) ?? null);
    }
  });
}

export function pickActivitiesToEvict(all: RecordedActivity[], maxKeep = MAX_STORED_ACTIVITIES): RecordedActivity[] {
  if (all.length <= maxKeep) return [];
  const excess = all.length - maxKeep;
  // Prefer evicting oldest Strava-synced rides first so un-exported local .FIT files stay safe.
  const ranked = [...all].sort((a, b) => {
    const aSynced = a.stravaStatus === 'synced' ? 0 : 1;
    const bSynced = b.stravaStatus === 'synced' ? 0 : 1;
    if (aSynced !== bSynced) return aSynced - bSynced;
    return a.startedAtMs - b.startedAtMs;
  });
  return ranked.slice(0, excess);
}

export async function saveActivity(activity: RecordedActivity): Promise<void> {
  memoryFallback.set(activity.id, activity);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(activity);
        const getAllReq = store.getAll();
        getAllReq.onsuccess = () => {
          const all = Array.isArray(getAllReq.result) ? (getAllReq.result as RecordedActivity[]) : [];
          for (const victim of pickActivitiesToEvict(all)) {
            store.delete(victim.id);
            memoryFallback.delete(victim.id);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } else if (memoryFallback.size > MAX_STORED_ACTIVITIES) {
    for (const victim of pickActivitiesToEvict(Array.from(memoryFallback.values()))) {
      memoryFallback.delete(victim.id);
    }
  }
  notify();
}

export async function updateActivitySync(
  id: string,
  patch: Partial<Pick<RecordedActivity, 'stravaStatus' | 'stravaActivityId' | 'stravaUploadId' | 'stravaError' | 'syncedAtMs'>>
): Promise<RecordedActivity | null> {
  const existing = await getActivity(id);
  if (!existing) return null;
  const updated: RecordedActivity = { ...existing, ...patch };
  await saveActivity(updated);
  return updated;
}

export async function deleteActivity(id: string): Promise<void> {
  memoryFallback.delete(id);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  notify();
}

export function buildFitFilename(
  activity: Pick<RecordedActivity, 'stageName' | 'startedAtMs'> &
    Partial<Pick<RecordedActivity, 'kind' | 'workoutName'>>
): string {
  const dateStr = new Date(activity.startedAtMs).toISOString().slice(0, 10);
  const label =
    activity.kind === 'workout'
      ? activity.workoutName || activity.stageName
      : activity.kind === 'calibration'
      ? 'power-test'
      : activity.stageName;
  const slug = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `peloton-career-${dateStr}-${slug || 'ride'}.fit`;
}

export function downloadActivityFit(activity: RecordedActivity): void {
  const bytes = activity.fitBytes;
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([copy], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildFitFilename(activity);
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
