import { useCallback, useEffect, useRef, useState } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { localStore } from '@/platform/local-store';
import type { LocalStore } from '@/platform/local-store-types';
import { isOnline, onOnline } from '@/platform/network';

import { storedUserId } from '../domain/auth';
import { indexNames, type Detail, type ExerciseName, type HistoryRow, type NameIndex } from '../domain/history';
import { copyKey, detailName, purgeOtherUsers, readCopy, writeCopy } from './history-cache';
import { loadDetail, refreshHistory, withTimeout } from './history-client';
import { DataError } from './hevy-import-client';
import { getSupabase, SESSION_KEY } from './supabase';

export const currentUserId = (): string | null => storedUserId(authStorage.getItem(SESSION_KEY));

export type HistoryData = {
  /** loading: nothing to show yet. noConnection / error: nothing to show and the first read failed. */
  phase: 'loading' | 'ready' | 'noConnection' | 'error';
  rows: HistoryRow[];
  names: NameIndex;
  /** When the shown data were read from the server. */
  savedAt: string | null;
  /** The data on screen are the phone's copy, not what the server said a moment ago. */
  fromPhone: boolean;
  refreshing: boolean;
  /** The last try to refresh failed; the phone's copy is still shown. */
  refreshFailed: boolean;
  refresh: () => void;
};

const empty: NameIndex = new Map();
const REFRESH_MS = 30_000;
const DETAIL_MS = 20_000;

/**
 * History: the phone's copy is shown at once, and the server is read in the background; the copy is replaced only when
 * every page was read. Without a copy the first failed read is shown as "no connection" (or an error).
 */
export function useHistory(store: LocalStore = localStore): HistoryData {
  const [state, setState] = useState<Omit<HistoryData, 'refresh'>>({
    phase: 'loading', rows: [], names: empty, savedAt: null, fromPhone: false, refreshing: false, refreshFailed: false,
  });
  const [tick, setTick] = useState(0);
  const hasData = useRef(false);

  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    const userId = currentUserId();
    const set = (patch: Partial<Omit<HistoryData, 'refresh'>>) => alive && setState((s) => ({ ...s, ...patch }));
    (async () => {
      if (!sb || !userId) {
        set({ phase: 'error' });
        return;
      }
      if (!hasData.current) {
        set({ phase: 'loading' });
        try {
          await purgeOtherUsers(store, userId);
          const [h, n] = await Promise.all([readCopy<HistoryRow[]>(store, userId, 'history'), readCopy<ExerciseName[]>(store, userId, 'exercises')]);
          if (h && Array.isArray(h.data) && alive) {
            hasData.current = true;
            set({ phase: 'ready', rows: h.data, names: indexNames(n && Array.isArray(n.data) ? n.data : []), savedAt: h.savedAt, fromPhone: true });
          }
        } catch {
          // a store that cannot be read is the same as no copy
        }
      }
      set({ refreshing: true });
      try {
        if (!isOnline()) throw new DataError('offline', true);
        const fresh = await withTimeout(refreshHistory(sb, store, userId, () => new Date(), () => currentUserId() === userId), REFRESH_MS);
        hasData.current = true;
        set({ phase: 'ready', rows: fresh.rows, names: indexNames(fresh.names), savedAt: fresh.savedAt, fromPhone: false, refreshing: false, refreshFailed: false });
      } catch (e) {
        const noConnection = e instanceof DataError ? e.network : true;
        if (hasData.current) set({ refreshing: false, refreshFailed: true });
        else set({ refreshing: false, phase: noConnection ? 'noConnection' : 'error' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick, store]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => onOnline(refresh), [refresh]);
  return { ...state, refresh };
}

export type DetailState =
  | { phase: 'loading' }
  | { phase: 'ready'; detail: Detail; fromPhone: boolean; savedAt: string | null }
  /** Not opened before, and there is no connection: nothing to show (never an empty workout). */
  | { phase: 'noConnection' }
  | { phase: 'gone' }
  | { phase: 'error' };

/** One opened workout: the server's version when it can be read, else the copy from the last time it was opened. */
export function useDetail({ kind, id }: Pick<HistoryRow, 'kind' | 'id'>, store: LocalStore = localStore): DetailState & { retry: () => void } {
  const [state, setState] = useState<DetailState>({ phase: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    const userId = currentUserId();
    const set = (s: DetailState) => alive && setState(s);
    (async () => {
      if (!sb || !userId) return set({ phase: 'error' });
      let copy: Awaited<ReturnType<typeof readCopy<Detail>>> = null;
      try {
        copy = await readCopy<Detail>(store, userId, detailName(id));
      } catch {
        copy = null;
      }
      if (copy) set({ phase: 'ready', detail: copy.data, fromPhone: true, savedAt: copy.savedAt });
      try {
        if (!isOnline()) throw new DataError('offline', true);
        const detail = await withTimeout(loadDetail(sb, { kind, id }), DETAIL_MS);
        if (!detail) {
          await store.remove(copyKey(userId, detailName(id))).catch(() => undefined);
          return set({ phase: 'gone' });
        }
        const savedAt = new Date().toISOString();
        if (currentUserId() === userId) await writeCopy(store, userId, detailName(id), detail, savedAt).catch(() => undefined);
        set({ phase: 'ready', detail, fromPhone: false, savedAt });
      } catch (e) {
        if (copy) return; // the copy stays on screen, marked as the phone's
        set({ phase: (e instanceof DataError ? e.network : true) ? 'noConnection' : 'error' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [kind, id, tick, store]);
  const retry = useCallback(() => {
    setState({ phase: 'loading' });
    setTick((t) => t + 1);
  }, []);
  return { ...state, retry };
}
