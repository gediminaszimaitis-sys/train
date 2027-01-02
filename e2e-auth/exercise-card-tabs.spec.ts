import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { assertFits, expectNotice, SHOT_DIR } from '../e2e/helpers';

// TR-1.10 PR 2: the exercise card in tabs (Apžvalga, Kaip atlikti) against LOCAL Supabase, 360 px, both themes, fictional data only.
test.use({ serviceWorkers: 'block', storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'serial' });

const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `kortele-tabs-${randomUUID().slice(0, 8)}@example.test`;
const NS = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const ex = (hevy: string) => uuidV5('exercise:' + hevy, NS);
let userId = '';
let owner: SupabaseClient;
const L = lt.card.stats;

type S = [type: string, weight: number | null, reps: number | null];
const NOW = Date.now(); // read once: a run that crosses midnight UTC must not move the days
async function save(daysBack: number, exercise: string, sets: S[]) {
  const started = new Date(NOW - daysBack * 86_400_000);
  started.setUTCHours(7, 0, 0, 0);
  const { data, error } = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Bandymas', status: 'done', started_at: started.toISOString(), ended_at: new Date(started.getTime() + 3600e3).toISOString(), session_rpe: null, note: null, source: 'train', external_key: null, idempotency_key: null },
      exercises: [{ id: randomUUID(), exercise_id: exercise, pain: false, sets: sets.map(([type, weight, reps]) => ({ id: randomUUID(), set_type: type, weight_kg: weight, reps, rpe: null })) }],
      cardio: [],
    },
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
  // bench (barbell): the drop set (100 x 12) is in the tonnage but not in the 1RM, the heaviest weight or the 12-rep row; the warm-up is in nothing
  await save(40, ex('Bench Press (Barbell)'), [['warmup', 40, 10], ['normal', 80, 8], ['drop', 100, 12]]);
  await save(10, ex('Bench Press (Barbell)'), [['normal', 90, 5], ['failure', 85, 8]]);
  await save(12, ex('Pull Up (Assisted)'), [['normal', 30, 6]]);
  await save(5, ex('Pull Up (Assisted)'), [['normal', 20, 4], ['normal', 25, 9]]);
  await save(8, ex('Bench Press (Dumbbell)'), [['normal', 24, 10]]);
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

async function openCard(page: Page, query: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first().click();
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(query);
  await page.getByRole('button', { name: lt.card.openLabel(query), exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole('dialog').getByRole('tab', { name, exact: true });

for (const scheme of ['light', 'dark'] as const) {
  test(`overview (${scheme}): media, muscles, chart, records and the rep table fit 360 px; the drop set is only in the tonnage`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    await openCard(page, 'Bench Press (Barbell)');
    const card = page.getByRole('dialog');
    await expect(tab(page, lt.card.tabOverview)).toHaveAttribute('aria-selected', 'true');
    await expect(card.getByTestId('exercise-media')).toBeVisible(); // the place for the picture; the muscle figure for now
    await expect(card.getByText(lt.card.musclesMain, { exact: false }).first()).toBeVisible();
    await expect(card.getByTestId('progress-chart')).toBeVisible({ timeout: 30_000 });
    const records = card.getByText(L.recordsTitle, { exact: true }).first();
    await expect(records).toBeVisible();
    // heaviest weight 90 kg (not the 100 kg drop set); best 1RM 85 x 8 = 107,7 kg (not 100 x 12); tonnage of the first workout 80x8 + 100x12 = 1840 kg (warm-up is not in it)
    await expect(card.getByText('90 kg', { exact: true })).toBeVisible();
    await expect(card.getByText('107,7 kg', { exact: true })).toBeVisible();
    await expect(card.getByText('1840 kg', { exact: true })).toBeVisible();
    await expect(card.getByText(L.tonnageNote)).toBeVisible();
    await expect(card.getByTestId('rep-row-8')).toContainText('85 kg');
    await expect(card.getByTestId('rep-row-5')).toContainText('90 kg');
    await expect(card.getByTestId('rep-row-12')).toContainText(L.repNone); // the drop set is no 12-rep best
    // the chart can follow the three numbers and the three periods (a choice, not colour)
    await card.getByRole('button', { name: L.kindBestSet, exact: true }).click();
    await expect(card.getByRole('button', { name: L.kindBestSet, exact: true })).toBeVisible();
    await card.getByRole('button', { name: L.kindHeaviest, exact: true }).click();
    await card.getByRole('tab', { name: L.range3m, exact: true }).click();
    await expect(card.getByTestId('progress-chart')).toBeVisible();
    await card.getByRole('tab', { name: L.rangeAll, exact: true }).click();
    await assertFits(page, 44);
    await page.setViewportSize({ width: 360, height: 2600 }); // the whole card in one picture
    await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-overview-${scheme}.png`, fullPage: true });
    await context.close();
  });
}

test('the second tab has the names, steps, English button, YouTube and similar exercises; the machine note stays', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' });
  const page = await context.newPage();
  await openCard(page, 'Bench Press (Barbell)');
  const card = page.getByRole('dialog');
  await expect(card.getByText(/^1\. /)).toHaveCount(0); // not on the overview
  await tab(page, lt.card.tabHow).click();
  await expect(tab(page, lt.card.tabHow)).toHaveAttribute('aria-selected', 'true');
  await expect(card.getByText(/^1\. /)).toBeVisible();
  await expect(card.getByText(/Įranga: Štanga/)).toBeVisible();
  await expect(card.getByText(lt.card.stepsMachine)).toBeVisible(); // the "Lithuanian text not read by a person" note
  await card.getByRole('button', { name: lt.card.english, exact: true }).click();
  await expect(card.getByText(lt.card.stepsMachine)).toHaveCount(0);
  await expect(card.getByRole('button', { name: lt.card.youtube, exact: true })).toBeVisible();
  await assertFits(page, 44);
  await page.setViewportSize({ width: 360, height: 2000 });
  await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-how-light.png`, fullPage: true });
  await tab(page, lt.card.tabOverview).click(); // and back
  await expect(card.getByTestId('exercise-media')).toBeVisible();
  await context.close();
});

test('an exercise that was never done says so, and still opens', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' });
  const page = await context.newPage();
  await openCard(page, 'Squat (Barbell)');
  await expect(page.getByRole('dialog').getByText(L.neverDone)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('dialog').getByTestId('rep-row-1')).toHaveCount(0);
  await context.close();
});

test('assisted: least help and most reps, no 1RM, tonnage or table, and it says why; the help is not a load', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  await openCard(page, 'Pull Up (Assisted)');
  const card = page.getByRole('dialog');
  await expect(card.getByText(L.recLeastAssist, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText('20 kg', { exact: true })).toBeVisible();
  await expect(card.getByText('9 pak.', { exact: true })).toBeVisible();
  await expectNotice(card.getByText(L.assistedHidden), 'unclear', tokens.dark);
  for (const gone of [L.recE1rm, L.recTonnage, L.recHeaviest, L.repTitle]) await expect(card.getByText(gone, { exact: true })).toHaveCount(0);
  await assertFits(page, 44);
  await page.setViewportSize({ width: 360, height: 2000 });
  await page.screenshot({ path: `${SHOT_DIR}/tr-1.10-assisted-dark.png`, fullPage: true });
  await context.close();
});

test('dumbbells: the weight is one hand\'s, and it says so', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' });
  const page = await context.newPage();
  await openCard(page, 'Bench Press (Dumbbell)');
  await expect(page.getByRole('dialog').getByText(L.perHandNote)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('dialog').getByText('24 kg', { exact: true }).first()).toBeVisible();
  await context.close();
});

test('no connection to the workouts: the card still opens, the numbers say so and can be retried', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' });
  const page = await context.newPage();
  await page.route('**/rest/v1/train_sets_live*', (r) => r.abort());
  await openCard(page, 'Bench Press (Barbell)');
  const card = page.getByRole('dialog');
  await expectNotice(card.getByText(L.noConnection), 'unclear', tokens.light, 40_000);
  await expect(card.getByRole('button', { name: L.retry, exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Bench Press (Barbell)' })).toBeVisible(); // the rest of the card works
  await tab(page, lt.card.tabHow).click();
  await expect(card.getByText(/^1\. /)).toBeVisible();
  await tab(page, lt.card.tabOverview).click(); // the numbers are read again when the tab opens: still no connection
  await expectNotice(card.getByText(L.noConnection), 'unclear', tokens.light, 40_000);
  await page.unroute('**/rest/v1/train_sets_live*');
  await card.getByRole('button', { name: L.retry, exact: true }).click();
  await expect(card.getByText(L.recordsTitle, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await context.close();
});
