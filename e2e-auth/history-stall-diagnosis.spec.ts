import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// TEMPORARY DIAGNOSIS (branch claude/flaky-diagnosis-c only, never merged): where do the ~8 s before the first history answer go? Copy of the head of e2e-auth/history.spec.ts.
// TR-1.3 B: the history screens against LOCAL Supabase, in a real browser, with fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
let email = `istorija-${randomUUID().slice(0, 8)}@example.test`;
const otherEmail = `kitas-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';
let otherId = '';
let owner: SupabaseClient; // the signed-in owner, to save and delete workouts through the same functions the app uses

const SEED_NAMESPACE = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11'; // the shared exercises' ids, as in the migration seed
const ex = (hevy: string) => uuidV5('exercise:' + hevy, SEED_NAMESPACE);
const BENCH = ex('Bench Press (Barbell)');
const SQUAT = ex('Squat (Barbell)');
const ROW = ex('Dumbbell Row');
const PLANK = ex('Plank');
const RUNNING = ex('Running');

const psql = (sql: string, vars: Record<string, string>) =>
  execFileSync('docker', ['exec', '-i', 'supabase_db_train', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`])], { encoding: 'utf8', input: sql });

async function saveWorkout(opts: { id?: string; name: string; started: string; exercise: string; sets?: number; pain?: boolean; source?: string; importId?: string; key?: string }) {
  const id = opts.id ?? randomUUID();
  const { data, error } = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: {
        id, name: opts.name, status: 'done', started_at: opts.started, ended_at: new Date(Date.parse(opts.started) + 3600e3).toISOString(),
        session_rpe: 8, note: null, source: opts.source ?? 'train', external_key: opts.key ?? null, import_id: opts.importId ?? null,
      },
      exercises: [{ id: randomUUID(), exercise_id: opts.exercise, pain: !!opts.pain, sets: Array.from({ length: opts.sets ?? 3 }, (_, i) => ({ id: randomUUID(), set_type: i === 0 ? 'warmup' : 'normal', weight_kg: 40 + i * 10, reps: 8, rpe: i === 0 ? null : 7.5 })) }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
  return id;
}

/** 1100 more workouts (first half of 2026) so that the list needs two pages of 1000. */
function seedFiller(uid: string) {
  psql(
    `select set_config('train.save', 'on', false);
     create temp table gen as select g, gen_random_uuid() as id, timestamptz '2026-01-01 08:00+00' + g * interval '5 hours' as t from generate_series(1, 1100) g;
     insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, source)
       select id, :'uid', 'Užpildas ' || g, 'done', t, t + interval '1 hour', public.train_local_date(t), 'train' from gen;
     insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position) select gen_random_uuid(), :'uid', id, :'bench', 0 from gen;`,
    { uid, bench: BENCH },
  );
}

test.beforeAll(async () => {
  for (const [mail, set] of [[email, (id: string) => (userId = id)], [otherEmail, (id: string) => (otherId = id)]] as const) {
    const { data, error } = await admin.auth.admin.createUser({ email: mail, password, email_confirm: true });
    expect(error).toBeNull();
    set(data.user!.id);
  }
  owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();

  await saveWorkout({ name: 'Kojų diena', started: '2025-06-14T07:00:00Z', exercise: SQUAT, pain: true });
  await saveWorkout({ name: 'Spaudimo A', started: '2025-06-20T07:00:00Z', exercise: BENCH, source: 'hevy', key: 'e2e-1' });
  await saveWorkout({ name: 'Nugaros B', started: '2025-11-02T09:00:00Z', exercise: ROW });
  await saveWorkout({ name: 'Sena treniruotė', started: '2024-02-10T09:00:00Z', exercise: PLANK, sets: 1 });
  const hidden = await saveWorkout({ name: 'Ištrinta treniruotė', started: '2025-06-25T07:00:00Z', exercise: BENCH });
  expect((await owner.rpc('train_set_workout_deleted', { p_id: hidden, p_base_revision: 1, p_change_id: randomUUID(), p_deleted: true })).error).toBeNull();
  const cardio = await owner.rpc('train_save_cardio', { p: { change_id: randomUUID(), base_revision: null, cardio: { id: randomUUID(), exercise_id: RUNNING, started_at: '2025-06-18T15:00:00Z', duration_s: 1800, distance_m: 5200, type: 'easy' } } });
  expect(cardio.error).toBeNull();
  await seedFiller(userId);
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
  await admin.auth.admin.deleteUser(otherId);
});

test.describe.configure({ mode: 'serial' });

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const SESSION_KEY = 'train.auth.session';
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.3-${name}-${scheme}.png`, fullPage: true });

async function signIn(page: Page, mail = email) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(mail);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible(); // the app is open (the phone's storage may be broken in some tests)
}
const openHistory = (page: Page) => page.getByRole('tab', { name: lt.tabs.history }).click();
const listRow = (page: Page, date: string, title: string) => btn(page, `${lt.history.open}: ${date} ${title}`);

/** What is in the phone's own storage (IndexedDB), the way the app made it: the database is never created by the test. */
const idb = <T,>(page: Page, run: 'keys' | 'get', key = '') =>
  page.evaluate(
    ([how, k]) =>
      new Promise<unknown>((resolve, reject) => {
        const req = indexedDB.open('train-local', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const q = how === 'keys' ? db.transaction('kv').objectStore('kv').getAllKeys() : db.transaction('kv').objectStore('kv').get(k);
          q.onsuccess = () => {
            db.close();
            resolve(q.result);
          };
          q.onerror = () => reject(q.error);
        };
      }),
    [run, key],
  ) as Promise<T>;
const copyKeys = (page: Page) => idb<string[]>(page, 'keys');
const historyKey = (id: string) => `train.cache.${id}.history`;


/** In the page: every request and every Web Lock, with times relative to the tap (set by the test). */
const WATCH = () => {
  const w = window as unknown as { __t0: number; __log: string[] };
  w.__log = [];
  w.__t0 = 0;
  const now = () => Math.round(Date.now() - (w.__t0 || Date.now() - 0));
  const add = (s: string) => w.__log.push(`${w.__t0 ? now() : 'pre'} ${s}`);
  const origFetch = window.fetch.bind(window);
  let seq = 0;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const id = ++seq;
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    const what = `#${id} ${(init?.method ?? 'GET')} ${u.pathname.replace('/rest/v1/', '')}${u.search.includes('offset=') ? '?' + (u.search.match(/offset=\d+/) ?? [''])[0] : ''}`;
    let held = 'n/a';
    try { const q = await navigator.locks.query(); held = `locks held ${q.held?.length ?? 0} pending ${q.pending?.length ?? 0}`; } catch { /* none */ }
    add(`fetch start ${what} (${held})`);
    try {
      const r = await origFetch(input, init);
      add(`fetch end   ${what} -> ${r.status}`);
      return r;
    } catch (e) {
      add(`fetch FAIL  ${what} ${String(e).slice(0, 60)}`);
      throw e;
    }
  };
  const locks = navigator.locks;
  if (locks) {
    const orig = locks.request.bind(locks) as (...a: unknown[]) => Promise<unknown>;
    let n = 0;
    (locks as unknown as { request: unknown }).request = (...args: unknown[]) => {
      const id = ++n;
      const name = String(args[0]);
      const opts = (typeof args[1] === 'object' ? args[1] : {}) as { mode?: string; steal?: boolean; ifAvailable?: boolean };
      const cb = (typeof args[1] === 'function' ? args[1] : args[2]) as (l: unknown) => unknown;
      add(`lock request L${id} "${name.slice(0, 40)}" ${opts.steal ? 'STEAL ' : ''}${opts.ifAvailable ? 'ifAvailable ' : ''}${opts.mode ?? ''}`);
      const wrapped = async (lock: unknown) => {
        add(`lock ${lock ? 'granted' : 'NOT granted'} L${id}`);
        try { return await cb(lock); } finally { add(`lock released L${id}`); }
      };
      const rest = typeof args[1] === 'function' ? [wrapped] : [args[1], wrapped];
      return orig(name, ...rest);
    };
  }
  window.addEventListener('visibilitychange', () => add('visibilitychange'));
};

test('where the first history read waits (copy of the "2025 workout" test, up to the first screen)', async ({ page }, info) => {
  const consoles: string[] = [];
  page.on('console', (m) => { if (/supabase|gotrue|lock/i.test(m.text())) consoles.push(m.text().slice(0, 200)); });
  await page.addInitScript(WATCH);
  await signIn(page);
  await page.evaluate(() => { (window as unknown as { __t0: number }).__t0 = Date.now(); });
  const tapped = Date.now();
  await openHistory(page);
  // while the page waits: the same question asked from outside the browser, to the same server
  const probe: Record<string, unknown> = {};
  const probeTask = (async () => {
    await new Promise((r) => setTimeout(r, 2500));
    const t = Date.now();
    const res = await owner.from('train_history_summary').select('*').order('local_date', { ascending: false }).order('started_at', { ascending: false }).order('id').range(0, 999);
    probe.outsideMs = Date.now() - t;
    probe.rows = res.data?.length ?? null;
    probe.error = res.error?.message ?? null;
  })();
  let ok = true;
  try {
    await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 25_000 });
  } catch { ok = false; }
  const shownAt = Date.now() - tapped;
  await probeTask;
  const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log).catch(() => ['page gone']);
  const slow = !ok || shownAt > 6000;
  info.annotations.push({ type: 'diag', description: JSON.stringify({ ok, atMs: shownAt, slow, probe, consoles: consoles.slice(0, 6), log: slow ? log.slice(0, 60) : undefined }) });
  expect(ok, JSON.stringify({ shownAt, probe })).toBe(true);
});
