import { CareerState } from '../types/game';
import { readLook } from '../data/riderLook';
import { FAN_GEAR, readStyle } from '../data/style';
import { createInitialCareer, normalizeSeasonContract, withScouting } from '../engine/career';
import { BUDGET_FEE, hasPerk } from '../engine/teamPerks';
import { migrateCareerDepth } from '../engine/careerDepth';
import { readSpecialty } from '../engine/riderType';
import { readProtege } from '../engine/protege';
import { readSavingFor } from '../engine/upgrades';
import { RECON_TEXT } from '../engine/racePlot';

const STORAGE_KEY = 'peloton-career-save-v1';
const DB_NAME = 'peloton_career_idb';
const STORE_NAME = 'saves';
const SAVE_RECORD_KEY = 'active_career';
const BACKUP_RECORD_KEY = 'backup_career';
const RIDE_RECORD_KEY = 'ride_in_progress';
const BACKUP_EVERY_MS = 12 * 3600_000;

export interface CareerStorageAdapter {
  load(): Promise<CareerState>;
  save(state: CareerState): Promise<void>;
  reset(): Promise<CareerState>;
  exportJson(state: CareerState): string;
  importJson(jsonText: string): CareerState;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mergeWithDefaults(partial: Partial<CareerState>): CareerState {
  const base = createInitialCareer(partial.riderName, partial.nationality);
  // Older saves carry a value that no longer exists
  delete (partial as Record<string, unknown>).freshness;
  const merged = normalizeSeasonContract({
    ...base,
    ...partial,
    seasonTier: partial.seasonTier ?? 'continental',
    calendarIndex: typeof partial.calendarIndex === 'number' ? partial.calendarIndex : 0,
    trainingDaysLeft: typeof partial.trainingDaysLeft === 'number' ? partial.trainingDaysLeft : 2,
    calendarResults: partial.calendarResults && typeof partial.calendarResults === 'object' ? partial.calendarResults : {},
    seasonCompleted: Boolean(partial.seasonCompleted),
    fitness: typeof partial.fitness === 'number' ? Math.max(0, Math.min(100, partial.fitness)) : 62,
    calendarVariant: Number.isInteger(partial.calendarVariant) ? partial.calendarVariant! : 0,
    raceRecords: partial.raceRecords && typeof partial.raceRecords === 'object' ? partial.raceRecords : {},
    tourRecord: partial.tourRecord && typeof partial.tourRecord.best === 'number' ? partial.tourRecord : null,
    protege: readProtege(partial.protege),
    titleHolder: partial.titleHolder?.riderId ? partial.titleHolder : null,
    camp: partial.camp && typeof partial.camp.seasonNumber === 'number' ? partial.camp : null,
    savingFor: readSavingFor(partial),
    bigRaceId: typeof partial.bigRaceId === 'string' ? partial.bigRaceId : null,
    demandLevel: typeof partial.demandLevel === 'number' ? Math.max(0, Math.min(3, partial.demandLevel)) : 0,
    recon: partial.recon?.eventId && partial.recon.plot in RECON_TEXT ? partial.recon : null,
    daysOff: partial.daysOff?.eventId && Array.isArray(partial.daysOff.used) ? partial.daysOff : null,
    seasonGoals: Array.isArray(partial.seasonGoals)
      ? partial.seasonGoals.map((g) => (g.kind === 'fitness' ? { ...g, title: `Reach form ${g.target}` } : g))
      : base.seasonGoals,
    managerTrust: typeof partial.managerTrust === 'number' ? Math.max(0, Math.min(100, partial.managerTrust)) : 55,
    challenges: partial.challenges && typeof partial.challenges === 'object' ? partial.challenges : {},
    specialty: readSpecialty(partial.specialty),
    look: readLook(partial.look),
    style: readStyle(partial.style, Array.isArray(partial.ownedStyle) ? partial.ownedStyle : []),
    ownedStyle: Array.isArray(partial.ownedStyle) ? partial.ownedStyle : [],
    fanGear: Array.isArray(partial.fanGear) ? partial.fanGear.filter((id) => FAN_GEAR.some((g) => g.id === id)) : [],
    framePaint: typeof partial.framePaint === 'string' ? partial.framePaint : null,
    ownedPaints: Array.isArray(partial.ownedPaints) ? partial.ownedPaints : [],
    leaderOffer: partial.leaderOffer === 'open' || partial.leaderOffer === 'declined' ? partial.leaderOffer : 'none',
    seasonStandings:
      partial.seasonStandings && typeof partial.seasonStandings === 'object' ? partial.seasonStandings : {},
    seasonPlaces: partial.seasonPlaces && typeof partial.seasonPlaces === 'object' ? partial.seasonPlaces : {},
    calibration: { ...base.calibration, ...(partial.calibration ?? {}) },
    abilities: { ...base.abilities, ...(partial.abilities ?? {}) },
    skillXp: { ...base.skillXp, ...(partial.skillXp ?? {}) },
    equipped: { ...base.equipped, ...(partial.equipped ?? {}) },
    aeroPreset: { ...base.aeroPreset, ...(partial.aeroPreset ?? {}) },
    climbingPreset: { ...base.climbingPreset, ...(partial.climbingPreset ?? {}) },
    ownedEquipment: Array.isArray(partial.ownedEquipment) ? partial.ownedEquipment : base.ownedEquipment,
    history: Array.isArray(partial.history) ? partial.history : [],
    workoutLogs: Array.isArray(partial.workoutLogs) ? partial.workoutLogs : [],
  });
  // Contracts signed before teams gave anything extra get what the team page now promises
  if (partial.contract && merged.contract && !merged.contract.hasBudgetFee && hasPerk(merged, 'budget')) {
    const { contract } = merged;
    merged.contract = {
      ...contract,
      salaryPerRace: Math.round(contract.salaryPerRace * BUDGET_FEE),
      baseSalaryPerRace: contract.baseSalaryPerRace && Math.round(contract.baseSalaryPerRace * BUDGET_FEE),
      hasBudgetFee: true,
    };
  }
  return migrateCareerDepth(withScouting(merged), partial);
}

type StoredCareer = Partial<CareerState> & { savedAtMs?: number };

/** The newest of the copies that can still be read. One damaged copy never takes the career with it. */
export function newestReadable(copies: ReadonlyArray<StoredCareer | null | undefined>): CareerState | null {
  const byAge = copies
    .filter((c): c is StoredCareer => !!c && typeof c === 'object' && !!c.calibration)
    .sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0));
  for (const copy of byAge) {
    try {
      const { savedAtMs: _, ...career } = copy;
      return mergeWithDefaults(career);
    } catch {
      // Damaged: try the next one
    }
  }
  return null;
}

async function readRecord<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeRecord(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (value === null) tx.objectStore(STORE_NAME).delete(key);
      else tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** A ride in progress, kept so that a crash or a closed tab does not cost the rider his kilometres. */
export const ridesInProgress = {
  keep: (ride: unknown) => writeRecord(RIDE_RECORD_KEY, ride),
  clear: () => writeRecord(RIDE_RECORD_KEY, null),
  read: <T>() => readRecord<T>(RIDE_RECORD_KEY),
};

function readLocal(): StoredCareer | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredCareer) : null;
  } catch {
    return null;
  }
}

class LocalCareerStorage implements CareerStorageAdapter {
  async load(): Promise<CareerState> {
    // Ask the browser not to clear the career when the disk runs full
    void navigator.storage?.persist?.().catch(() => false);
    const backup = await readRecord<StoredCareer>(BACKUP_RECORD_KEY);
    const current = newestReadable([await readRecord<StoredCareer>(SAVE_RECORD_KEY), readLocal()]);
    if (current) {
      if (Date.now() - (backup?.savedAtMs ?? 0) > BACKUP_EVERY_MS) void writeRecord(BACKUP_RECORD_KEY, { ...current, savedAtMs: Date.now() });
      return current;
    }
    return newestReadable([backup]) ?? createInitialCareer();
  }

  async save(state: CareerState): Promise<void> {
    const stored: StoredCareer = { ...state, savedAtMs: Date.now() };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // ignore quota error
    }
    await writeRecord(SAVE_RECORD_KEY, stored);
  }

  async reset(): Promise<CareerState> {
    const fresh = createInitialCareer();
    await this.save(fresh);
    return fresh;
  }

  exportJson(state: CareerState): string {
    return JSON.stringify(
      {
        app: 'peloton-career',
        exportedAt: new Date().toISOString(),
        career: state,
      },
      null,
      2
    );
  }

  importJson(jsonText: string): CareerState {
    const parsed = JSON.parse(jsonText);
    const data = parsed?.career ?? parsed;
    if (!data || typeof data !== 'object' || !data.calibration) {
      throw new Error('Invalid Peloton Career save file.');
    }
    return mergeWithDefaults(data as Partial<CareerState>);
  }
}

export const careerStorage: CareerStorageAdapter = new LocalCareerStorage();
