import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

import { loadMuscleMap } from '../src/train/data/muscles-client';
import { loadProgressInput } from '../src/train/data/progress-client';
import { exerciseProgress, PROGRESS_RULES, weeklyMuscles, type MuscleShares } from '../src/train/domain/progress';

// TR-2.1 PR 1: the progress numbers of 88 FICTIONAL workouts (about 30 weeks, 6 deleted ones, deleted sets, warm-ups, drop sets,
// unknown weights and reps, more than 15 reps, assisted, body weight, time, dumbbells, an exercise without muscles, workouts started
// late on a Sunday evening UTC) are read the way the phone reads them, and compared with a SECOND, independent calculation made
// in SQL from the live views. LOCAL Supabase only; nothing here is the owner's data.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const psql = (sql: string, flags: string[] = []) => execFileSync('docker', ['exec', '-i', 'supabase_db_train', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', ...flags], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const query = (sql: string): string[][] => psql(sql, ['-tA', '-F', '|']).split('\n').filter(Boolean).map((l) => l.split('|'));

let userId = '';
test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

// a small fixed generator, so the data are the same on every run
let seed = 88;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)];
const q = (s: string | null) => (s === null ? 'null' : `'${s}'`);
const n = (v: number | null) => (v === null ? 'null' : String(v));

test('progress of 88 workouts equals an independent SQL calculation', async () => {
  const email = `progress-${randomUUID().slice(0, 8)}@example.test`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(created.error).toBeNull();
  userId = created.data.user!.id;
  const client = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();

  // a pool of catalogue exercises of every kind, and one of the owner's own that has no muscles
  const ids = (kind: string, load: string, count: number, skip = 5) =>
    query(`select id from public.train_exercises where user_id is null and archived_at is null and kind = '${kind}' and load_kind = '${load}' order by name_lt limit ${count} offset ${skip}`).map((r) => r[0]);
  const own = randomUUID();
  const pool = { external: ids('strength', 'external', 8), per_hand: ids('strength', 'per_hand', 3), assisted: ids('strength', 'assisted', 2, 0), bodyweight: ids('strength', 'bodyweight', 3), time: ids('time', 'bodyweight', 2), own: [own] };
  expect(pool.assisted).toHaveLength(2);
  const all = Object.values(pool).flat();

  const sql: string[] = [`select set_config('train.save', 'on', false);`, `insert into public.train_exercises (id, user_id, name_lt, kind, load_kind) values ('${own}', '${userId}', 'Mano išgalvotas pratimas', 'strength', 'external');`];
  const kindOf = (id: string): 'time' | 'reps' | 'load' => (pool.time.includes(id) ? 'time' : pool.bodyweight.includes(id) || pool.assisted.includes(id) ? 'reps' : 'load');
  const base = new Map(all.map((id) => [id, 20 + Math.floor(rnd() * 12) * 5]));
  const deletedWorkouts = new Set([5, 17, 30, 44, 61, 79]);
  let live = 0;
  for (let i = 0; i < 94; i++) {
    // 88 live workouts and 6 deleted ones
    const week = Math.floor(i / 3.2);
    const lateSunday = i % 11 === 10;
    const day = lateSunday ? 6 : [0, 2, 4][i % 3];
    const start = new Date(Date.UTC(2026, 5, 1 + week * 7 + day, lateSunday ? 22 : 6 + (i % 4), lateSunday ? 30 : 15));
    const wid = randomUUID();
    const startIso = start.toISOString();
    const endIso = new Date(start.getTime() + 3_600_000).toISOString();
    sql.push(`insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, source) values ('${wid}', '${userId}', 'Treniruotė ${i}', 'done', '${startIso}', '${endIso}', public.train_local_date('${startIso}'), 'train');`);
    const picked = [...new Set(Array.from({ length: 4 + Math.floor(rnd() * 3) }, () => pick(all)))];
    picked.forEach((ex, pos) => {
      const weid = randomUUID();
      sql.push(`insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position) values ('${weid}', '${userId}', '${wid}', '${ex}', ${pos});`);
      const k = kindOf(ex);
      const count = 3 + Math.floor(rnd() * 3);
      for (let s = 0; s < count; s++) {
        const r = rnd();
        const type = s === 0 && r < 0.3 ? 'warmup' : s === count - 1 && r > 0.85 ? 'drop' : r > 0.7 && r < 0.78 ? 'failure' : 'normal';
        const w0 = base.get(ex)! + Math.floor(week / 3) * 2.5;
        let weight: number | null = k === 'reps' && !pool.assisted.includes(ex) ? (rnd() < 0.6 ? null : 5) : Math.round((w0 * (type === 'warmup' ? 0.5 : type === 'drop' ? 0.7 : 1)) / 1.25) * 1.25;
        let reps: number | null = k === 'time' ? null : 4 + Math.floor(rnd() * 10) + (rnd() < 0.05 ? 8 : 0); // some over 15
        if (k !== 'time' && rnd() < 0.08) reps = pick([1, 12, 13, 15, 16]); // the edges of the rules
        const duration = k === 'time' ? 30 + Math.floor(rnd() * 60) : null;
        const u = rnd();
        if (u < 0.05) weight = null;
        else if (u < 0.1 && k !== 'time') reps = null;
        if (k === 'time') weight = null;
        const rpe = rnd() < 0.5 ? null : 6 + Math.floor(rnd() * 9) / 2;
        const deletedSet = rnd() < 0.04;
        sql.push(`insert into public.train_sets (id, user_id, workout_exercise_id, position, set_type, weight_kg, reps, duration_s, rpe, deleted_at) values ('${randomUUID()}', '${userId}', '${weid}', ${s}, '${type}', ${n(weight)}, ${n(reps)}, ${n(duration)}, ${n(rpe)}, ${deletedSet ? q('2026-12-30T00:00:00Z') : 'null'});`);
      }
      if (rnd() < 0.05) sql.push(`update public.train_workout_exercises set deleted_at = '2026-12-30T00:00:00Z' where id = '${weid}';`);
    });
    if (i % 9 === 0) {
      // the edges of the rules, so a wrong rule shows: 1 rep is the weight itself (200), 16 reps, a drop set and a warm-up never count
      const weid = randomUUID();
      sql.push(`insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position) values ('${weid}', '${userId}', '${wid}', '${pool.external[0]}', 9);`);
      [['normal', 200, 1], ['normal', 150, 16], ['drop', 300, 5], ['warmup', 400, 5]].forEach(([type, weight, reps], s) =>
        sql.push(`insert into public.train_sets (id, user_id, workout_exercise_id, position, set_type, weight_kg, reps) values ('${randomUUID()}', '${userId}', '${weid}', ${s}, '${type}', ${weight}, ${reps});`));
    }
    if (deletedWorkouts.has(i)) sql.push(`update public.train_workouts set deleted_at = '2026-12-30T00:00:00Z', deleted_by = 'owner' where id = '${wid}';`);
    else live++;
  }
  expect(live).toBe(88);
  psql(sql.join('\n'));

  // ---- what the phone computes
  const workouts = await loadProgressInput(client);
  expect(workouts).toHaveLength(88);
  const progress = exerciseProgress(workouts);
  const musclesRaw = await loadMuscleMap(client);
  const muscles = (id: string): MuscleShares | undefined => (musclesRaw[id] ? { shares: musclesRaw[id], guessed: false } : undefined);
  const today = '2026-12-23';
  const table = weeklyMuscles(workouts, muscles, today);

  // ---- the same numbers, a second way, in SQL from the live views (the rules written again, not shared)
  const live_sets = `
    from public.train_sets_live s
    join public.train_workout_exercises_live we on we.id = s.workout_exercise_id
    join public.train_workouts_live w on w.id = we.workout_id
    join public.train_exercises e on e.id = we.exercise_id`;
  const rows = query(`
    select we.exercise_id, w.id,
      case
        when e.kind = 'strength' and e.load_kind in ('external', 'per_hand') then
          max(case when s.reps = 1 then s.weight_kg else s.weight_kg * (1 + s.reps / 30.0) end)
            filter (where s.set_type in ('normal', 'failure') and s.weight_kg > 0 and s.reps between 1 and 15)
        when e.kind = 'time' then max(s.duration_s) filter (where s.set_type in ('normal', 'failure') and s.duration_s > 0)
        when e.kind = 'strength' and e.load_kind = 'bodyweight' then max(s.reps) filter (where s.set_type in ('normal', 'failure') and s.reps >= 1)
        when e.kind = 'strength' and e.load_kind = 'assisted' then
          min(s.weight_kg) filter (where s.set_type in ('normal', 'failure') and s.reps >= 1 and s.weight_kg >= 0)
      end as v
    ${live_sets}
    group by we.exercise_id, w.id, e.kind, e.load_kind`).filter((r) => r[2] !== '');
  const expected = new Map(rows.map((r) => [`${r[0]}|${r[1]}`, Number(r[2])]));
  const got = new Map<string, number>();
  for (const p of progress.values()) for (const pt of p.points) got.set(`${p.exerciseId}|${pt.workoutId}`, pt.value);
  expect([...got.keys()].sort()).toEqual([...expected.keys()].sort());
  let checked = 0;
  for (const [key, v] of expected) {
    // the phone rounds the estimate to one decimal; SQL keeps the exact number
    expect(Math.abs(got.get(key)! - v), key).toBeLessThanOrEqual(0.05001);
    checked++;
  }
  expect(checked).toBeGreaterThan(150);
  expect(progress.size).toBeGreaterThan(10);

  // sets per muscle per week
  const weekly = query(`
    select m.muscle, to_char(date_trunc('week', w.local_date::timestamp), 'YYYY-MM-DD'), sum(m.share)
    ${live_sets}
    join public.train_exercise_muscles m on m.exercise_id = we.exercise_id and m.deleted_at is null
    where s.set_type <> 'warmup' and (s.reps is not null or s.duration_s is not null)
    group by 1, 2`);
  const sqlWeeks = new Map(weekly.map((r) => [`${r[0]}|${r[1]}`, Number(r[2])]));
  const appWeeks = new Map<string, number>();
  table.rows.forEach((r) => r.weeks.forEach((v, i) => v !== 0 && appWeeks.set(`${r.muscle}|${table.weekStarts[i]}`, v)));
  const inWindow = new Map([...sqlWeeks].filter(([k]) => table.weekStarts.includes(k.split('|')[1])));
  expect([...appWeeks.keys()].sort()).toEqual([...inWindow.keys()].sort());
  for (const [k, v] of inWindow) expect(appWeeks.get(k), k).toBe(v);
  expect(inWindow.size).toBeGreaterThan(20);

  // the sets of the exercise that has no muscles are counted apart
  const un = query(`
    select to_char(date_trunc('week', w.local_date::timestamp), 'YYYY-MM-DD'), count(*)
    ${live_sets}
    where s.set_type <> 'warmup' and (s.reps is not null or s.duration_s is not null)
      and not exists (select 1 from public.train_exercise_muscles m where m.exercise_id = we.exercise_id and m.deleted_at is null)
    group by 1`);
  const unSql = new Map(un.map((r) => [r[0], Number(r[1])]));
  table.weekStarts.forEach((w, i) => expect(table.unassigned[i], w).toBe(unSql.get(w) ?? 0));
  expect(table.unassigned.some((v) => v > 0)).toBe(true);

  // "lagging", worked out again from the SQL weeks
  const n8 = PROGRESS_RULES.weeksShown;
  for (const r of table.rows) {
    const sqlRow = table.weekStarts.map((w) => sqlWeeks.get(`${r.muscle}|${w}`) ?? 0);
    const baseline = sqlRow.slice(n8 - 2 - PROGRESS_RULES.laggingBaselineWeeks, n8 - 2).reduce((a, b) => a + b, 0) / PROGRESS_RULES.laggingBaselineWeeks;
    const lagging = baseline >= PROGRESS_RULES.laggingMinBaseline && sqlRow[n8 - 2] < baseline * PROGRESS_RULES.laggingBelowShare;
    expect(r.status, r.muscle).toBe(lagging ? 'lagging' : 'ok');
  }

  // the deleted workouts and sets never came
  const deleted = query(`select count(*) from public.train_workouts where user_id = '${userId}' and deleted_at is not null`);
  expect(Number(deleted[0][0])).toBe(6);
  expect(workouts.every((w) => !!w.id)).toBe(true);
});
