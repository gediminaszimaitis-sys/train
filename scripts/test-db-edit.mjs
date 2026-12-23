// TR-1.6 PR 1 tests against LOCAL Supabase: editing a finished workout through train_save_workout. Fictional users and data only.
//  - an edit leaves source, external_key and import_id as they are (also when the phone's copy says otherwise);
//  - the time the workout had before its first move is remembered once (original_started_at / original_ended_at);
//  - the workout's cardio is kept when the edit sends it and removed only when the edit leaves it out;
//  - a second edit on a stale revision is a conflict, and the app cannot write the remembered time by hand.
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

const rpc = async (u, p) => (await u.client.rpc('train_save_workout', { p })).data;
const row = async (id) => (await admin.from('train_workouts').select('*').eq('id', id).single()).data;
const WID = () => uuid();

/** A Hevy-style workout: source, external_key and import_id are set, with one set and one cardio record inside. */
async function hevyWorkout(u) {
  const imp = uuid();
  const ins = await u.client.from('train_imports').insert({ id: imp, user_id: u.id, source: 'hevy', file_hash: uuid() });
  assert.equal(ins.error, null, JSON.stringify(ins.error));
  const id = WID();
  const set = uuid();
  const we = uuid();
  const cardio = uuid();
  const key = `hevy:fiktyvi-${id.slice(0, 8)}`;
  const base = {
    workout: { id, name: 'Fiktyvi Hevy', status: 'done', started_at: '2026-12-01T06:00:00Z', ended_at: '2026-12-01T07:00:00Z', source: 'hevy', external_key: key, import_id: imp },
    exercises: [{ id: we, exercise_id: BENCH, position: 0, sets: [{ id: set, position: 0, set_type: 'normal', weight_kg: 60, reps: 8, completed_at: '2026-12-01T06:30:00Z' }] }],
    cardio: [{ id: cardio, exercise_id: RUN, type: null, started_at: '2026-12-01T06:50:00Z', duration_s: 600, distance_m: 1500, source: 'hevy', external_key: `${key}#c0`, import_id: imp }],
  };
  const r = await rpc(u, { change_id: uuid(), base_revision: null, ...base });
  assert.equal(r.result, 'saved');
  return { id, imp, key, set, we, cardio, base, revision: r.revision };
}

describe('editing a finished workout', () => {
  let a;
  before(async () => {
    a = await makeUser('a');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('keeps source, external_key and import_id of a Hevy workout, even when the edit says "train" and nothing', async () => {
    const h = await hevyWorkout(a);
    const edited = structuredClone(h.base);
    edited.workout.source = 'train';
    edited.workout.external_key = null;
    edited.workout.import_id = null;
    edited.workout.name = 'Pataisyta';
    edited.exercises[0].sets[0].weight_kg = 62.5;
    const r = await rpc(a, { change_id: uuid(), base_revision: h.revision, ...edited });
    assert.equal(r.result, 'saved');
    assert.equal(r.revision, 2);
    const w = await row(h.id);
    assert.equal(w.name, 'Pataisyta');
    assert.equal(w.source, 'hevy');
    assert.equal(w.external_key, h.key);
    assert.equal(w.import_id, h.imp);
    const c = (await admin.from('train_cardio').select('*').eq('id', h.cardio).single()).data;
    assert.equal(c.source, 'hevy');
    assert.equal(c.external_key, `${h.key}#c0`);
    assert.equal(c.import_id, h.imp);
    assert.equal(c.deleted_at, null);
    assert.equal(Number((await admin.from('train_sets').select('weight_kg').eq('id', h.set).single()).data.weight_kg), 62.5);
  });

  it('remembers the time before the first move, once, and not at all when the time did not change', async () => {
    const h = await hevyWorkout(a);
    const same = structuredClone(h.base);
    same.workout.name = 'Tik pavadinimas';
    const r1 = await rpc(a, { change_id: uuid(), base_revision: h.revision, ...same });
    let w = await row(h.id);
    assert.equal(w.original_started_at, null);
    assert.equal(w.original_ended_at, null);

    const moved = structuredClone(h.base);
    moved.workout.started_at = '2026-12-02T09:00:00Z';
    moved.workout.ended_at = '2026-12-02T10:00:00Z';
    const r2 = await rpc(a, { change_id: uuid(), base_revision: r1.revision, ...moved });
    assert.equal(r2.result, 'saved');
    w = await row(h.id);
    assert.equal(new Date(w.original_started_at).toISOString(), '2026-12-01T06:00:00.000Z');
    assert.equal(new Date(w.original_ended_at).toISOString(), '2026-12-01T07:00:00.000Z');
    assert.equal(w.local_date, '2026-12-02');

    const again = structuredClone(h.base);
    again.workout.started_at = '2026-12-03T09:00:00Z';
    again.workout.ended_at = '2026-12-03T10:00:00Z';
    const r3 = await rpc(a, { change_id: uuid(), base_revision: r2.revision, ...again });
    assert.equal(r3.result, 'saved');
    w = await row(h.id);
    assert.equal(new Date(w.original_started_at).toISOString(), '2026-12-01T06:00:00.000Z', 'the first time stays');
    assert.equal(new Date(w.started_at).toISOString(), '2026-12-03T09:00:00.000Z');
  });

  it('a workout that was never moved has no remembered time; a deleted and restored one keeps what it had', async () => {
    const h = await hevyWorkout(a);
    const del = await a.client.rpc('train_set_workout_deleted', { p_id: h.id, p_base_revision: h.revision, p_change_id: uuid(), p_deleted: true });
    assert.equal(del.data.result, 'saved');
    const res = await a.client.rpc('train_set_workout_deleted', { p_id: h.id, p_base_revision: del.data.revision, p_change_id: uuid(), p_deleted: false });
    assert.equal(res.data.result, 'saved');
    const w = await row(h.id);
    assert.equal(w.original_started_at, null);
  });

  it('keeps the workout\'s cardio when the edit sends it; an edit that leaves it out removes it (so the phone must always send it)', async () => {
    const h = await hevyWorkout(a);
    const withCardio = structuredClone(h.base);
    withCardio.workout.name = 'Su kardio';
    const r1 = await rpc(a, { change_id: uuid(), base_revision: h.revision, ...withCardio });
    assert.equal((await admin.from('train_cardio').select('deleted_at').eq('id', h.cardio).single()).data.deleted_at, null);
    const without = structuredClone(h.base);
    without.cardio = [];
    const r2 = await rpc(a, { change_id: uuid(), base_revision: r1.revision, ...without });
    assert.equal(r2.result, 'saved');
    assert.notEqual((await admin.from('train_cardio').select('deleted_at').eq('id', h.cardio).single()).data.deleted_at, null);
  });

  it('a stale revision is a conflict that names the last change; the same change again is a duplicate', async () => {
    const h = await hevyWorkout(a);
    const change = uuid();
    const one = structuredClone(h.base);
    one.workout.name = 'Pirma';
    assert.equal((await rpc(a, { change_id: change, base_revision: h.revision, ...one })).result, 'saved');
    assert.equal((await rpc(a, { change_id: change, base_revision: h.revision, ...one })).result, 'duplicate');
    const two = structuredClone(h.base);
    two.workout.name = 'Antra';
    const c = await rpc(a, { change_id: uuid(), base_revision: h.revision, ...two });
    assert.equal(c.result, 'conflict');
    assert.equal(c.revision, 2);
    assert.equal(c.last_change_id, change);
    assert.equal((await row(h.id)).name, 'Pirma');
    // a phone that thinks a workout is new (base null) while the server has it: a conflict that names the change on the server
    const fresh1 = structuredClone(h.base);
    const n = await rpc(a, { change_id: uuid(), base_revision: null, ...fresh1 });
    assert.equal(n.result, 'conflict');
    assert.equal(n.last_change_id, change);
  });

  it('the app cannot write the remembered time by hand', async () => {
    const h = await hevyWorkout(a);
    const r = await a.client.from('train_workouts').update({ original_started_at: '2020-01-01T00:00:00Z' }).eq('id', h.id);
    assert.ok(r.error, 'a direct write is refused');
    assert.equal((await row(h.id)).original_started_at, null);
  });
});
