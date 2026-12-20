// Measures train_last_sets on LOCAL Supabase with a fictional user: 3000 finished workouts, 15000 exercise records,
// 60000 sets (12000 of one exercise), 100 deleted workouts, and some unfinished ones. The query runs as the `authenticated`
// role (row level security on), BEFORE and AFTER `analyze` (a fresh database has no statistics yet), and through the API.
// Target: under 500 ms in both cases. Run: node scripts/measure-last-sets.mjs   (`npx supabase start` first). It removes its data.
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
    encoding: 'utf8', input: sql, maxBuffer: 64 * 1024 * 1024,
  }).trim();

const password = 'bandymo-slaptazodis-123';
const email = `matavimas-${uuid().slice(0, 8)}@example.test`;
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
assert.equal(created.error, null);
const uid = created.data.user.id;
const client = createClient(url, status.PUBLISHABLE_KEY ?? status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
const BENCH = uuidV5('exercise:Bench Press (Barbell)');

const apiMs = async (ids) => {
  const t = performance.now();
  const { data, error } = await client.rpc('train_last_sets', ids ? { p_exercise_ids: ids } : {});
  assert.equal(error, null, JSON.stringify(error));
  return { ms: performance.now() - t, rows: data.length };
};
const planMs = (ids) => {
  const arg = ids ? `array['${ids.join("','")}']::uuid[]` : 'null';
  const out = psql(
    `begin; set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'uid', 'role', 'authenticated')::text, true);
explain (analyze, timing off) select * from public.train_last_sets(${arg});
rollback;`,
    { uid },
  );
  return out.split('\n').filter((l) => /Execution Time|Planning Time/.test(l)).map((l) => l.trim()).join(' | ');
};

try {
  psql(
    `
select set_config('train.save', 'on', false);
create temp table ex as
  select id, row_number() over (order by name_lt) as rn from public.train_exercises where user_id is null and kind in ('strength', 'time');
create temp table gen as
  select g, timestamptz '2024-01-01 05:00+00' + g * interval '8 hours 30 minutes' as t, gen_random_uuid() as id from generate_series(1, 3000) g;
insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, source, external_key)
  select id, :'uid', 'Treniruotė ' || g, case when g % 500 = 0 then 'active' else 'done' end, t, case when g % 500 = 0 then null else t + interval '1 hour' end,
         public.train_local_date(t), 'hevy', 'matavimas-' || g from gen;
insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position)
  select gen_random_uuid(), :'uid', gen.id, ex.id, k
  from gen cross join generate_series(0, 4) k
  join ex on (k = 0 and ex.id = :'bench') or (k > 0 and ex.rn = 1 + ((gen.g + k * 7) % (select count(*) from ex)));
insert into public.train_sets (id, user_id, workout_exercise_id, position, set_type, weight_kg, reps, rpe)
  select gen_random_uuid(), :'uid', we.id, j, case when j = 0 then 'warmup' else 'normal' end, 20 + j * 10, 8 + j % 3, 7.5
  from public.train_workout_exercises we cross join generate_series(0, 3) j where we.user_id = :'uid';
update public.train_workouts set deleted_at = now(), deleted_by = 'owner' where user_id = :'uid' and external_key in (select 'matavimas-' || g from gen where g % 30 = 0);
`,
    { uid, bench: BENCH },
  );
  console.log(psql(`select (select count(*) from public.train_workouts where user_id = :'uid') || ' workouts, ' || (select count(*) from public.train_sets where user_id = :'uid') || ' sets'`, { uid }));
  const stats = () => psql(`select coalesce(string_agg(relname || ':' || coalesce(last_analyze::text, last_autoanalyze::text, 'none'), ', '), '') from pg_stat_user_tables where relname in ('train_sets','train_workouts','train_workout_exercises')`);
  console.log('statistics before analyze: ' + stats());
  const some = [BENCH, uuidV5('exercise:Squat (Barbell)'), uuidV5('exercise:Running')];
  for (const phase of process.env.ONLY_SEED ? [] : ['before analyze', 'after analyze']) {
    if (phase === 'after analyze') psql('analyze public.train_workouts; analyze public.train_workout_exercises; analyze public.train_sets;');
    console.log(`--- ${phase}`);
    for (const [label, ids] of [['all exercises', null], ['one exercise (bench)', [BENCH]], ['three exercises', some]]) {
      const first = await apiMs(ids);
      const second = await apiMs(ids);
      console.log(`${label}: API first ${first.ms.toFixed(0)} ms (${first.rows} rows), second ${second.ms.toFixed(0)} ms; plan: ${planMs(ids)}`);
    }
  }
} finally {
  if (process.env.KEEP) console.log('kept user ' + uid);
  else await admin.auth.admin.deleteUser(uid); // cascades to every row of the fictional user
}
