import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { workoutStore, workoutStoreIsDurable } from '@/platform/local-store';
import { isOnline, onOnline } from '@/platform/network';

import type { SaveResult } from '../domain/save-flow';
import { mayBeAuthRefusal, type StoredWorkout } from '../domain/workout-record';
import { useAuthOptional } from './auth';
import { notifyChanged } from './data-changed';
import { ensureExercises } from './custom-exercise';
import { saveWorkout } from './routines-client';
import { withSaveLimit } from './save-limit';
import { getSupabase } from './supabase';
import { DataError } from './hevy-import-client';
import { currentUserId } from './use-history';
import { onWorkouts } from './workout-changes';
import { createWorkoutRepo, type WorkoutRepo } from './workout-store';
import { retryRejected, sendAll, type SendFn } from './workout-sync';

export type Trouble = 'network' | 'auth' | 'schema';

export type WorkoutsState = {
  /** The first read of the phone's storage has finished. Until then `active` is not known. */
  ready: boolean;
  userId: string | null;
  repo: WorkoutRepo | null;
  /** The drafts of finished workouts being edited (kept apart from the workout in progress). */
  drafts: WorkoutRepo | null;
  edits: StoredWorkout[];
  /** The workout in progress, or null. Taken from the storage, so it is right after a reload too. */
  active: StoredWorkout | null;
  /** Finished, not yet on the server (waiting, or refused by the server). */
  unsent: StoredWorkout[];
  /** Records written by a newer version of the app: counted, never touched. */
  unreadable: number;
  /** Cancelled with ticked sets, kept 7 days. */
  cancelled: StoredWorkout[];
  sending: boolean;
  trouble: Record<string, Trouble>;
  durable: boolean;
  /** The storage could not be read (not "no workouts"). */
  storageFailed: boolean;
  /** The server refused the saved session: the workouts stay and can be recorded, but cannot be sent until the owner signs in again. */
  needsSignIn: boolean;
  /** Read the phone's storage again. */
  reload: () => void;
  sendNow: () => Promise<void>;
  retry: (id: string) => Promise<void>;
};

const Ctx = createContext<WorkoutsState | null>(null);

const realSend = (sb: NonNullable<ReturnType<typeof getSupabase>>, userId: string): SendFn => async (p, exercises) => {
  try {
    return await withSaveLimit((async () => {
      await ensureExercises(sb, userId, exercises); // own exercises first: the workout points at them
      return (await saveWorkout(sb, p)) as SaveResult;
    })());
  } catch (e) {
    // 42501 / 28000 / 401 mean "sign in again" only when no valid session is left; with one they are the server's own "no"
    if (e instanceof DataError && mayBeAuthRefusal(e)) {
      const lost = await sb.auth.getSession().then((r) => !r.data.session, () => false);
      if (lost) throw new DataError(e.message, false, e.code, e.status, true);
    }
    throw e;
  }
};

/** Keeps the list of workouts that live on the phone, and sends the finished ones. Lives below the sign-in gate. */
export function WorkoutsProvider({ children, userIdOverride, sendOverride }: { children: ReactNode; userIdOverride?: string | null; sendOverride?: SendFn | null }) {
  const auth = useAuthOptional();
  const status = auth?.status;
  const needsSignIn = status === 'needsSignIn';
  const userId = useMemo(() => userIdOverride ?? currentUserId() ?? (process.env.EXPO_PUBLIC_TEST_HARNESS === '1' ? 'diagnostic' : null), [userIdOverride, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const repo = useMemo(() => (userId ? createWorkoutRepo(workoutStore, userId) : null), [userId]);
  const drafts = useMemo(() => (userId ? createWorkoutRepo(workoutStore, userId, undefined, undefined, 'e') : null), [userId]);
  const [state, setState] = useState<Pick<WorkoutsState, 'ready' | 'active' | 'unsent' | 'unreadable' | 'cancelled' | 'storageFailed' | 'edits'>>({
    ready: false, active: null, unsent: [], unreadable: 0, cancelled: [], storageFailed: false, edits: [],
  });
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<Record<string, Trouble>>({});
  const attempted = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!repo) {
        if (alive) setState({ ready: true, active: null, unsent: [], unreadable: 0, cancelled: [], storageFailed: false, edits: [] });
        return;
      }
      try {
        await repo.purgeCancelled().catch(() => 0); // cancelled ones older than 7 days go when the app opens
        const listed = await repo.list();
        const recs = listed.flatMap((l) => (l.kind === 'ok' ? [l.record] : []));
        const edits = drafts ? (await drafts.records().catch(() => [])).filter((r) => r.phase === 'editing') : [];
        if (!alive) return;
        setState({
          ready: true,
          storageFailed: false,
          active: recs.filter((r) => r.phase === 'active').sort((x, y) => y.startedAt.localeCompare(x.startedAt))[0] ?? null,
          unsent: recs.filter((r) => r.phase === 'finished').sort((x, y) => (x.endedAt ?? '').localeCompare(y.endedAt ?? '')),
          unreadable: listed.filter((l) => l.kind !== 'ok').length,
          cancelled: recs.filter((r) => r.phase === 'cancelled'),
          edits,
        });
      } catch {
        // the storage did not answer: say so, never "no workouts"
        if (alive) setState((st) => ({ ...st, ready: true, storageFailed: true }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [repo, drafts, tick]);
  useEffect(() => onWorkouts(refresh), [refresh]);

  const sendNow = useCallback(async () => {
    const sb = getSupabase();
    const send = sendOverride ?? (sb && userId ? realSend(sb, userId) : null);
    if (!repo || !userId || !send) return;
    if (needsSignIn) return; // the saved session was refused: nothing is tried until the owner signs in again; the workouts stay
    if (!isOnline()) {
      setTrouble((t) => ({ ...t, ...Object.fromEntries(state.unsent.filter((u) => u.send?.status === 'waiting').map((u) => [u.id, 'network' as Trouble])) }));
      return;
    }
    setSending(true);
    try {
      const out = await sendAll(repo, userId, send);
      const next: Record<string, Trouble> = {};
      for (const o of out) if (o.outcome === 'later' && o.why) next[o.id] = o.why;
      if (alive.current) setTrouble(next);
      if (out.some((o) => o.outcome === 'sent')) notifyChanged('history'); // the history screen stays mounted: it must read again
    } finally {
      if (alive.current) setSending(false);
      refresh();
    }
  }, [repo, userId, refresh, sendOverride, state.unsent, needsSignIn]);

  const retry = useCallback(async (id: string) => {
    const rec = state.unsent.find((u) => u.id === id);
    if (!repo || !rec) return;
    await retryRejected(repo, rec);
    refresh();
    await sendNow();
  }, [repo, state.unsent, refresh, sendNow]);

  // A workout the screen has not tried yet is sent at once; then on "online", on coming back to the app, and every minute.
  const sendRef = useRef(sendNow);
  useEffect(() => {
    sendRef.current = sendNow;
  });
  useEffect(() => {
    const fresh = state.unsent.filter((u) => u.send?.status === 'waiting' && !attempted.current.has(u.id));
    if (fresh.length === 0) return;
    fresh.forEach((u) => attempted.current.add(u.id));
    void sendRef.current();
  }, [state.unsent]);
  // signed in again: what waited is sent now
  useEffect(() => {
    if (status === 'signedIn') void sendRef.current();
  }, [status]);
  useEffect(() => {
    const go = () => void sendRef.current();
    const offOnline = onOnline(go);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') go();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(go, 60_000);
    return () => {
      offOnline();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);

  const value = useMemo<WorkoutsState>(
    () => ({ ...state, userId, repo, drafts, sending, trouble, durable: workoutStoreIsDurable, needsSignIn, reload: refresh, sendNow, retry }),
    [state, userId, repo, drafts, sending, trouble, needsSignIn, refresh, sendNow, retry],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkoutsOptional(): WorkoutsState | null {
  return useContext(Ctx);
}

export function useWorkouts(): WorkoutsState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkouts must be used inside WorkoutsProvider');
  return v;
}
