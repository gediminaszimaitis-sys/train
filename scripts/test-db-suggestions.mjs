// TR-2.2 PR 2 tests against LOCAL Supabase: train_suggestions (weight suggestions and the owner's decision). Fictional users and data only.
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
const ROW = uuidV5('exercise:Dumbbell Row');
const RUNNING = uuidV5('exercise:Running');

const sets = (...s) => s.map(([weight_kg, reps, set_type = 'normal', rpe = null], i) => ({ id: uuid(), position: i, set_type, weight_kg, reps, rpe, completed_at: '2026-12-10T06:30:00Z' }));
async function workout(u, started, exercise_id = BENCH) {
  const id = uuid();
  const { data, error } = await u.client.rpc('train_save_workout', {
    p: {
      change_id: uuid(), base_revision: null,
      workout: { id, name: 'Fiktyvi', status: 'done', started_at: started, ended_at: started },
      exercises: [{ id: uuid(), exercise_id, position: 0, sets: sets([60, 12, 'normal', 8.5]) }], cardio: [],
    },
  });
  assert.equal(error, null, JSON.stringify(error));
  assert.equal(data.result, 'saved');
  return id;
}
const sug = (workout_id, over = {}) => ({
  id: uuid(), exercise_id: BENCH, based_on_workout_id: workout_id, rule_version: 'dp-1', rule_code: 'step_up',
  weight_kg: 62.5, reps: [10, 10, 10], facts: { lastWeight: 60 }, advise_specialist: false, ...over,
});
const propose = async (u, s, change_id = uuid()) => {
  const { data, error } = await u.client.rpc('train_save_suggestion', { p: { change_id, suggestion: s } });
  assert.equal(error, null, JSON.stringify(error));
  return data;
};
const decide = async (u, over) => {
  const { data, error } = await u.client.rpc('train_decide_suggestion', { p: { change_id: uuid(), ...over } });
  assert.equal(error, null, JSON.stringify(error));
  return data;
};
const row = async (id) => (await admin.from('train_suggestions').select('*').eq('id', id).single()).data;

describe('train_suggestions', () => {
  let a;
  let b;
  let wa; // a's workout
  let wb; // b's workout
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
    wa = await workout(a, '2026-12-01T06:00:00Z');
    wb = await workout(b, '2026-12-01T06:00:00Z');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('a suggestion is saved as "proposed", with the rule version, the reason facts and the numbers as sent', async () => {
    const s = sug(wa, { facts: { lastWeight: 60, lastReps: [12, 12, 12] } });
    const r = await propose(a, s);
    assert.deepEqual([r.result, r.revision, r.status, r.id], ['saved', 1, 'proposed', s.id]);
    const stored = await row(s.id);
    assert.equal(stored.user_id, a.id);
    assert.equal(stored.rule_version, 'dp-1');
    assert.equal(stored.rule_code, 'step_up');
    assert.equal(Number(stored.suggested_weight_kg), 62.5);
    assert.deepEqual(stored.suggested_reps, [10, 10, 10]);
    assert.deepEqual(stored.facts, { lastWeight: 60, lastReps: [12, 12, 12] });
    assert.equal(stored.final_reps, null);
    assert.equal(stored.final_weight_kg, null);
    assert.equal(stored.decided_at, null);
  });

  it('a retry with the same change_id is "duplicate": nothing new, nothing changed', async () => {
    const w = await workout(a, '2026-12-02T06:00:00Z');
    const s = sug(w);
    const change = uuid();
    assert.equal((await propose(a, s, change)).result, 'saved');
    const again = await propose(a, s, change);
    assert.deepEqual([again.result, again.revision], ['duplicate', 1]);
    assert.equal((await admin.from('train_suggestions').select('id').eq('based_on_workout_id', w)).data.length, 1);
  });

  it('the same id with another change, and the same rule asking again about the same workout, are conflicts', async () => {
    const w = await workout(a, '2026-12-03T06:00:00Z');
    const s = sug(w);
    assert.equal((await propose(a, s)).result, 'saved');
    const sameId = await propose(a, { ...s, weight_kg: 65 });
    assert.equal(sameId.result, 'conflict');
    const otherId = await propose(a, sug(w));
    assert.equal(otherId.result, 'conflict');
    assert.equal(otherId.id, s.id);
    assert.equal(Number((await row(s.id)).suggested_weight_kg), 62.5);
  });

  it('a newer suggestion replaces the open one of the exercise ("superseded"); another exercise is not touched', async () => {
    const w1 = await workout(a, '2026-12-04T06:00:00Z', SQUAT);
    const w2 = await workout(a, '2026-12-05T06:00:00Z', SQUAT);
    const first = sug(w1, { exercise_id: SQUAT, weight_kg: 100 });
    const second = sug(w2, { exercise_id: SQUAT, weight_kg: 102.5 });
    const bench = await workout(a, '2026-12-05T07:00:00Z', ROW);
    const other = sug(bench, { exercise_id: ROW, weight_kg: 30, rule_code: 'more_reps' });
    await propose(a, first);
    await propose(a, other);
    assert.equal((await propose(a, second)).result, 'saved');
    assert.equal((await row(first.id)).status, 'superseded');
    assert.equal((await row(first.id)).revision, 2);
    assert.equal((await row(second.id)).status, 'proposed');
    assert.equal((await row(other.id)).status, 'proposed');
    // a superseded suggestion cannot be decided
    const d = await decide(a, { id: first.id, base_revision: 2, decision: 'accept' });
    assert.deepEqual([d.result, d.status], ['conflict', 'superseded']);
  });

  it('a suggestion made from an OLDER workout never replaces one made from a later workout ("stale")', async () => {
    const early = await workout(a, '2026-12-06T06:00:00Z', ROW);
    const late = await workout(a, '2026-12-07T06:00:00Z', ROW);
    const newer = sug(late, { exercise_id: ROW, rule_code: 'more_reps', weight_kg: 32.5 });
    await propose(a, newer);
    const older = await propose(a, sug(early, { exercise_id: ROW, rule_code: 'more_reps', weight_kg: 30 }));
    assert.equal(older.result, 'stale');
    assert.equal((await row(newer.id)).status, 'proposed');
  });

  it('accept: the suggested numbers become the final ones; the suggestion itself is unchanged', async () => {
    const w = await workout(a, '2026-12-08T06:00:00Z', SQUAT);
    const s = sug(w, { exercise_id: SQUAT, weight_kg: 90, reps: [8, 8] });
    await propose(a, s);
    const d = await decide(a, { id: s.id, base_revision: 1, decision: 'accept' });
    assert.deepEqual([d.result, d.status, d.revision], ['saved', 'accepted', 2]);
    const r = await row(s.id);
    assert.equal(Number(r.final_weight_kg), 90);
    assert.deepEqual(r.final_reps, [8, 8]);
    assert.ok(r.decided_at);
    assert.equal(Number(r.suggested_weight_kg), 90);
  });

  it('edit: the owner\'s own weight and reps; the suggestion stays as it was made', async () => {
    const w = await workout(a, '2026-12-09T06:00:00Z', ROW);
    const s = sug(w, { exercise_id: ROW, weight_kg: 32.5, reps: [10, 10], rule_code: 'step_up' });
    await propose(a, s);
    const d = await decide(a, { id: s.id, base_revision: 1, decision: 'edit', final_weight_kg: 30, final_reps: [10, 9] });
    assert.deepEqual([d.result, d.status], ['saved', 'edited']);
    const r = await row(s.id);
    assert.equal(Number(r.final_weight_kg), 30);
    assert.deepEqual(r.final_reps, [10, 9]);
    assert.equal(Number(r.suggested_weight_kg), 32.5);
    assert.deepEqual(r.suggested_reps, [10, 10]);
  });

  it('reject: no final values, and the same rule does not ask again about the same workout', async () => {
    const w = await workout(a, '2026-12-10T06:00:00Z', ROW);
    const s = sug(w, { exercise_id: ROW, weight_kg: 35, reps: [10, 10], rule_code: 'step_up' });
    await propose(a, s);
    const d = await decide(a, { id: s.id, base_revision: 1, decision: 'reject' });
    assert.deepEqual([d.result, d.status], ['saved', 'rejected']);
    const r = await row(s.id);
    assert.equal(r.final_weight_kg, null);
    assert.equal(r.final_reps, null);
    assert.ok(r.decided_at);
    assert.equal((await propose(a, sug(w, { exercise_id: ROW, weight_kg: 35, reps: [10, 10] }))).result, 'conflict');
  });

  it('a retry of a decision is "duplicate"; a second decision on a decided suggestion is a conflict, nothing is overwritten', async () => {
    const w = await workout(a, '2026-12-11T06:00:00Z', ROW);
    const s = sug(w, { exercise_id: ROW, weight_kg: 35, reps: [10, 10] });
    await propose(a, s);
    const change = uuid();
    const d = await decide(a, { id: s.id, base_revision: 1, decision: 'accept', change_id: change });
    assert.equal(d.result, 'saved');
    assert.deepEqual(
      (await decide(a, { id: s.id, base_revision: 1, decision: 'accept', change_id: change })).result, 'duplicate');
    // "the other phone": same base revision 1, another decision
    const other = await decide(a, { id: s.id, base_revision: 1, decision: 'reject' });
    assert.deepEqual([other.result, other.status, other.revision], ['conflict', 'accepted', 2]);
    assert.equal((await row(s.id)).status, 'accepted');
  });

  it('an unknown value stays null: a suggestion with no weight (assisted, body weight) keeps null, never 0', async () => {
    const w = await workout(a, '2026-12-12T06:00:00Z', uuidV5('exercise:Pull Up (Assisted)'));
    const s = sug(w, { exercise_id: uuidV5('exercise:Pull Up (Assisted)'), weight_kg: null, reps: [9, 8, 8], rule_code: 'more_reps' });
    assert.equal((await propose(a, s)).result, 'saved');
    assert.equal((await row(s.id)).suggested_weight_kg, null);
    const d = await decide(a, { id: s.id, base_revision: 1, decision: 'accept' });
    assert.equal(d.result, 'saved');
    assert.equal((await row(s.id)).final_weight_kg, null);
  });

  it('bad input is refused, nothing is rounded or turned into 0: fractional reps, reps not a list, empty list, weight over 1000, unknown rule code, unknown decision', async () => {
    const w = await workout(a, '2026-12-13T06:00:00Z', ROW);
    const call = (over) => a.client.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(w, { exercise_id: ROW, ...over }) } });
    const bad = [
      [{ reps: [10, 10.5] }, '22P02'], [{ reps: 'ten' }, '22023'], [{ reps: [] }, '23502'], [{ reps: [10, null] }, '23514'], [{ reps: [-1] }, '23514'],
      [{ weight_kg: 1000.5 }, '23514'], [{ rule_code: 'no_data' }, '23514'], [{ rule_code: 'whatever' }, '23514'], [{ rule_version: '  ' }, '22023'],
    ];
    for (const [over, code] of bad) {
      const r = await call(over);
      assert.equal(r.error?.code, code, `${JSON.stringify(over)}: ${JSON.stringify(r.error)}`);
    }
    assert.equal((await admin.from('train_suggestions').select('id').eq('based_on_workout_id', w)).data.length, 0);
    const ok = sug(w, { exercise_id: ROW, rule_code: 'more_reps' });
    await propose(a, ok);
    assert.ok((await a.client.rpc('train_decide_suggestion', { p: { change_id: uuid(), id: ok.id, base_revision: 1, decision: 'maybe' } })).error);
    assert.ok((await a.client.rpc('train_decide_suggestion', { p: { change_id: uuid(), id: ok.id, base_revision: 1, decision: 'edit', final_weight_kg: 30, final_reps: [] } })).error);
    assert.ok((await a.client.rpc('train_decide_suggestion', { p: { change_id: uuid(), id: ok.id, base_revision: 1, decision: 'edit', final_weight_kg: 30, final_reps: [10.5] } })).error);
    assert.equal((await row(ok.id)).status, 'proposed');
  });

  it('written only by the functions: a direct insert and a direct update are refused', async () => {
    const w = await workout(a, '2026-12-14T06:00:00Z', ROW);
    const direct = await a.client.from('train_suggestions').insert({
      id: uuid(), exercise_id: ROW, based_on_workout_id: w, rule_version: 'dp-1', rule_code: 'more_reps', suggested_reps: [10],
    });
    assert.ok(direct.error, 'a direct insert is refused');
    const s = sug(w, { exercise_id: ROW, rule_code: 'more_reps' });
    await propose(a, s);
    const upd = await a.client.from('train_suggestions').update({ status: 'accepted', final_reps: [10], decided_at: new Date().toISOString() }).eq('id', s.id).select();
    assert.ok(upd.error || upd.data.length === 0, 'a direct update is refused');
    assert.equal((await row(s.id)).status, 'proposed');
  });

  it('what was suggested cannot be rewritten, not even by the service role', async () => {
    const w = await workout(a, '2026-12-15T06:00:00Z', ROW);
    const s = sug(w, { exercise_id: ROW, rule_code: 'more_reps' });
    await propose(a, s);
    const r = await admin.from('train_suggestions').update({ suggested_weight_kg: 999 }).eq('id', s.id);
    assert.ok(r.error);
    assert.equal(Number((await row(s.id)).suggested_weight_kg), 62.5);
  });

  it('there is no delete: the app cannot delete', async () => {
    const s = (await admin.from('train_suggestions').select('id').eq('user_id', a.id).limit(1)).data[0];
    const r = await a.client.from('train_suggestions').delete().eq('id', s.id).select();
    assert.ok(r.error || r.data.length === 0);
    assert.equal((await admin.from('train_suggestions').select('id').eq('id', s.id)).data.length, 1);
  });

  it('another user sees none of it and cannot decide it', async () => {
    const mine = await workout(a, '2026-12-16T06:00:00Z', ROW);
    const s = sug(mine, { exercise_id: ROW, rule_code: 'more_reps' });
    await propose(a, s);
    assert.deepEqual((await b.client.from('train_suggestions').select('id')).data, []);
    assert.deepEqual((await b.client.from('train_suggestions').select('id').eq('id', s.id)).data, []);
    const d = await decide(b, { id: s.id, base_revision: 1, decision: 'reject' });
    assert.equal(d.result, 'not_found');
    assert.equal((await row(s.id)).status, 'proposed');
    assert.equal((await a.client.from('train_suggestions').select('id').eq('id', s.id)).data.length, 1);
  });

  it('another user cannot attach a suggestion to your workout, or you to theirs; nor to somebody else\'s own exercise', async () => {
    // b points at a's workout
    const toA = await b.client.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(wa) } });
    assert.ok(toA.error, 'a foreign workout is refused');
    // a points at b's workout
    const toB = await a.client.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(wb) } });
    assert.ok(toB.error, 'a foreign workout is refused');
    // b's own exercise cannot be used by a
    const own = uuid();
    const made = await admin.from('train_exercises').insert({ id: own, user_id: b.id, name_lt: 'Fiktyvus B pratimas', kind: 'strength', load_kind: 'external', step_kg: 2.5 });
    assert.equal(made.error, null, JSON.stringify(made.error));
    const w = await workout(a, '2026-12-17T06:00:00Z', ROW);
    const bad = await a.client.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(w, { exercise_id: own }) } });
    assert.ok(bad.error, 'a foreign exercise is refused');
    // a cardio exercise cannot be suggested a weight
    const cardio = await a.client.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(w, { exercise_id: RUNNING }) } });
    assert.ok(cardio.error, 'a cardio exercise is refused');
    assert.equal((await admin.from('train_suggestions').select('id').eq('user_id', b.id)).data.length, 0);
  });

  it('a visitor without sign-in can neither read nor call', async () => {
    const v = fresh();
    const read = await v.from('train_suggestions').select('id');
    assert.ok(read.error || read.data.length === 0);
    assert.ok((await v.rpc('train_save_suggestion', { p: { change_id: uuid(), suggestion: sug(wa) } })).error);
    assert.ok((await v.rpc('train_decide_suggestion', { p: { change_id: uuid(), id: uuid(), base_revision: 1, decision: 'accept' } })).error);
  });
});
