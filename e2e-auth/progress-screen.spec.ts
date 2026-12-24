import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { uuidV5 } from '../src/train/domain/uuid-v5';
import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// TR-2.1 PR 2 (T1): the exercise progress screen against LOCAL Supabase, in a real browser at 360 px, with fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const NS = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', NS);
const SQUAT = uuidV5('exercise:Squat (Barbell)', NS);
const PLANK = uuidV5('exercise:Plank', NS);
const users: string[] = [];

test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});
test.describe.configure({ mode: 'serial' });

async function newUser(label: string) {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const client = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  return { id: data.user!.id, email, client };
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const dateOf = (d: Date) => d.toISOString().slice(0, 10); // 07:00 UTC is the same day in Vilnius

type S = [type: string, weight: number | null, reps: number | null, durationS?: number];
async function save(client: SupabaseClient, name: string, daysBack: number, exercise: string, sets: S[]) {
  const started = daysAgo(daysBack);
  started.setUTCHours(7, 0, 0, 0);
  const { data, error } = await client.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name, status: 'done', started_at: started.toISOString(), ended_at: new Date(started.getTime() + 3600e3).toISOString(), session_rpe: 8, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: exercise, pain: false, sets: sets.map(([type, weight, reps, duration], i) => ({ id: randomUUID(), set_type: type, weight_kg: weight, reps, duration_s: duration ?? null, rpe: null })) }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-2.1-${name}-${scheme}.png`, fullPage: true });
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible();
}
const openProgress = (page: Page) => page.getByRole('tab', { name: lt.tabs.progress }).click();
const openExercise = async (page: Page, search: string) => {
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill(search);
  await page.getByRole('button', { name: lt.progress.openLabel(''), exact: false }).first().click();
};

let owner: Awaited<ReturnType<typeof newUser>>;
test('seed', async () => {
  owner = await newUser('pazanga');
  const c = owner.client;
  await save(c, 'Spaudimas 1', 250, BENCH, [['normal', 60, 8]]); // e1RM 76
  await save(c, 'Spaudimas 2', 120, BENCH, [['warmup', 40, 10], ['normal', 65, 6], ['drop', 50, 15]]); // 78 (the warm-up and drop set do not count)
  await save(c, 'Spaudimas 3', 60, BENCH, [['normal', 70, 5]]); // 81.7
  await save(c, 'Spaudimas 4', 30, BENCH, [['normal', 40, 14]]); // 58.7, less exact, not a record
  await save(c, 'Spaudimas 5', 10, BENCH, [['normal', 80, 10], ['normal', 100, 1], ['normal', null, 8]]); // 106.7 from 80 x 10; the heaviest is 100 x 1
  await save(c, 'Pritūpimai', 5, SQUAT, [['warmup', 60, 10]]); // only a warm-up: not in the list
  await save(c, 'Lenta', 5, PLANK, [['normal', null, null, 45], ['normal', null, null, 90]]);
});

test('the list has only exercises with counted sets; the exercise shows best and heaviest set, chart, ranges and a table', async ({ page }) => {
  await signIn(page, owner.email);
  await openProgress(page);
  await expect(page.getByText('Atnaujinta', { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible();
  await expect(page.getByText('Ilgiausia 1:30')).toBeVisible(); // the plank follows time
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill('squat');
  await expect(page.getByText(lt.progress.listNone)).toBeVisible(); // a warm-up alone is not progress
  await page.getByLabel(lt.progress.listLabel, { exact: true }).fill('');
  await assertFits(page, 44);
  await shot(page, 'sarasas', 'light');

  await openExercise(page, 'Bench Press');
  await expect(page.getByText('80 kg × 10').first()).toBeVisible(); // the best set
  await expect(page.getByText('100 kg × 1').first()).toBeVisible(); // the heaviest set
  await expect(page.getByText('e1RM 106,7 kg')).toBeVisible();
  await expect(page.getByTestId('progress-chart').locator('svg')).toBeVisible();
  const table = (d: number) => page.getByTestId(`progress-row-${dateOf(daysAgo(d))}`);
  for (const d of [250, 120, 60, 30, 10]) await expect(table(d)).toBeVisible();
  await expect(page.getByText(/★ rekordas/)).toHaveCount(3); // 120, 60 and 10 days ago; the first workout is the start
  await expect(page.getByText(/mažiau tikslus/).first()).toBeVisible();
  await expect(page.getByText(lt.progress.legendLow)).toBeVisible();
  await expect(page.getByText('78 kg · 65 kg × 6')).toBeVisible(); // the warm-up and the drop set are not the number
  await assertFits(page, 44);
  await shot(page, 'pratimas', 'light');
  await page.getByTestId('progress-chart').scrollIntoViewIfNeeded();
  await shot(page, 'grafikas', 'light');

  await expect(btn(page, lt.progress.rangeAll)).toHaveAttribute('aria-pressed', 'true');
  await btn(page, lt.progress.range6).click();
  await expect(table(250)).toHaveCount(0);
  await expect(table(120)).toBeVisible();
  await btn(page, lt.progress.range3).click();
  await expect(table(120)).toHaveCount(0);
  for (const d of [60, 30, 10]) await expect(table(d)).toBeVisible();
  await expect(page.getByText(/★ rekordas/)).toHaveCount(2);
  await btn(page, lt.progress.back).click();
  await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible();
});

test('a range with no workouts says so', async ({ browser }) => {
  const u = await newUser('pazanga-sena');
  await save(u.client, 'Sena', 300, BENCH, [['normal', 60, 8]]);
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await signIn(page, u.email);
  await openProgress(page);
  await openExercise(page, 'Bench Press');
  await btn(page, lt.progress.range3).click();
  await expect(page.getByText(lt.progress.rangeEmpty)).toBeVisible();
  await btn(page, lt.progress.rangeAll).click();
  await expect(page.getByText(lt.progress.chartOnlyOne)).toBeVisible();
});

test('no workouts at all: an empty state, no made-up numbers', async ({ page }) => {
  const u = await newUser('pazanga-tuscia');
  await signIn(page, u.email);
  await openProgress(page);
  await expect(page.getByText(lt.progress.emptyTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/e1RM/)).toHaveCount(0);
});

test('no connection and no copy on the phone: it says so and offers to try again', async ({ page }) => {
  await signIn(page, owner.email);
  await page.route('**/rest/v1/**', (r) => r.abort());
  await openProgress(page);
  await expect(page.getByText('⚠ ' + 'Be ryšio', { exact: false }).first()).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/e1RM \d/)).toHaveCount(0);
});

async function installOffline(browser: Browser, email: string, scheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
  const page = await context.newPage();
  await signIn(page, email);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page };
}

test('without a connection the numbers come from the copy on the phone, and say so', async ({ browser }) => {
  const { context, page } = await installOffline(browser, owner.email);
  try {
    await openProgress(page);
    await expect(page.getByText('Atnaujinta', { exact: false })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500); // the copy is written just after the answer
    await context.setOffline(true);
    await page.goto('/train');
    await openProgress(page);
    await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Rodomi telefone išsaugoti skaičiai', { exact: false })).toBeVisible();
    await openExercise(page, 'Bench Press');
    await expect(page.getByText('100 kg × 1').first()).toBeVisible();
    await expect(page.getByTestId('progress-chart').locator('svg')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('dark theme: list and exercise fit 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await signIn(page, owner.email);
    await openProgress(page);
    await expect(page.getByText('Geriausias e1RM 106,7 kg')).toBeVisible({ timeout: 20_000 });
    await assertFits(page, 44);
    await shot(page, 'sarasas', 'dark');
    await openExercise(page, 'Bench Press');
    await expect(page.getByTestId('progress-chart').locator('svg')).toBeVisible();
    await assertFits(page, 44);
    await shot(page, 'pratimas', 'dark');
    await page.getByTestId('progress-chart').scrollIntoViewIfNeeded();
    await shot(page, 'grafikas', 'dark');
  } finally {
    await context.close();
  }
});
