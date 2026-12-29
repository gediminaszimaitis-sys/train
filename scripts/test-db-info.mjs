// TR-1.7 PR 2: step texts of exercises (train_exercise_info) against LOCAL Supabase. Fictional users only.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { createClient } from '@supabase/supabase-js';

import { outputs } from './make-info-sql.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(status.API_URL, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, opts);
const anon = createClient(status.API_URL, status.PUBLISHABLE_KEY ?? status.ANON_KEY, opts);
const password = 'bandymo-slaptazodis-123';
const { rows, parts } = outputs();
let user;

describe('TRAIN exercise step texts (local)', () => {
  before(async () => {
    const email = `info-${uuid().slice(0, 8)}@example.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(error, null);
    const client = createClient(status.API_URL, status.PUBLISHABLE_KEY ?? status.ANON_KEY, opts);
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    user = { id: data.user.id, client };
  });
  after(async () => {
    await admin.auth.admin.deleteUser(user.id);
  });

  it('holds English and Lithuanian steps for every exercise of batch 1, once each', async () => {
    const ids = rows.map((r) => r.exId);
    const data = [];
    for (let i = 0; i < ids.length; i += 40) {
      const { data: part, error } = await user.client.from('train_exercise_info').select('exercise_id, lang, steps, review').in('exercise_id', ids.slice(i, i + 40));
      assert.equal(error, null);
      data.push(...part);
    }
    assert.equal(data.length, rows.length * 2);
    for (const r of rows) {
      const en = data.find((x) => x.exercise_id === r.exId && x.lang === 'en');
      const lt = data.find((x) => x.exercise_id === r.exId && x.lang === 'lt');
      assert.deepEqual(en?.steps, r.en, r.name);
      assert.deepEqual(lt?.steps, r.lt, r.name);
      assert.equal(en.review, 'source');
      assert.equal(lt.review, 'machine');
    }
  });

  it('holds English (source) and Lithuanian (machine) steps for every exercise of the text parts, once each', async () => {
    assert.ok(parts.length > 0, 'at least one text part');
    for (const { n, rows: list } of parts) {
      const ids = list.map((r) => r.exId);
      const data = [];
      for (let i = 0; i < ids.length; i += 40) {
        const { data: chunk, error } = await user.client.from('train_exercise_info').select('exercise_id, lang, steps, review').in('exercise_id', ids.slice(i, i + 40));
        assert.equal(error, null);
        data.push(...chunk);
      }
      assert.equal(data.length, list.length * 2, `part ${n}`);
      const by = new Map(data.map((x) => [`${x.exercise_id}:${x.lang}`, x]));
      for (const r of list) {
        assert.deepEqual(by.get(`${r.exId}:en`)?.steps, r.en, r.name);
        assert.deepEqual(by.get(`${r.exId}:lt`)?.steps, r.lt, r.name);
        assert.equal(by.get(`${r.exId}:en`).review, 'source');
        assert.equal(by.get(`${r.exId}:lt`).review, 'machine');
      }
    }
  });

  it('a signed-in user can read but not write; a visitor sees nothing', async () => {
    const one = rows[0].exId;
    assert.notEqual((await user.client.from('train_exercise_info').insert({ exercise_id: one, lang: 'en', steps: ['x'], review: 'reviewed' })).error, null);
    await user.client.from('train_exercise_info').update({ review: 'reviewed' }).eq('exercise_id', one);
    await user.client.from('train_exercise_info').delete().eq('exercise_id', one);
    const { data } = await admin.from('train_exercise_info').select('review').eq('exercise_id', one);
    assert.equal(data.length, 2);
    assert.ok(!data.some((x) => x.review === 'reviewed'));
    const seen = await anon.from('train_exercise_info').select('id').limit(5);
    assert.ok(seen.error !== null || seen.data.length === 0);
  });

  it('only one text per exercise and language, and the steps must be a non-empty list', async () => {
    const dup = await admin.from('train_exercise_info').insert({ exercise_id: rows[0].exId, lang: 'en', steps: ['x'], review: 'source' });
    assert.notEqual(dup.error, null);
    const empty = await admin.from('train_exercise_info').insert({ exercise_id: rows[1].exId, lang: 'lt', steps: [], review: 'source' });
    assert.notEqual(empty.error, null);
  });
});
