import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';
import { diag, trackLoads } from './diag';

// TEMPORARY DIAGNOSIS (branch claude/flaky-diagnosis only): Nr. 2 with a new user and a new seeded history for every attempt. Copy of e2e-auth/history.spec.ts.
// TR-1.3 B: the history screens against LOCAL Supabase, in a real browser, with fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
let email = '';
let userId = '';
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

test.beforeEach(async () => {
  email = `istorija-${randomUUID().slice(0, 8)}@example.test`; // a NEW user and a NEW seeded history for every attempt
  {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(error).toBeNull();
    userId = data.user!.id;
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
  // 1100 more workouts (first half of 2026) so that the list needs two pages of 1000
  psql(
    `select set_config('train.save', 'on', false);
     create temp table gen as select g, gen_random_uuid() as id, timestamptz '2026-01-01 08:00+00' + g * interval '5 hours' as t from generate_series(1, 1100) g;
     insert into public.train_workouts (id, user_id, name, status, started_at, ended_at, local_date, source)
       select id, :'uid', 'Užpildas ' || g, 'done', t, t + interval '1 hour', public.train_local_date(t), 'train' from gen;
     insert into public.train_workout_exercises (id, user_id, workout_id, exercise_id, position) select gen_random_uuid(), :'uid', id, :'bench', 0 from gen;`,
    { uid: userId, bench: BENCH },
  );
});
test.afterEach(async () => {
  await admin.auth.admin.deleteUser(userId);
});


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

test('a failed second page leaves the old copy; the next good read replaces it; deleted and undone-import workouts disappear', async ({ page }, info) => {
  const reads: string[] = [];
  const t0 = Date.now();
  page.on('response', (r) => { if (r.url().includes('train_history_summary')) reads.push(`${Date.now() - t0} ms ${r.status()} ${r.url().split('?')[1] ?? ''}`.slice(0, 90)); });
  page.on('requestfailed', (r) => { if (r.url().includes('train_history_summary')) reads.push(`${Date.now() - t0} ms FAILED ${r.failure()?.errorText}`); });
  try {
  await signIn(page);
  await openHistory(page);
  await expect.poll(async () => (await copyKeys(page)).includes(historyKey(userId)), { timeout: 20_000 }).toBe(true);
  type Copy = { savedAt: string; data: { id: string }[] };
  const before = await idb<Copy>(page, 'get', historyKey(userId));
  expect(before.data.length).toBeGreaterThan(1000); // two pages

  // something new on the server, and then the second page of the next read fails
  const added = await saveWorkout({ name: 'Naujiena', started: '2026-12-01T07:00:00Z', exercise: BENCH });
  await page.route(/train_history_summary/, (route) => (route.request().url().includes('offset=1000') ? route.abort() : route.continue()));
  await btn(page, lt.hist.refresh).click();
  await expect(page.getByText(lt.hist.refreshFailed)).toBeVisible({ timeout: 20_000 });
  const during = await idb<Copy>(page, 'get', historyKey(userId));
  expect(during.savedAt).toBe(before.savedAt);
  expect(during.data.map((r) => r.id)).toEqual(before.data.map((r) => r.id)); // exactly the old copy
  await expect(page.getByText('Naujiena')).toHaveCount(0);

  await page.unroute(/train_history_summary/);
  await btn(page, lt.hist.retry).click();
  await expect(page.getByText(lt.hist.refreshFailed)).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(async () => (await idb<Copy>(page, 'get', historyKey(userId))).data.some((r) => r.id === added)).toBe(true);
  await expect(listRow(page, '2026-12-01', 'Naujiena')).toBeVisible();

  // open a workout (its copy is kept), then delete it on the server and undo an import: after a refresh both are gone from the list and from the phone
  await listRow(page, '2026-12-01', 'Naujiena').click();
  await expect(page.getByRole('heading', { name: 'Naujiena · 2026-12-01' })).toBeVisible();
  await expect.poll(async () => (await copyKeys(page)).some((k) => k.endsWith(`.detail.${added}`))).toBe(true);
  await btn(page, lt.hist.detailBack).click();
  const importId = randomUUID();
  expect((await admin.from('train_imports').insert({ id: importId, user_id: userId, source: 'hevy', file_hash: randomUUID() })).error).toBeNull();
  await saveWorkout({ name: 'Iš importo', started: '2026-12-02T07:00:00Z', exercise: BENCH, source: 'hevy', importId, key: 'e2e-import' });
  await btn(page, lt.hist.refresh).click();
  await expect(listRow(page, '2026-12-02', 'Iš importo')).toBeVisible({ timeout: 20_000 });
  expect((await owner.rpc('train_set_workout_deleted', { p_id: added, p_base_revision: 1, p_change_id: randomUUID(), p_deleted: true })).error).toBeNull();
  expect((await owner.rpc('train_undo_import', { p_import_id: importId })).error).toBeNull();
  await btn(page, lt.hist.refresh).click();
  await expect(listRow(page, '2026-12-01', 'Naujiena')).toHaveCount(0, { timeout: 20_000 });
  await expect(listRow(page, '2026-12-02', 'Iš importo')).toHaveCount(0);
  const after = await idb<Copy>(page, 'get', historyKey(userId));
  expect(after.data.some((r) => r.id === added)).toBe(false);
  expect((await copyKeys(page)).some((k) => k.endsWith(`.detail.${added}`))).toBe(false);
  } catch (e) {
    const text = (await page.locator('body').innerText().catch(() => '')).slice(0, 500);
    const keys = await copyKeys(page).catch(() => 'n/a');
    info.annotations.push({ type: 'diag', description: JSON.stringify({ atMs: Date.now() - t0, historyReads: reads, copyKeys: keys, screen: text, error: String(e).slice(0, 200) }) });
    throw e;
  }
});
