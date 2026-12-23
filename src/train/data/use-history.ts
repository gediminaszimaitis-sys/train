import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { localStore } from '@/platform/local-store';
import type { LocalStore } from '@/platform/local-store-types';
import { withinStoreLimit } from '@/platform/store-limit';
import { isOnline, onOnline } from '@/platform/network';

import { storedUserId } from '../domain/auth';
import { describeError, type ErrorInfo } from '../domain/db-error';
import { indexNames, type Detail, type ExerciseName, type HistoryRow, type NameIndex } from '../domain/history';
import { overlayCardioRows } from '../domain/cardio-overlay';
import { hideDeleted } from '../domain/deleted';
import { useChangeQueueOptional } from './change-queue';
import { onChanged } from './data-changed';
import { copyKey, detailName, purgeOtherUsers, readCopy, writeCopy } from './history-cache';
import { loadDetail, refreshHistory, withTimeout } from './history-client';
import { DataError } from './hevy-import-client';
import { rememberedUserId, rememberUserId } from './last-user';
import { getSupabase, SESSION_KEY } from './supabase';

/**
 * The signed-in user, from the saved session (no network call). When the server has refused the session the key is gone:
 * the user who last signed in on this phone is still the one whose data the phone shows (see last-user.ts).
 */
export const currentUserId = (): string | null => {
  const id = storedUserId(authStorage.getItem(SESSION_KEY));
  if (id) {
    rememberUserId(id);
    return id;
  }
  return rememberedUserId();
};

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
  /** Set when the phase is `error`. */
  errorInfo: ErrorInfo | null;
  /** The last try to refresh failed; the phone's copy is still shown. */
  refreshFailed: boolean;
  /** The data are shown, but the phone could not keep a copy of them. */
  saveFailed: boolean;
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
    phase: 'loading', rows: [], names: empty, savedAt: null, fromPhone: false, refreshing: false, errorInfo: null, refreshFailed: false, saveFailed: false,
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
      // The phone's copy and the server are asked at the same time: a storage that does not answer must not hold the server back.
      let freshShown = false;
      const copyPhase = hasData.current
        ? Promise.resolve()
        : (async () => {
            set({ phase: 'loading' });
            try {
              await withinStoreLimit((async () => {
                await purgeOtherUsers(store, userId);
                const [h, n] = await Promise.all([readCopy<HistoryRow[]>(store, userId, 'history'), readCopy<ExerciseName[]>(store, userId, 'exercises')]);
                if (h && Array.isArray(h.data) && alive && !freshShown) {
                  hasData.current = true;
                  set({ phase: 'ready', rows: h.data, names: indexNames(n && Array.isArray(n.data) ? n.data : []), savedAt: h.savedAt, fromPhone: true });
                }
              })());
            } catch {
              // a store that cannot be read is the same as no copy
            }
          })();
      set({ refreshing: true });
      try {
        if (!isOnline()) throw new DataError('offline', true);
        const show = (f: { rows: HistoryRow[]; names: ExerciseName[]; savedAt: string }) => {
          freshShown = true;
          hasData.current = true;
          set({ phase: 'ready', rows: f.rows, names: indexNames(f.names), savedAt: f.savedAt, fromPhone: false, refreshing: false, refreshFailed: false, saveFailed: false });
        };
        const fresh = await withTimeout(refreshHistory(sb, store, userId, () => new Date(), () => currentUserId() === userId, show), REFRESH_MS);
        if (!fresh.saved) set({ saveFailed: true });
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
  }, [tick, store]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => onOnline(refresh), [refresh]);
  useEffect(() => onChanged((t) => (t === 'history' ? refresh() : undefined)), [refresh]);
  // what waits to be deleted is already gone from the list (also without a connection)
  const queue = useChangeQueueOptional();
  const rows = useMemo(() => (queue ? hideDeleted(overlayCardioRows(state.rows, queue.doc), queue.doc) : state.rows), [state.rows, queue]);
  return { ...state, rows, refresh };
}

export type DetailState =
  | { phase: 'loading' }
  | { phase: 'ready'; detail: Detail; fromPhone: boolean; savedAt: string | null; saveFailed: boolean }
  /** Not opened before, and there is no connection: nothing to show (never an empty workout). */
  | { phase: 'noConnection' }
  | { phase: 'gone' }
  | { phase: 'error'; info: ErrorInfo };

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
      if (!sb || !userId) return set({ phase: 'error', info: describeError(null) });
      // The copy and the server are asked together; a storage that does not answer must not hold the server back.
      let serverDone = false;
      const copyP = withinStoreLimit(readCopy<Detail>(store, userId, detailName(id))).catch(() => null);
      void copyP.then((c) => {
        if (c && !serverDone) set({ phase: 'ready', detail: c.data, fromPhone: true, savedAt: c.savedAt, saveFailed: false });
      });
      try {
        if (!isOnline()) throw new DataError('offline', true);
        const detail = await withTimeout(loadDetail(sb, { kind, id }), DETAIL_MS);
        serverDone = true;
        if (!detail) {
          await withinStoreLimit(store.remove(copyKey(userId, detailName(id)))).catch(() => undefined);
          return set({ phase: 'gone' });
        }
        const savedAt = new Date().toISOString();
        set({ phase: 'ready', detail, fromPhone: false, savedAt, saveFailed: false });
        if (currentUserId() === userId) {
          await withinStoreLimit(writeCopy(store, userId, detailName(id), detail, savedAt)).catch(() => set({ phase: 'ready', detail, fromPhone: false, savedAt, saveFailed: true }));
        }
      } catch (e) {
        serverDone = true;
        const copy = await copyP;
        if (copy) return set({ phase: 'ready', detail: copy.data, fromPhone: true, savedAt: copy.savedAt, saveFailed: false }); // the copy stays on screen, marked as the phone's
        set((e instanceof DataError ? e.network : true) ? { phase: 'noConnection' } : { phase: 'error', info: describeError(e) });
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
  // A change that reached the server (the queue says so) is read again without blanking what is on screen.
  useEffect(() => onChanged((t) => (t === 'history' ? setTick((x) => x + 1) : undefined)), []);
  return { ...state, retry };
}
