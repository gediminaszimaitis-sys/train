import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { acquireExclusive, onExclusiveLost, type Hold } from '@/platform/exclusive';
import { requestPersist, type PersistResult } from '@/platform/persist';

import { emptyQueue } from '../domain/change-queue';
import { withoutDeleted } from '../domain/deleted';
import { useChangeQueueOptional } from './change-queue';
import { groupServerRows, lastFromWorkouts, mergeLast, type LastRow, type LastTime } from '../domain/last-times';
import { newWorkout, type StoredExercise, type StoredWorkout } from '../domain/workout-record';
import { localStore } from '@/platform/local-store';
import { prefetchCards } from './exercise-card-client';
import { loadCardioStarts, loadLastSets } from './last-sets-client';
import { latestStartByExercise } from '../domain/exercise-names';
import { currentUserId } from './use-history';
import { rememberOrder } from './use-exercise-order';
import { useCachedResource, type Resource } from './use-cached-resource';
import { WorkoutSession } from './workout-session';
import { restoreWorkout, type Moved } from './workout-store';
import { useWorkouts } from './workouts';

export type StartSpec = { name: string; routineId: string | null; exercises: StoredExercise[]; /** Cardio of the routine: each becomes a cardio card. */ cardio?: { exerciseId: string; name?: string }[] };
/** `blocked_*`: nothing is started because what is recorded could not be kept on the phone. */
export type StartOutcome = 'ok' | 'active_exists' | 'blocked_broken' | 'blocked_not_durable' | 'failed';

export type LiveState = {
  /** The workout in progress that THIS window is changing, or null. */
  session: WorkoutSession | null;
  /** Another window of the app holds the workout in progress. */
  otherWindow: boolean;
  /** This window held it and another one took it over. */
  lost: boolean;
  persist: PersistResult | null;
  /** The workout this window finished a moment ago (for the closing screen). */
  justFinished: StoredWorkout | null;
  /** The previous workout of every exercise: the server's numbers, newer ones from this phone's unsent workouts on top. */
  last: Map<string, LastTime>;
  lastPhase: Resource<LastRow[]>['phase'];
  start: (spec: StartSpec) => Promise<StartOutcome>;
  takeOver: () => void;
  reopen: () => void;
  finish: (endedAt: Date) => Promise<Moved>;
  cancel: () => Promise<Moved>;
  restore: (rec: StoredWorkout) => Promise<boolean>;
  dismissDone: () => void;
};

const Ctx = createContext<LiveState | null>(null);
const START_MS = 8000;

/**
 * Holds the workout in progress for this window: takes it from the phone's storage when the app opens, keeps the
 * one-window-only lock, and keeps the previous workouts' numbers ready (downloaded in advance, kept for offline).
 */
const EMPTY_QUEUE = emptyQueue();

export function LiveWorkoutProvider({ children }: { children: ReactNode }) {
  const ws = useWorkouts();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [otherWindow, setOtherWindow] = useState(false);
  const [lost, setLost] = useState(false);
  const [persist, setPersist] = useState<PersistResult | null>(null);
  const [justFinished, setJustFinished] = useState<StoredWorkout | null>(null);
  const hold = useRef<Hold | null>(null);
  const attachedId = useRef<string | null>(null);
  const ended = useRef(new Set<string>());
  const sessionRef = useRef<WorkoutSession | null>(null);
  const repo = ws.repo;
  const queueDoc = useChangeQueueOptional()?.doc ?? EMPTY_QUEUE;

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const attach = useCallback(async (id: string, steal = false): Promise<void> => {
    if (!repo || attachedId.current === id || ended.current.has(id)) return;
    attachedId.current = id;
    const fresh = await repo.get(id).catch(() => null);
    if (!fresh || fresh.phase !== 'active') {
      attachedId.current = null;
      return;
    }
    const h = await acquireExclusive('train-workout-' + id, { steal });
    if (!h) {
      attachedId.current = null;
      setOtherWindow(true);
      return;
    }
    hold.current = h;
    setOtherWindow(false);
    setLost(false);
    setSession(new WorkoutSession(repo, fresh));
  }, [repo]);

  // The workout in progress is taken from the storage when the app opens (and after a reload).
  useEffect(() => {
    if (!ws.ready || !ws.active || session || otherWindow || lost) return;
    const id = ws.active.id;
    const t = setTimeout(() => void attach(id), 0);
    return () => clearTimeout(t);
  }, [ws.ready, ws.active, session, otherWindow, lost, attach]);

  useEffect(() => {
    if (!session) return;
    const id = session.stored.id;
    return onExclusiveLost('train-workout-' + id, () => {
      session.close();
      attachedId.current = null;
      hold.current = null;
      setSession(null);
      setLost(true);
    });
  }, [session]);

  const detach = useCallback((id: string) => {
    ended.current.add(id);
    attachedId.current = null;
    hold.current?.release();
    hold.current = null;
    setSession(null);
    ws.reload();
  }, [ws]);

  const start = useCallback(async (spec: StartSpec): Promise<StartOutcome> => {
    if (!repo || !ws.userId) return 'failed';
    if (ws.storageFailed) return 'blocked_broken';
    if (!ws.durable) return 'blocked_not_durable';
    const w = newWorkout({ userId: ws.userId, name: spec.name, routineId: spec.routineId, now: new Date(), exercises: spec.exercises, cardio: spec.cardio });
    void requestPersist().then(setPersist);
    try {
      const r = await Promise.race([
        repo.start(w),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('storage does not answer')), START_MS)),
      ]);
      if (!r.ok) {
        if (r.current) await attach(r.current.id);
        return 'active_exists';
      }
      setJustFinished(null);
      await attach(r.record.id);
      ws.reload();
      return 'ok';
    } catch {
      return 'failed';
    }
  }, [repo, ws, attach]);

  const finish = useCallback(async (endedAt: Date): Promise<Moved> => {
    const s = sessionRef.current;
    if (!s) return { ok: false, reason: 'invalid' };
    const r = await s.finish(endedAt);
    if (r.ok) {
      setJustFinished(r.record);
      detach(r.record.id);
    }
    return r;
  }, [detach]);

  const cancel = useCallback(async (): Promise<Moved> => {
    const s = sessionRef.current;
    if (!s) return { ok: false, reason: 'invalid' };
    const r = await s.cancel(new Date());
    if (r.ok) detach(r.record.id);
    return r;
  }, [detach]);

  const restore = useCallback(async (rec: StoredWorkout): Promise<boolean> => {
    if (!repo) return false;
    const r = await restoreWorkout(repo, rec).catch(() => null);
    if (!r || !r.ok) return false;
    ended.current.delete(rec.id);
    setJustFinished(null);
    await attach(rec.id);
    ws.reload();
    return true;
  }, [repo, attach, ws]);

  const takeOver = useCallback(() => {
    if (ws.active) void attach(ws.active.id, true);
  }, [ws.active, attach]);
  const reopen = useCallback(() => {
    setLost(false);
    attachedId.current = null;
  }, []);

  // The previous numbers of every exercise are read in advance and kept on the phone (offline). A finished workout that is
  // not on the server yet is newer than them.
  const lastRes = useCachedResource<LastRow[]>('lastSets', loadLastAndKeepCards);
  const refreshLast = lastRes.refresh;
  const unsentCount = ws.unsent.length;
  const seenUnsent = useRef(unsentCount);
  useEffect(() => {
    if (seenUnsent.current !== unsentCount) {
      seenUnsent.current = unsentCount;
      refreshLast(); // a workout was sent (or finished): the server's numbers may have moved
    }
  }, [unsentCount, refreshLast]);
  const last = useMemo(
    () => mergeLast(groupServerRows(withoutDeleted(lastRes.data ?? [], queueDoc)), lastFromWorkouts(ws.unsent), ws.unsent),
    [lastRes.data, ws.unsent, queueDoc],
  );

  const value = useMemo<LiveState>(() => ({
    session, otherWindow, lost, persist, justFinished, last, lastPhase: lastRes.phase,
    start, takeOver, reopen, finish, cancel, restore, dismissDone: () => setJustFinished(null),
  }), [session, otherWindow, lost, persist, justFinished, last, lastRes.phase, start, takeOver, reopen, finish, cancel, restore]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): LiveState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLive must be used inside LiveWorkoutProvider');
  return v;
}
export const useLiveOptional = (): LiveState | null => useContext(Ctx);

/**
 * The previous numbers of every exercise done so far; the cards of those exercises are kept on the phone too (best effort,
 * in the background), so they open without a connection.
 */
async function loadLastAndKeepCards(sb: SupabaseClient): Promise<LastRow[]> {
  const rows = (await loadLastSets(sb)) as LastRow[];
  const userId = currentUserId();
  if (userId) {
    // cardio is read apart (best effort: without it the order still has the sets)
    void loadCardioStarts(sb).catch(() => []).then((cardio) => rememberOrder(userId, 'last', latestStartByExercise([...rows, ...cardio])));
  }
  if (userId) void prefetchCards(sb, localStore, userId, rows.map((r) => r.exercise_id), new Date().toISOString()).catch(() => undefined);
  return rows;
}
