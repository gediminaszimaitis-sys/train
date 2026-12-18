// Database tests against LOCAL Supabase (`npx supabase start` first). Uses throw-away fictional users.
// Needs Docker; not part of `npm run check`. The local admin key is read from `supabase status` and never leaves this process.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const publishable = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });

const password = 'bandymo-slaptazodis-123';
const users = [];

async function makeUser(label) {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(error, null);
  const client = fresh();
  const signIn = await client.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null);
  const user = { id: data.user.id, email, client };
  users.push(user);
  return user;
}

describe('TRAIN database (local)', () => {
  let a;
  let b;
  before(async () => {
    a = await makeUser('a');
    b = await makeUser('b');
  });
  after(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  });

  it('nobody can register themselves', async () => {
    const { error } = await fresh().auth.signUp({ email: `x-${randomUUID().slice(0, 8)}@example.test`, password });
    assert.ok(error, 'sign up must be refused');
  });

  it('a wrong password is refused', async () => {
    const { data, error } = await fresh().auth.signInWithPassword({ email: a.email, password: 'netinkamas-slaptazodis' });
    assert.ok(error);
    assert.equal(data.session, null);
  });

  it('a user stores and reads their own row', async () => {
    const ins = await a.client.from('train_profiles').insert({ user_id: a.id });
    assert.equal(ins.error, null);
    const sel = await a.client.from('train_profiles').select('user_id, timezone');
    assert.equal(sel.error, null);
    assert.deepEqual(sel.data, [{ user_id: a.id, timezone: 'Europe/Vilnius' }]);
  });

  it('another user sees none of it', async () => {
    const sel = await b.client.from('train_profiles').select('user_id');
    assert.equal(sel.error, null);
    assert.deepEqual(sel.data, []);
    const byId = await b.client.from('train_profiles').select('user_id').eq('user_id', a.id);
    assert.deepEqual(byId.data, []);
  });

  it('another user cannot change or add rows for someone else', async () => {
    const upd = await b.client.from('train_profiles').update({ timezone: 'UTC' }).eq('user_id', a.id).select();
    assert.deepEqual(upd.data, []);
    const ins = await b.client.from('train_profiles').insert({ user_id: a.id });
    assert.ok(ins.error, 'inserting a row for another user must fail');
    const check = await admin.from('train_profiles').select('timezone').eq('user_id', a.id);
    assert.deepEqual(check.data, [{ timezone: 'Europe/Vilnius' }]);
  });

  it('the app cannot delete rows', async () => {
    const del = await a.client.from('train_profiles').delete().eq('user_id', a.id).select();
    assert.ok(del.error || del.data.length === 0, 'delete must not remove the row');
    const check = await admin.from('train_profiles').select('user_id').eq('user_id', a.id);
    assert.equal(check.data.length, 1);
  });

  it('a signed-out visitor reads nothing', async () => {
    const sel = await fresh().from('train_profiles').select('user_id');
    assert.ok(sel.error || sel.data.length === 0);
  });

  it('every public table has row level security on', () => {
    const out = execFileSync(
      'docker',
      ['exec', `supabase_db_${status.PROJECT_ID ?? 'train'}`, 'psql', '-U', 'postgres', '-tAc', "select tablename from pg_tables where schemaname = 'public' and not rowsecurity"],
      { encoding: 'utf8' },
    );
    assert.equal(out.trim(), '', `tables without RLS: ${out}`);
  });
});
