// TR-1.4 PR 2 tests against LOCAL Supabase: train_last_sets ("what I did last time"), read only. Fictional users and data only.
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
const SQUAT = uuidV5('exercise:Squat (Barbell)');

const sets = (...s) => s.map(([weight_kg, reps, set_type = 'normal', rpe = null], i) => ({ id: uuid(), position: i, set_type, weight_kg, reps, rpe, completed_at: '2026-12-10T06:30:00Z' }));
function payload({ id = uuid(), st = 'done', started, exercises }) {
  return {
    change_id: uuid(), base_revision: null,
    workout: { id, name: 'Fiktyvi', status: st, started_at: started, ended_at: st === 'done' ? started : null },
    exercises, cardio: [],
  };
}
const ex = (exercise_id, position, s) => ({ id: uuid(), exercise_id, position, sets: s });
async function save(u, p) {
  const { data, error } = await u.client.rpc('train_save_workout', { p });
  assert.equal(error, null, JSON.stringify(error));
  assert.equal(data.result, 'saved');
}
const last = async (u, ids) => {
  const { data, error } = await u.client.rpc('train_last_sets', ids === undefined ? {} : { p_exercise_ids: ids });
  assert.equal(error, null, JSON.stringify(error));
  return data;
};

describe('train_last_sets', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('answers with the latest finished workout of each exercise, all its sets, warm-ups marked', async () => {
    await save(a, payload({ started: '2026-12-01T06:00:00Z', exercises: [ex(BENCH, 0, sets([50, 10]))] }));
    const newer = uuid();
    await save(a, payload({ id: newer, started: '2026-12-08T06:00:00Z', exercises: [ex(BENCH, 0, sets([40, 12, 'warmup'], [60, 8, 'normal', 7.5], [60, 7, 'failure'])), ex(SQUAT, 1, sets([80, 5]))] }));
    const rows = await last(a);
    const bench = rows.filter((r) => r.exercise_id === BENCH);
    assert.deepEqual(bench.map((r) => [r.set_position, r.set_type, Number(r.weight_kg), r.reps, r.rpe === null ? null : Number(r.rpe)]), [
      [0, 'warmup', 40, 12, null], [1, 'normal', 60, 8, 7.5], [2, 'failure', 60, 7, null],
    ]);
    assert.ok(bench.every((r) => r.workout_id === newer && r.local_date === '2026-12-08'));
    assert.equal(rows.filter((r) => r.exercise_id === SQUAT).length, 1);
    assert.deepEqual((await last(a, [SQUAT])).map((r) => r.exercise_id), [SQUAT]);
    assert.deepEqual(await last(a, []), []);
  });

  it('an unfinished (active) workout is never "last time"', async () => {
    await save(a, payload({ st: 'active', started: '2026-12-12T06:00:00Z', exercises: [ex(BENCH, 0, sets([999 / 10, 1]))] }));
    const bench = (await last(a, [BENCH])).filter((r) => r.exercise_id === BENCH);
    assert.equal(bench.length, 3); // still the finished one of 2026-12-08
    assert.equal(bench[0].local_date, '2026-12-08');
  });

  it('a deleted workout is not shown: the one before it is', async () => {
    const gone = uuid();
    await save(a, payload({ id: gone, started: '2026-12-14T06:00:00Z', exercises: [ex(SQUAT, 0, sets([100, 3]))] }));
    assert.equal((await last(a, [SQUAT]))[0].workout_id, gone);
    const r = await a.client.rpc('train_set_workout_deleted', { p_id: gone, p_base_revision: 1, p_change_id: uuid(), p_deleted: true });
    assert.equal(r.error, null, JSON.stringify(r.error));
    assert.equal(r.data.result, 'saved');
    const rows = await last(a, [SQUAT]);
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].weight_kg), 80);
  });

  it('a removed set is not shown', async () => {
    const wid = uuid();
    const s = sets([30, 5], [30, 6]);
    const row = uuidV5('exercise:Dumbbell Row');
    const we = uuid();
    const first = payload({ id: wid, started: '2026-12-15T06:00:00Z', exercises: [{ id: we, exercise_id: row, position: 0, sets: s }] });
    await save(a, first);
    assert.deepEqual((await last(a, [row])).map((r) => r.reps), [5, 6]);
    // saved again without the second set: it is removed
    const again = { ...first, change_id: uuid(), base_revision: 1, exercises: [{ id: we, exercise_id: row, position: 0, sets: [s[0]] }] };
    await save(a, again);
    assert.deepEqual((await last(a, [row])).map((r) => r.reps), [5]);
  });

  it('an exercise twice in one workout: the sets of both entries come back', async () => {
    const BIG = uuidV5('exercise:Dumbbell Row');
    await save(a, payload({ started: '2026-12-16T06:00:00Z', exercises: [ex(BIG, 0, sets([100, 5])), ex(BIG, 1, sets([90, 6], [90, 7]))] }));
    assert.deepEqual((await last(a, [BIG])).map((r) => [r.exercise_position, r.reps]), [[0, 5], [1, 6], [1, 7]]);
  });

  it('another user sees nothing of it', async () => {
    assert.deepEqual(await last(b), []);
    assert.deepEqual(await last(b, [BENCH, SQUAT]), []);
  });

  it('a visitor without sign-in is refused, and the function writes nothing', async () => {
    const r = await fresh().rpc('train_last_sets', {});
    assert.ok(r.error);
    const before = (await admin.from('train_sets').select('id', { count: 'exact', head: true })).count;
    await last(a);
    assert.equal((await admin.from('train_sets').select('id', { count: 'exact', head: true })).count, before);
  });
});
