// Tries the scripts the owner pastes into the Supabase SQL Editor (supabase/manual/*) the way he uses them, on a throw-away
// database inside the LOCAL Supabase container: the earlier migrations are applied from their dashboard scripts (as in the
// real database), then the newest one, and the one-row check says whether everything is fine.
// `auth.users` and `auth.uid()` are stubs here (the real ones belong to Supabase); nothing else is faked.
// Run by `npm run test:db`. Needs Docker and `npx supabase start`.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import { outputs } from './make-info-sql.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const container = `supabase_db_${status.PROJECT_ID ?? 'train'}`;
const scratch = `train_manual_${uuid().slice(0, 8)}`;

/** Runs SQL in a database of the container; throws when the SQL fails. */
function psql(db, sql, flags = ['-tA']) {
  try {
    return run(db, sql, flags);
  } catch (e) {
    e.message += `\n${e.stderr ?? ''}`; // the reason psql gave
    throw e;
  }
}
function run(db, sql, flags) {
  return execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1', ...flags], {
    encoding: 'utf8',
    input: sql,
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}
const manual = (name) => readFileSync(`supabase/manual/${name}`, 'utf8');
const all = readdirSync('supabase/migrations').filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort().map((f) => f.replace(/\.sql$/, ''));
// The step-text parts only insert rows ("on conflict do nothing"): a second run changes nothing and does not stop; they are tried last.
const textParts = all.filter((v) => /_train_exercise_info_part\d+$/.test(v));
const versions = all.filter((v) => !textParts.includes(v));
const newest = versions.at(-1);
const checkOf = (name) => psql(scratch, manual(`${name}.check.sql`), ['-x']);
const good = (out) => /viskas_gerai\s*\|\s*t/.test(out);

describe('the owner’s SQL Editor scripts, tried on a throw-away database', () => {
  const uid = uuid();
  before(() => {
    psql('postgres', `create database ${scratch}`);
    psql(
      scratch,
      `create schema auth;
       create table auth.users (id uuid primary key);
       create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
       grant usage on schema auth to anon, authenticated, service_role;
       grant execute on function auth.uid() to anon, authenticated, service_role;
       insert into auth.users (id) values ('${uid}');`,
    );
  });
  after(() => {
    try {
      psql('postgres', `drop database if exists ${scratch} with (force)`);
    } catch {
      /* the next run uses another name */
    }
  });

  it('every dashboard script holds the exact text of its migration (nothing drifted after the file was made)', () => {
    for (const v of all) {
      assert.ok(manual(`${v}.dashboard.sql`).includes(readFileSync(`supabase/migrations/${v}.sql`, 'utf8').trimEnd()), v);
    }
  });

  it('the earlier migrations go in from their dashboard scripts, and their own checks say fine', () => {
    for (const v of versions.slice(0, -1)) {
      psql(scratch, manual(`${v}.dashboard.sql`));
      if (readdirSync('supabase/manual').includes(`${v}.check.sql`)) assert.ok(good(checkOf(v)), `${v}: ${checkOf(v)}`);
    }
  });

  it('the newest check says "not yet" before the script and "viskas_gerai" after it; a second run stops and changes nothing', () => {
    assert.ok(!good(checkOf(newest)), 'the check must not pass before the migration is there');
    psql(scratch, manual(`${newest}.dashboard.sql`));
    const out = checkOf(newest);
    assert.ok(good(out), out);
    assert.throws(() => psql(scratch, manual(`${newest}.dashboard.sql`)), /already exists/);
    assert.ok(good(checkOf(newest)), 'still fine after the refused second run');
    for (const v of versions.slice(0, -1)) {
      if (readdirSync('supabase/manual').includes(`${v}.check.sql`)) assert.ok(good(checkOf(v)), `the older check ${v} still passes`);
    }
    assert.equal(psql(scratch, 'select max(version) from supabase_migrations.schema_migrations'), newest.slice(0, 14));
  });

  it('what the script made works the same as the migration: functions, the guard, the list', () => {
    // a save without "exercises" is refused (not read as "remove everything")
    let refused = '';
    try {
      psql(
        scratch,
        `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);
         select public.train_save_routine(jsonb_build_object('change_id', gen_random_uuid(), 'routine', jsonb_build_object('id', gen_random_uuid(), 'name', 'X'))); rollback;`,
      );
    } catch (e) {
      refused = String(e.stderr);
    }
    assert.match(refused, /exercises must be a list/);

    // every statement is its own transaction here, as it is for every call through the API
    const guard = psql(
      scratch,
      `set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);
       select public.train_save_routine(jsonb_build_object('change_id', gen_random_uuid(), 'routine', jsonb_build_object('id', gen_random_uuid(), 'name', 'A'), 'exercises', '[]'::jsonb)) ->> 'result';
       do $$ begin
         begin update public.train_routines set name = 'B'; raise exception 'NOT REFUSED'; exception when insufficient_privilege then null; end;
         begin insert into public.train_exercise_settings (user_id, exercise_id) select auth.uid(), id from public.train_exercises limit 1; raise exception 'NOT REFUSED'; exception when insufficient_privilege then null; end;
       end $$;
       select count(*) from public.train_history_summary;`,
    );
    assert.match(guard, /saved\s+DO\s+0$/, guard);
    assert.doesNotMatch(guard, /NOT REFUSED/);
  });

  it('the step-text parts: the common check says "not yet", then fine; a second run, or a corrected text, is left alone', () => {
    if (textParts.length === 0) return;
    const checkFile = 'train_exercise_info_texts.check.sql';
    const check = () => psql(scratch, manual(checkFile), ['-x']);
    assert.ok(!good(check()), 'the check must not pass before the parts are there');
    for (const v of textParts) psql(scratch, manual(`${v}.dashboard.sql`));
    const out = check();
    assert.ok(good(out), out);
    const count = () => psql(scratch, 'select count(*) from public.train_exercise_info');
    const before = count();
    // an owner's correction of an old text (batch 1) and of a new one (first part)
    const { rows, parts } = outputs();
    const old = rows[0].exId;
    const fresh = parts[0].rows[0].exId;
    for (const id of [old, fresh]) psql(scratch, `update public.train_exercise_info set steps = '["Pataisyta."]'::jsonb, review = 'reviewed' where exercise_id = '${id}' and lang = 'lt'`);
    for (const v of textParts) psql(scratch, manual(`${v}.dashboard.sql`)); // runs again: no error, nothing written
    assert.equal(count(), before);
    for (const id of [old, fresh]) assert.equal(psql(scratch, `select steps::text || review from public.train_exercise_info where exercise_id = '${id}' and lang = 'lt'`), '["Pataisyta."]reviewed');
    assert.equal(psql(scratch, `select count(*) from supabase_migrations.schema_migrations where version = '${textParts[0].slice(0, 14)}'`), '1');
    assert.ok(!good(check()), 'a corrected old text makes the "53 unchanged" part say so');
    assert.match(check(), /seni_53_nepakite\s*\|\s*105/);
  });
});
