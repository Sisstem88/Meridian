import { createDefaultWorkspaceMaps } from '../data/blankWorkspace';
import { MeridianViewState, ProcessMap } from '../types/process';
import { ThemePreset } from './themes';

export const STORAGE_KEYS = {
  maps: 'meridian.maps.v3',
  activeMapId: 'meridian.activeMapId.v3',
  viewState: 'meridian.viewState.v3',
  customThemes: 'meridian.customThemes.v1',
} as const;

const IDB_NAME = 'meridian-workspace';
const IDB_STORE = 'kv';
const IDB_MAPS_KEY = 'maps';
const IDB_CUSTOM_THEMES_KEY = 'customThemes';

export const DEFAULT_VIEW_STATE: MeridianViewState = {
  themeId: 'standard-cosmic',
  workspaceTab: 'spine',
  frictionSpotlight: false,
  magneticSnap: true,
  showFlowPulses: true,
  edgeRouting: 'orthogonal',
  laneFilter: 'all',
  zoom: 85,
};

/** Validates persisted process maps loaded from browser or workspace storage. */
export function hydrateSavedMaps(parsed: unknown): ProcessMap[] | null {
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  return parsed as ProcessMap[];
}

export function loadMapsSync(): ProcessMap[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.maps);
    if (!raw) return createDefaultWorkspaceMaps();
    const hydrated = hydrateSavedMaps(JSON.parse(raw));
    if (hydrated) return hydrated;
  } catch {
    // Fall back to a blank workspace if stored JSON is corrupt
  }
  return createDefaultWorkspaceMaps();
}

export function loadActiveMapIdSync(maps: ProcessMap[]): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.activeMapId);
    if (saved && maps.some((m) => m.id === saved)) return saved;
  } catch {
    // Ignore storage read error
  }
  return maps[0].id;
}

export function loadViewStateSync(): MeridianViewState {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.viewState);
    if (!raw) return DEFAULT_VIEW_STATE;
    const parsed = JSON.parse(raw) as Partial<MeridianViewState>;
    return {
      themeId: typeof parsed.themeId === 'string' ? parsed.themeId : 'standard-cosmic',
      workspaceTab:
        parsed.workspaceTab === 'audit' ||
        parsed.workspaceTab === 'story' ||
        parsed.workspaceTab === 'compare'
          ? parsed.workspaceTab
          : 'spine',
      frictionSpotlight: Boolean(parsed.frictionSpotlight),
      magneticSnap: typeof parsed.magneticSnap === 'boolean' ? parsed.magneticSnap : true,
      showFlowPulses: typeof parsed.showFlowPulses === 'boolean' ? parsed.showFlowPulses : true,
      edgeRouting: parsed.edgeRouting === 'river' ? 'river' : 'orthogonal',
      laneFilter:
        parsed.laneFilter === 'external' ||
        parsed.laneFilter === 'internal' ||
        parsed.laneFilter === 'spine'
          ? parsed.laneFilter
          : 'all',
      zoom:
        typeof parsed.zoom === 'number' && parsed.zoom >= 40 && parsed.zoom <= 160
          ? parsed.zoom
          : 85,
    };
  } catch {
    return DEFAULT_VIEW_STATE;
  }
}

export function loadCustomThemesSync(): ThemePreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.customThemes);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ThemePreset[]) : [];
  } catch {
    return [];
  }
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openWorkspaceDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error ?? new Error(`IndexedDB read failed for ${key}`));
    });
  } finally {
    db.close();
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openWorkspaceDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB write failed for ${key}`));
      tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB transaction aborted for ${key}`));
    });
  } finally {
    db.close();
  }
}

export async function readMapsFromIdb(): Promise<ProcessMap[] | null> {
  if (!isIndexedDbAvailable()) return null;
  const raw = await idbGet<unknown>(IDB_MAPS_KEY);
  return hydrateSavedMaps(raw);
}

export async function readCustomThemesFromIdb(): Promise<ThemePreset[] | null> {
  if (!isIndexedDbAvailable()) return null;
  const raw = await idbGet<unknown>(IDB_CUSTOM_THEMES_KEY);
  return Array.isArray(raw) ? (raw as ThemePreset[]) : null;
}

/**
 * Persists maps primarily to IndexedDB when available, keeping localStorage as a fast-boot
 * cache when it fits within quota. Throws only if neither IndexedDB nor localStorage succeeds.
 */
export async function persistMaps(maps: ProcessMap[]): Promise<void> {
  let idbSaved = false;
  let idbError: unknown = null;
  if (isIndexedDbAvailable()) {
    try {
      await idbSet(IDB_MAPS_KEY, maps);
      idbSaved = true;
    } catch (err) {
      idbError = err;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(maps));
  } catch (lsErr) {
    if (idbSaved) {
      // Clear legacy bulky cache so small keys (viewState/activeMapId) stay writable
      try {
        localStorage.removeItem(STORAGE_KEYS.maps);
      } catch {
        // Ignore cleanup failure
      }
      return;
    }
    throw idbError ?? lsErr;
  }
}

export async function persistCustomThemes(themes: ThemePreset[]): Promise<void> {
  let idbSaved = false;
  let idbError: unknown = null;
  if (isIndexedDbAvailable()) {
    try {
      await idbSet(IDB_CUSTOM_THEMES_KEY, themes);
      idbSaved = true;
    } catch (err) {
      idbError = err;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEYS.customThemes, JSON.stringify(themes));
  } catch (lsErr) {
    if (!idbSaved) throw idbError ?? lsErr;
  }
}

export function persistLocalStorageValue(key: string, value: string): void {
  localStorage.setItem(key, value);
}
