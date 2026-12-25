import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultWorkspaceMaps } from '../data/blankWorkspace';
import { MeridianViewState, ProcessMap } from '../types/process';
import {
  STORAGE_KEYS,
  isIndexedDbAvailable,
  loadActiveMapIdSync,
  loadCustomThemesSync,
  loadMapsSync,
  loadViewStateSync,
  persistCustomThemes,
  persistLocalStorageValue,
  persistMaps,
  readCustomThemesFromIdb,
  readMapsFromIdb,
} from './persistence';
import { ThemePreset } from './themes';
import { isTauriDesktop } from '../utils/desktopFile';

export const UNDO_STACK_LIMIT = 50;
export const INSPECTOR_COALESCE_WINDOW_MS = 800;

export interface MapHistoryStacks {
  undo: ProcessMap[];
  redo: ProcessMap[];
}

export interface MutateMapOptions {
  recordHistory?: boolean;
  coalesceKey?: string;
}

interface UseMeridianStoreOptions {
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
}

/**
 * Central state and persistence hook for Meridian workflows, view preferences,
 * custom themes, IndexedDB hydration, and per-map undo/redo history.
 */
export function useMeridianStore({ onError, onNotice }: UseMeridianStoreOptions = {}) {
  const [maps, setMaps] = useState<ProcessMap[]>(() => loadMapsSync());
  const [activeMapId, setActiveMapId] = useState<string>(() => loadActiveMapIdSync(maps));
  const [viewState, setViewState] = useState<MeridianViewState>(() => loadViewStateSync());
  const [customThemes, setCustomThemes] = useState<ThemePreset[]>(() => loadCustomThemesSync());
  const [historyByMapId, setHistoryByMapId] = useState<Record<string, MapHistoryStacks>>({});
  const [isSyncBridgeActive, setIsSyncBridgeActive] = useState(false);

  const mapsRef = useRef(maps);
  mapsRef.current = maps;

  const historyRef = useRef(historyByMapId);
  historyRef.current = historyByMapId;

  const hasLocalMapMutationRef = useRef(false);
  const coalesceRef = useRef<{ mapId: string; key: string; expiresAt: number } | null>(null);
  const lastSyncTimestampRef = useRef<string>('');
  const syncBridgeActiveRef = useRef(false);
  const skipNextSyncPushRef = useRef(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onNoticeRef = useRef(onNotice);
  onNoticeRef.current = onNotice;

  const activeMap = useMemo(
    () => maps.find((m) => m.id === activeMapId) ?? maps[0],
    [maps, activeMapId]
  );

  const activeHistory = historyByMapId[activeMap.id] ?? { undo: [], redo: [] };
  const canUndo = activeHistory.undo.length > 0;
  const canRedo = activeHistory.redo.length > 0;

  // Hydrate maps & custom themes from IndexedDB on initial mount, or migrate localStorage -> IDB.
  useEffect(() => {
    if (!isIndexedDbAvailable()) return;
    let cancelled = false;

    (async () => {
      try {
        const [idbMaps, idbThemes] = await Promise.all([
          readMapsFromIdb(),
          readCustomThemesFromIdb(),
        ]);
        if (cancelled) return;

        if (idbMaps && idbMaps.length > 0 && !hasLocalMapMutationRef.current) {
          setMaps(idbMaps);
          setActiveMapId((prev) => (idbMaps.some((m) => m.id === prev) ? prev : idbMaps[0].id));
        } else if (!idbMaps) {
          await persistMaps(mapsRef.current);
        }

        if (idbThemes && idbThemes.length > 0) {
          setCustomThemes((prev) => (prev.length === 0 ? idbThemes : prev));
        }
      } catch {
        // Booted safely from synchronous localStorage; persistence effect will surface write failures
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    persistMaps(maps).catch(() => {
      onErrorRef.current?.(
        'Could not save workflow changes — browser storage quota may be full. Export a JSON backup.'
      );
    });
  }, [maps]);

  // Live two-way sync with the built-in offline Meridian MCP server workspace file
  // Works in Tauri desktop via native IPC AND in Vite dev mode via /api/meridian-workspace
  useEffect(() => {
    const isTestEnv =
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test';
    if (isTestEnv) return;

    const useTauriBridge = isTauriDesktop();
    if (!useTauriBridge && typeof fetch !== 'function') return;

    let cancelled = false;
    const endpoint = '/api/meridian-workspace';

    const pushPayload = async (ts: string) => {
      const payload = {
        version: 1,
        updatedAt: ts,
        activeMapId: activeMap.id,
        maps: mapsRef.current,
      };
      if (useTauriBridge) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('write_meridian_mcp_workspace', {
          payload: JSON.stringify(payload, null, 2),
        });
        return;
      }
      await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    };

    const pullRemoteIfNewer = async () => {
      try {
        let data: {
          exists?: boolean;
          updatedAt?: string;
          activeMapId?: string;
          maps?: ProcessMap[];
        };

        if (useTauriBridge) {
          const { invoke } = await import('@tauri-apps/api/core');
          const raw = await invoke<string | null>('read_meridian_mcp_workspace');
          if (cancelled) return;
          if (!syncBridgeActiveRef.current) {
            syncBridgeActiveRef.current = true;
            setIsSyncBridgeActive(true);
          }
          if (!raw) {
            data = { exists: false };
          } else {
            data = { exists: true, ...(JSON.parse(raw) as Record<string, unknown>) };
          }
        } else {
          const res = await fetch(endpoint);
          if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return;
          if (cancelled) return;
          if (!syncBridgeActiveRef.current) {
            syncBridgeActiveRef.current = true;
            setIsSyncBridgeActive(true);
          }
          data = (await res.json()) as {
            exists?: boolean;
            updatedAt?: string;
            activeMapId?: string;
            maps?: ProcessMap[];
          };
        }
        if (cancelled) return;

        if (!data.exists) {
          const ts = new Date().toISOString();
          lastSyncTimestampRef.current = ts;
          await pushPayload(ts);
          return;
        }

        const remoteMs = data.updatedAt ? Date.parse(data.updatedAt) || 0 : 0;
        const lastSyncMs = lastSyncTimestampRef.current
          ? Date.parse(lastSyncTimestampRef.current) || 0
          : 0;
        const localMaxMs = mapsRef.current.reduce(
          (max, m) => Math.max(max, Date.parse(m.updatedAt) || 0),
          0
        );

        if (
          remoteMs > 0 &&
          data.maps &&
          Array.isArray(data.maps) &&
          data.maps.length > 0 &&
          remoteMs > Math.max(lastSyncMs, localMaxMs)
        ) {
          lastSyncTimestampRef.current = data.updatedAt!;
          skipNextSyncPushRef.current = true;
          mapsRef.current = data.maps;
          setMaps(data.maps);
          if (data.activeMapId && data.maps.some((m) => m.id === data.activeMapId)) {
            setActiveMapId(data.activeMapId);
          }
          onNoticeRef.current?.('Synced workflow update from Meridian MCP');
        } else if (lastSyncMs === 0 && localMaxMs >= remoteMs) {
          const ts = new Date().toISOString();
          lastSyncTimestampRef.current = ts;
          await pushPayload(ts);
        }
      } catch {
        // Sync bridge unavailable in static builds; local IndexedDB continues standalone
      }
    };

    pullRemoteIfNewer();
    const timer = window.setInterval(pullRemoteIfNewer, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const useTauriBridge = isTauriDesktop();
    if (!syncBridgeActiveRef.current || (!useTauriBridge && typeof fetch !== 'function')) return;
    if (skipNextSyncPushRef.current) {
      skipNextSyncPushRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const ts = new Date().toISOString();
      lastSyncTimestampRef.current = ts;
      const payload = {
        version: 1,
        updatedAt: ts,
        activeMapId: activeMap.id,
        maps: mapsRef.current,
      };
      if (useTauriBridge) {
        import('@tauri-apps/api/core')
          .then(({ invoke }) =>
            invoke('write_meridian_mcp_workspace', {
              payload: JSON.stringify(payload, null, 2),
            })
          )
          .catch(() => {});
        return;
      }
      fetch('/api/meridian-workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }, 450);

    return () => window.clearTimeout(timer);
  }, [maps, activeMap.id]);

  useEffect(() => {
    persistCustomThemes(customThemes).catch(() => {
      onErrorRef.current?.('Could not save custom theme — browser storage quota exceeded.');
    });
  }, [customThemes]);

  useEffect(() => {
    try {
      persistLocalStorageValue(STORAGE_KEYS.activeMapId, activeMap.id);
    } catch {
      onErrorRef.current?.('Could not save active workflow selection to browser storage.');
    }
  }, [activeMap.id]);

  useEffect(() => {
    try {
      persistLocalStorageValue(STORAGE_KEYS.viewState, JSON.stringify(viewState));
    } catch {
      onErrorRef.current?.('Could not save view preferences to browser storage.');
    }
  }, [viewState]);

  const flushHistoryCoalescing = useCallback(() => {
    coalesceRef.current = null;
  }, []);

  const pushSnapshot = useCallback(
    (mapId: string, snapshot: ProcessMap, coalesceKey?: string) => {
      const now = Date.now();
      const activeWindow = coalesceRef.current;

      if (
        coalesceKey &&
        activeWindow &&
        activeWindow.mapId === mapId &&
        activeWindow.key === coalesceKey &&
        now < activeWindow.expiresAt
      ) {
        coalesceRef.current = {
          mapId,
          key: coalesceKey,
          expiresAt: now + INSPECTOR_COALESCE_WINDOW_MS,
        };
        return;
      }

      if (coalesceKey) {
        coalesceRef.current = {
          mapId,
          key: coalesceKey,
          expiresAt: now + INSPECTOR_COALESCE_WINDOW_MS,
        };
      } else {
        coalesceRef.current = null;
      }

      const nextHistory: Record<string, MapHistoryStacks> = {
        ...historyRef.current,
        [mapId]: {
          undo: [
            ...(historyRef.current[mapId]?.undo ?? []).slice(-(UNDO_STACK_LIMIT - 1)),
            snapshot,
          ],
          redo: [],
        },
      };
      historyRef.current = nextHistory;
      setHistoryByMapId(nextHistory);
    },
    []
  );

  const mutateMapById = useCallback(
    (
      targetMapId: string,
      updater: (current: ProcessMap) => ProcessMap,
      options: boolean | MutateMapOptions = true
    ) => {
      hasLocalMapMutationRef.current = true;
      const resolved: MutateMapOptions =
        typeof options === 'boolean' ? { recordHistory: options } : options;
      const recordHistory = resolved.recordHistory ?? true;

      const targetMap = mapsRef.current.find((m) => m.id === targetMapId);
      if (!targetMap) return;

      if (recordHistory) {
        pushSnapshot(targetMap.id, targetMap, resolved.coalesceKey);
      } else if (resolved.coalesceKey === undefined) {
        coalesceRef.current = null;
      }

      const nextMaps = mapsRef.current.map((m) =>
        m.id === targetMap.id
          ? {
              ...updater(m),
              updatedAt: new Date().toISOString(),
            }
          : m
      );
      mapsRef.current = nextMaps;
      setMaps(nextMaps);
    },
    [pushSnapshot]
  );

  const mutateActiveMap = useCallback(
    (
      updater: (current: ProcessMap) => ProcessMap,
      options: boolean | MutateMapOptions = true
    ) => {
      mutateMapById(activeMap.id, updater, options);
    },
    [activeMap.id, mutateMapById]
  );

  const undoForMap = useCallback((targetMapId: string) => {
    coalesceRef.current = null;
    const entry = historyRef.current[targetMapId];
    if (!entry || entry.undo.length === 0) return false;
    const previous = entry.undo[entry.undo.length - 1];
    const currentSnapshot = mapsRef.current.find((m) => m.id === targetMapId);
    if (!currentSnapshot) return false;

    hasLocalMapMutationRef.current = true;
    const nextHistory: Record<string, MapHistoryStacks> = {
      ...historyRef.current,
      [targetMapId]: {
        undo: entry.undo.slice(0, -1),
        redo: [...entry.redo.slice(-(UNDO_STACK_LIMIT - 1)), currentSnapshot],
      },
    };
    historyRef.current = nextHistory;
    setHistoryByMapId(nextHistory);

    const nextMaps = mapsRef.current.map((m) => (m.id === previous.id ? previous : m));
    mapsRef.current = nextMaps;
    setMaps(nextMaps);
    onNoticeRef.current?.('Undid last change');
    return true;
  }, []);

  const redoForMap = useCallback((targetMapId: string) => {
    coalesceRef.current = null;
    const entry = historyRef.current[targetMapId];
    if (!entry || entry.redo.length === 0) return false;
    const next = entry.redo[entry.redo.length - 1];
    const currentSnapshot = mapsRef.current.find((m) => m.id === targetMapId);
    if (!currentSnapshot) return false;

    hasLocalMapMutationRef.current = true;
    const nextHistory: Record<string, MapHistoryStacks> = {
      ...historyRef.current,
      [targetMapId]: {
        undo: [...entry.undo.slice(-(UNDO_STACK_LIMIT - 1)), currentSnapshot],
        redo: entry.redo.slice(0, -1),
      },
    };
    historyRef.current = nextHistory;
    setHistoryByMapId(nextHistory);

    const nextMaps = mapsRef.current.map((m) => (m.id === next.id ? next : m));
    mapsRef.current = nextMaps;
    setMaps(nextMaps);
    onNoticeRef.current?.('Redid change');
    return true;
  }, []);

  const undo = useCallback(() => undoForMap(activeMap.id), [activeMap.id, undoForMap]);
  const redo = useCallback(() => redoForMap(activeMap.id), [activeMap.id, redoForMap]);

  const selectMap = useCallback((mapId: string) => {
    coalesceRef.current = null;
    setActiveMapId(mapId);
  }, []);

  const addMaps = useCallback((newMaps: ProcessMap[], activateId?: string) => {
    coalesceRef.current = null;
    hasLocalMapMutationRef.current = true;
    const nextMaps = [...newMaps, ...mapsRef.current];
    mapsRef.current = nextMaps;
    setMaps(nextMaps);
    if (activateId) {
      setActiveMapId(activateId);
    }
  }, []);

  const deleteMap = useCallback(
    (mapId: string) => {
      if (mapsRef.current.length <= 1) return false;
      coalesceRef.current = null;
      hasLocalMapMutationRef.current = true;
      const remaining = mapsRef.current
        .filter((m) => m.id !== mapId)
        .map((m) => (m.baselineMapId === mapId ? { ...m, baselineMapId: undefined } : m));
      mapsRef.current = remaining;
      setMaps(remaining);
      setHistoryByMapId((prev) => {
        if (!(mapId in prev)) return prev;
        const next = { ...prev };
        delete next[mapId];
        return next;
      });
      if (activeMapId === mapId) {
        setActiveMapId(remaining[0].id);
      }
      return true;
    },
    [activeMapId]
  );

  const resetToSampleMaps = useCallback(() => {
    coalesceRef.current = null;
    hasLocalMapMutationRef.current = true;
    const cleanMaps = createDefaultWorkspaceMaps();
    mapsRef.current = cleanMaps;
    setMaps(cleanMaps);
    setActiveMapId(cleanMaps[0].id);
    setHistoryByMapId({});
  }, []);

  return {
    maps,
    activeMap,
    activeMapId: activeMap.id,
    viewState,
    setViewState,
    customThemes,
    setCustomThemes,
    canUndo,
    canRedo,
    isSyncBridgeActive,
    mutateMapById,
    mutateActiveMap,
    pushSnapshot,
    flushHistoryCoalescing,
    undoForMap,
    redoForMap,
    undo,
    redo,
    selectMap,
    addMaps,
    deleteMap,
    resetToSampleMaps,
  };
}
