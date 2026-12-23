import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

import { readBackup } from '../src/train/data/backup-client';
import { BACKUP_TABLES } from '../src/train/domain/backup';
import { buildCsv, CSV_COLUMNS } from '../src/train/domain/export-csv';
import { uuidV5 } from '../src/train/domain/uuid-v5';

// TR-1.6 PR 5 (H3): the data copy (JSON) and the CSV. The copy is checked and restored into an EMPTY user of the local database
// through the same command the owner would use. LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const SQUAT = uuidV5('exercise:Squat (Barbell)', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const RUN = '4f565d22-81b7-54d8-af14-c6393bafd0f6';
const TOOL = path.join(__dirname, '..', 'scripts', 'backup-tool.mjs');
const users: string[] = [];
test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

async function newUser(label: string) {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const client = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  return { id: data.user!.id, client };
}

const set = (position: number, weight: number | null, reps: number | null, rpe: number | null, type = 'normal') =>
  ({ id: randomUUID(), position, set_type: type, weight_kg: weight, reps, rpe, completed_at: '2026-12-01T08:10:00Z' });
const workout = (id: string, over: Record<string, unknown>, exercises: unknown[], cardio: unknown[] = [], base: number | null = null, change = randomUUID()) =>
  ({ change_id: change, base_revision: base, workout: { id, status: 'done', started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T09:00:00Z', ...over }, exercises, cardio });

/** Every row of the user's tables without the owner's id (the restore puts the rows under another user). */
async function snapshot(userId: string): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const t of [...BACKUP_TABLES, 'train_profiles'] as string[]) {
    const rows = (await admin.from(t).select('*').eq('user_id', userId).order('id')).data ?? [];
    out[t] = rows.map(({ user_id: _u, ...rest }) => rest);
  }
  return out;
}
const psql = (sql: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_train', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
const tool = (...args: string[]) => {
  try {
    return { code: 0, out: execFileSync('node', [TOOL, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    const x = e as { status: number; stderr: string };
    return { code: x.status, out: x.stderr };
  }
};

test('the copy of everything is checked, restored into an empty user exactly, twice with nothing doubled; the CSV has only live rows', async () => {
  test.setTimeout(120_000);
  const a = await newUser('kopija');
  const owner = a.client;
  const call = async (fn: string, p: unknown) => (await owner.rpc(fn, { p })).data as { result: string; revision?: number };

  // an import (Hevy) with a workout that came from it
  const importId = randomUUID();
  expect((await owner.from('train_imports').insert({ id: importId, user_id: a.id, source: 'hevy', file_hash: 'sha1:fiktyvus', counts: { workouts: 1 } })).error).toBeNull();
  const hevyId = randomUUID();
  expect((await call('train_save_workout', workout(hevyId, { name: 'Hevy diena', source: 'hevy', external_key: 'fiktyvus-1', import_id: importId, started_at: '2026-11-20T08:00:00Z', ended_at: '2026-11-20T09:00:00Z' },
    [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: [set(0, 50, 10, null)] }]))).result).toBe('saved');
  // a workout: edited once (revision 2), with warm-up, pain, no RPE, a note, and cardio inside
  const w1 = randomUUID();
  const ex1 = randomUUID();
  const inside = [{ id: randomUUID(), exercise_id: RUN, type: 'easy', started_at: '2026-12-01T08:50:00Z', duration_s: 600, distance_m: 2000, avg_hr: 140, max_hr: 160, rpe: 6 }];
  const exercises1 = [{ id: ex1, exercise_id: BENCH, position: 0, pain: true, note: 'petys, "švelniai"', sets: [set(0, 40, 10, null, 'warmup'), set(1, 62.5, 6, 8), set(2, 65, null, null)] }];
  expect((await call('train_save_workout', workout(w1, { name: 'Stūmimo diena', note: '=1+1 gerai' }, exercises1,
    inside))).result).toBe('saved');
  expect((await call('train_save_workout', workout(w1, { name: 'Stūmimo diena (taisyta)', note: '=1+1 gerai' }, exercises1,
    inside, 1))).result).toBe('saved');
  // a deleted workout, a second one, standalone cardio, a deleted cardio
  const w2 = randomUUID();
  await call('train_save_workout', workout(w2, { name: 'Ištrinta', started_at: '2026-12-03T08:00:00Z', ended_at: '2026-12-03T09:00:00Z' }, [{ id: randomUUID(), exercise_id: SQUAT, position: 0, sets: [set(0, 100, 5, 9)] }]));
  expect((await owner.rpc('train_set_workout_deleted', { p_id: w2, p_base_revision: 1, p_change_id: randomUUID(), p_deleted: true })).data.result).toBe('saved');
  const c1 = randomUUID();
  const c2 = randomUUID();
  await call('train_save_cardio', { change_id: randomUUID(), base_revision: null, cardio: { id: c1, exercise_id: RUN, started_at: '2026-12-05T07:00:00Z', duration_s: 1560, distance_m: 5200, avg_hr: null, max_hr: null, rpe: null, type: null } });
  await call('train_save_cardio', { change_id: randomUUID(), base_revision: null, cardio: { id: c2, exercise_id: RUN, started_at: '2026-12-06T07:00:00Z', duration_s: 900, distance_m: null } });
  expect((await owner.rpc('train_set_cardio_deleted', { p_id: c2, p_base_revision: 1, p_change_id: randomUUID(), p_deleted: true })).data.result).toBe('saved');
  // a routine, settings and an alias
  await call('train_save_routine', { change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: 'Stūmimas' }, exercises: [{ id: randomUUID(), exercise_id: BENCH, sets: 3 }, { id: randomUUID(), exercise_id: SQUAT, sets: 4, superset_group: 1, note: 'lėtai' }] });
  await call('train_save_exercise_settings', { change_id: randomUUID(), base_revision: null, settings: { exercise_id: BENCH, rest_s: 120 } });
  expect((await owner.from('train_exercise_aliases').insert({ user_id: a.id, source: 'manual', external_name: 'Mano spaudimas', exercise_id: BENCH })).error).toBeNull();
  expect((await owner.from('train_profiles').upsert({ user_id: a.id })).error).toBeNull();

  // the copy, made by the app's own code
  const made = await readBackup(owner, a.id, undefined, () => new Date('2026-12-23T10:00:00Z'), [{ id: 'phone-only' }]);
  expect(made.ok).toBe(true);
  if (!made.ok) return;
  const dir = mkdtempSync(path.join(tmpdir(), 'train-kopija-'));
  const file = path.join(dir, 'kopija.json');
  writeFileSync(file, made.text);
  expect(made.file.version).toBe(2);
  expect(made.file.shared_exercises?.map((e) => e.id).sort()).toEqual([BENCH, RUN, SQUAT].sort()); // the catalogue exercises the rows point at, named
  expect(made.file.row_counts.train_workouts).toEqual({ total: 3, deleted: 1 });
  expect(made.file.row_counts.train_cardio).toEqual({ total: 3, deleted: 1 });

  // the command checks the file on this computer
  const ok = tool('check', file);
  expect(ok.code, ok.out).toBe(0);
  expect(ok.out).toContain('Kopija tvarkinga');
  // a damaged file is refused: a changed value, a cut-off file, a missing table
  const tampered = JSON.parse(made.text);
  tampered.tables.train_sets[0].reps = 999;
  writeFileSync(path.join(dir, 'blogas.json'), JSON.stringify(tampered));
  const bad = tool('check', path.join(dir, 'blogas.json'));
  expect(bad.code).toBe(1);
  expect(bad.out).toContain('Kontrolinė suma nesutampa');
  const cut = JSON.parse(made.text);
  cut.tables.train_sets.pop();
  writeFileSync(path.join(dir, 'maziau.json'), JSON.stringify(cut));
  expect(tool('check', path.join(dir, 'maziau.json')).out).toContain('train_sets');
  writeFileSync(path.join(dir, 'ne-json.json'), '{"nebaigtas":');
  expect(tool('check', path.join(dir, 'ne-json.json')).code).toBe(1);

  // the original user is destroyed; a new, EMPTY user gets the copy
  const before = await snapshot(a.id);
  expect((await admin.auth.admin.deleteUser(a.id)).error).toBeNull();
  const b = await newUser('atkurta');
  expect(Object.values(await snapshot(b.id)).flat()).toHaveLength(0);
  const sqlFile = path.join(dir, 'atkurti.sql');
  const gen = tool('sql', file, '--user', b.id, '--out', sqlFile);
  expect(gen.code, gen.out).toBe(0);
  psql(readFileSync(sqlFile, 'utf8'));
  const after = await snapshot(b.id);
  after.train_profiles = before.train_profiles; // the new user's profile was made at sign-up; the rest must be identical
  expect(after).toEqual(before);
  // twice: nothing is doubled
  psql(readFileSync(sqlFile, 'utf8'));
  const again = await snapshot(b.id);
  again.train_profiles = before.train_profiles;
  expect(again).toEqual(before);
  // the restored user can use it: the history reads, a workout can be changed on top of the restored revision
  const restoredOwner = b.client;
  expect((await restoredOwner.rpc('train_save_workout', { p: workout(w1, { name: 'Po atkūrimo' }, exercises1, [], 2) })).data.result).toBe('saved');
  expect((await restoredOwner.from('train_history_summary').select('*')).data?.length ?? 0).toBeGreaterThan(0);

  // the CSV: only live rows, one per set and per cardio, dot decimals, unknown empty, formulas defused
  const csv = buildCsv(made.file);
  expect(csv.startsWith('\uFEFF' + CSV_COLUMNS.join(','))).toBe(true);
  const lines = csv.slice(1).trim().split('\r\n');
  // live: Hevy 1 set; Stūmimo diena 3 sets + 1 cardio inside; standalone cardio 1  (the deleted workout and the deleted cardio are not there)
  expect(lines).toHaveLength(1 + 1 + 3 + 1 + 1);
  expect(csv).not.toContain('Ištrinta');
  expect(csv).toContain(',62.5,6,,8,');
  expect(csv).toContain("'=1+1 gerai"); // text that a spreadsheet would read as a formula gets an apostrophe; the comma and quote are escaped
  expect(csv).toContain('"petys, ""švelniai"""');
  expect(lines.find((l) => l.includes(',65,,'))).toBeTruthy(); // the repetitions were unknown: an empty cell, not 0
  expect(csv).not.toMatch(/,0,/);
  expect(csv).toContain('2026-12-05,09:00,09:26,,kardio,Bėgimas,,,,,1560,,5200,,');
});
