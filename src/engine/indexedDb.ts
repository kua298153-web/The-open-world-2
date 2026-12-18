// Robust IndexedDB persistence for Primordial Valley with named slots, auto-save, JSON export/import,
// and seamless fallback to localStorage if IndexedDB is unavailable in restricted contexts.

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  savedAtIso: string;
  seed: number;
  day: number;
  year: number;
  humansAlive: number;
  visitorAlive: boolean;
  techsUnlocked: number;
  archivedKnowledge: number;
  sizeBytes: number;
  savedAtMs?: number;
  speed?: number;
  paused?: boolean;
}

interface StoredSaveRecord {
  meta: SaveSlotMeta;
  payload: string;
}

export interface AutosaveRecord {
  meta: SaveSlotMeta;
  payload: string;
  savedAtMs: number;
  speed: number;
  paused: boolean;
}

const DB_NAME = 'primordial_valley_db';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const FALLBACK_PREFIX = 'pv_slot_';
const AUTOSAVE_ID = '__autosave__';
const AUTOSAVE_SYNC_KEY = 'pv_autosave_sync_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'meta.slotId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveSlot(meta: Omit<SaveSlotMeta, 'sizeBytes'>, payload: string): Promise<boolean> {
  const fullMeta: SaveSlotMeta = {
    ...meta,
    sizeBytes: payload.length,
  };
  const record: StoredSaveRecord = { meta: fullMeta, payload };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FALLBACK_PREFIX + meta.slotId, JSON.stringify(record));
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }
}

export async function loadSlot(slotId: string): Promise<StoredSaveRecord | null> {
  try {
    const db = await openDb();
    const res = await new Promise<StoredSaveRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slotId);
      req.onsuccess = () => resolve(req.result as StoredSaveRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) return res;
  } catch {
    // Fallback below
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_PREFIX + slotId);
      if (raw) return JSON.parse(raw) as StoredSaveRecord;
    }
  } catch {
    return null;
  }
  return null;
}

export async function listSlots(): Promise<SaveSlotMeta[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredSaveRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredSaveRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .map((r) => r.meta)
      .filter((m) => m.slotId !== AUTOSAVE_ID)
      .sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
  } catch {
    const out: SaveSlotMeta[] = [];
    try {
      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(FALLBACK_PREFIX)) {
            const raw = localStorage.getItem(k);
            if (raw) {
              const rec = JSON.parse(raw) as StoredSaveRecord;
              if (rec?.meta && rec.meta.slotId !== AUTOSAVE_ID) out.push(rec.meta);
            }
          }
        }
      }
    } catch {
      return [];
    }
    return out.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
  }
}

export async function deleteSlot(slotId: string): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(FALLBACK_PREFIX + slotId);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }
}

export function saveAutosaveSyncBackup(
  meta: Omit<SaveSlotMeta, 'slotId' | 'label' | 'sizeBytes'>,
  payload: string,
): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const savedAtMs = meta.savedAtMs ?? Date.now();
    const record: StoredSaveRecord = {
      meta: {
        ...meta,
        slotId: AUTOSAVE_ID,
        label: 'Auto-save',
        savedAtMs,
        sizeBytes: payload.length,
      },
      payload,
    };
    localStorage.setItem(AUTOSAVE_SYNC_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export async function saveAutosave(
  meta: Omit<SaveSlotMeta, 'slotId' | 'label' | 'sizeBytes'>,
  payload: string,
): Promise<boolean> {
  const savedAtMs = meta.savedAtMs ?? Date.now();
  const full = {
    ...meta,
    slotId: AUTOSAVE_ID,
    label: 'Auto-save',
    savedAtMs,
  };
  // Write synchronous backup too so abrupt tab closes keep the exact latest state & timestamp
  saveAutosaveSyncBackup(meta, payload);
  return saveSlot(full, payload);
}

export async function loadLatestAutosave(): Promise<AutosaveRecord | null> {
  const idbRec = await loadSlot(AUTOSAVE_ID);
  let syncRec: StoredSaveRecord | null = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AUTOSAVE_SYNC_KEY);
      if (raw) syncRec = JSON.parse(raw) as StoredSaveRecord;
    }
  } catch {
    syncRec = null;
  }

  const getMs = (r: StoredSaveRecord | null): number => {
    if (!r?.meta) return 0;
    if (typeof r.meta.savedAtMs === 'number' && Number.isFinite(r.meta.savedAtMs)) return r.meta.savedAtMs;
    const parsed = Date.parse(r.meta.savedAtIso);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const chosen = getMs(syncRec) >= getMs(idbRec) ? syncRec : idbRec;
  if (!chosen?.payload) return null;

  return {
    meta: chosen.meta,
    payload: chosen.payload,
    savedAtMs: getMs(chosen),
    speed: typeof chosen.meta.speed === 'number' && chosen.meta.speed > 0 ? chosen.meta.speed : 1,
    paused: Boolean(chosen.meta.paused),
  };
}

export function triggerJsonDownload(filename: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
