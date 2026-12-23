import type { LocalStore } from '@/platform/local-store-types';

import { newId } from '../domain/ids';
import { notifyWorkouts } from './workout-changes';
import {
  cancelRecord, cancelledExpired, checkFinish, finishRecord, readRecord, restoreRecord, type FinishCheck, type StoredWorkout,
} from '../domain/workout-record';

/**
 * The workout in progress and the finished ones that the server does not have yet, in the phone's own database.
 * Everything is kept per user: another user, or a sign-in that ran out, never sees or removes these.
 * Nothing here deletes a workout on its own except `purgeCancelled` (cancelled ones, after 7 days) and `remove`
 * (called only after the server has said it has the workout).
 */
export type Listed =
  | { kind: 'ok'; record: StoredWorkout }
  /** A newer version of the app wrote it. It is counted and shown, and left exactly as it is. */
  | { kind: 'newer'; key: string; format: number }
  | { kind: 'broken'; key: string };

export type WriteResult = { ok: true; record: StoredWorkout } | { ok: false; reason: 'stale'; current: StoredWorkout | null };

const activeKey = (userId: string) => `a.${userId}`;

export type WorkoutRepo = ReturnType<typeof createWorkoutRepo>;

/**
 * `prefix` 'w' = the workouts of the workout screen and the unsent list; 'e' = the drafts of finished workouts that are
 * being edited. They are kept apart, so an edit never touches the workout in progress and the other way round.
 */
export function createWorkoutRepo(store: LocalStore, userId: string, now: () => Date = () => new Date(), notify: () => void = notifyWorkouts, prefix: 'w' | 'e' = 'w') {
  const keyOf = (_userId: string, id: string) => `${prefix}.${userId}.${id}`;
  const readOk = (raw: unknown): StoredWorkout | null => {
    const r = readRecord(raw);
    return r.kind === 'ok' && r.record.userId === userId ? r.record : null;
  };

  async function list(): Promise<Listed[]> {
    const keys = await store.keys(`${prefix}.${userId}.`);
    const out: Listed[] = [];
    for (const key of keys) {
      const raw = await store.get<unknown>(key);
      if (raw === null) continue; // removed while we were reading
      const r = readRecord(raw);
      if (r.kind === 'ok') {
        if (r.record.userId === userId) out.push({ kind: 'ok', record: r.record });
      } else out.push({ kind: r.kind, key, ...(r.kind === 'newer' ? { format: r.format } : {}) } as Listed);
    }
    return out;
  }
  const records = async (): Promise<StoredWorkout[]> => (await list()).flatMap((l) => (l.kind === 'ok' ? [l.record] : []));

  async function get(id: string): Promise<StoredWorkout | null> {
    return readOk(await store.get<unknown>(keyOf(userId, id)));
  }

  /** Writes `next` only if the stored version is still `expectedVersion`. `writeId` lets the caller recognise its own write later. */
  async function write(next: StoredWorkout, expectedVersion: number, writeId: string = newId()): Promise<WriteResult> {
    const stamped: StoredWorkout = { ...next, userId, version: expectedVersion + 1, writeId, savedAt: now().toISOString() };
    const r = await store.update<StoredWorkout>(keyOf(userId, next.id), (cur) => (cur !== null && cur.version === expectedVersion ? stamped : undefined));
    if (r.written) {
      notify();
      return { ok: true, record: stamped };
    }
    return { ok: false, reason: 'stale', current: r.value === null ? null : readOk(r.value) };
  }

  /** The first write of a record. Fails if one with this id exists. */
  async function create(rec: StoredWorkout): Promise<WriteResult> {
    const stamped: StoredWorkout = { ...rec, userId, version: 1, writeId: newId(), savedAt: now().toISOString() };
    const r = await store.update<StoredWorkout>(keyOf(userId, rec.id), (cur) => (cur === null ? stamped : undefined));
    if (r.written) notify();
    return r.written ? { ok: true, record: stamped } : { ok: false, reason: 'stale', current: r.value === null ? null : readOk(r.value) };
  }

  /** Removes the record only if it is still the version that was sent (one step, so a newer write is never removed). */
  async function remove(id: string, version: number): Promise<boolean> {
    const r = await store.update<StoredWorkout>(keyOf(userId, id), (cur) => (cur !== null && cur.version === version ? null : undefined));
    if (r.written) notify();
    return r.written || r.value === null;
  }

  // -- the one workout in progress ------------------------------------------------------------------

  /** Claims "the workout in progress" for this id. Two windows pressing "start" together cannot both get it. */
  async function claimActive(id: string): Promise<boolean> {
    const r = await store.update<string>(activeKey(userId), (cur) => (cur === null || cur === id ? id : undefined));
    return r.written || r.value === id;
  }

  async function releaseActive(id: string): Promise<void> {
    await store.update<string>(activeKey(userId), (cur) => (cur === id ? null : undefined));
    notify();
  }

  /** The workout in progress, or null. A pointer to a workout that is gone or finished is cleaned up. */
  async function getActive(): Promise<StoredWorkout | null> {
    const id = await store.get<string>(activeKey(userId));
    if (id) {
      const rec = await get(id);
      if (rec && rec.phase === 'active') return rec;
      await releaseActive(id);
    }
    // a record that says "active" without a pointer (a crash between two writes): it is still the workout in progress
    const orphan = (await records()).filter((r) => r.phase === 'active').sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    if (orphan) {
      await claimActive(orphan.id);
      return orphan;
    }
    return null;
  }

  async function start(rec: StoredWorkout): Promise<{ ok: true; record: StoredWorkout } | { ok: false; reason: 'active_exists'; current: StoredWorkout | null }> {
    const existing = await getActive();
    if (existing) return { ok: false, reason: 'active_exists', current: existing };
    if (!(await claimActive(rec.id))) return { ok: false, reason: 'active_exists', current: await getActive() };
    const w = await create(rec);
    if (!w.ok) {
      await releaseActive(rec.id);
      return { ok: false, reason: 'active_exists', current: w.current };
    }
    return { ok: true, record: w.record };
  }

  /** Finished and waiting for the server (including the ones the server did not take). */
  const unsent = async (): Promise<StoredWorkout[]> =>
    (await records()).filter((r) => r.phase === 'finished').sort((a, b) => (a.endedAt ?? '').localeCompare(b.endedAt ?? ''));

  const cancelled = async (): Promise<StoredWorkout[]> => (await records()).filter((r) => r.phase === 'cancelled');

  async function purgeCancelled(): Promise<number> {
    let n = 0;
    for (const r of await cancelled()) {
      if (cancelledExpired(r, now())) {
        await store.remove(keyOf(userId, r.id));
        n++;
        notify();
      }
    }
    return n;
  }

  /** Everything stored for this user exactly as it is (for the data copy): also records this version cannot read. */
  async function rawAll(): Promise<unknown[]> {
    const out: unknown[] = [];
    for (const key of await store.keys(`${prefix}.${userId}.`)) {
      const raw = await store.get<unknown>(key);
      if (raw !== null) out.push(raw);
    }
    return out;
  }

  // The newest revision the server confirmed for a workout THIS phone sent (kept per workout, only ever grows). A history copy
  // that is older than this must not be used as the base of a delete: that would be a conflict with the phone's own change.
  const revKey = (id: string) => `r.${userId}.${id}`;
  async function rememberRevision(id: string, revision: number): Promise<void> {
    await store.update<number>(revKey(id), (cur) => (typeof cur === 'number' && cur >= revision ? undefined : revision));
  }
  async function confirmedRevision(id: string): Promise<number | null> {
    const v = await store.get<unknown>(revKey(id));
    return typeof v === 'number' ? v : null;
  }

  return { rememberRevision, confirmedRevision, rawAll, list, records, get, write, create, remove, claimActive, releaseActive, getActive, start, unsent, cancelled, purgeCancelled };
}

// ---- transitions that also move the "in progress" pointer ------------------------------------------

export type Moved = { ok: true; record: StoredWorkout } | { ok: false; reason: 'stale' | 'invalid' | 'active_exists' | 'unsaved'; check?: FinishCheck };

export async function finishWorkout(repo: WorkoutRepo, rec: StoredWorkout, endedAt: Date): Promise<Moved> {
  const c = checkFinish(rec, endedAt);
  if (!c.ok) return { ok: false, reason: 'invalid', check: c };
  const w = await repo.write(finishRecord(rec, endedAt), rec.version);
  if (!w.ok) return { ok: false, reason: 'stale' };
  await repo.releaseActive(rec.id);
  return { ok: true, record: w.record };
}

/** A cancelled workout with ticked sets stays on the phone for 7 days and can be restored. */
export async function cancelWorkout(repo: WorkoutRepo, rec: StoredWorkout, now: Date): Promise<Moved> {
  if (rec.phase !== 'active') return { ok: false, reason: 'invalid' };
  const w = await repo.write(cancelRecord(rec, now), rec.version);
  if (!w.ok) return { ok: false, reason: 'stale' };
  await repo.releaseActive(rec.id);
  return { ok: true, record: w.record };
}

export async function restoreWorkout(repo: WorkoutRepo, rec: StoredWorkout): Promise<Moved> {
  if (rec.phase !== 'cancelled') return { ok: false, reason: 'invalid' };
  if (!(await repo.claimActive(rec.id))) return { ok: false, reason: 'active_exists' };
  const w = await repo.write(restoreRecord(rec), rec.version);
  if (!w.ok) {
    await repo.releaseActive(rec.id);
    return { ok: false, reason: 'stale' };
  }
  return { ok: true, record: w.record };
}
