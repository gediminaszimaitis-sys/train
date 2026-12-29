import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.5 PR 4 (L7): airplane mode, for real: the whole network is switched off (setOffline), the app is opened cold from
// the service worker, a workout is recorded and finished, the app is "closed" (a new page) and opened again, and only
// when the connection returns does the server get it, once. LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const ROUTINE = 'Lėktuvo diena';
let BENCH_NAME = '';
const users: { id: string; email: string }[] = [];

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (c: Locator, badge: string) => c.getByRole('group', { name: `${lt.workout.setLabel} ${badge}`, exact: true });
const tickBox = (row: Locator, badge: string) => row.getByRole('checkbox', { name: `${lt.workout.setLabel} ${badge}`, exact: true });

test.beforeAll(async () => {
  const r = await admin.from('train_exercises').select('id,name_lt').eq('id', BENCH).single();
  BENCH_NAME = r.data!.name_lt;
});
test.afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

async function makeUser() {
  const email = `lektuvas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  const u = { id: data.user!.id, email };
  users.push(u);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const saved = await owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, sets: 2, superset_group: null, note: null }],
    },
  });
  expect(saved.data.result).toBe('saved');
  return u;
}

/** Signed in with a connection, the app saved for offline use, the lists read once. This is the phone before the plane. */
async function beforeTakeoff(browser: Browser, u: { email: string }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'allow' }); // the app is opened cold from the service worker
  const page = await context.newPage();
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(u.email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
  return { context, page };
}

/** The phone is closed and opened again: a new page of the same browser (storage stays, the page's memory does not). */
async function reopen(context: BrowserContext, old: Page): Promise<Page> {
  await old.close();
  const page = await context.newPage();
  await page.goto('/train');
  return page;
}

const serverWorkouts = async (id: string) => (await admin.from('train_workouts').select('id,name,status,revision').eq('user_id', id).is('deleted_at', null)).data ?? [];
const serverSets = async (id: string) => (await admin.from('train_sets').select('id,reps').eq('user_id', id).is('deleted_at', null)).data ?? [];

async function tickFirstSet(page: Page, reps: string) {
  const row = setRow(card(page, BENCH_NAME), '1');
  await row.getByRole('button', { name: `${lt.workout.repsLabel}: ${lt.workout.selectField}`, exact: true }).click();
  await row.getByLabel(lt.workout.repsLabel, { exact: true }).fill(reps);
  await tickBox(row, '1').click();
  await expect(tickBox(row, '1')).toHaveAttribute('aria-checked', 'true');
}
async function finish(page: Page) {
  await btn(page, lt.live.finish).click();
  await btn(page, lt.live.finishConfirm).click();
  await expect(page.getByText(lt.live.doneTitle)).toBeVisible();
  await btn(page, lt.live.doneToday).click();
  await expect(page).toHaveURL(/\/train$/);
}

test('airplane mode: opened cold, a workout is recorded and finished, the app is closed and opened again, and the server gets it once after landing', async ({ browser }) => {
  test.setTimeout(150_000);
  const u = await makeUser();
  const { context, page: first } = await beforeTakeoff(browser, u);
  try {
    await context.setOffline(true);
    let page = await reopen(context, first); // opened cold, with no network at all
    await expect(btn(page, lt.live.startRoutineLabel(ROUTINE))).toBeVisible({ timeout: 5_000 });
    await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
    await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
    await tickFirstSet(page, '5');

    // closed and opened in the middle of the workout: the tick is still there
    page = await reopen(context, page);
    await expect(btn(page, lt.live.resume)).toBeVisible({ timeout: 10_000 });
    await btn(page, lt.live.resume).click();
    await expect(tickBox(setRow(card(page, BENCH_NAME), '1'), '1')).toHaveAttribute('aria-checked', 'true');
    await finish(page);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();

    // the plane is still in the air: closed and opened again, the finished workout is on the phone, nothing on the server
    page = await reopen(context, page);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(17_000); // longer than the sender's own 15 s round: it keeps waiting, it does not lose or drop it
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
    expect(await serverWorkouts(u.id)).toHaveLength(0);

    // landing
    await context.setOffline(false);
    await expect.poll(async () => (await serverWorkouts(u.id)).length, { timeout: 40_000 }).toBe(1);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 30_000 });
    expect(await serverSets(u.id)).toHaveLength(1);
    expect((await serverSets(u.id))[0].reps).toBe(5);
    page = await reopen(context, page);
    await page.waitForTimeout(16_000); // another round of the sender: still exactly one
    expect(await serverWorkouts(u.id)).toHaveLength(1);
    expect(await serverSets(u.id)).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test('the plane takes off while the workout is being sent: the answer is lost, the server has it once, and the phone does not send it a second time as new', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const { context, page } = await beforeTakeoff(browser, u);
  try {
    let calls = 0;
    await page.route('**/rest/v1/rpc/train_save_workout', async (route) => {
      calls++;
      if (calls === 1) {
        await route.fetch(); // the server writes it...
        await context.setOffline(true); // ...the phone goes into airplane mode...
        await route.abort('connectionreset'); // ...and the answer never arrives
      } else await route.continue();
    });
    await btn(page, lt.live.startRoutineLabel(ROUTINE)).click();
    await expect(card(page, BENCH_NAME)).toBeVisible({ timeout: 10_000 });
    await tickFirstSet(page, '6');
    await finish(page);
    await expect.poll(async () => (await serverWorkouts(u.id)).length, { timeout: 20_000 }).toBe(1);
    await expect(page.getByText(lt.work.unsentTitle)).toBeVisible(); // the phone does not know: it still holds it
    await context.setOffline(false);
    await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0, { timeout: 40_000 });
    expect(await serverWorkouts(u.id)).toHaveLength(1);
    expect(await serverSets(u.id)).toHaveLength(1);
    expect(calls).toBeGreaterThanOrEqual(2);
  } finally {
    await context.close();
  }
});

test('a rest time changed in airplane mode survives closing the app, shows as waiting, and reaches the server once after landing', async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await makeUser();
  const { context, page: first } = await beforeTakeoff(browser, u);
  try {
    await first.getByRole('tab', { name: lt.tabs.settings }).click();
    await btn(first, lt.exset.open).click();
    await expect(first.getByRole('textbox', { name: lt.exset.search, exact: true })).toBeVisible({ timeout: 15_000 });
    await first.waitForTimeout(800); // the exercise list has been read once
    await context.setOffline(true);
    await first.getByRole('textbox', { name: lt.exset.search, exact: true }).fill('stangos spaudimas gulint');
    await btn(first, BENCH_NAME).click();
    await first.getByRole('textbox', { name: lt.exset.restLabel, exact: true }).fill('150');
    await btn(first, lt.exset.save).click();
    await expect(first.getByText(lt.queue.savedOnPhone)).toBeVisible();

    const page = await reopen(context, first);
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await btn(page, lt.exset.open).click();
    await expect(page.getByText(lt.queue.waitingTitle(1)).first()).toBeVisible({ timeout: 10_000 });
    const rows = async () => (await admin.from('train_exercise_settings').select('rest_s').eq('user_id', u.id).eq('exercise_id', BENCH)).data ?? [];
    expect(await rows()).toHaveLength(0);

    await context.setOffline(false);
    await expect.poll(async () => (await rows())[0]?.rest_s, { timeout: 40_000 }).toBe(150);
    await expect(page.getByText(lt.queue.waitingTitle(1))).toHaveCount(0, { timeout: 30_000 });
    expect(await rows()).toHaveLength(1);
  } finally {
    await context.close();
  }
});
