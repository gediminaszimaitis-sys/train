import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { workoutStore, workoutStoreIsDurable } from '@/platform/local-store';
import { isOnline, onOnline } from '@/platform/network';

import {
  applyAnswer, dropChain, emptyQueue, enqueue, keepMine as keepMineIn, markFailed, markSent, retryFailed, routineChain, sendable, settingsChain,
  cardioChain, suggestionChain, workoutChain, type ArchivePayload, type CardioPayload, type DeletePayload, type Entry, type QueueDoc, type DecidePayload, type SuggestPayload,
} from '../domain/change-queue';
import type { CardioRecord } from '../domain/cardio';
import type { SuggestionRecord } from '../domain/suggestion-flow';
import { toPayload as settingsPayload, type SettingsDraft } from '../domain/exercise-settings';
import { describeError } from '../domain/db-error';
import { newId } from '../domain/ids';
import { toPayload as routinePayload, type RoutineDraft } from '../domain/routines';
import type { SaveResult } from '../domain/save-flow';
import { mayBeAuthRefusal } from '../domain/workout-record';
import { createQueueRepo, type QueueRepo } from './change-queue-store';
import { notifyChanged, type Topic } from './data-changed';
import { DataError } from './hevy-import-client';
import { decideSuggestion, saveSuggestion } from './suggestion-client';
import { saveCardio, saveRoutine, saveSettings, setCardioDeleted, setRoutineArchived, setWorkoutDeleted } from './routines-client';
import { withSaveLimit } from './save-limit';
import { getSupabase } from './supabase';
import { useAuthOptional } from './auth';
import { currentUserId } from './use-history';

export type Enqueued = 'queued' | 'replaced' | 'blocked' | 'storageFailed';

export type ChangeQueueState = {
  ready: boolean;
  doc: QueueDoc;
  sending: boolean;
  durable: boolean;
  /** Put a routine edit (or a new routine) in the queue. `serverRevision`: what the last list read said (null: not on the server). */
  enqueueRoutine: (d: RoutineDraft, serverRevision: number | null) => Promise<Enqueued>;
  enqueueArchive: (routineId: string, archived: boolean, serverRevision: number) => Promise<Enqueued>;
  enqueueSettings: (d: SettingsDraft, serverRevision: number | null) => Promise<Enqueued>;
  /** A new cardio record (`serverRevision: null`) or a change to one that is on the server. */
  enqueueCardio: (record: CardioRecord, serverRevision: number | null, label: string) => Promise<Enqueued>;
  /** Delete (`deleted: true`) or restore a finished workout or a cardio record. `label`: name and date, shown while it waits. */
  enqueueDelete: (kind: 'workout' | 'cardio', id: string, deleted: boolean, serverRevision: number, label: string) => Promise<Enqueued>;
  /**
   * The owner's decision about a weight suggestion, written on the phone first. A suggestion that the server does not have yet is
   * written (`open: null`) and then decided; one that it has but nobody decided (`open`: its revision) is only decided.
   */
  enqueueSuggestionDecision: (input: { record: SuggestionRecord; open: { revision: number } | null; decision: 'accept' | 'edit' | 'reject'; finalWeightKg?: number | null; finalReps?: number[]; label: string }) => Promise<Enqueued>;
  flush: () => Promise<void>;
  /** The owner's choices in a conflict or after a refusal. */
  keepMine: (id: string) => Promise<void>;
  keepTheirs: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
};

const Ctx = createContext<ChangeQueueState | null>(null);
const topicOf = (e: Entry): Topic => (e.kind === 'suggest' || e.kind === 'decide' ? 'suggestions' : e.kind === 'settings' ? 'settings' : e.kind === 'wdelete' || e.kind === 'cdelete' || e.kind === 'cardio' ? 'history' : 'routines');

async function sendEntry(sb: NonNullable<ReturnType<typeof getSupabase>>, e: Entry): Promise<SaveResult> {
  if (e.kind === 'suggest') return saveSuggestion(sb, e.payload);
  if (e.kind === 'decide') return decideSuggestion(sb, e.payload);
  if (e.kind === 'settings') return saveSettings(sb, e.payload as Parameters<typeof saveSettings>[1]);
  if (e.kind === 'cardio') return saveCardio(sb, e.payload);
  if (e.kind === 'wdelete' || e.kind === 'cdelete') {
    const p = e.payload as DeletePayload;
    return (e.kind === 'wdelete' ? setWorkoutDeleted : setCardioDeleted)(sb, p.id, p.base_revision, p.change_id, p.deleted);
  }
  if (e.kind === 'archive') {
    const p = e.payload as ArchivePayload;
    return setRoutineArchived(sb, p.id, p.base_revision, p.change_id, p.archived);
  }
  return saveRoutine(sb, e.payload as Parameters<typeof saveRoutine>[1]);
}

/** Sends the queue of routine and settings changes: when something is added, when the connection returns, when the app is opened, every 15 s. */
export function ChangeQueueProvider({ children, userIdOverride }: { children: ReactNode; userIdOverride?: string | null }) {
  const auth = useAuthOptional();
  const status = auth?.status;
  const userId = useMemo(() => userIdOverride ?? currentUserId(), [userIdOverride, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const repo: QueueRepo | null = useMemo(() => (userId ? createQueueRepo(workoutStore, userId) : null), [userId]);
  const [doc, setDoc] = useState<QueueDoc>(emptyQueue());
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const flushing = useRef(false);
  const again = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!repo) return setReady(true);
    try {
      const q = await repo.read();
      if (alive.current) setDoc(q);
    } catch {
      // the storage did not answer: what is shown stays as it was
    }
    if (alive.current) setReady(true);
  }, [repo]);
  useEffect(() => {
    // not directly in the effect body: the first read is asynchronous anyway
    const t = setTimeout(() => void reload(), 0);
    return () => clearTimeout(t);
  }, [reload]);

  const mutate = useCallback(async (fn: (q: QueueDoc) => QueueDoc): Promise<QueueDoc | null> => {
    if (!repo) return null;
    try {
      const q = await repo.mutate(fn);
      if (alive.current) setDoc(q);
      return q;
    } catch {
      return null;
    }
  }, [repo]);

  const flush = useCallback(async () => {
    const sb = getSupabase();
    if (!repo || !sb) return;
    if (flushing.current) {
      again.current = true;
      return;
    }
    flushing.current = true;
    if (alive.current) setSending(true);
    try {
      do {
        again.current = false;
        if (!isOnline()) break;
        const tried = new Set<string>();
        for (let guard = 0; guard < 500; guard++) {
          const q = await repo.read();
          if (alive.current) setDoc(q);
          const todo = sendable(q).find((e) => !tried.has(e.id));
          if (!todo) break;
          tried.add(todo.id);
          await mutate((cur) => markSent(cur, todo.id));
          let answer: SaveResult;
          try {
            answer = await withSaveLimit(sendEntry(sb, todo));
          } catch (e) {
            const network = !(e instanceof DataError) || e.network || mayBeAuthRefusal(e);
            if (network) break; // no answer: it stays "sent" and goes again exactly as it was
            await mutate((cur) => markFailed(cur, todo.id, describeError(e).code));
            continue;
          }
          await mutate((cur) => applyAnswer(cur, todo.id, answer, newId).queue);
          notifyChanged(topicOf(todo));
        }
      } while (again.current);
    } finally {
      flushing.current = false;
      if (alive.current) setSending(false);
    }
  }, [repo, mutate]);

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  // the queue is sent when the app opens (or the user signs in), when the connection returns, on return to the app, and every 15 s
  useEffect(() => {
    if (!ready || status === 'needsSignIn') return;
    void flushRef.current();
  }, [ready, status]);
  useEffect(() => {
    const go = () => void flushRef.current();
    const offOnline = onOnline(go);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') go();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(go, 15_000);
    return () => {
      offOnline();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);

  const add = useCallback(async (input: Omit<Parameters<typeof enqueue>[1], 'createdAt' | 'newId'>): Promise<Enqueued> => {
    let result: ReturnType<typeof enqueue> | null = null;
    const q = await mutate((cur) => {
      result = enqueue(cur, { ...input, createdAt: new Date().toISOString(), newId });
      return result.taken ? result.queue : cur;
    });
    if (!q || !result) return 'storageFailed';
    const r = result as ReturnType<typeof enqueue>;
    if (!r.taken) return 'blocked';
    void flushRef.current();
    return r.replaced ? 'replaced' : 'queued';
  }, [mutate]);

  const enqueueRoutine = useCallback((d: RoutineDraft, serverRevision: number | null) =>
    add({ kind: 'routine', chain: routineChain(d.id), target: d.id, serverRevision, make: (base, changeId) => routinePayload({ ...d, baseRevision: base, changeId, pending: null }) }), [add]);
  const enqueueArchive = useCallback((routineId: string, archived: boolean, serverRevision: number) =>
    add({ kind: 'archive', chain: routineChain(routineId), target: routineId, serverRevision,
      make: (base, changeId): ArchivePayload => ({ id: routineId, change_id: changeId, base_revision: base as number, archived }) }), [add]);
  const enqueueCardio = useCallback((record: CardioRecord, serverRevision: number | null, label: string) =>
    add({ kind: 'cardio', chain: cardioChain(record.id), target: record.id, label, serverRevision,
      make: (base, changeId): CardioPayload => ({ change_id: changeId, base_revision: base, cardio: record }) }), [add]);
  const enqueueDelete = useCallback((kind: 'workout' | 'cardio', id: string, deleted: boolean, serverRevision: number, label: string) =>
    add({ kind: kind === 'workout' ? 'wdelete' : 'cdelete', chain: kind === 'workout' ? workoutChain(id) : cardioChain(id), target: id, label, serverRevision,
      make: (base, changeId): DeletePayload => ({ id, change_id: changeId, base_revision: base as number, deleted }) }), [add]);
  const enqueueSettings = useCallback((d: SettingsDraft, serverRevision: number | null) =>
    add({ kind: 'settings', chain: settingsChain(d.exerciseId), target: d.exerciseId, serverRevision,
      make: (base, changeId) => settingsPayload({ ...d, baseRevision: base, changeId, pending: null }) }), [add]);

  const enqueueSuggestionDecision = useCallback<ChangeQueueState['enqueueSuggestionDecision']>(async ({ record, open, decision, finalWeightKg, finalReps, label }) => {
    const chain = suggestionChain(record.id);
    if (!open) {
      const first = await add({ kind: 'suggest', chain, target: record.id, label, serverRevision: null,
        make: (_base, changeId): SuggestPayload => ({ change_id: changeId, base_revision: null, suggestion: record }) });
      if (first !== 'queued') return first;
    }
    return add({ kind: 'decide', chain, target: record.id, label, serverRevision: open ? open.revision : 1,
      make: (base, changeId): DecidePayload => ({
        id: record.id, change_id: changeId, base_revision: base as number, decision,
        ...(decision === 'edit' ? { final_weight_kg: finalWeightKg ?? null, final_reps: finalReps ?? [] } : {}),
      }) });
  }, [add]);

  const keepMine = useCallback(async (id: string) => {
    await mutate((cur) => keepMineIn(cur, id, newId));
    await flush();
  }, [mutate, flush]);
  const keepTheirs = useCallback(async (id: string) => {
    let topic: Topic = 'routines';
    await mutate((cur) => {
      const e = cur.entries.find((x) => x.id === id);
      if (e) topic = topicOf(e);
      return e ? dropChain(cur, e.chain) : cur;
    });
    notifyChanged(topic);
  }, [mutate]);
  const retry = useCallback(async (id: string) => {
    await mutate((cur) => retryFailed(cur, id));
    await flush();
  }, [mutate, flush]);

  const value = useMemo<ChangeQueueState>(
    () => ({ ready, doc, sending, durable: workoutStoreIsDurable, enqueueRoutine, enqueueArchive, enqueueSettings, enqueueCardio, enqueueDelete, enqueueSuggestionDecision, flush, keepMine, keepTheirs, retry }),
    [ready, doc, sending, enqueueRoutine, enqueueArchive, enqueueSettings, enqueueCardio, enqueueDelete, enqueueSuggestionDecision, flush, keepMine, keepTheirs, retry],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChangeQueue(): ChangeQueueState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useChangeQueue must be used inside ChangeQueueProvider');
  return v;
}
export const useChangeQueueOptional = (): ChangeQueueState | null => useContext(Ctx);
