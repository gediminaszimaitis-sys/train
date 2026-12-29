import { createMemoryStore } from '@/platform/memory-store';
import type { LocalStore } from '@/platform/local-store-types';

import { clearAllCopies } from '../data/history-cache';
import { WorkoutSession } from '../data/workout-session';
import { createWorkoutRepo, cancelWorkout, finishWorkout, restoreWorkout } from '../data/workout-store';
import { retryRejected, sendAll, sendOne, type SendFn } from '../data/workout-sync';
import { nextId } from '../domain/workout-draft';
import {
  canFinish, canTick, cancelledExpired, countDone, countUndone, newExercise, newWorkout, readRecord, MAX_FORMAT, RECORD_FORMAT, recordText, suggestedEnd,
  toWorkoutPayload, type StoredWorkout,
} from '../domain/workout-record';
import fixtureV1 from './fixtures/workout-record-v1.json';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const T0 = new Date('2026-12-01T07:00:00.000Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function workoutWith(userId = 'u1'): StoredWorkout {
  const w = newWorkout({ userId, name: 'Fiktyvi diena', now: T0 });
  const bench = newExercise({ exerciseId: 'bench', kind: 'strength', loadKind: 'external', sets: 3 });
  const plank = newExercise({ exerciseId: 'plank', kind: 'time', loadKind: 'none', sets: 1 });
  return { ...w, exercises: [bench, plank] };
}
const tick = (w: StoredWorkout, ei: number, si: number, min = 5): StoredWorkout => ({
  ...w,
  exercises: w.exercises.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j !== si ? s : { ...s, reps: e.kind === 'time' ? null : 8, durationS: e.kind === 'time' ? 45 : null, weight: e.kind === 'time' ? null : 60, done: true, completedAt: at(min).toISOString() })) })),
});

/** A store whose operations take `delayMs` and can be made to fail. */
function flaky(inner: LocalStore, opt: { delayMs: number; failing: boolean }): LocalStore {
  const gate = async () => {
    if (opt.delayMs) await sleep(opt.delayMs);
    if (opt.failing) throw new Error('storage failed');
  };
  return {
    get: async (k) => (await gate(), inner.get(k)),
    set: async (k, v) => (await gate(), inner.set(k, v)),
    remove: async (k) => (await gate(), inner.remove(k)),
    keys: async (p) => (await gate(), inner.keys(p)),
    update: async (k, n) => (await gate(), inner.update(k, n)),
  } as LocalStore;
}

describe('ids', () => {
  it('every id is a UUID, also after a "reload" (no counter)', () => {
    const w = workoutWith();
    for (const id of [w.id, w.exercises[0].id, w.exercises[0].sets[0].id, nextId('s'), nextId('e')]) expect(id).toMatch(UUID);
    expect(nextId('s')).not.toBe(nextId('s'));
  });
});

describe('rules', () => {
  it('a set is ticked only with its number: reps, or seconds for a time exercise', () => {
    expect(canTick({ reps: 8, durationS: null }, 'strength')).toBe(true);
    expect(canTick({ reps: null, durationS: 40 }, 'strength')).toBe(false);
    expect(canTick({ reps: 0, durationS: null }, 'strength')).toBe(false);
    expect(canTick({ reps: null, durationS: 40 }, 'time')).toBe(true);
    expect(canTick({ reps: 8, durationS: null }, 'time')).toBe(false);
  });

  it('only ticked sets are sent; unticked ones never become done; an exercise without a ticked set is left out', () => {
    let w = workoutWith();
    expect(canFinish(w)).toBe(false);
    w = tick(w, 0, 0);
    w = tick(w, 1, 0, 9);
    expect(countDone(w)).toBe(2);
    expect(countUndone(w)).toBe(2);
    const done = { ...w, phase: 'finished' as const, endedAt: at(30).toISOString(), send: { changeId: 'c1', status: 'waiting' as const, code: null, message: null, tries: 0, lastTryAt: null } };
    const p = toWorkoutPayload(done);
    expect(p.exercises.map((e) => e.sets.length)).toEqual([1, 1]);
    expect(p.exercises[0].sets[0]).toMatchObject({ weight_kg: 60, reps: 8, duration_s: null, rpe: null }); // unknown stays null
    expect(p.exercises[1].sets[0]).toMatchObject({ weight_kg: null, reps: null, duration_s: 45 });
    expect(p.workout).toMatchObject({ status: 'done', source: 'train', session_rpe: null });
    expect(p.change_id).toBe('c1');
    // no ticked set in the second exercise: it is not sent at all
    const only = toWorkoutPayload({ ...done, exercises: [done.exercises[0], { ...done.exercises[1], sets: done.exercises[1].sets.map((s) => ({ ...s, done: false })) }] });
    expect(only.exercises).toHaveLength(1);
  });

  it('after 30 minutes without a ticked set finishing offers the last ticked set as the end', () => {
    const w = tick(workoutWith(), 0, 0, 10);
    expect(suggestedEnd(w, at(35))).toBeNull(); // 25 min
    expect(suggestedEnd(w, at(41))).toBe(at(10).toISOString()); // 31 min
    expect(suggestedEnd(workoutWith(), at(500))).toBeNull(); // nothing ticked
  });

  it('a cancelled workout with ticked sets is kept 7 days; one without any is not kept', () => {
    const w = tick(workoutWith(), 0, 0);
    const c = { ...w, phase: 'cancelled' as const, cancelledAt: at(0).toISOString() };
    expect(cancelledExpired(c, new Date(T0.getTime() + 6 * 86_400_000))).toBe(false);
    expect(cancelledExpired(c, new Date(T0.getTime() + 8 * 86_400_000))).toBe(true);
    expect(cancelledExpired({ ...c, exercises: workoutWith().exercises }, at(1))).toBe(true);
  });

  it('reads the first format forever, leaves a newer one alone and calls nonsense broken', () => {
    const r = readRecord(fixtureV1);
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(toWorkoutPayload(r.record).exercises[0].sets).toHaveLength(1);
    expect(RECORD_FORMAT).toBeGreaterThanOrEqual(1);
    expect(readRecord({ ...fixtureV1, format: MAX_FORMAT + 1 })).toEqual({ kind: 'newer', format: MAX_FORMAT + 1 });
    expect(readRecord({ nothing: true }).kind).toBe('broken');
    expect(readRecord(null).kind).toBe('broken');
  });

  it('the text for copying holds the numbers and the exact data', () => {
    const r = readRecord(fixtureV1);
    expect(r.kind === 'ok' && recordText(r.record)).toContain('60 kg × 8');
  });
});

describe('the phone storage', () => {
  it('another user does not see, change or send the workouts of this one', async () => {
    const store = createMemoryStore();
    const mine = createWorkoutRepo(store, 'u1');
    const theirs = createWorkoutRepo(store, 'u2');
    const started = await mine.start(tick(workoutWith('u1'), 0, 0));
    expect(started.ok).toBe(true);
    expect(await theirs.getActive()).toBeNull();
    expect(await theirs.records()).toEqual([]);
    const sent: string[] = [];
    await sendAll(theirs, 'u2', async (p) => (sent.push(p.workout.id), { result: 'saved', revision: 1, last_change_id: null }));
    expect(sent).toEqual([]);
    expect((await mine.getActive())?.id).toBe(started.ok ? started.record.id : '');
  });

  it('signing out or deleting the copies does not touch workouts, even in the same store', async () => {
    const store = createMemoryStore();
    const repo = createWorkoutRepo(store, 'u1');
    await repo.start(workoutWith());
    await store.set('train.cache.u1.history', { x: 1 });
    await clearAllCopies(store);
    expect(await store.get('train.cache.u1.history')).toBeNull();
    expect(await repo.getActive()).not.toBeNull();
  });

  it('only one workout can be in progress, even when two windows press "start" together', async () => {
    const store = createMemoryStore();
    const a = createWorkoutRepo(store, 'u1');
    const b = createWorkoutRepo(store, 'u1');
    const [x, y] = await Promise.all([a.start(workoutWith()), b.start(workoutWith())]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    expect((await a.records()).filter((r) => r.phase === 'active')).toHaveLength(1);
  });

  it('a write on an old version is refused, so a stale window cannot overwrite', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const w1 = await repo.write(tick(s.record, 0, 0), 1);
    expect(w1.ok).toBe(true);
    const stale = await repo.write(tick(s.record, 0, 1), 1);
    expect(stale.ok).toBe(false);
    expect(countDone((await repo.get(s.record.id))!)).toBe(1);
  });

  it('finish, cancel (kept 7 days, restorable) and the end of a cancelled one', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const s = await repo.start(tick(workoutWith(), 0, 0));
    if (!s.ok) throw new Error('start');
    expect((await finishWorkout(repo, workoutWith(), at(10))).ok).toBe(false); // nothing ticked
    const c = await cancelWorkout(repo, s.record, at(20));
    expect(c.ok).toBe(true);
    expect(await repo.getActive()).toBeNull();
    expect((await repo.cancelled())).toHaveLength(1);
    const r = await restoreWorkout(repo, (await repo.cancelled())[0]);
    expect(r.ok).toBe(true);
    expect((await repo.getActive())?.id).toBe(s.record.id);
    const f = await finishWorkout(repo, (await repo.getActive())!, at(40));
    expect(f.ok).toBe(true);
    expect(await repo.getActive()).toBeNull();
    expect((await repo.unsent()).map((x) => x.id)).toEqual([s.record.id]);
  });

  it('cancelled workouts older than 7 days are cleaned up, nothing else is', async () => {
    let now = at(0);
    const repo = createWorkoutRepo(createMemoryStore(), 'u1', () => now);
    const s = await repo.start(tick(workoutWith(), 0, 0));
    if (!s.ok) throw new Error('start');
    await cancelWorkout(repo, s.record, now);
    const fin = await repo.start(tick(workoutWith(), 0, 0));
    if (!fin.ok) throw new Error('start 2');
    await finishWorkout(repo, fin.record, at(30));
    now = new Date(T0.getTime() + 9 * 86_400_000);
    expect(await repo.purgeCancelled()).toBe(1);
    expect(await repo.cancelled()).toHaveLength(0);
    expect(await repo.unsent()).toHaveLength(1);
  });

  it('a record from a newer version is listed and left exactly as it is', async () => {
    const store = createMemoryStore();
    await store.set('w.u1.new', { ...fixtureV1, userId: 'u1', format: MAX_FORMAT + 1, mystery: true });
    const repo = createWorkoutRepo(store, 'u1');
    expect((await repo.list()).map((l) => l.kind)).toEqual(['newer']);
    expect(await repo.unsent()).toEqual([]);
    expect((await store.get<{ mystery: boolean }>('w.u1.new'))?.mystery).toBe(true);
  });
});

describe('a session: writes in order, the screen and the storage agree', () => {
  it('several quick ticks are all stored, in order', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record);
    const all = [0, 1, 2].map((i) => session.apply((w) => tick(w, 0, i, i + 1)));
    expect(session.stored.exercises[0].sets.filter((x) => x.done)).toHaveLength(0); // nothing is shown as done before it is stored
    expect(await Promise.all(all)).toEqual([true, true, true]);
    const stored = (await repo.get(s.record.id))!;
    expect(stored.exercises[0].sets.map((x) => x.done)).toEqual([true, true, true]);
    expect(session.stored.version).toBe(stored.version);
    expect(session.status).toBe('saved');
  });

  it('a write that finishes after the 1.5 s limit: "slow", then screen and storage agree again', async () => {
    const opt = { delayMs: 0, failing: false };
    const repo = createWorkoutRepo(flaky(createMemoryStore(), opt), 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 60, [20]);
    opt.delayMs = 150;
    const first = session.apply((w) => tick(w, 0, 0));
    const second = session.apply((w) => tick(w, 0, 1));
    await sleep(100);
    expect(session.status).toBe('slow');
    expect(session.stored.exercises[0].sets[0].done).toBe(false); // not shown as done yet
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(session.status).toBe('saved');
    const stored = (await repo.get(s.record.id))!;
    expect(stored.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
    expect(session.intended.exercises).toEqual(session.stored.exercises);
  });

  it('a failing storage keeps the typed numbers, says "failed", and stores them when it recovers', async () => {
    const opt = { delayMs: 0, failing: false };
    const inner = createMemoryStore();
    const repo = createWorkoutRepo(flaky(inner, opt), 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 60, [20]);
    opt.failing = true;
    const p = session.apply((w) => tick(w, 0, 0));
    await sleep(80);
    expect(session.status).toBe('failed');
    expect(session.intended.exercises[0].sets[0].done).toBe(true); // the numbers are still there
    expect(session.stored.exercises[0].sets[0].done).toBe(false); // but not shown as saved
    opt.failing = false;
    expect(await p).toBe(true);
    expect(session.status).toBe('saved');
    expect((await createWorkoutRepo(inner, 'u1').get(s.record.id))!.exercises[0].sets[0].done).toBe(true);
  });

  it('a write that timed out but landed is recognised as ours', async () => {
    const inner = createMemoryStore();
    let lateFail = true;
    const store: LocalStore = {
      ...inner,
      update: async (k, n) => {
        const r = await inner.update(k, n);
        if (lateFail && r.written && (r.value as StoredWorkout | null)?.version === 2) {
          lateFail = false;
          throw new Error('the answer never came'); // written, but the app was told "failed"
        }
        return r;
      },
    } as LocalStore;
    const repo = createWorkoutRepo(store, 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 60, [10]);
    expect(await session.apply((w) => tick(w, 0, 0))).toBe(true);
    expect(session.status).toBe('saved');
    expect(session.stored.exercises[0].sets[0].done).toBe(true);
  });

  it('another window changed the workout: this one stops writing instead of overwriting', async () => {
    const store = createMemoryStore();
    const repo = createWorkoutRepo(store, 'u1');
    const s = await repo.start(workoutWith());
    if (!s.ok) throw new Error('start');
    const a = new WorkoutSession(repo, s.record);
    const b = new WorkoutSession(createWorkoutRepo(store, 'u1'), s.record);
    expect(await a.apply((w) => tick(w, 0, 0))).toBe(true);
    expect(await b.apply((w) => tick(w, 0, 1))).toBe(false);
    expect(b.status).toBe('taken');
    expect((await repo.get(s.record.id))!.exercises[0].sets.map((x) => x.done)).toEqual([true, false, false]); // a's tick is not lost
    await b.reload();
    expect(b.status).toBe('saved');
    expect(await b.apply((w) => tick(w, 0, 1))).toBe(true);
    expect((await repo.get(s.record.id))!.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
  });
});

describe('sending', () => {
  const ok: SendFn = async () => ({ result: 'saved', revision: 1, last_change_id: null });

  async function finished(repo: ReturnType<typeof createWorkoutRepo>, name: string, min: number): Promise<StoredWorkout> {
    const s = await repo.start({ ...tick(workoutWith(), 0, 0), name });
    if (!s.ok) throw new Error('start');
    const f = await finishWorkout(repo, s.record, at(min));
    if (!f.ok) throw new Error('finish');
    return f.record;
  }

  it('several unsent workouts go one by one, oldest first, and one failure does not stop the others', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const a = await finished(repo, 'A', 10);
    const b = await finished(repo, 'B', 20);
    const c = await finished(repo, 'C', 30);
    const order: string[] = [];
    const send: SendFn = async (p) => {
      order.push(p.workout.name ?? '');
      if (p.workout.name === 'B') throw Object.assign(new Error('offline'), { network: true });
      return { result: 'saved', revision: 1, last_change_id: null };
    };
    const out = await sendAll(repo, 'u1', send);
    expect(order).toEqual(['A', 'B', 'C']);
    expect(out.map((o) => o.outcome)).toEqual(['sent', 'later', 'sent']);
    expect((await repo.unsent()).map((r) => r.id)).toEqual([b.id]);
    expect(a.id).not.toBe(c.id);
  });

  it('a lost answer: the same change_id is sent again and the workout is sent once', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    await finished(repo, 'A', 10);
    const server = new Map<string, string>(); // workout id -> change id
    const sentIds: string[] = [];
    let lose = true;
    const send: SendFn = async (p) => {
      sentIds.push(p.change_id);
      const had = server.get(p.workout.id) === p.change_id;
      server.set(p.workout.id, p.change_id);
      if (lose) {
        lose = false;
        throw Object.assign(new Error('answer lost'), { network: true });
      }
      return { result: had ? 'duplicate' : 'saved', revision: 1, last_change_id: p.change_id };
    };
    expect((await sendAll(repo, 'u1', send))[0].outcome).toBe('later');
    expect(await repo.unsent()).toHaveLength(1); // still on the phone
    expect((await sendAll(repo, 'u1', send))[0].outcome).toBe('sent');
    expect(new Set(sentIds).size).toBe(1);
    expect(server.size).toBe(1);
    expect(await repo.unsent()).toHaveLength(0);
  });

  it('a "no" from the server (conflict, deleted, data error) keeps the workout with the code; trying again is on request only', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    await finished(repo, 'A', 10);
    await finished(repo, 'B', 20);
    const answers = [{ result: 'conflict' }, { result: 'saved' }];
    let n = 0;
    const out = await sendAll(repo, 'u1', async () => ({ ...(answers[n++] as { result: 'saved' }), revision: 1, last_change_id: null }));
    expect(out.map((o) => o.outcome)).toEqual(['rejected', 'sent']);
    const left = await repo.unsent();
    expect(left).toHaveLength(1);
    expect(left[0].send).toMatchObject({ status: 'rejected', code: 'conflict', tries: 1 });
    // not sent again by itself
    const again = await sendAll(repo, 'u1', async () => { throw new Error('must not be called'); });
    expect(again[0].outcome).toBe('skipped');
    // data error code from the database
    expect(await retryRejected(repo, left[0])).toBe(true);
    const out2 = await sendAll(repo, 'u1', async () => { throw Object.assign(new Error('bad'), { code: '22023', network: false }); });
    expect(out2[0]).toMatchObject({ outcome: 'rejected', code: '22023' });
    expect((await repo.unsent())[0].send?.code).toBe('22023');
    expect((await repo.unsent())[0].exercises[0].sets[0].done).toBe(true); // nothing was lost
  });

  it('a sign-in that ran out is "later", not a refusal', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    const w = await finished(repo, 'A', 10);
    const a = await sendOne(repo, w, async () => { throw Object.assign(new Error('JWT expired'), { code: 'PGRST301', network: false }); });
    expect(a).toMatchObject({ outcome: 'later', why: 'auth' });
    expect((await repo.unsent())[0].send?.status).toBe('waiting');
  });

  it('two sends started together run one after the other', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    await finished(repo, 'A', 10);
    let running = 0;
    let maxRunning = 0;
    const send: SendFn = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await sleep(20);
      running--;
      return { result: 'saved', revision: 1, last_change_id: null };
    };
    await Promise.all([sendAll(repo, 'u1', send), sendAll(repo, 'u1', send)]);
    expect(maxRunning).toBe(1);
    expect(await repo.unsent()).toHaveLength(0);
  });

  it('a workout that is still being recorded is never sent', async () => {
    const repo = createWorkoutRepo(createMemoryStore(), 'u1');
    await repo.start(tick(workoutWith(), 0, 0));
    const out = await sendAll(repo, 'u1', ok);
    expect(out).toEqual([]);
  });
});
