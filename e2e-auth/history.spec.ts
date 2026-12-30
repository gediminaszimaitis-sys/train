import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR, expectNotice } from '../e2e/helpers';
import { diag, trackLoads } from './diag';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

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

test('2025 workout: year, month, workout = 3 taps; deleted ones, cardio on its own, and no made-up data', async ({ page }) => {
  const loads = trackLoads(page);
  await signIn(page);
  const openedAt = Date.now();
  await openHistory(page);
  // no made-up workouts
  try {
    await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 20_000 });
  } catch (e) {
    await diag(page, loads, openedAt, 'history never showed "fresh"');
    throw e;
  }
  await expect(page.getByText(lt.history.importSoon)).toHaveCount(0);
  await assertFits(page, 44);
  await shot(page, 'sarasas', 'light');

  let taps = 0;
  const tap = async (l: ReturnType<Page['getByRole']>) => {
    await l.click();
    taps++;
  };
  await tap(btn(page, '2025'));
  await tap(btn(page, /^birželis/));
  await expect(listRow(page, '2025-06-14', 'Kojų diena')).toBeVisible();
  await expect(listRow(page, '2025-06-20', 'Spaudimo A')).toBeVisible();
  await expect(page.getByText(/Kardio: Bėgimas/)).toBeVisible(); // cardio on its own is in the list
  await expect(page.getByText('Ištrinta treniruotė')).toHaveCount(0);
  await shot(page, 'menuo', 'light');
  await tap(listRow(page, '2025-06-14', 'Kojų diena'));
  expect(taps).toBe(3);
  await expect(page.getByRole('heading', { name: 'Kojų diena · 2025-06-14' })).toBeVisible();
  await expect(page.getByText('Pritūpimai su štanga').first()).toBeVisible();
  await expect(page.getByText(lt.hist.pain)).toBeVisible();
  await expect(page.getByText(lt.hist.duration(60))).toBeVisible();
  await expect(page.getByText(/^1\. 40 kg × 8 · RPE nenurodytas · Apšilimas$/).or(page.getByText(/^1\. 40 kg × 8/))).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'treniruote', 'light');
  await btn(page, lt.hist.detailBack).click();
  // the Hevy workout carries the badge
  await tap(listRow(page, '2025-06-20', 'Spaudimo A'));
  await expect(page.getByText(lt.hist.hevy, { exact: true })).toBeVisible();
});

test('search finds without Lithuanian letters (exercise, Hevy name), across all years', async ({ page }) => {
  await signIn(page);
  await openHistory(page);
  const search = page.getByRole('textbox', { name: lt.hist.searchLabel, exact: true });
  await search.fill('pritupimai su stanga');
  await expect(page.getByText(lt.hist.searchCount(1))).toBeVisible();
  await expect(listRow(page, '2025-06-14', 'Kojų diena')).toBeVisible();
  await btn(page, lt.history.open + ': 2025-06-14 Kojų diena').click(); // search + one tap
  await expect(page.getByRole('heading', { name: 'Kojų diena · 2025-06-14' })).toBeVisible();
  await btn(page, lt.hist.detailBack).click();
  await search.fill('Plank'); // the Hevy name of an exercise the owner calls "Lenta"
  await expect(listRow(page, '2024-02-10', 'Sena treniruotė')).toBeVisible();
  await search.fill('nugaros b');
  await expect(listRow(page, '2025-11-02', 'Nugaros B')).toBeVisible();
  await search.fill('qqqq nera');
  await expect(page.getByText(lt.hist.searchNone)).toBeVisible();
  await btn(page, lt.hist.searchClear).click();
  await expect(search).toHaveValue('');
});

test('calendar: days with workouts have a mark and a number, and a tap shows that day', async ({ page }) => {
  await signIn(page);
  await openHistory(page);
  await btn(page, lt.hist.calendar).click();
  await btn(page, '2025').click();
  await btn(page, /^birželis/).click();
  const day = btn(page, lt.hist.dayWith('2025-06-14', 1));
  await expect(day).toBeVisible();
  await expect(day).toContainText('● 1'); // a mark and the count, not colour alone
  await expect(btn(page, lt.hist.dayWith('2025-06-18', 1))).toBeVisible(); // the cardio on its own
  await expect(page.getByLabel(lt.hist.dayNone('2025-06-01'))).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'kalendorius', 'light');
  await day.click();
  await expect(page.getByText(lt.hist.dayOnly('2025-06-14'))).toBeVisible();
  await expect(listRow(page, '2025-06-14', 'Kojų diena')).toBeVisible();
  await expect(listRow(page, '2025-06-20', 'Spaudimo A')).toHaveCount(0);
  await btn(page, lt.hist.dayClear).click();
  await expect(listRow(page, '2025-06-20', 'Spaudimo A')).toBeVisible();
});

async function installOffline(browser: Browser, mail: string, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'allow' }); // the phone opens the app offline from the service worker
  const page = await context.newPage();
  await signIn(page, mail);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page };
}

for (const expired of [false, true]) {
  test(`offline${expired ? ' with an expired token' : ''}: the list comes from the phone, an opened workout shows, one not opened says "no connection"`, async ({ browser }) => {
    const { context, page } = await installOffline(browser, email);
    try {
      await openHistory(page);
      await expect.poll(async () => (await copyKeys(page)).includes(historyKey(userId)), { timeout: 20_000 }).toBe(true);
      await btn(page, '2025').click();
      await btn(page, /^birželis/).click();
      await listRow(page, '2025-06-14', 'Kojų diena').click();
      await expect(page.getByText('Pritūpimai su štanga').first()).toBeVisible();
      await expect.poll(async () => (await copyKeys(page)).some((k) => k.includes('.detail.')), { timeout: 10_000 }).toBe(true);

      if (expired) {
        await page.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), expires_at: Math.floor(Date.now() / 1000) - 3600 })), [SESSION_KEY]);
      }
      await context.setOffline(true);
      await page.goto('/train');
      await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 5000 });
      await expect(page.getByText(lt.auth.reloginBanner)).toHaveCount(0); // no connection is not a refused sign-in
      await openHistory(page);
      // the list is there from the phone's copy, labelled as such
      await expectNotice(page.getByText(/^Rodoma iš telefono, atnaujinta \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/), 'unclear', undefined, 5000);
      await expect(page.getByText(lt.hist.refreshFailed)).toBeVisible({ timeout: 20_000 });
      await btn(page, '2025').click();
      await btn(page, /^birželis/).click();
      await expect(listRow(page, '2025-06-20', 'Spaudimo A')).toBeVisible();
      await assertFits(page, 44);
      await shot(page, `be-rysio-sarasas${expired ? '-pasenes-raktas' : ''}`, 'light');

      // opened before: shown, labelled as the phone's copy
      await listRow(page, '2025-06-14', 'Kojų diena').click();
      await expect(page.getByText('Pritūpimai su štanga').first()).toBeVisible();
      await expectNotice(page.getByText(/^Rodoma iš telefono, atnaujinta /), 'unclear');
      await btn(page, lt.hist.detailBack).click();

      // never opened: "no connection", not an empty workout
      await listRow(page, '2025-06-20', 'Spaudimo A').click();
      await expectNotice(page.getByText(lt.hist.detailNoConnTitle), 'error', undefined, 20_000);
      await expect(page.getByText(lt.hist.detailNoConnHint)).toBeVisible();
      await expect(page.getByText(lt.hist.noSets)).toHaveCount(0);
      await expect(page.getByText('Štangos spaudimas gulint')).toHaveCount(0);
      await assertFits(page, 44);
      if (!expired) await shot(page, 'be-rysio-treniruote', 'light');
    } finally {
      await context.close();
    }
  });
}

/**
 * Runs a test that CHANGES the server's data with a user of its own (and its own 1100 workouts), so that repeating or reordering
 * tests never leaves anything behind for the next one. The shared user's globals are put back afterwards.
 */
async function withOwnUser(run: () => Promise<void>) {
  const shared = { email, userId, owner };
  email = `istorija-eigen-${randomUUID().slice(0, 8)}@example.test`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(made.error).toBeNull();
  userId = made.data.user!.id;
  const ownId = userId;
  try {
    owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
    seedFiller(userId);
    await saveWorkout({ name: 'Pradinė', started: '2025-06-14T07:00:00Z', exercise: SQUAT });
    await run();
  } finally {
    ({ email, userId, owner } = shared);
    await admin.auth.admin.deleteUser(ownId);
  }
}

test('a failed second page leaves the old copy; the next good read replaces it; deleted and undone-import workouts disappear', async ({ page }) => withOwnUser(async () => {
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
}));

test('signing out removes the phone copy; the next owner sees nothing of it', async ({ page }) => {
  await signIn(page);
  await openHistory(page);
  await expect.poll(async () => (await copyKeys(page)).includes(historyKey(userId)), { timeout: 20_000 }).toBe(true);
  await btn(page, '2025').click();
  await btn(page, /^birželis/).click();
  await listRow(page, '2025-06-14', 'Kojų diena').click();
  await expect(page.getByText('Pritūpimai su štanga').first()).toBeVisible();
  await expect.poll(async () => (await copyKeys(page)).length).toBeGreaterThan(2);

  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await page.getByRole('button', { name: lt.auth.signOut, exact: true }).click();
  await page.getByRole('button', { name: lt.auth.signOutYes, exact: true }).click();
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
  await expect.poll(() => copyKeys(page)).toEqual([]); // cleared a moment after the sign-in screen appears

  await signIn(page, otherEmail);
  await openHistory(page);
  await expect(page.getByText(lt.hist.emptyTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Kojų diena')).toHaveCount(0);
  const keys = await copyKeys(page);
  expect(keys.every((k) => k.startsWith(`train.cache.${otherId}.`))).toBe(true);
  expect(keys.some((k) => k.includes(userId))).toBe(false);
});

test('dark theme: list, calendar and detail fit 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await signIn(page);
    await openHistory(page);
    await btn(page, '2025').click();
    await btn(page, /^birželis/).click();
    await expect(listRow(page, '2025-06-14', 'Kojų diena')).toBeVisible();
    await assertFits(page, 44);
    await shot(page, 'sarasas', 'dark');
    await btn(page, lt.hist.calendar).click();
    await assertFits(page, 44);
    await shot(page, 'kalendorius', 'dark');
    await btn(page, lt.hist.list).click();
    await listRow(page, '2025-06-14', 'Kojų diena').click();
    await assertFits(page, 44);
    await shot(page, 'treniruote', 'dark');
  } finally {
    await context.close();
  }
});

// ---- the phone's storage fails: what the server said is still shown, and the failure is told apart ----
const faults = {
  'opening the storage fails': () => {
    indexedDB.open = () => {
      const req: Record<string, unknown> = { error: new DOMException('boom', 'UnknownError') };
      setTimeout(() => (req.onerror as ((e: unknown) => void) | undefined)?.({}), 0);
      return req as unknown as IDBOpenDBRequest;
    };
  },
  'the storage is full (QuotaExceededError)': () => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  },
  'opening the storage never answers': () => {
    indexedDB.open = () => ({}) as unknown as IDBOpenDBRequest;
  },
} as const;

async function brokenPhone(browser: Browser, fault: () => void) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addInitScript(fault);
  return { context, page: await context.newPage() };
}

test('storage test data: bodyweight, assisted and one-hand sets', async () => {
  const id = randomUUID();
  const sets = (rows: [number | null, number][]) => rows.map(([w, r], i) => ({ id: randomUUID(), set_type: 'normal', weight_kg: w, reps: r, rpe: null, position: i }));
  const { data, error } = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id, name: 'Krūvio rūšys', status: 'done', started_at: '2023-05-05T07:00:00Z', ended_at: '2023-05-05T08:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [
        { id: randomUUID(), exercise_id: '3cb111d6-a973-524b-960b-a34886fa3e59', pain: false, sets: sets([[null, 15], [10, 8]]) },
        { id: randomUUID(), exercise_id: '40c7dade-51e2-5512-bafe-3eb4683c2fac', pain: false, sets: sets([[14, 8]]) },
        { id: randomUUID(), exercise_id: '41b93c15-1f0c-58c4-96ce-9f7150a24eca', pain: false, sets: sets([[20, 10]]) },
      ],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
});

test('a set is written by how the exercise is loaded (bodyweight, assisted, one hand)', async ({ page }) => {
  await signIn(page);
  await openHistory(page);
  await btn(page, '2023').click();
  await btn(page, /^gegužė/).click();
  await listRow(page, '2023-05-05', 'Krūvio rūšys').click();
  await expect(page.getByText(/^1\. 15 kartojimų · /)).toBeVisible();
  await expect(page.getByText(/^1\. 15 kartojimų/)).not.toContainText('kg');
  await expect(page.getByText(/^2\. \+10 kg × 8 · /)).toBeVisible();
  await expect(page.getByText(/^1\. pagalba 14 kg × 8 · /)).toBeVisible();
  await expect(page.getByText(/^1\. 20 kg × 10 · /)).toBeVisible();
  await expect(page.getByText(lt.hist.perHand, { exact: true })).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'serijos-pagal-krūvį', 'light');
});

for (const [name, fault] of Object.entries(faults)) {
  test(`${name}: the history and a workout are still shown, the storage failure is told separately`, async ({ browser }) => {
    const { context, page } = await brokenPhone(browser, fault);
    try {
      await signIn(page);
      await openHistory(page);
      // not "no connection", not "loading" for ever: the server was asked at once
      await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 12_000 });
      await expect(page.getByText(lt.hist.noConnHint)).toHaveCount(0);
      await expect(page.getByText(lt.hist.saveFailed)).toBeVisible({ timeout: 12_000 });
      await btn(page, '2025').click();
      await btn(page, /^birželis/).click();
      await listRow(page, '2025-06-14', 'Kojų diena').click();
      await expect(page.getByText('Pritūpimai su štanga').first()).toBeVisible({ timeout: 12_000 });
      await expect(page.getByText(lt.hist.detailNoConnHint)).toHaveCount(0);
      await expect(page.getByText(lt.hist.saveFailed)).toBeVisible({ timeout: 12_000 });
      await assertFits(page, 44);
      await shot(page, `saugykla-nepavyko-${Object.keys(faults).indexOf(name)}`, 'light');
    } finally {
      await context.close();
    }
  });
}

test('signing out does not hang when the storage does not answer', async ({ browser }) => {
  const { context, page } = await brokenPhone(browser, faults['opening the storage never answers']);
  try {
    await signIn(page);
    await openHistory(page);
    await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 12_000 });
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await page.getByRole('button', { name: lt.auth.signOut, exact: true }).click();
    await page.getByRole('button', { name: lt.auth.signOutYes, exact: true }).click();
    await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible({ timeout: 5000 });
    // the session is gone from the phone, and the app takes the next owner without a reload
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), SESSION_KEY), { timeout: 10_000 }).toBeNull();
    await signIn(page, otherEmail);
    await openHistory(page);
    await expect(page.getByText(lt.hist.emptyTitle)).toBeVisible({ timeout: 20_000 });
  } finally {
    await context.close();
  }
});
