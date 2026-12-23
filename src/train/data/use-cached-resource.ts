import { useCallback, useEffect, useRef, useState } from 'react';

import { localStore } from '@/platform/local-store';
import type { LocalStore } from '@/platform/local-store-types';
import { isOnline, onOnline } from '@/platform/network';
import { withinStoreLimit } from '@/platform/store-limit';

import { describeError, type ErrorInfo } from '../domain/db-error';
import { onChanged } from './data-changed';
import { readCopy, writeCopy } from './history-cache';
import { withTimeout } from './history-client';
import { DataError } from './hevy-import-client';
import { currentUserId } from './use-history';
import { getSupabase } from './supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

const READ_MS = 30_000;

export type Resource<T> = {
  /** loading: nothing to show yet. noConnection / error: nothing to show and the first read failed. */
  phase: 'loading' | 'ready' | 'noConnection' | 'error';
  data: T | null;
  savedAt: string | null;
  /** What is on screen is the phone's copy, not what the server said a moment ago. */
  fromPhone: boolean;
  refreshing: boolean;
  refreshFailed: boolean;
  /** The data are shown, but the phone could not keep a copy. */
  saveFailed: boolean;
  errorInfo: ErrorInfo | null;
  /** The data came from the server just now: changes may be made (they are not queued; that is TR-1.5). */
  canChange: boolean;
  refresh: () => void;
};

type State<T> = Omit<Resource<T>, 'refresh' | 'canChange'>;

/**
 * A server list shown the way the history is: the phone's copy at once, the server read at the same time, the copy
 * replaced only by a whole read. A storage that fails or does not answer never hides what the server said.
 */
export function useCachedResource<T>(name: string, load: (sb: SupabaseClient) => Promise<T>, store: LocalStore = localStore): Resource<T> {
  const [state, setState] = useState<State<T>>({
    phase: 'loading', data: null, savedAt: null, fromPhone: false, refreshing: false, refreshFailed: false, saveFailed: false, errorInfo: null,
  });
  const [tick, setTick] = useState(0);
  const hasData = useRef(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    const userId = currentUserId();
    const set = (patch: Partial<State<T>>) => alive && setState((s) => ({ ...s, ...patch }));
    (async () => {
      if (!sb || !userId) return set({ phase: 'error', errorInfo: describeError(null) });
      let freshShown = false;
      const copyPhase = hasData.current
        ? Promise.resolve()
        : (async () => {
            set({ phase: 'loading' });
            try {
              await withinStoreLimit((async () => {
                const c = await readCopy<T>(store, userId, name);
                if (c && alive && !freshShown) {
                  hasData.current = true;
                  set({ phase: 'ready', data: c.data, savedAt: c.savedAt, fromPhone: true });
                }
              })());
            } catch {
              // a store that cannot be read is the same as no copy
            }
          })();
      set({ refreshing: true });
      try {
        if (!isOnline()) throw new DataError('offline', true);
        const data = await withTimeout(loadRef.current(sb), READ_MS);
        if (currentUserId() !== userId) throw new DataError('signed out', false);
        const savedAt = new Date().toISOString();
        freshShown = true;
        hasData.current = true;
        set({ phase: 'ready', data, savedAt, fromPhone: false, refreshing: false, refreshFailed: false, saveFailed: false });
        await withinStoreLimit(writeCopy(store, userId, name, data, savedAt)).catch(() => set({ saveFailed: true }));
      } catch (e) {
        await copyPhase;
        const noConnection = e instanceof DataError ? e.network : true;
        if (hasData.current) set({ refreshing: false, refreshFailed: true });
        else set({ refreshing: false, phase: noConnection ? 'noConnection' : 'error', errorInfo: describeError(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick, store, name]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => onOnline(refresh), [refresh]);
  // another screen saved / archived / restored: this one is still mounted, so it must read again
  useEffect(() => onChanged((t) => (t === name || (t === 'history' && (name === 'deleted' || name === 'lastSets')) ? refresh() : undefined)), [refresh, name]);
  return { ...state, canChange: state.phase === 'ready' && !state.fromPhone && !state.refreshFailed, refresh };
}
