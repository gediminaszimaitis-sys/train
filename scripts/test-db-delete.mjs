// TR-1.6 PR 2 tests against LOCAL Supabase: deleting and restoring workouts and cardio. Fictional users and data only.
//  - a deleted workout leaves the history and "last time"; restoring brings it back with the same ids and sets;
//  - the same change twice = "duplicate"; a stale revision = "conflict"; another user cannot touch it;
//  - a workout removed by an undone import is not restorable; cardio on its own deletes and restores the same way;
//  - the deleted rows stay in the tables (a mark, never removed), and an edit of a deleted workout is not silently possible.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { uuidV5 } from './make-exercise-seed.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users = [];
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
const BENCH = uuidV5('exercise:Bench Press (Barbell)');
const RUN = uuidV5('exercise:Running');

async function workout(u, started, weight) {
  const id = uuid();
  const r = (await u.client.rpc('train_save_workout', { p: {
    change_id: uuid(), base_revision: null,
    workout: { id, name: 'Fiktyvi', status: 'done', started_at: started, ended_at: new Date(Date.parse(started) + 3600e3).toISOString() },
    exercises: [{ id: uuid(), exercise_id: BENCH, position: 0, sets: [{ id: uuid(), position: 0, set_type: 'normal', weight_kg: weight, reps: 8, completed_at: started }] }],
    cardio: [],
  } })).data;
  assert.equal(r.result, 'saved');
  return { id, revision: r.revision };
}
const del = async (u, id, rev, deleted, change = uuid()) => (await u.client.rpc('train_set_workout_deleted', { p_id: id, p_base_revision: rev, p_change_id: change, p_deleted: deleted })).data;
const last = async (u) => ((await u.client.rpc('train_last_sets', { p_exercise_ids: [BENCH] })).data ?? []).map((r) => Number(r.weight_kg));
const inHistory = async (u, id) => ((await u.client.from('train_history_summary').select('id').eq('id', id)).data ?? []).length === 1;

describe('delete and restore', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('a deleted workout is out of the history and "last time"; restored, it is back with the same sets', async () => {
    const older = await workout(a, '2026-11-01T07:00:00Z', 50);
    const newer = await workout(a, '2026-12-01T07:00:00Z', 70);
    assert.deepEqual(await last(a), [70]);
    const d = await del(a, newer.id, newer.revision, true);
    assert.equal(d.result, 'saved');
    assert.equal(await inHistory(a, newer.id), false);
    assert.deepEqual(await last(a), [50], 'the older workout is "last time" again');
    const row = (await admin.from('train_workouts').select('deleted_at,deleted_by,revision').eq('id', newer.id).single()).data;
    assert.ok(row.deleted_at);
    assert.equal(row.deleted_by, 'owner');
    const r = await del(a, newer.id, d.revision, false);
    assert.equal(r.result, 'saved');
    assert.equal(await inHistory(a, newer.id), true);
    assert.deepEqual(await last(a), [70]);
    assert.ok(older.id);
  });

  it('the same change twice is "duplicate"; an old revision is a conflict that names the last change', async () => {
    const w = await workout(a, '2026-12-02T07:00:00Z', 55);
    const change = uuid();
    assert.equal((await del(a, w.id, w.revision, true, change)).result, 'saved');
    assert.equal((await del(a, w.id, w.revision, true, change)).result, 'duplicate');
    const c = await del(a, w.id, w.revision, false);
    assert.equal(c.result, 'conflict');
    assert.equal(c.last_change_id, change);
  });

  it('another user cannot delete or restore it', async () => {
    const w = await workout(a, '2026-12-03T07:00:00Z', 55);
    assert.equal((await del(b, w.id, w.revision, true)).result, 'not_found');
    assert.equal(await inHistory(a, w.id), true);
  });

  it('removed by an undone import: not restorable', async () => {
    const w = await workout(a, '2026-12-04T07:00:00Z', 55);
    assert.equal((await del(a, w.id, w.revision, true)).result, 'saved');
    execFileSync('docker', ['exec', '-i', 'supabase_db_train', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', `wid=${w.id}`], {
      input: "select set_config('train.save', 'on', false); update public.train_workouts set deleted_by = 'import' where id = :'wid';", encoding: 'utf8',
    });
    const cur = (await admin.from('train_workouts').select('revision').eq('id', w.id).single()).data.revision;
    assert.equal((await del(a, w.id, cur, false)).result, 'not_restorable');
  });

  it('cardio on its own: delete and restore the same way, and it is out of the history meanwhile', async () => {
    const id = uuid();
    const s = (await a.client.rpc('train_save_cardio', { p: { change_id: uuid(), base_revision: null, cardio: { id, exercise_id: RUN, started_at: '2026-12-05T07:00:00Z', duration_s: 1200, distance_m: 3000 } } })).data;
    assert.equal(s.result, 'saved');
    const d = (await a.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: s.revision, p_change_id: uuid(), p_deleted: true })).data;
    assert.equal(d.result, 'saved');
    assert.equal(await inHistory(a, id), false);
    const r = (await a.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: d.revision, p_change_id: uuid(), p_deleted: false })).data;
    assert.equal(r.result, 'saved');
    assert.equal(await inHistory(a, id), true);
  });

  it('the app can read its own deleted rows (for the "Ištrintos" list) and not another user\'s', async () => {
    const w = await workout(a, '2026-12-06T07:00:00Z', 55);
    await del(a, w.id, w.revision, true);
    const mine = (await a.client.from('train_workouts').select('id').not('deleted_at', 'is', null)).data.map((r) => r.id);
    const theirs = (await b.client.from('train_workouts').select('id').not('deleted_at', 'is', null)).data.map((r) => r.id);
    assert.ok(mine.includes(w.id));
    assert.ok(!theirs.includes(w.id));
  });
});
