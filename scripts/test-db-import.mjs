// TR-1.2 import support tests against LOCAL Supabase. Fictional users and data only.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { loadDomain } from './load-domain.mjs';
import { uuidV5 } from './make-exercise-seed.mjs';

const { planImport, totalsOf } = await loadDomain('hevy-import');
const CSV = readFileSync('src/train/__tests__/fixtures/hevy-pavyzdys.csv', 'utf8');

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users = [];
const psql = (sql) => execFileSync('docker', ['exec', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-tAc', sql], { encoding: 'utf8' }).trim();

async function makeUser(label) {
  const email = `${label}-${uuid().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(error, null);
  const client = fresh();
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  const u = { id: data.user.id, client };
  users.push(u);
  return u;
}

const sid = (hevy) => uuidV5('exercise:' + hevy);
const catalogue = [
  ['Chest Press (Machine)', 'strength'], ['Decline Crunch', 'strength'], ['Plank', 'time'], ['Running', 'cardio'],
  ['Pull Up (Assisted)', 'strength'], ['Lunge (Dumbbell)', 'strength'],
].map(([n, kind]) => ({ exerciseId: sid(n), kind, loadKind: 'x', names: [n] }));
const choices = { 'Išgalvotas pratimas': { type: 'exercise', exerciseId: sid('Bench Press (Barbell)'), kind: 'strength', loadKind: 'x' } };

const rpc = async (u, fn, args) => {
  const { data, error } = await u.client.rpc(fn, args);
  assert.equal(error, null, JSON.stringify(error));
  return data;
};
async function newImport(u, over = {}) {
  const id = uuid();
  const { error } = await u.client.from('train_imports').insert({ id, user_id: u.id, source: 'hevy', file_hash: uuid(), ...over });
  assert.equal(error, null, JSON.stringify(error));
  return id;
}
/** Plan with the real planner against what the database already holds, then send what is ready. */
async function runImport(u, importId, csv = CSV, { only } = {}) {
  const live = (await u.client.from('train_workouts').select('external_key, deleted_by').eq('source', 'hevy').limit(1000)).data;
  const existing = {};
  for (const w of live) if (w.deleted_by !== 'import') existing[w.external_key] = w.deleted_by ? 'owner_deleted' : 'present';
  const plan = planImport({ csv, importId, catalogue, choices, existing });
  assert.equal(plan.counts.blocked, 0);
  const sent = [];
  for (const w of plan.workouts.filter((x) => x.status === 'ready').slice(0, only ?? 1000)) {
    const r = await rpc(u, 'train_save_workout', { p: w.payload });
    assert.equal(r.result, 'saved', JSON.stringify(r));
    sent.push(w);
  }
  return { plan, sent };
}
const liveCount = async (u, table) => (await u.client.from(table).select('id', { count: 'exact', head: true })).count;

describe('TRAIN import support (local)', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  beforeEach(async () => {
    a = await makeUser('a'); // every test starts with an owner who has no workouts
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('import, undo, same file again, and a third time adds nothing', async () => {
    const first = await newImport(a, { file_hash: 'same-file' });
    await runImport(a, first);
    assert.equal(await liveCount(a, 'train_workouts_live'), 2);

    assert.equal((await rpc(a, 'train_undo_import', { p_import_id: first })).result, 'undone');
    assert.equal(await liveCount(a, 'train_workouts_live'), 0);
    assert.equal(await liveCount(a, 'train_cardio_live'), 0);
    assert.equal((await rpc(a, 'train_undo_import', { p_import_id: first })).result, 'already_undone');

    const second = await newImport(a, { file_hash: 'same-file' }); // allowed: the first one is undone
    const { sent } = await runImport(a, second);
    assert.equal(sent.length, 2);
    assert.equal(await liveCount(a, 'train_workouts_live'), 2);
    assert.equal(await liveCount(a, 'train_cardio_live'), 1);
    assert.equal(await liveCount(a, 'train_sets_live'), 10);

    const third = await newImport(a, { file_hash: 'other-hash' });
    const again = await runImport(a, third);
    assert.equal(again.sent.length, 0, 'every workout is already there');
    assert.equal(await liveCount(a, 'train_workouts_live'), 2);
    await rpc(a, 'train_undo_import', { p_import_id: second });
  });

  it('ids made from the key alone would be refused after an undo (why import_id is part of them)', async () => {
    const imp1 = await newImport(a);
    const { plan } = await runImport(a, imp1);
    await rpc(a, 'train_undo_import', { p_import_id: imp1 });
    const old = plan.workouts[0].payload;
    const r = await rpc(a, 'train_save_workout', { p: { ...old, change_id: uuid(), workout: { ...old.workout, import_id: imp1 } } });
    assert.equal(r.result, 'deleted');
  });

  it('undo keeps what the owner edited, leaves hand-deleted alone, and include_edited removes the edited too', async () => {
    const imp = await newImport(a);
    const { sent } = await runImport(a, imp);
    const [w1, w2] = sent;
    // owner edits the first workout (revision 2)
    const p = structuredClone(w1.payload);
    p.change_id = uuid();
    p.base_revision = 1;
    p.workout.name = 'Pakeista ranka';
    assert.equal((await rpc(a, 'train_save_workout', { p })).result, 'saved');
    // owner deletes the second by hand
    const del = await rpc(a, 'train_set_workout_deleted', { p_id: w2.payload.workout.id, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });
    assert.equal(del.result, 'saved');

    const r = await rpc(a, 'train_undo_import', { p_import_id: imp });
    assert.deepEqual({ ...r }, { result: 'undone', workouts: 0, cardio: 0, kept_edited: 1 });
    assert.equal(await liveCount(a, 'train_workouts_live'), 1);
    const hand = (await admin.from('train_workouts').select('deleted_by').eq('id', w2.payload.workout.id)).data[0];
    assert.equal(hand.deleted_by, 'owner');

    const r2 = await rpc(a, 'train_undo_import', { p_import_id: imp, p_include_edited: true });
    assert.equal(r2.result, 'undone');
    assert.equal(r2.workouts, 1);
    assert.equal(await liveCount(a, 'train_workouts_live'), 0);
    assert.equal((await admin.from('train_workouts').select('deleted_by').eq('id', w2.payload.workout.id)).data[0].deleted_by, 'owner');
  });

  it("another user's import is not found and nothing changes", async () => {
    const imp = await newImport(a);
    await runImport(a, imp);
    assert.equal((await rpc(b, 'train_undo_import', { p_import_id: imp })).result, 'not_found');
    assert.equal(await liveCount(a, 'train_workouts_live'), 2);
    assert.equal((await rpc(a, 'train_undo_import', { p_import_id: uuid() })).result, 'not_found');
    await rpc(a, 'train_undo_import', { p_import_id: imp });
  });

  it('an interrupted import finished with a NEWER file: no duplicates, and undo removes the whole chain', async () => {
    const imp1 = await newImport(a);
    await runImport(a, imp1, CSV, { only: 1 }); // interrupted after the first workout
    assert.equal(await liveCount(a, 'train_workouts_live'), 1);

    const newer = CSV + '"Vakaras","31 Mar 2026, 18:00","31 Mar 2026, 18:40","","Plank",,"",0,"normal",,,,60,\n';
    const imp2 = await newImport(a, { continues_import_id: imp1 });
    const { sent } = await runImport(a, imp2, newer);
    assert.equal(sent.length, 2, 'the missing old workout and the new one');
    assert.equal(await liveCount(a, 'train_workouts_live'), 3);
    const keys = (await a.client.from('train_workouts_live').select('external_key').limit(1000)).data.map((x) => x.external_key);
    assert.equal(new Set(keys).size, keys.length);

    const r = await rpc(a, 'train_undo_import', { p_import_id: imp2 });
    assert.equal(r.workouts, 3);
    assert.equal(await liveCount(a, 'train_workouts_live'), 0);
    const left = (await admin.from('train_imports').select('id').eq('user_id', a.id).is('undone_at', null).in('id', [imp1, imp2])).data;
    assert.equal(left.length, 0);
  });

  it('continues_import_id must point at an own import and not at itself', async () => {
    const imp = await newImport(a);
    const own = await a.client.from('train_imports').insert({ user_id: a.id, source: 'hevy', file_hash: uuid(), continues_import_id: uuid() });
    assert.ok(own.error, 'unknown import');
    const bImp = await newImport(b);
    assert.ok((await a.client.from('train_imports').insert({ user_id: a.id, source: 'hevy', file_hash: uuid(), continues_import_id: bImp })).error);
    assert.ok((await a.client.from('train_imports').update({ continues_import_id: imp }).eq('id', imp)).error);
  });

  it('the summary by keys equals what the planner expects', async () => {
    const imp = await newImport(a);
    const { plan, sent } = await runImport(a, imp);
    const keys = sent.map((w) => w.key);
    const s = await rpc(a, 'train_hevy_summary', { p_keys: keys });
    const t = totalsOf(sent.map((w) => w.payload));
    assert.equal(s.workouts, t.workouts);
    assert.equal(s.exercises, t.exercises);
    assert.equal(s.sets, t.sets);
    assert.equal(s.cardio, t.cardio);
    assert.equal(BigInt(s.sum_reps), t.sum_reps);
    assert.equal(Number(s.sum_weight_kg) * 1000, Number(t.sum_weight_milli));
    assert.equal(BigInt(s.sum_set_duration_s), t.sum_set_duration_s);
    assert.equal(BigInt(s.sum_cardio_duration_s), t.sum_cardio_duration_s);
    assert.equal(Number(s.sum_cardio_distance_m) * 10, Number(t.sum_cardio_distance_tenths));
    assert.equal(plan.counts.workouts, 2);
    // another user sees none of it
    assert.equal((await rpc(b, 'train_hevy_summary', { p_keys: keys })).workouts, 0);
    await rpc(a, 'train_undo_import', { p_import_id: imp });
    assert.equal((await rpc(a, 'train_hevy_summary', { p_keys: keys })).workouts, 0);
  });

  describe('row counts for the backup', () => {
    it('match the raw counts incl. deleted rows, and the migration version', async () => {
      const imp = await newImport(a);
      await runImport(a, imp);
      await rpc(a, 'train_undo_import', { p_import_id: imp });
      await runImport(a, await newImport(a));
      const c = await rpc(a, 'train_data_counts', {});
      assert.equal(c.tables.train_workouts.total, 4);
      assert.equal(c.tables.train_imports.deleted, 1);
      const raw = async (table) => {
        const all = (await admin.from(table).select('*', { count: 'exact', head: true }).eq('user_id', a.id)).count;
        return all;
      };
      for (const [table, v] of Object.entries(c.tables)) assert.equal(v.total, await raw(table), table);
      assert.ok(c.tables.train_workouts.deleted > 0);
      assert.equal(Object.keys(c.tables).length, 11);
      assert.equal(c.schema_version, psql('select max(version) from supabase_migrations.schema_migrations'));
      assert.ok(c.schema_version >= '20261219200000', 'at least the import-support migration');
      assert.equal((await rpc(b, 'train_data_counts', {})).tables.train_workouts.total, 0);
      assert.ok((await fresh().rpc('train_data_counts')).error);
      assert.ok((await fresh().rpc('train_schema_version')).error);
    });

    it('a plain read stops at 1000 rows, the counts function sees them all', async () => {
      const u = await makeUser('big');
      const exId = sid('Bench Press (Barbell)');
      const wid = uuid();
      const weid = uuid();
      const setsPayload = Array.from({ length: 1100 }, (_, i) => ({ id: uuid(), position: i, weight_kg: 20, reps: 5, completed_at: '2026-12-01T10:00:00Z' }));
      const r = await rpc(u, 'train_save_workout', {
        p: {
          change_id: uuid(), base_revision: null,
          workout: { id: wid, name: 'Didelė', status: 'done', started_at: '2026-12-01T09:00:00Z', ended_at: '2026-12-01T11:00:00Z' },
          exercises: [{ id: weid, exercise_id: exId, sets: setsPayload }], cardio: [],
        },
      });
      assert.equal(r.result, 'saved');
      const plain = (await u.client.from('train_sets').select('id')).data;
      assert.equal(plain.length, 1000);
      assert.equal((await rpc(u, 'train_data_counts', {})).tables.train_sets.total, 1100);
      // paging in 1000s with a stable order reads all of them
      const got = [];
      for (let from = 0; ; from += 1000) {
        const page = (await u.client.from('train_sets').select('id').order('id').range(from, from + 999)).data;
        got.push(...page);
        if (page.length < 1000) break;
      }
      assert.equal(got.length, 1100);
      assert.equal(new Set(got.map((x) => x.id)).size, 1100);
    });
  });
});
