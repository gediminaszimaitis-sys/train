import type { SupabaseClient } from '@supabase/supabase-js';

import { readBackup } from '../data/backup-client';
import { createExercise, DataError, isTransient, linkAlias, loadCatalogue, loadExisting, pickUnfinished, readAll, sendWorkouts, type ImportRow } from '../data/hevy-import-client';
import { BACKUP_TABLES, backupFileName, buildBackup, compareCounts, countRows, tablesChecksum, PAGE_SIZE, type Row } from '../domain/backup';
import { exerciseIdFor, planImport } from '../domain/hevy-import';
import { expectedAfterImport, fileHash, summarizePlan } from '../domain/import-flow';
import { clearImportMarker, getImportMarker, setImportMarker } from '../data/import-marker';
import fs from 'node:fs';
import path from 'node:path';

const CSV = fs.readFileSync(path.join(__dirname, 'fixtures', 'hevy-pavyzdys.csv'), 'utf8');

/** A tiny stand-in for the Supabase client: filters, order, and the API's 1000-row cap. */
function fakeClient(tables: Record<string, Row[]>, rpcs: Record<string, (args: unknown) => { data?: unknown; error?: unknown }> = {}) {
  const calls: { table: string; from: number; to: number }[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let range: [number, number] | null = null;
    const q: Record<string, unknown> = {
      select: () => q,
      order: (col: string) => {
        rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])));
        return q;
      },
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
      not: (c: string, _op: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) !== v)), q),
      range: (a: number, b: number) => ((range = [a, b]), calls.push({ table, from: a, to: b }), q),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (ok: (v: unknown) => unknown) => {
        const [a, b] = range ?? [0, 999];
        return Promise.resolve({ data: rows.slice(a, Math.min(b, a + 999) + 1), error: null }).then(ok);
      },
    };
    return q;
  };
  const rpc = (name: string, args: unknown) => Promise.resolve({ data: null, error: null, ...(rpcs[name]?.(args) ?? {}) });
  return { client: { from, rpc } as unknown as SupabaseClient, calls };
}

const many = (n: number, extra: (i: number) => Row = () => ({})): Row[] => Array.from({ length: n }, (_, i) => ({ id: String(i).padStart(6, '0'), user_id: 'u1', ...extra(i) }));

describe('paging', () => {
  it('readAll reads past the 1000-row cap', async () => {
    const { client, calls } = fakeClient({ train_sets: many(2345) });
    const rows = await readAll<Row>((a, b) => client.from('train_sets').select('*').order('id').range(a, b) as never);
    expect(rows).toHaveLength(2345);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2345);
    expect(calls.map((c) => c.from)).toEqual([0, 1000, 2000]);
  });
  it('an exact multiple of the page size ends with one empty page', async () => {
    const { client } = fakeClient({ train_sets: many(PAGE_SIZE * 2) });
    expect(await readAll<Row>((a, b) => client.from('train_sets').select('*').order('id').range(a, b) as never)).toHaveLength(2000);
  });
  it('an error without a code is a lost connection, with a code a server answer', async () => {
    await expect(readAll(() => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }))).rejects.toMatchObject({ network: true });
    await expect(readAll(() => Promise.resolve({ data: null, error: { message: 'x', code: '42501' } }))).rejects.toMatchObject({ network: false, code: '42501' });
  });
});

describe('what already exists', () => {
  it('includes workouts the owner deleted, and ignores ones an import undo removed', async () => {
    const { client } = fakeClient({
      train_workouts: [
        { id: '1', source: 'hevy', external_key: 'hevy:a', deleted_by: null },
        { id: '2', source: 'hevy', external_key: 'hevy:b', deleted_by: 'owner' },
        { id: '3', source: 'hevy', external_key: 'hevy:c', deleted_by: 'import' },
        { id: '4', source: 'train', external_key: null, deleted_by: null },
      ],
    });
    expect(await loadExisting(client)).toEqual({ 'hevy:a': 'present', 'hevy:b': 'owner_deleted' });
  });
  it('reads more than 1000 workouts', async () => {
    const { client } = fakeClient({ train_workouts: many(1500, (i) => ({ source: 'hevy', external_key: `hevy:${i}`, deleted_by: null })) });
    expect(Object.keys(await loadExisting(client))).toHaveLength(1500);
  });
  it('the catalogue lists owner-linked names after shared ones and leaves out archived exercises', async () => {
    const { client } = fakeClient({
      train_exercises: [
        { id: 'a', user_id: null, name_lt: 'Spaudimas', kind: 'strength', load_kind: 'external', archived_at: null },
        { id: 'b', user_id: 'u1', name_lt: 'Mano spaudimas', kind: 'strength', load_kind: 'external', archived_at: null },
        { id: 'c', user_id: 'u1', name_lt: 'Senas', kind: 'strength', load_kind: 'external', archived_at: '2026-01-01' },
      ],
      train_exercise_aliases: [
        { id: '1', source: 'hevy', external_name: 'Bench', exercise_id: 'a', user_id: null, deleted_at: null },
        { id: '2', source: 'hevy', external_name: 'Bench', exercise_id: 'b', user_id: 'u1', deleted_at: null },
        { id: '3', source: 'hevy', external_name: 'Old', exercise_id: 'c', user_id: 'u1', deleted_at: null },
      ],
    });
    const cat = await loadCatalogue(client);
    expect(cat.entries.map((e) => e.exerciseId)).toEqual(['a', 'b']);
    expect(cat.options.map((o) => o.id).sort()).toEqual(['a', 'b']);
    const csv = CSV.replace(/Chest Press \(Machine\)/g, 'Bench');
    const first = planImport({ csv, importId: 'x', catalogue: cat.entries, choices: {} });
    expect(first.unmatched.map((u) => u.name)).not.toContain('Bench');
    const skip = Object.fromEntries(first.unmatched.map((u) => [u.name, { type: 'skip' as const }]));
    const plan = planImport({ csv, importId: 'x', catalogue: cat.entries, choices: skip });
    expect(plan.workouts.flatMap((w) => w.payload?.exercises ?? []).some((e) => e.exercise_id === 'b')).toBe(true);
  });
});

describe('sending', () => {
  const items = ['k1', 'k2', 'k3'].map((key) => ({ key, payload: { change_id: key } as never }));
  const noWait = { sleep: () => Promise.resolve() };
  it('sends all, counts saved and duplicate as sent', async () => {
    let n = 0;
    const { client } = fakeClient({}, { train_save_workout: () => ({ data: { result: n++ === 1 ? 'duplicate' : 'saved' } }) });
    const progress: number[] = [];
    const out = await sendWorkouts(client, items, { ...noWait, onProgress: (d) => progress.push(d) });
    expect(out).toEqual({ sent: 3, failed: [], interrupted: false });
    expect(progress).toEqual([1, 2, 3]);
  });
  it('a lost connection is retried, then ends the run as interrupted; nothing is reported as sent twice', async () => {
    let calls = 0;
    const { client } = fakeClient({}, { train_save_workout: () => (++calls <= 1 ? { data: { result: 'saved' } } : { error: { message: 'Failed to fetch' } }) });
    const out = await sendWorkouts(client, items, { ...noWait, retries: 2 });
    expect(out).toEqual({ sent: 1, failed: [], interrupted: true });
    expect(calls).toBe(1 + 3); // first ok, then 1 try + 2 retries
  });
  it('a short outage is survived', async () => {
    let calls = 0;
    const { client } = fakeClient({}, { train_save_workout: () => (++calls === 2 ? { error: { message: 'Failed to fetch' } } : { data: { result: 'saved' } }) });
    expect(await sendWorkouts(client, items, noWait)).toEqual({ sent: 3, failed: [], interrupted: false });
  });
  it('a server refusal is recorded and the run goes on', async () => {
    const { client } = fakeClient({}, { train_save_workout: (a) => ((a as { p: { change_id: string } }).p.change_id === 'k2' ? { data: { result: 'deleted' } } : { data: { result: 'saved' } }) });
    expect(await sendWorkouts(client, items, noWait)).toEqual({ sent: 2, failed: [{ key: 'k2', reason: 'deleted' }], interrupted: false });
  });
  it('can be stopped', async () => {
    const { client } = fakeClient({}, { train_save_workout: () => ({ data: { result: 'saved' } }) });
    let n = 0;
    const out = await sendWorkouts(client, items, { ...noWait, shouldStop: () => n++ >= 1 });
    expect(out).toMatchObject({ sent: 1, interrupted: true });
  });
});

describe('unfinished import', () => {
  const row = (id: string, status: 'running' | 'done', undone: string | null = null): ImportRow => ({ id, file_hash: 'h', counts: { status, planned: 3 }, undone_at: undone, continues_import_id: null, created_at: '2026-12-19T10:00:00Z' });
  it('is the newest import that is running and not undone', () => {
    expect(pickUnfinished([row('a', 'done'), row('b', 'running', '2026-12-19T11:00:00Z'), row('c', 'running'), row('d', 'running')])?.id).toBe('c');
    expect(pickUnfinished([row('a', 'done')])).toBeNull();
  });
});

describe('the data copy', () => {
  const tableRows = (n: Record<string, number>) => Object.fromEntries(BACKUP_TABLES.map((t) => [t, many(n[t] ?? 0, (i) => (t === 'train_workouts' && i % 10 === 0 ? { deleted_at: '2026-12-01' } : t === 'train_imports' && i === 0 ? { undone_at: '2026-12-01' } : {}))]));
  const counts = (tables: Record<string, Row[]>) => ({ schema_version: '20261219200000', tables: Object.fromEntries(BACKUP_TABLES.map((t) => [t, countRows(t, tables[t])])) });
  const when = () => new Date('2026-12-19T10:00:00Z');

  it('reads every row of more than 1000, deleted ones too, and is ready when the server counts match', async () => {
    const tables = tableRows({ train_sets: 2600, train_workouts: 120, train_imports: 2, train_exercises: 5 });
    const { client } = fakeClient(tables, { train_data_counts: () => ({ data: counts(tables) }) });
    const res = await readBackup(client, 'u1', undefined, when);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.file.tables.train_sets).toHaveLength(2600);
    expect(res.file.row_counts.train_workouts).toEqual({ total: 120, deleted: 12 });
    expect(res.file.row_counts.train_imports).toEqual({ total: 2, deleted: 1 });
    expect(res.file.schema_version).toBe('20261219200000');
    expect(JSON.parse(res.text).tables.train_sets).toHaveLength(2600);
  });
  it('is NOT ready when a table has fewer rows than the server says', async () => {
    const tables = tableRows({ train_sets: 1100 });
    const server = counts(tables);
    server.tables.train_sets = { total: 1101, deleted: 0 };
    const { client } = fakeClient(tables, { train_data_counts: () => ({ data: server }) });
    const res = await readBackup(client, 'u1', undefined, when);
    expect(res.ok).toBe(false);
    expect(res.lines.filter((l) => !l.ok).map((l) => l.table)).toEqual(['train_sets']);
  });
  it('a count that differs only in deleted rows also fails', () => {
    const t = tableRows({ train_workouts: 20 });
    const s = counts(t);
    s.tables.train_workouts = { total: 20, deleted: 1 };
    expect(compareCounts(t, s).ok).toBe(false);
  });
  it('a lost connection while reading is reported as network', async () => {
    const { client } = fakeClient({}, { train_data_counts: () => ({ error: { message: 'Failed to fetch' } }) });
    await expect(readBackup(client, 'u1', undefined, when)).rejects.toBeInstanceOf(DataError);
  });
  it('file name and format', () => {
    expect(backupFileName(when())).toBe('train-kopija-2026-12-19.json');
    const f = buildBackup({ now: when(), schemaVersion: 'v', tables: {}, profile: null });
    expect(f).toMatchObject({ format: 'train-backup', version: 2, shared_exercises: [] });
    expect(f.checksum).toBe(tablesChecksum({}));
    expect(Object.keys(f.row_counts)).toHaveLength(11);
    expect(f.phone_workouts).toEqual([]);
    expect(buildBackup({ now: when(), schemaVersion: 'v', tables: {}, profile: null, phoneWorkouts: [{ id: 'w1' }] }).phone_workouts).toEqual([{ id: 'w1' }]);
  });
});

describe('import flow helpers', () => {
  const catalogue = [
    ['Chest Press (Machine)', 'strength'], ['Decline Crunch', 'strength'], ['Plank', 'time'], ['Running', 'cardio'], ['Pull Up (Assisted)', 'strength'], ['Lunge (Dumbbell)', 'strength'],
  ].map(([n, k]) => ({ exerciseId: n, kind: k as 'strength', loadKind: 'external', names: [n] }));
  const choices = { 'Išgalvotas pratimas': { type: 'exercise' as const, exerciseId: 'new', kind: 'strength' as const, loadKind: 'external' } };

  it('the same text gives the same hash, a changed text another', () => {
    expect(fileHash(CSV)).toBe(fileHash(CSV));
    expect(fileHash(CSV)).not.toBe(fileHash(CSV + ' '));
    expect(fileHash('')).toBe('sha1:da39a3ee5e6b4b0d3255bfef95601890afd80709');
  });
  it('summary shows what is new and what is skipped', () => {
    const plan = planImport({ csv: CSV, importId: 'i', catalogue, choices, existing: { 'hevy:2026-03-28T08:00': 'present' } });
    const whole = planImport({ csv: CSV, importId: 'i', catalogue, choices });
    expect(summarizePlan(plan, whole)).toMatchObject({ workouts: 2, newCount: 1, presentCount: 1, sets: 10, cardio: 1 });
  });
  it('after an interrupted import the expected totals still cover the whole file, minus workouts the owner deleted', () => {
    const input = { csv: CSV, importId: 'i', catalogue, choices };
    const all = expectedAfterImport(input, {});
    expect(all.keys).toHaveLength(2);
    expect(all.totals).toMatchObject({ workouts: 2, sets: 10 });
    const part = expectedAfterImport(input, { 'hevy:2026-03-28T08:00': 'present', 'hevy:2026-03-30T06:30': 'owner_deleted' });
    expect(part.keys).toEqual(['hevy:2026-03-28T08:00']);
    expect(part.totals.workouts).toBe(1);
  });
});

describe('the note that an import is unfinished', () => {
  it('is kept on the phone and removed again', () => {
    clearImportMarker();
    expect(getImportMarker()).toBeNull();
    setImportMarker({ id: 'abc', planned: 40 });
    expect(getImportMarker()).toEqual({ id: 'abc', planned: 40 });
    clearImportMarker();
    expect(getImportMarker()).toBeNull();
  });
});

describe('temporary server errors are treated like a lost connection', () => {
  it('classifies them', () => {
    expect(isTransient({ message: 'Failed to fetch' })).toBe(true);
    expect(isTransient({ code: '57014', message: 'statement timeout' })).toBe(true);
    expect(isTransient({ code: 'PGRST301', message: 'x' })).toBe(true);
    expect(isTransient({ code: 'XX000', message: 'boom' }, 503)).toBe(true);
    expect(isTransient({ code: 'XX000', message: 'JWT expired' })).toBe(true);
    expect(isTransient({ code: '23505', message: 'duplicate' })).toBe(false);
    expect(isTransient({ code: '42501', message: 'denied' }, 403)).toBe(false);
  });
  const items = [{ key: 'k1', payload: { change_id: 'k1' } as never }];
  it('sendWorkouts retries a timeout and a 5xx, and does not call a refused save "failed" for them', async () => {
    let n = 0;
    const { client } = fakeClient({}, { train_save_workout: () => (++n === 1 ? { error: { code: '57014', message: 'timeout' } } : n === 2 ? { error: { code: 'XX000', message: 'x' }, status: 502 } : { data: { result: 'saved' } }) });
    expect(await sendWorkouts(client, items, { sleep: () => Promise.resolve() })).toEqual({ sent: 1, failed: [], interrupted: false });
    expect(n).toBe(3);
  });
  it('a timeout that never ends stops the run as interrupted', async () => {
    const { client } = fakeClient({}, { train_save_workout: () => ({ error: { code: '57014', message: 'timeout' } }) });
    expect(await sendWorkouts(client, items, { sleep: () => Promise.resolve(), retries: 1 })).toMatchObject({ interrupted: true, failed: [] });
  });
});

describe('making a new exercise twice gives one exercise', () => {
  it('the id depends on the import and the name, not on the time', () => {
    expect(exerciseIdFor('imp1', 'Pratimas X')).toBe(exerciseIdFor('imp1', ' pratimas x '));
    expect(exerciseIdFor('imp1', 'Pratimas X')).not.toBe(exerciseIdFor('imp2', 'Pratimas X'));
    expect(exerciseIdFor('imp1', 'Pratimas X')).not.toBe(exerciseIdFor('imp1', 'Pratimas Y'));
  });
  function db() {
    const ex: Row[] = [];
    const al: Row[] = [];
    const client = {
      from: (t: string) => ({
        insert: (row: Row) => {
          const rows = t === 'train_exercises' ? ex : al;
          const dup = t === 'train_exercises' ? rows.some((r) => r.id === row.id) : rows.some((r) => String(r.external_name).toLowerCase() === String(row.external_name).toLowerCase());
          if (!dup) rows.push({ ...row, user_id: 'u1', archived_at: null, deleted_at: null, kind: row.kind });
          return Promise.resolve({ error: dup ? { code: '23505', message: 'duplicate' } : null });
        },
        select: () => {
          const rows = t === 'train_exercises' ? ex : al;
          let cur = rows;
          const q: Record<string, unknown> = {
            eq: (c: string, v: unknown) => ((cur = cur.filter((r) => r[c] === v)), q),
            is: () => q, order: () => q, range: () => q,
            single: () => Promise.resolve({ data: cur[0] ?? null, error: cur[0] ? null : { code: 'PGRST116', message: 'none' } }),
            then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: cur, error: null }).then(ok),
          };
          return q;
        },
      }),
    } as unknown as SupabaseClient;
    return { client, ex, al };
  }
  it('a second try finds the exercise made by the first', async () => {
    const { client, ex } = db();
    const id = exerciseIdFor('imp1', 'Pratimas X');
    const a = await createExercise(client, 'u1', id, 'Pratimas X', 'strength');
    const b = await createExercise(client, 'u1', id, 'Pratimas X', 'strength');
    expect(ex).toHaveLength(1);
    expect(b.id).toBe(a.id);
    expect(b.nameLt).toBe('Pratimas X');
  });
  it('an alias that already exists wins over the one offered', async () => {
    const { client, al } = db();
    expect(await linkAlias(client, 'u1', 'Pratimas X', 'first')).toBe('first');
    expect(await linkAlias(client, 'u1', 'pratimas x', 'second')).toBe('first');
    expect(al).toHaveLength(1);
  });
});
