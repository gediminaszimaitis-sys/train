// Measures the history list view (train_history_summary) on LOCAL Supabase with a fictional user:
// 3000 workouts, 15000 exercise records, 60000 sets (12000 of one exercise), cardio, and some deleted workouts.
// Run: node scripts/measure-history.mjs     (`npx supabase start` first; needs Docker). It removes its data afterwards.
// It prints: the query plan time as the `authenticated` role (row level security on), and the time of reading the whole list
// through the API in pages of 1000, the way the phone does it.
import { execFileSync } from 'node:child_process';
import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';

import { createClient } from '@supabase/supabase-js';

import { uuidV5 } from './make-exercise-seed.mjs';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const url = status.API_URL;
const admin = createClient(url, status.SECRET_KEY ?? status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const container = `supabase_db_${status.PROJECT_ID ?? 'train'}`;
const psql = (sql, vars = {}, flags = ['-tA']) =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), ...flags], {
    encoding: 'utf8',
    input: sql,
    maxBuffer: 64 * 1024 * 1024,
  }).trim();

const password = 'bandymo-slaptazodis-123';
const email = `matavimas-${uuid().slice(0, 8)}@example.test`;
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
assert.equal(created.error, null);
const uid = created.data.user.id;
const client = createClient(url, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);

try {
  let t0 = performance.now();
  psql(
    `
select set_config('train.save', 'on', false);
create temp table ex as
  select id, row_number() over (order by name_lt) as rn from public.train_exercises where user_id is null and kind in ('strength', 'time');
create temp table gen as
  select g,
         timestamptz '2024-01-01 05:00+00' + (g - case when g % 50 = 0 then 1 else 0 end) * interval '8 hours 30 minutes' as t,
         gen_random_uuid() as id
  from generate_series(1, 3000) g;
insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, source, external_key)
  select id, :'uid', 'Treniruotė ' || g, 'done', t, t + interval '1 hour', public.train_local_date(t), 'hevy', 'matavimas-' || g from gen;
insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position)
  select gen_random_uuid(), :'uid', gen.id, ex.id, k
  from gen cross join generate_series(0, 4) k
  join ex on (k = 0 and ex.id = :'bench') or (k > 0 and ex.rn = 1 + ((gen.g + k * 7) % (select count(*) from ex)));
insert into public.train_sets (id, user_id, workout_exercise_id, position, set_type, weight_kg, reps, rpe)
  select gen_random_uuid(), :'uid', we.id, j, case when j = 0 then 'warmup' else 'normal' end, 20 + j * 10, 8 + j % 3, 7.5
  from public.train_workout_exercises we cross join generate_series(0, 3) j where we.user_id = :'uid';
-- cardio inside 300 workouts and 200 on its own
insert into public.train_cardio (id, user_id, workout_id, exercise_id, started_at, local_date, duration_s, distance_m)
  select gen_random_uuid(), :'uid', id, :'run', t + interval '1 hour', public.train_local_date(t), 1200, 3000 from gen where g % 10 = 0;
insert into public.train_cardio (id, user_id, workout_id, exercise_id, started_at, local_date, duration_s, distance_m)
  select gen_random_uuid(), :'uid', null, :'run', t + interval '3 hours', public.train_local_date(t), 1800, 5000 from gen where g % 15 = 0 and g <= 3000;
-- 100 deleted workouts
update public.train_workouts set deleted_at = now(), deleted_by = 'owner' where user_id = :'uid' and external_key in (select 'matavimas-' || g from gen where g % 30 = 0);
analyze public.train_workouts; analyze public.train_workout_exercises; analyze public.train_sets; analyze public.train_cardio;
`,
    { uid, run: uuidV5('exercise:Running'), bench: uuidV5('exercise:Bench Press (Barbell)') },
  );
  const seedS = ((performance.now() - t0) / 1000).toFixed(1);
  const counts = psql(
    `select (select count(*) from public.train_workouts where user_id = :'uid') || ' workouts, ' || (select count(*) from public.train_workouts where user_id = :'uid' and deleted_at is not null) || ' deleted, '
      || (select count(*) from public.train_workout_exercises where user_id = :'uid') || ' exercise records, ' || (select count(*) from public.train_sets where user_id = :'uid') || ' sets, '
      || (select count(*) from public.train_cardio where user_id = :'uid') || ' cardio'`,
    { uid },
  );
  console.log(`Data (${seedS} s to make): ${counts}`);

  // 1. The query itself, as the signed-in role with row level security.
  const plan = psql(
    `begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'uid', 'role', 'authenticated')::text, true);
explain (analyze, timing off) select * from public.train_history_summary order by local_date desc, started_at desc, id limit 1000;
explain (analyze, timing off) select * from public.train_history_summary order by local_date desc, started_at desc, id limit 1000 offset 2000;
rollback;`,
    { uid },
  );
  for (const line of plan.split('\n').filter((l) => /Execution Time|Planning Time/.test(l))) console.log('  plan: ' + line.trim());

  // 2. The whole list through the API, 1000 rows per page, as the phone reads it.
  const pages = [];
  const all = [];
  t0 = performance.now();
  for (let from = 0; ; from += 1000) {
    const p0 = performance.now();
    const r = await client.from('train_history_summary').select('*').order('local_date', { ascending: false }).order('started_at', { ascending: false }).order('id').range(from, from + 999);
    assert.equal(r.error, null, JSON.stringify(r.error));
    pages.push(Math.round(performance.now() - p0));
    all.push(...r.data);
    if (r.data.length < 1000) break;
  }
  const total = Math.round(performance.now() - t0);
  const bytes = JSON.stringify(all).length;
  console.log(`  API: ${all.length} rows in ${pages.length} pages, ${total} ms in all (pages: ${pages.join(', ')} ms), ${(bytes / 1e6).toFixed(2)} MB of JSON`);

  // 3. Checks on what was read.
  const live = Number(psql(`select count(*) from public.train_workouts_live where user_id = :'uid'`, { uid }));
  const liveStandalone = Number(psql(`select count(*) from public.train_cardio_live where user_id = :'uid' and workout_id is null`, { uid }));
  assert.equal(all.length, live + liveStandalone, 'every live workout and every standalone cardio is listed once');
  assert.equal(new Set(all.map((r) => r.id)).size, all.length, 'no row twice');
  const sorted = [...all].sort((a, b) => (a.local_date < b.local_date ? 1 : a.local_date > b.local_date ? -1 : a.started_at < b.started_at ? 1 : a.started_at > b.started_at ? -1 : a.id < b.id ? -1 : 1));
  assert.deepEqual(all.map((r) => r.id), sorted.map((r) => r.id), 'the order is stable: date, start time, id');
  const bench = uuidV5('exercise:Bench Press (Barbell)');
  console.log(`  rows: ${all.filter((r) => r.kind === 'workout').length} workouts + ${all.filter((r) => r.kind === 'cardio').length} separate cardio; ${all.filter((r) => r.exercise_ids.includes(bench)).length} contain the bench press (${psql(`select count(*) from public.train_sets_live s join public.train_workout_exercises_live e on e.id = s.workout_exercise_id where e.user_id = :'uid' and e.exercise_id = :'b'`, { uid, b: bench })} sets)`);
  console.log('OK');
} finally {
  await admin.auth.admin.deleteUser(uid);
}
