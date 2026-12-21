import type { LocalStore } from '@/platform/local-store-types';

import type { Detail, HistoryRow } from '../domain/history';

/**
 * The phone's copy of the history. Rules:
 *  - kept per user id and carrying a format number: a copy of another user, or of another format, is never read (and is removed);
 *  - replaced only as a whole, after every page was read (see history-client.ts); a failed read leaves the old copy;
 *  - removed on sign-out;
 *  - it is only a copy for showing. It is NOT where unsent workouts are kept (that is the send queue of TR-1.5).
 */
export const CACHE_FORMAT = 5; // 2: exercise names carry load_kind (how a set is written); 3: and the equipment step; 4: English name and category; 5: equipment and movement
export const CACHE_PREFIX = 'train.cache.';

export type Copy<T> = { format: number; userId: string; savedAt: string; data: T };

export const copyKey = (userId: string, name: string): string => `${CACHE_PREFIX}${userId}.${name}`;
const detailPrefix = (userId: string) => copyKey(userId, 'detail.');
export const detailName = (id: string): string => `detail.${id}`;

export async function readCopy<T>(store: LocalStore, userId: string, name: string): Promise<Copy<T> | null> {
  const key = copyKey(userId, name);
  const c = await store.get<Copy<T>>(key);
  if (!c) return null;
  if (c.format !== CACHE_FORMAT || c.userId !== userId || typeof c.savedAt !== 'string' || c.data === undefined) {
    await store.remove(key);
    return null;
  }
  return c;
}

export async function writeCopy<T>(store: LocalStore, userId: string, name: string, data: T, savedAt: string): Promise<void> {
  const copy: Copy<T> = { format: CACHE_FORMAT, userId, savedAt, data };
  await store.set(copyKey(userId, name), copy);
}

/** Every copy of every user: on sign-out. */
export async function clearAllCopies(store: LocalStore): Promise<void> {
  for (const key of await store.keys(CACHE_PREFIX)) await store.remove(key);
}

/** Copies of any other user are dropped when this user opens the app. */
export async function purgeOtherUsers(store: LocalStore, userId: string): Promise<void> {
  const mine = `${CACHE_PREFIX}${userId}.`;
  for (const key of await store.keys(CACHE_PREFIX)) if (!key.startsWith(mine)) await store.remove(key);
}

/** After a refresh: an opened workout stays only if it is still in the list with the same revision (deleted or edited ones go). */
export async function pruneDetails(store: LocalStore, userId: string, rows: HistoryRow[]): Promise<void> {
  const current = new Map(rows.map((r) => [r.id, r.revision]));
  for (const key of await store.keys(detailPrefix(userId))) {
    const c = await store.get<Copy<Detail>>(key);
    const d = c?.data;
    if (!c || c.format !== CACHE_FORMAT || !d || current.get(d.id) !== d.revision) await store.remove(key);
  }
}
