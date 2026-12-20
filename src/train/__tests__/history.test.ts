import { createMemoryStore } from '@/platform/memory-store';
import {
  CACHE_FORMAT, clearAllCopies, copyKey, detailName, pruneDetails, purgeOtherUsers, readCopy, writeCopy,
} from '../data/history-cache';
import { refreshHistory } from '../data/history-client';
import { DataError } from '../data/hevy-import-client';
import {
  assembleWorkout, calendarWeeks, dayCounts, formatVilniusDateTime, indexNames, latestMonth, monthsWithRows, rowsOfDay, rowsOfMonth,
  searchRows, yearsWithRows, type Detail, type DetailSet, type HistoryRow,
} from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { storedUserId } from '../domain/auth';
import { withStoreLimit } from '@/platform/store-limit';
import { loadNote, setText } from '../components/history-detail';

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  kind: 'workout', id: 'w', local_date: '2025-06-14', started_at: '2025-06-14T08:00:00Z', ended_at: null, status: 'done', name: null, note: null,
  duration_s: 3600, source: 'hevy', revision: 1, rpe: null, exercise_count: 1, exercise_ids: [], set_count: 3, working_sets: 3, cardio_count: 0,
  has_pain: false, cardio_type: null, distance_m: null, avg_hr: null, ...over,
});
const names = indexNames([
  { id: 'sq', name: 'Pritūpimai su štanga', kind: 'strength', loadKind: 'external', stepKg: 2.5, aliases: ['Squat (Barbell)'] },
  { id: 'bp', name: 'Štangos spaudimas gulint', kind: 'strength', loadKind: 'external', stepKg: 2.5, aliases: ['Bench Press (Barbell)'] },
  { id: 'run', name: 'Bėgimas', kind: 'cardio', loadKind: 'none', stepKg: null, aliases: ['Running'] },
]);
const rows = [
  row({ id: 'a', local_date: '2026-03-02', name: 'Stūmimas', exercise_ids: ['bp'] }),
  row({ id: 'b', local_date: '2025-06-14', name: 'Kojų diena', exercise_ids: ['sq'], note: 'sunku' }),
  row({ id: 'c', local_date: '2025-06-20', exercise_ids: ['bp'] }),
  row({ id: 'd', local_date: '2025-11-02', kind: 'cardio', exercise_ids: ['run'] }),
  row({ id: 'e', local_date: '2024-01-31' }),
];

describe('years, months, days', () => {
  it('lists only years and months that have rows', () => {
    expect(yearsWithRows(rows)).toEqual([2026, 2025, 2024]);
    expect(monthsWithRows(rows, 2025)).toEqual([{ month: 6, count: 2 }, { month: 11, count: 1 }]);
    expect(monthsWithRows(rows, 2023)).toEqual([]);
    expect(latestMonth(rows, 2025)).toBe(11);
    expect(latestMonth(rows, 2023)).toBeNull();
  });
  it('picks a month and a day', () => {
    expect(rowsOfMonth(rows, 2025, 6).map((r) => r.id)).toEqual(['b', 'c']);
    expect(rowsOfDay(rows, '2025-06-20').map((r) => r.id)).toEqual(['c']);
    expect(dayCounts(rows, 2025, 6)).toEqual({ 14: 1, 20: 1 });
  });
  it('draws a calendar with Monday first', () => {
    const w = calendarWeeks(2025, 6); // 1 June 2025 is a Sunday
    expect(w[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(w.flat().filter((d) => d !== null)).toHaveLength(30);
    expect(w.every((x) => x.length === 7)).toBe(true);
    expect(calendarWeeks(2026, 2)[0][0]).toBe(null); // 1 Feb 2026 is a Sunday
    expect(calendarWeeks(2024, 2).flat().filter((d) => d !== null)).toHaveLength(29);
  });
});

describe('search', () => {
  it('finds without Lithuanian letters, by exercise, workout name, note, Hevy name and date', () => {
    expect(searchRows(rows, 'pritupimai su stanga', names).map((r) => r.id)).toEqual(['b']);
    expect(searchRows(rows, 'stangos spaud', names).map((r) => r.id)).toEqual(['a', 'c']);
    expect(searchRows(rows, 'kojų', names).map((r) => r.id)).toEqual(['b']);
    expect(searchRows(rows, 'KOJU DIENA', names).map((r) => r.id)).toEqual(['b']);
    expect(searchRows(rows, 'sunku', names).map((r) => r.id)).toEqual(['b']);
    expect(searchRows(rows, 'bench press', names).map((r) => r.id)).toEqual(['a', 'c']);
    expect(searchRows(rows, 'begimas', names).map((r) => r.id)).toEqual(['d']);
    expect(searchRows(rows, '2024-01', names).map((r) => r.id)).toEqual(['e']);
    expect(searchRows(rows, 'nera tokio', names)).toEqual([]);
    expect(searchRows(rows, '   ', names)).toHaveLength(5);
  });
});

describe('formatting and assembling', () => {
  it('shows the time in Vilnius', () => {
    expect(formatVilniusDateTime('2026-12-19T12:05:00Z')).toBe('2026-12-19 14:05');
    expect(formatVilniusDateTime('2026-07-01T21:30:00Z')).toBe('2026-07-02 00:30');
  });
  it('puts a workout together in order, and sets stay with their exercise', () => {
    const d = assembleWorkout(
      { id: 'w', revision: 2, name: 'X', local_date: '2025-06-14', started_at: 's', ended_at: null, session_rpe: null, note: null, source: 'train' },
      [
        { id: 'e2', exercise_id: 'bp', position: 1, superset_group: null, note: null, pain: false },
        { id: 'e1', exercise_id: 'sq', position: 0, superset_group: 1, note: null, pain: true },
      ],
      [
        { id: 's2', workout_exercise_id: 'e1', position: 1, set_type: 'normal', weight_kg: null, reps: 5, duration_s: null, rpe: null },
        { id: 's1', workout_exercise_id: 'e1', position: 0, set_type: 'warmup', weight_kg: 20, reps: 8, duration_s: null, rpe: null },
      ],
      [],
    );
    expect(d.exercises.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(d.exercises[0].sets.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(d.exercises[0].sets[1].weight_kg).toBeNull(); // unknown stays null
    expect(d.exercises[1].sets).toEqual([]);
  });
  it('reads the user id from the saved session', () => {
    expect(storedUserId(JSON.stringify({ refresh_token: 'x', user: { id: 'u1' } }))).toBe('u1');
    expect(storedUserId('{}')).toBeNull();
    expect(storedUserId('nonsense')).toBeNull();
    expect(storedUserId(null)).toBeNull();
  });
});

describe('the phone copy', () => {
  it('keeps a copy per user with a format number; another user and another format are never read', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', 'history', rows, '2026-12-19T10:00:00Z');
    expect((await readCopy<HistoryRow[]>(store, 'u1', 'history'))?.data).toHaveLength(5);
    expect(await readCopy(store, 'u2', 'history')).toBeNull();
    // a copy written under u1's key but belonging to someone else, or in an old format, is dropped
    await store.set(copyKey('u1', 'history'), { format: CACHE_FORMAT, userId: 'u2', savedAt: 'x', data: rows });
    expect(await readCopy(store, 'u1', 'history')).toBeNull();
    await store.set(copyKey('u1', 'history'), { format: CACHE_FORMAT + 1, userId: 'u1', savedAt: 'x', data: rows });
    expect(await readCopy(store, 'u1', 'history')).toBeNull();
    expect(await store.keys('train.cache.')).toEqual([]); // the unreadable ones were removed
  });
  it('is cleared as a whole on sign-out, and another user’s copies are purged', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', 'history', rows, 't');
    await writeCopy(store, 'u1', detailName('a'), { id: 'a' }, 't');
    await writeCopy(store, 'u2', 'history', rows, 't');
    await purgeOtherUsers(store, 'u2');
    expect(await store.keys('train.cache.')).toEqual([copyKey('u2', 'history')]);
    await clearAllCopies(store);
    expect(await store.keys('')).toEqual([]);
  });
  it('drops opened workouts that were deleted or edited, keeps the unchanged', async () => {
    const store = createMemoryStore();
    const d = (id: string, revision: number) => ({ kind: 'workout', id, revision }) as Detail;
    await writeCopy(store, 'u1', detailName('a'), d('a', 1), 't');
    await writeCopy(store, 'u1', detailName('b'), d('b', 1), 't');
    await writeCopy(store, 'u1', detailName('gone'), d('gone', 1), 't');
    await pruneDetails(store, 'u1', [row({ id: 'a', revision: 1 }), row({ id: 'b', revision: 2 })]);
    expect(await store.keys('train.cache.u1.detail.')).toEqual([copyKey('u1', detailName('a'))]);
  });
});

/** A stand-in for supabase-js: every read ends in `.range(from, to)`, answered by the function for that table. */
function fakeSb(tables: Record<string, (from: number, to: number) => { data: unknown[] | null; error: { message: string; code?: string } | null }>) {
  return {
    from: (t: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'order', 'is', 'eq', 'in']) chain[m] = () => chain;
      chain.range = (a: number, b: number) => Promise.resolve(tables[t](a, b));
      return chain;
    },
  } as never;
}
const make = (n: number) => Array.from({ length: n }, (_, i) => row({ id: `r${i}`, revision: 1 }));
const pager = (all: unknown[], failAt?: number) => (a: number, b: number) =>
  failAt !== undefined && a >= failAt ? { data: null, error: { message: 'Failed to fetch', code: '' } } : { data: all.slice(a, b + 1), error: null };

describe('refreshing the history', () => {
  const others = { train_exercises: pager([{ id: 'sq', name_lt: 'Pritūpimai', kind: 'strength', load_kind: 'external', step_kg: 2.5 }]), train_exercise_aliases: pager([{ exercise_id: 'sq', external_name: 'Squat' }]) };

  it('reads every page and replaces the copy as a whole', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', 'history', make(3), 'old');
    const fresh = await refreshHistory(fakeSb({ train_history_summary: pager(make(2300)), ...others }), store, 'u1', () => new Date('2026-12-19T10:00:00Z'));
    expect(fresh.rows).toHaveLength(2300);
    const copy = await readCopy<HistoryRow[]>(store, 'u1', 'history');
    expect(copy?.data).toHaveLength(2300);
    expect(copy?.savedAt).toBe('2026-12-19T10:00:00.000Z');
    expect((await readCopy<{ aliases: string[] }[]>(store, 'u1', 'exercises'))?.data[0].aliases).toEqual(['Squat']);
  });

  it('a failed second page leaves the old copy exactly as it was', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', 'history', make(3), 'old');
    await writeCopy(store, 'u1', 'exercises', [], 'old');
    await writeCopy(store, 'u1', detailName('r1'), { id: 'r1', revision: 1 }, 'old');
    const before = JSON.stringify(await Promise.all((await store.keys('')).sort().map((k) => store.get(k))));
    await expect(refreshHistory(fakeSb({ train_history_summary: pager(make(2300), 1000), ...others }), store, 'u1')).rejects.toBeInstanceOf(DataError);
    const after = JSON.stringify(await Promise.all((await store.keys('')).sort().map((k) => store.get(k))));
    expect(after).toBe(before);
    expect((await readCopy<HistoryRow[]>(store, 'u1', 'history'))?.data).toHaveLength(3);
  });

  it('a failure while reading the exercise names also leaves the old copy', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', 'history', make(3), 'old');
    const bad = { ...others, train_exercises: pager([], 0) };
    await expect(refreshHistory(fakeSb({ train_history_summary: pager(make(5)), ...bad }), store, 'u1')).rejects.toBeInstanceOf(DataError);
    expect((await readCopy<HistoryRow[]>(store, 'u1', 'history'))?.data).toHaveLength(3);
  });

  it('writes nothing when the owner signed out while it was reading', async () => {
    const store = createMemoryStore();
    await expect(refreshHistory(fakeSb({ train_history_summary: pager(make(5)), ...others }), store, 'u1', () => new Date(), () => false)).rejects.toBeInstanceOf(DataError);
    expect(await store.keys('')).toEqual([]);
  });

  it('removes opened workouts that disappeared from the list (deleted, or an undone import)', async () => {
    const store = createMemoryStore();
    await writeCopy(store, 'u1', detailName('r1'), { id: 'r1', revision: 1 }, 'old');
    await writeCopy(store, 'u1', detailName('deleted'), { id: 'deleted', revision: 1 }, 'old');
    await refreshHistory(fakeSb({ train_history_summary: pager(make(3)), ...others }), store, 'u1');
    expect(await store.keys('train.cache.u1.detail.')).toEqual([copyKey('u1', detailName('r1'))]);
  });
});

describe('a phone storage that fails does not hide what the server said', () => {
  const others = { train_exercises: pager([{ id: 'sq', name_lt: 'Pritūpimai', kind: 'strength', load_kind: 'external', step_kg: 2.5 }]), train_exercise_aliases: pager([]) };
  const broken = (): ReturnType<typeof createMemoryStore> => ({
    get: async () => null,
    set: async () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
    remove: async () => undefined,
    keys: async () => [],
    update: async () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
  });

  it('returns the rows and says they were not saved', async () => {
    const fresh = await refreshHistory(fakeSb({ train_history_summary: pager(make(5)), ...others }), broken(), 'u1');
    expect(fresh.rows).toHaveLength(5);
    expect(fresh.saved).toBe(false);
  });

  it('says they were saved when the storage works', async () => {
    const fresh = await refreshHistory(fakeSb({ train_history_summary: pager(make(5)), ...others }), createMemoryStore(), 'u1');
    expect(fresh.saved).toBe(true);
  });

  it('a storage that never answers fails within the limit instead of waiting for ever', async () => {
    const hung = withStoreLimit({ get: () => new Promise(() => undefined), set: () => new Promise(() => undefined), remove: () => new Promise(() => undefined), keys: () => new Promise(() => undefined), update: () => new Promise(() => undefined) }, 20);
    await expect(hung.keys('x')).rejects.toThrow('did not answer');
    const fresh = await refreshHistory(fakeSb({ train_history_summary: pager(make(5)), ...others }), hung, 'u1');
    expect(fresh.rows).toHaveLength(5);
    expect(fresh.saved).toBe(false);
  });

  it('the format number changed, so copies without load_kind are not read', async () => {
    expect(CACHE_FORMAT).toBeGreaterThanOrEqual(2);
    const store = createMemoryStore();
    await store.set(copyKey('u1', 'exercises'), { format: 1, userId: 'u1', savedAt: 'x', data: [] });
    expect(await readCopy(store, 'u1', 'exercises')).toBeNull();
    expect(await store.keys('')).toEqual([]);
  });
});

describe('how a set is written, by how the exercise is loaded', () => {
  const set = (o: Partial<DetailSet>): DetailSet => ({ id: 's', position: 0, set_type: 'normal', weight_kg: null, reps: null, duration_s: null, rpe: null, ...o }) as DetailSet;
  const t = (o: Partial<DetailSet>, kind?: string) => setText(set(o), kind).split(' · ')[0];

  it('an unknown weight is not written as a weight', () => {
    expect(t({ reps: 15 }, 'bodyweight')).toBe('15 kartojimų');
    expect(t({ reps: 15 }, 'external')).toBe('15 kartojimų');
    expect(t({ reps: 15 })).toBe('15 kartojimų');
    expect(setText(set({ reps: 15 }), 'bodyweight')).not.toContain('kg');
    expect(setText(set({ reps: 15 }), 'bodyweight')).toContain(lt.workout.rpeNone);
  });

  it('Lithuanian plural of the repetitions', () => {
    const f = (n: number) => t({ reps: n });
    expect([f(1), f(2), f(9), f(10), f(11), f(20), f(21), f(22), f(30)]).toEqual([
      '1 kartojimas', '2 kartojimai', '9 kartojimai', '10 kartojimų', '11 kartojimų', '20 kartojimų', '21 kartojimas', '22 kartojimai', '30 kartojimų',
    ]);
  });

  it('body weight with added load, assisted, one hand and plain', () => {
    expect(t({ weight_kg: 10, reps: 8 }, 'bodyweight')).toBe('+10 kg × 8');
    expect(t({ weight_kg: 0, reps: 8 }, 'bodyweight')).toBe('8 kartojimai');
    expect(t({ weight_kg: 14, reps: 8 }, 'assisted')).toBe('pagalba 14 kg × 8');
    expect(t({ weight_kg: 20, reps: 10 }, 'per_hand')).toBe('20 kg × 10');
    expect(loadNote('per_hand')).toBe('viena ranka');
    expect(loadNote('external')).toBeNull();
    expect(loadNote('bodyweight')).toBeNull();
    expect(t({ weight_kg: 100, reps: 5 }, 'external')).toBe('100 kg × 5');
    expect(t({ weight_kg: 101.25, reps: 5 })).toBe('101,25 kg × 5');
  });

  it('time only, and nothing known', () => {
    expect(t({ duration_s: 60 })).toBe('60 s');
    expect(t({})).toBe('–');
  });
});
