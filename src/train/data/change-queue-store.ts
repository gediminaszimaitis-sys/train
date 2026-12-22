import type { LocalStore } from '@/platform/local-store-types';

import { emptyQueue, type QueueDoc } from '../domain/change-queue';

/**
 * The phone's own queue of changes to routines and exercise settings, in the same durable database as the workouts.
 * One document per user, changed in ONE step (read and write together), so two windows never overwrite each other.
 * Nothing leaves it except an answer from the server or the owner's own choice.
 */
export const queueKey = (userId: string): string => `q.${userId}`;

const valid = (v: unknown): v is QueueDoc => {
  const d = v as QueueDoc | null;
  return !!d && d.format === 1 && Array.isArray(d.entries) && typeof d.known === 'object' && d.known !== null;
};

export type QueueRepo = ReturnType<typeof createQueueRepo>;

export function createQueueRepo(store: LocalStore, userId: string) {
  const key = queueKey(userId);
  return {
    async read(): Promise<QueueDoc> {
      const v = await store.get<unknown>(key);
      return valid(v) ? v : emptyQueue();
    },
    /** `fn` returns the next queue, or the same object to leave it as it is. Answers what is stored now. */
    async mutate(fn: (q: QueueDoc) => QueueDoc): Promise<QueueDoc> {
      const r = await store.update<unknown>(key, (cur) => {
        const q = valid(cur) ? cur : emptyQueue();
        const next = fn(q);
        return next === q ? undefined : next;
      });
      return valid(r.value) ? r.value : emptyQueue();
    },
  };
}
