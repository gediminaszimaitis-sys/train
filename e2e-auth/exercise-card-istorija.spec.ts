import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// TR-1.10 PR 3: the Istorija tab (strength and cardio), the cardio numbers on the card, and a tap that opens the workout in the history.
// LOCAL Supabase, 360 px, both themes, fictional data only.
test.use({ serviceWorkers: 'block', storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'serial' });

const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `kortele-istorija-${randomUUID().slice(0, 8)}@example.test`;
const NS = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', NS);
const RUN = '4f565d22-81b7-54d8-af14-c6393bafd0f6';
const L = lt.card.stats;
let userId = '';
let owner: SupabaseClient;

/** "Now" is read once, so a date computed when seeding and the same date computed when checking can never differ (a run that crosses midnight UTC). */
const NOW = Date.now();
const startOf = (daysBack: number) => {
  const d = new Date(NOW - daysBack * 86_400_000);
  d.setUTCHours(7, 0, 0, 0);
  return d;
};
const dateOf = (daysBack: number) => startOf(daysBack).toISOString().slice(0, 10);

type S = [type: string, weight: number | null, reps: number | null];
async function saveWorkout(name: string, daysBack: number, sets: S[]) {
  const started = startOf(daysBack);
  const { data, error } = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name, status: 'done', started_at: started.toISOString(), ended_at: new Date(started.getTime() + 3600e3).toISOString(), session_rpe: null, note: null, source: 'train', external_key: null, idempotency_key: null },
      exercises: [{ id: randomUUID(), exercise_id: BENCH, pain: false, sets: sets.map(([type, weight, reps]) => ({ id: randomUUID(), set_type: type, weight_kg: weight, reps, rpe: null })) }],
      cardio: [],
    },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}
async function saveCardio(daysBack: number, v: { duration_s: number | null; distance_m: number | null; avg_hr?: number | null }) {
  const { data, error } = await owner.rpc('train_save_cardio', {
    p: { change_id: randomUUID(), base_revision: null, cardio: { id: randomUUID(), exercise_id: RUN, started_at: startOf(daysBack).toISOString(), avg_hr: null, max_hr: null, rpe: null, type: 'easy', ...v } },
  });
  expect(error).toBeNull();
  expect(data.result).toBe('saved');
}

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  await saveWorkout('Krūtinės diena', 20, [['warmup', 40, 10], ['normal', 80, 8], ['drop', 100, 12]]);
  await saveWorkout('Krūtinės diena B', 6, [['normal', 90, 5], ['failure', 85, 8]]);
  await saveCardio(30, { duration_s: 1800, distance_m: 5000, avg_hr: 148 });
  await saveCardio(21, { duration_s: 100, distance_m: 400 }); // 4:10 /km, but under 1 km: no pace record
  await saveCardio(14, { duration_s: 3600, distance_m: 9000 }); // 6:40 /km, the longest
  await saveCardio(3, { duration_s: 1500, distance_m: null }); // no distance: no pace, never a 0
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

async function openCard(page: Page, query: string, cardio = false) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first().click();
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  if (cardio) await page.getByRole('button', { name: lt.rout.cardioFilter, exact: true }).click(); // cardio is in its own filter
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(query);
  await page.getByRole('button', { name: lt.card.openLabel(query), exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole('dialog').getByRole('tab', { name, exact: true });
const tall = (page: Page, h = 2600) => page.setViewportSize({ width: 360, height: h });

for (const scheme of ['light', 'dark'] as const) {
  test(`strength card (${scheme}): the history lists every workout with its sets; a tap opens that workout in the history`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    await openCard(page, 'Bench Press (Barbell)');
    const card = page.getByRole('dialog');
    await expect(card.getByText(L.recordsTitle, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await tall(page);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-pr3-apzvalga-${scheme}.png` });
    await page.setViewportSize({ width: 360, height: 740 });
    await tab(page, lt.card.tabHistory).click();
    await expect(tab(page, lt.card.tabHistory)).toHaveAttribute('aria-selected', 'true');
    await expect(card.getByText(L.historyHint)).toBeVisible();
    const newest = card.getByTestId(`history-row-${dateOf(6)}`);
    const older = card.getByTestId(`history-row-${dateOf(20)}`);
    await expect(newest).toContainText('Krūtinės diena B');
    await expect(newest).toContainText('1. 90 kg × 5');
    await expect(newest).toContainText('2. 85 kg × 8 · Iki nesėkmės');
    await expect(older).toContainText('1. 40 kg × 10 · Apšilimas');
    await expect(older).toContainText('3. 100 kg × 12 · Drop');
    await expect(older).toContainText('Tonažas 1840 kg'); // the drop set is in it, the warm-up is not
    expect(await card.getByTestId(/history-row-/).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([`history-row-${dateOf(6)}`, `history-row-${dateOf(20)}`]); // newest first
    await assertFits(page, 44);
    await tall(page, 1500);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-pr3-istorija-${scheme}.png` });
    await page.setViewportSize({ width: 360, height: 740 });
    // the tap: the card closes and the history shows that workout
    await older.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: lt.hist.detailBack, exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: `Krūtinės diena · ${dateOf(20)}`, exact: true })).toBeVisible();
    await context.close();
  });

  test(`cardio card (${scheme}): duration, distance and pace, the pace record only from 1 km, unknown numbers left out; the history lists the records`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    await openCard(page, 'Running', true);
    const card = page.getByRole('dialog');
    await expect(card.getByText(L.recordsTitle, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(L.recLongestDuration, { exact: true })).toBeVisible();
    await expect(card.getByText('60 min', { exact: true })).toBeVisible();
    await expect(card.getByText('9 km', { exact: true })).toBeVisible();
    await expect(card.getByText('6:00 /km', { exact: true })).toBeVisible(); // 5 km in 30 min; the 400 m in 100 s (4:10) is no record
    await expect(card.getByText('4:10 /km')).toHaveCount(0);
    await expect(card.getByText(L.paceRuleNote)).toBeVisible();
    await expect(card.getByText(lt.progress.chartHint)).toHaveCount(0); // the sentences about counted sets are for weights
    await expect(card.getByText(lt.card.musclesNone)).toHaveCount(0); // cardio has no muscles: no empty card
    await expect(card.getByRole('button', { name: L.cardioKindPace, exact: true })).toBeVisible();
    await card.getByRole('button', { name: L.cardioKindPace, exact: true }).click();
    await expect(card.getByTestId('progress-chart')).toBeVisible();
    await card.getByRole('button', { name: L.cardioKindDuration, exact: true }).click();
    await card.getByRole('tab', { name: L.range3m, exact: true }).click();
    await expect(card.getByTestId('progress-chart')).toBeVisible(); // 1500 s, 3 and 14 days ago: the last two
    await card.getByRole('tab', { name: L.rangeAll, exact: true }).click();
    await assertFits(page, 44);
    await tall(page);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-pr3-kardio-apzvalga-${scheme}.png` });
    await page.setViewportSize({ width: 360, height: 740 });
    await tab(page, lt.card.tabHistory).click();
    await expect(card.getByTestId(`history-row-${dateOf(30)}`)).toContainText('Lengvas · 30 min · 5 km · 6:00 /km · pulsas 148');
    await expect(card.getByTestId(`history-row-${dateOf(21)}`)).toContainText('2 min · 0,4 km · 4:10 /km');
    await expect(card.getByTestId(`history-row-${dateOf(14)}`)).toContainText('60 min · 9 km · 6:40 /km');
    await expect(card.getByTestId(`history-row-${dateOf(3)}`)).toHaveText(new RegExp(`${dateOf(3)}Lengvas · 25 min$`)); // no distance: no pace and no 0 km
    await assertFits(page, 44);
    await tall(page, 1500);
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-pr3-kardio-istorija-${scheme}.png` });
    await page.setViewportSize({ width: 360, height: 740 });
    await card.getByTestId(`history-row-${dateOf(14)}`).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: lt.hist.detailBack, exact: true })).toBeVisible({ timeout: 20_000 });
    await context.close();
  });
}

test('an exercise never done says so in the history too; the card still opens', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await openCard(page, 'Squat (Barbell)');
  await tab(page, lt.card.tabHistory).click();
  await expect(page.getByRole('dialog').getByText(L.historyNone)).toBeVisible({ timeout: 30_000 });
  await context.close();
});

test('no connection to the workouts: the history tab says so and retries', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await page.route('**/rest/v1/train_sets_live*', (r) => r.abort());
  await openCard(page, 'Bench Press (Barbell)');
  await tab(page, lt.card.tabHistory).click();
  await expect(page.getByRole('dialog').getByText(L.noConnection)).toBeVisible({ timeout: 40_000 });
  await page.unroute('**/rest/v1/train_sets_live*');
  await page.getByRole('dialog').getByRole('button', { name: L.retry, exact: true }).click();
  await expect(page.getByRole('dialog').getByTestId(`history-row-${dateOf(6)}`)).toBeVisible({ timeout: 30_000 });
  await context.close();
});
