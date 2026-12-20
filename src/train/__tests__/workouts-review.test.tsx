import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { authStorage } from '@/platform/auth-storage';
import { workoutStore } from '@/platform/local-store';
import { createMemoryStore } from '@/platform/memory-store';
import type { LocalStore } from '@/platform/local-store-types';

import { DataError } from '../data/hevy-import-client';
import { forgetUserId, LAST_USER_KEY } from '../data/last-user';
import { currentUserId } from '../data/use-history';
import { useSession } from '../data/use-session-store';
import { WorkoutSession } from '../data/workout-session';
import { createWorkoutRepo } from '../data/workout-store';
import { WorkoutsProvider, useWorkouts } from '../data/workouts';
import { cancelRecord, newExercise, newWorkout, recordText, verdictOfError, type StoredWorkout } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';

const T0 = new Date('2026-12-01T07:00:00.000Z');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const workout = (userId = 'u1'): StoredWorkout => ({
  ...newWorkout({ userId, name: 'Fiktyvi diena', now: T0 }),
  exercises: [newExercise({ exerciseId: 'bench', kind: 'strength', loadKind: 'external', sets: 3, name: 'Fiktyvus spaudimas' })],
});
const slow = (inner: LocalStore, opt: { delayMs: number }): LocalStore => {
  const wait = () => (opt.delayMs ? sleep(opt.delayMs) : Promise.resolve());
  return {
    get: async (k) => { await wait(); return inner.get(k); },
    set: async (k, v) => { await wait(); return inner.set(k, v); },
    remove: async (k) => { await wait(); return inner.remove(k); },
    keys: async (p) => { await wait(); return inner.keys(p); },
    update: async (k, n) => { await wait(); return inner.update(k, n); },
  } as LocalStore;
};
const withWeight = (w: StoredWorkout, v: number | null): StoredWorkout => ({
  ...w, exercises: w.exercises.map((e, i) => (i ? e : { ...e, sets: e.sets.map((s, j) => (j ? s : { ...s, weight: v })) })),
});
const ticked = (w: StoredWorkout): StoredWorkout => ({
  ...w, exercises: w.exercises.map((e, i) => (i ? e : { ...e, sets: e.sets.map((s, j) => (j ? s : { ...s, weight: 60, reps: 8, done: true, completedAt: '2026-12-01T07:10:00.000Z' })) })),
});

describe('what a failed send means', () => {
  const later = (why: string) => ({ kind: 'later', why });
  it.each([
    [{ status: 503, code: 'PGRST002' }, later('network')],
    [{ status: 503 }, later('network')],
    [{ code: '53300' }, later('network')],
    [{ status: 500 }, later('network')],
    [{ status: 502 }, later('network')],
    [{ status: 408 }, later('network')],
    [{ status: 429 }, later('network')],
    [{ code: 'PGRST000' }, later('network')],
    [{ code: 'PGRST003' }, later('network')],
    [{ code: '08006' }, later('network')],
    [{ code: '57014' }, later('network')],
    [{ code: '40001' }, later('network')],
    [{ code: '40P01' }, later('network')],
    [{ network: true }, later('network')],
    [{ code: 'PGRST301' }, later('auth')],
    [{ message: 'JWT expired' }, later('auth')],
    [{ code: '42501', authLost: true }, later('auth')],
    [{ code: '28000', authLost: true }, later('auth')],
    [{ status: 401, authLost: true }, later('auth')],
    [{ code: 'PGRST202' }, later('schema')],
  ])('%j is "later"', (e, expected) => {
    expect(verdictOfError(e)).toEqual(expected);
  });
  it('a real "no" is rejected with its code, also 42501 while the session is still valid', () => {
    expect(verdictOfError({ code: '42501', status: 403 })).toMatchObject({ kind: 'rejected', code: '42501' });
    expect(verdictOfError({ code: '23505', status: 409 })).toMatchObject({ kind: 'rejected', code: '23505' });
    expect(verdictOfError({ code: '22P02', status: 400 })).toMatchObject({ kind: 'rejected', code: '22P02' });
  });
});

describe('the screen follows every change while a write is slow', () => {
  it('6 → 60 → 602 is shown as 602, and the storage ends with 602', async () => {
    const opt = { delayMs: 0 };
    const repo = createWorkoutRepo(slow(createMemoryStore(), opt), 'u1');
    const s = await repo.start(workout());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 1500, [20]);
    const { result } = await renderHook(() => useSession(session));
    opt.delayMs = 80;
    const weight = () => result.current.intended?.exercises[0].sets[0].weight;
    let last: Promise<boolean> = Promise.resolve(true);
    for (const v of [6, 60, 602]) {
      await act(async () => {
        last = session.apply((w) => withWeight(w, v));
      });
      expect(weight()).toBe(v); // the same write is still on its way, the screen already shows the newest number
    }
    await act(async () => {
      await last;
    });
    expect(weight()).toBe(602);
    expect((await repo.get(s.record.id))!.exercises[0].sets[0].weight).toBe(602);
  });
});

describe('finishing right after a tick', () => {
  it('the tick is in the finished workout, for finish and for cancel', async () => {
    const opt = { delayMs: 0 };
    const repo = createWorkoutRepo(slow(createMemoryStore(), opt), 'u1');
    const s = await repo.start(workout());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 1500, [20]);
    opt.delayMs = 60;
    void session.apply(ticked); // not awaited: the next thing is "Finish"
    const done = await session.finish(new Date('2026-12-01T07:30:00.000Z'));
    expect(done.ok).toBe(true);
    const stored = (await repo.get(s.record.id))!;
    expect(stored.phase).toBe('finished');
    expect(stored.exercises[0].sets[0]).toMatchObject({ done: true, weight: 60, reps: 8 });

    const repo2 = createWorkoutRepo(slow(createMemoryStore(), opt), 'u2');
    const s2 = await repo2.start(workout('u2'));
    if (!s2.ok) throw new Error('start');
    const session2 = new WorkoutSession(repo2, s2.record, 1500, [20]);
    void session2.apply(ticked);
    expect((await session2.cancel(new Date('2026-12-01T07:20:00.000Z'))).ok).toBe(true);
    const c = (await repo2.get(s2.record.id))!;
    expect(c.phase).toBe('cancelled');
    expect(c.exercises[0].sets[0].done).toBe(true); // kept for 7 days with its tick
  });

  it('says so when the storage does not take the change (nothing is finished on a guess)', async () => {
    const inner = createMemoryStore();
    const repo = createWorkoutRepo(inner, 'u1');
    const s = await repo.start(workout());
    if (!s.ok) throw new Error('start');
    const session = new WorkoutSession(repo, s.record, 1500, [20]);
    jest.spyOn(session, 'flush').mockResolvedValue(false);
    expect(await session.finish(new Date())).toEqual({ ok: false, reason: 'unsaved' });
    expect((await repo.get(s.record.id))!.phase).toBe('active');
  });
});

describe('cancelled workouts are purged when the app opens', () => {
  it('an expired one is removed, a fresh one stays', async () => {
    const repo = createWorkoutRepo(workoutStore, 'purge-user');
    const old = cancelRecord(ticked(workout('purge-user')), new Date('2026-11-01T07:00:00.000Z'));
    const fresh = cancelRecord(ticked(workout('purge-user')), new Date());
    expect((await repo.create(old)).ok).toBe(true);
    expect((await repo.create(fresh)).ok).toBe(true);
    function Probe() {
      const ws = useWorkouts();
      return <Text>{ws.ready ? `pasiruose ${ws.cancelled.length}` : 'kraunama'}</Text>;
    }
    const view = await render(<WorkoutsProvider userIdOverride="purge-user" sendOverride={async () => ({ result: 'saved', revision: 1, last_change_id: null })}><Probe /></WorkoutsProvider>);
    await waitFor(() => expect(view.getByText('pasiruose 1')).toBeTruthy());
    expect(await repo.get(old.id)).toBeNull();
    expect(await repo.get(fresh.id)).not.toBeNull();
    await view.unmount();
  });
});

describe('the user the phone remembers', () => {
  const session = (id: string) => JSON.stringify({ refresh_token: 'r', user: { id } });
  beforeEach(() => {
    authStorage.removeItem('train.auth.session');
    forgetUserId();
  });
  it('stays after the server refuses the session, changes with a new sign-in, and goes only with the owner’s own sign-out', () => {
    expect(currentUserId()).toBeNull();
    authStorage.setItem('train.auth.session', session('u-a'));
    expect(currentUserId()).toBe('u-a');
    authStorage.removeItem('train.auth.session'); // refused by the server: the key is removed
    expect(currentUserId()).toBe('u-a');
    expect(authStorage.getItem(LAST_USER_KEY)).toBe('u-a');
    authStorage.setItem('train.auth.session', session('u-b')); // another user signs in
    expect(currentUserId()).toBe('u-b');
    authStorage.removeItem('train.auth.session');
    expect(currentUserId()).toBe('u-b');
    forgetUserId(); // the owner's own sign-out
    expect(currentUserId()).toBeNull();
  });
});

describe('texts', () => {
  it('the copied text names the exercise, not its id', () => {
    const w = ticked(workout());
    const text = recordText({ ...w, endedAt: '2026-12-01T07:30:00.000Z', phase: 'finished', send: { changeId: 'c', status: 'rejected', code: 'X', message: null, tries: 1, lastTryAt: null } });
    expect(text).toContain('Fiktyvus spaudimas');
    expect(text.split('\n').filter((l) => !l.startsWith('{'))).not.toContain('bench');
  });
  it('plurals: 1 treniruotė, 2 treniruotės, 10 treniruočių, 11 treniruočių, 21 treniruotė', () => {
    expect(lt.auth.signOutUnsent(1)).toContain('1 treniruotė,');
    expect(lt.auth.signOutUnsent(2)).toContain('2 treniruotės,');
    expect(lt.auth.signOutUnsent(10)).toContain('10 treniruočių,');
    expect(lt.auth.signOutUnsent(11)).toContain('11 treniruočių,');
    expect(lt.auth.signOutUnsent(21)).toContain('21 treniruotė,');
    expect(lt.work.phoneBackup(10)).toContain('10 treniruočių');
    expect(lt.work.unreadable(10)).toContain('10 telefone esančių treniruočių');
    expect(lt.work.unreadable(2)).toContain('2 telefone esančios treniruotės');
    expect(lt.work.unreadable(3)).toContain('neliečia');
    expect(lt.work.rejectedBody).toContain('parodykite ją kūrėjui');
  });
});

describe('a refused answer is read with its HTTP status', () => {
  it('a DataError carries status and authLost', () => {
    const e = new DataError('x', true, 'PGRST002', 503);
    expect(verdictOfError(e)).toEqual({ kind: 'later', why: 'network' });
  });
});
