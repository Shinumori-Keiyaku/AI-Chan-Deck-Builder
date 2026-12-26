import { useCallback, useEffect, useRef, useState } from 'react';
import type { SheetData, SyncStatus } from '../types';
import {
  fetchSheetData,
  fetchSheetVersion,
  loadCachedSheet,
  makeSheetData,
  saveCachedSheet,
} from '../lib/sheet';

interface SheetDataState {
  data: SheetData | null;
  status: SyncStatus;
  error: string | null;
  lastChecked: string | null;
  source: 'api' | 'gviz' | null;
  updateNotice: string | null;
  refresh: () => Promise<void>;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

// Re-opening a tab (or restoring the page from the back/forward cache) should
// revalidate the sheet, but not so often that every focus event hits Google.
const AUTO_CHECK_INTERVAL_MS = 30_000;

export function useSheetData(): SheetDataState {
  const [data, setData] = useState<SheetData | null>(() => loadCachedSheet());
  const [status, setStatus] = useState<SyncStatus>('checking');
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [source, setSource] = useState<'api' | 'gviz' | null>(null);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const lastCheckAt = useRef(0);
  const dataRef = useRef<SheetData | null>(data);
  dataRef.current = data;

  // Keep the existing object when the version did not change. Swapping in a
  // freshly parsed copy gives every card a new identity, which invalidates all
  // memoised work and re-renders the entire grid for no visible change.
  const adoptData = useCallback((next: SheetData) => {
    setData((previous) => (previous && previous.versionKey === next.versionKey ? previous : next));
  }, []);

  const refresh = useCallback(async () => {
    lastCheckAt.current = Date.now();
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;

    // Already-loaded data doubles as the cache; only hit (and JSON.parse)
    // localStorage when nothing is in memory yet.
    const cached = dataRef.current ?? loadCachedSheet();
    if (cached) adoptData(cached);
    setStatus('checking');
    setError(null);
    setUpdateNotice(null);

    try {
      const version = await fetchSheetVersion(controller.signal);
      setSource(version.source);

      if (cached && cached.versionKey === version.versionKey) {
        adoptData(cached);
        setStatus('ready');
        setLastChecked(new Date().toISOString());
        return;
      }

      setStatus('updating');
      const snapshot = await fetchSheetData(controller.signal);
      setSource(snapshot.source);

      const nextData = makeSheetData(snapshot.data, version);
      saveCachedSheet(nextData);
      setData(nextData);
      setLastChecked(nextData.fetchedAt);
      setStatus('ready');
      setUpdateNotice(cached ? 'Card database updated.' : null);
    } catch (caught) {
      if (isAbortError(caught)) return;

      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);

      if (cached) {
        adoptData(cached);
        setStatus('offline');
      } else {
        setStatus('error');
      }
    }
  }, [adoptData]);

  useEffect(() => {
    // Always check P1 as soon as the app opens.
    void refresh();

    const revalidate = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastCheckAt.current < AUTO_CHECK_INTERVAL_MS) return;
      void refresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') revalidate();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', revalidate);
    window.addEventListener('pageshow', revalidate);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('pageshow', revalidate);
      activeRequest.current?.abort();
    };
  }, [refresh]);

  return { data, status, error, lastChecked, source, updateNotice, refresh };
}
