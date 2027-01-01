// TR-1.6 PR 3 tests against LOCAL Supabase: cardio on its own through train_save_cardio. Fictional users and data only.
//  - new, changed (base revision), the same change twice (duplicate), an old revision (conflict), a deleted one ("deleted");
//  - unknown stays null; the database refuses a heart rate outside 30-250 and a maximum below the average;
//  - another user cannot take or change someone else's record.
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
const RUN = uuidV5('exercise:Running');
const save = async (u, id, base, cardio, change = uuid()) =>
  await u.client.rpc('train_save_cardio', { p: { change_id: change, base_revision: base, cardio: { id, exercise_id: RUN, started_at: '2026-12-05T07:00:00Z', ...cardio } } });
const row = async (id) => (await admin.from('train_cardio').select('*').eq('id', id).single()).data;

describe('cardio on its own', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('a new record keeps unknown as null (no zeros made up) and gets a local date', async () => {
    const id = uuid();
    const r = await save(a, id, null, { duration_s: 1560, distance_m: null, avg_hr: null, max_hr: null, rpe: null, type: null });
    assert.equal(r.data.result, 'saved');
    const c = await row(id);
    assert.equal(c.duration_s, 1560);
    for (const k of ['distance_m', 'avg_hr', 'max_hr', 'rpe', 'type']) assert.equal(c[k], null, k);
    assert.equal(c.local_date, '2026-12-05');
    assert.equal(c.source, 'train');
    assert.equal(c.revision, 1);
  });

  it('a change builds on the revision; the same change twice is "duplicate"; an old revision is a conflict', async () => {
    const id = uuid();
    assert.equal((await save(a, id, null, { duration_s: 600 })).data.result, 'saved');
    const change = uuid();
    const e = await save(a, id, 1, { duration_s: 700, distance_m: 2000, avg_hr: 140, max_hr: 170, rpe: 7.5, type: 'easy' }, change);
    assert.equal(e.data.result, 'saved');
    assert.equal(e.data.revision, 2);
    assert.equal((await save(a, id, 1, { duration_s: 700 }, change)).data.result, 'duplicate');
    const c = await save(a, id, 1, { duration_s: 999 });
    assert.equal(c.data.result, 'conflict');
    assert.equal(c.data.last_change_id, change);
    const stored = await row(id);
    assert.equal(stored.duration_s, 700);
    assert.equal(Number(stored.distance_m), 2000);
    assert.equal(Number(stored.rpe), 7.5);
  });

  it('a deleted record is not changed silently: the answer is "deleted"', async () => {
    const id = uuid();
    const s = await save(a, id, null, { duration_s: 600 });
    const d = (await a.client.rpc('train_set_cardio_deleted', { p_id: id, p_base_revision: s.data.revision, p_change_id: uuid(), p_deleted: true })).data;
    assert.equal(d.result, 'saved');
    assert.equal((await save(a, id, d.revision, { duration_s: 900 })).data.result, 'deleted');
    assert.equal((await row(id)).duration_s, 600);
  });

  it('the database refuses heart rates outside 30-250, a maximum below the average and an RPE off the 0,5 steps', async () => {
    for (const bad of [{ avg_hr: 29 }, { avg_hr: 251 }, { max_hr: 20 }, { avg_hr: 150, max_hr: 149 }, { rpe: 7.3 }, { rpe: 0.5 }, { rpe: 10.5 }]) {
      const id = uuid();
      const r = await save(a, id, null, { duration_s: 600, ...bad });
      assert.ok(r.error, `should be refused: ${JSON.stringify(bad)}`);
      assert.equal(await admin.from('train_cardio').select('id').eq('id', id).maybeSingle().then((x) => x.data), null);
    }
    assert.equal((await save(a, uuid(), null, { duration_s: 600, avg_hr: 150, max_hr: 150, rpe: 10 })).data.result, 'saved');
  });

  it('another user cannot take over or change a record they do not own', async () => {
    const id = uuid();
    assert.equal((await save(a, id, null, { duration_s: 600 })).data.result, 'saved');
    const r = await save(b, id, null, { duration_s: 1 });
    assert.ok(r.error || r.data.result !== 'saved');
    const r2 = await save(b, id, 1, { duration_s: 1 });
    assert.ok(r2.error || r2.data.result !== 'saved');
    assert.equal((await row(id)).duration_s, 600);
    assert.equal((await row(id)).user_id, a.id);
  });

  it('the exercise card reads its own cardio from the live view: the columns it needs, nobody else\'s, not a deleted one', async () => {
    const mine = uuid();
    const gone = uuid();
    assert.equal((await save(a, mine, null, { duration_s: 1800, distance_m: 5000, avg_hr: 150 })).data.result, 'saved');
    const g = await save(a, gone, null, { duration_s: 60 });
    assert.equal(g.data.result, 'saved');
    assert.equal((await save(b, uuid(), null, { duration_s: 999 })).data.result, 'saved');
    assert.equal((await a.client.rpc('train_set_cardio_deleted', { p_id: gone, p_base_revision: g.data.revision, p_change_id: uuid(), p_deleted: true })).data.result, 'saved');
    const r = await a.client.from('train_cardio_live').select('id,workout_id,exercise_id,started_at,local_date,type,duration_s,distance_m,avg_hr,max_hr,rpe').order('id');
    assert.equal(r.error, null);
    assert.ok(r.data.some((x) => x.id === mine && x.duration_s === 1800 && Number(x.distance_m) === 5000 && x.max_hr === null && x.workout_id === null));
    assert.ok(!r.data.some((x) => x.id === gone));
    assert.ok(r.data.every((x) => x.exercise_id === RUN && x.duration_s !== 999));
  });
});
