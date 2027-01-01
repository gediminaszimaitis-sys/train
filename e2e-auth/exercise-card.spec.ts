import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { SHOT_DIR } from '../e2e/helpers';

// TR-1.7 PR 4: the exercise card (steps, English button, borrowed or missing description, muscles, YouTube, offline) and the
// order of the lists (done first, then routines, then the rest). Local Supabase, fictional user only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `kortele-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';
let owner: SupabaseClient;
const ex = (hevy: string) => uuidV5('exercise:' + hevy, '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const SQUAT = ex('Squat (Barbell)');
const ROW = ex('Dumbbell Row');

test.use({ storageState: { cookies: [], origins: [] } }); // the default: English first

async function saveWorkout(exercise: string, started: string) {
  const { data, error } = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Bandymas', status: 'done', started_at: started, ended_at: new Date(Date.parse(started) + 3600e3).toISOString(), session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [{ id: randomUUID(), exercise_id: exercise, pain: false, sets: [{ id: randomUUID(), set_type: 'normal', weight_kg: 50, reps: 8, rpe: null }] }],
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
  await saveWorkout(SQUAT, '2026-01-10T07:00:00Z');
  await saveWorkout(ROW, '2026-02-10T07:00:00Z'); // done later: it comes first
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

async function openPicker(page: Page) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first().click();
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  await expect(page.getByLabel(lt.workout.pickerSearch, { exact: true })).toBeVisible({ timeout: 30_000 });
}
const openHow = (page: Page) => page.getByRole('dialog').getByRole('tab', { name: lt.card.tabHow, exact: true }).click();
const openCardOf = async (page: Page, query: string, name: string) => {
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(query);
  await page.getByRole('button', { name: lt.card.openLabel(name), exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
};

test('the list starts with what was done (latest first), and the card shows steps, English button, muscles, YouTube', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  // done: Dumbbell Row (later), Squat (Barbell); the rest follows by name
  await expect(page.getByRole('button', { name: lt.card.openLabel('Dumbbell Row'), exact: true })).toBeVisible();
  const labels = await page.getByRole('button', { name: /^Pratimo kortelė: / }).evaluateAll((els) => els.slice(0, 3).map((e) => e.getAttribute('aria-label')));
  expect(labels.slice(0, 2)).toEqual([lt.card.openLabel('Dumbbell Row'), lt.card.openLabel('Squat (Barbell)')]);

  await openCardOf(page, 'Bench Press (Barbell)', 'Bench Press (Barbell)');
  const card = page.getByRole('dialog');
  await expect(card.getByRole('heading', { name: 'Bench Press (Barbell)' })).toBeVisible();
  await expect(card.getByText('Krūtinė').first()).toBeVisible(); // the overview: muscles
  await card.getByRole('tab', { name: lt.card.tabHow, exact: true }).click(); // TR-1.10: the steps are in the second tab
  await expect(card.getByText(/Įranga: Štanga/)).toBeVisible();
  await expect(card.getByText(/^1\. /)).toBeVisible();
  await expect(card.getByText(lt.card.stepsMachine)).toBeVisible();
  const lithuanian = await card.getByText(/^1\. /).textContent();
  await card.getByRole('button', { name: lt.card.english, exact: true }).click();
  await expect(card.getByRole('button', { name: lt.card.lithuanian, exact: true })).toBeVisible();
  await expect(card.getByText(lt.card.stepsMachine)).toHaveCount(0);
  expect(await card.getByText(/^1\. /).textContent()).not.toBe(lithuanian);
  await context.route('https://www.youtube.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'YouTube' })); // no real network needed
  const popup = context.waitForEvent('page');
  await card.getByRole('button', { name: lt.card.youtube, exact: true }).click();
  const tab = await popup;
  expect(tab.url()).toContain('youtube.com/results?search_query=Bench%20Press');
  await tab.close();
  await card.getByRole('button', { name: lt.card.close, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

// TR-1.7 PR 2 continued: an exercise from the text parts (not one of the first 53) has its steps in both languages.
test('an exercise from the text parts shows its Lithuanian steps (marked as unread), and the English ones on the button', async ({ page }) => {
  const line = readFileSync('data/train/katalogas/aprasymai-lt-2.txt', 'utf8').split('\n').find((l) => l.startsWith('Alternate Hammer Curl|'))!;
  const steps = line.slice(line.indexOf('|') + 1).split('¶').map((x) => x.trim());
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Alternate Hammer Curl', 'Alternate Hammer Curl');
  await openHow(page);
  const card = page.getByRole('dialog');
  await expect(card.getByText(`1. ${steps[0]}`)).toBeVisible();
  await expect(card.getByText(`${steps.length}. ${steps.at(-1)}`)).toBeVisible();
  await expect(card.getByText(lt.card.stepsMachine)).toBeVisible();
  await page.screenshot({ path: `${SHOT_DIR}/tr-1.7-nauji-tekstai.png`, fullPage: true });
  await card.getByRole('button', { name: lt.card.english, exact: true }).click();
  await expect(card.getByText(/^1\. Stand up with your torso upright/)).toBeVisible();
  await expect(card.getByText(lt.card.stepsMachine)).toHaveCount(0);
});

test('a borrowed description says where it is from; a missing one says so', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Pull Up (Assisted)', 'Pull Up (Assisted)');
  await openHow(page);
  await expect(page.getByRole('dialog').getByText(lt.card.stepsBorrowed('Band Assisted Pull-Up'))).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();
  await openCardOf(page, 'Dead Hang', 'Dead Hang');
  await openHow(page);
  await expect(page.getByRole('dialog').getByText(lt.card.stepsNone)).toBeVisible();
});

test('a card of an exercise that was done opens without a connection; so does one that was opened before', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Bench Press (Barbell)', 'Bench Press (Barbell)');
  await openHow(page);
  await expect(page.getByRole('dialog').getByText(/^1\. /)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();
  // the history was read at sign-in, which also kept the cards of the exercises that were done
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await openCardOf(page, 'Bench Press (Barbell)', 'Bench Press (Barbell)');
  await openHow(page);
  await expect(page.getByRole('dialog').getByText(/^1\. /)).toBeVisible();
  await expect(page.getByRole('dialog').getByText(lt.card.fromPhone)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();
  await openCardOf(page, 'Squat (Barbell)', 'Squat (Barbell)');
  await openHow(page);
  await expect(page.getByRole('dialog').getByText(/^1\. /)).toBeVisible();
  await context.setOffline(false);
});

test('names in the workout and in the history follow the language setting, and the card opens from the workout', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill('Squat (Barbell)');
  await page.getByRole('button', { name: 'Squat (Barbell)', exact: true }).first().click();
  const card = page.getByRole('group', { name: 'Squat (Barbell)', exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByText('Pritūpimai su štanga')).toBeVisible(); // the other language under it
  await card.getByRole('button', { name: `${lt.live.exerciseMenu}: Squat (Barbell)`, exact: true }).click();
  await card.getByRole('button', { name: lt.card.openLabel('Squat (Barbell)'), exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Squat (Barbell)' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();
  // Settings: Lithuanian first
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await page.getByRole('button', { name: lt.settings.nameLangLt, exact: true }).click();
  await page.getByRole('tab', { name: lt.tabs.workout }).click();
  await expect(page.getByRole('group', { name: 'Pritūpimai su štanga', exact: true })).toBeVisible();
});

test('alternatives: the card lists up to five with a reason; opening one shows its card; "Change exercise" offers them first', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Bench Press (Barbell)', 'Bench Press (Barbell)');
  const card = page.getByRole('dialog');
  await card.getByRole('tab', { name: lt.card.tabHow, exact: true }).click();
  await expect(card.getByText(lt.alt.title, { exact: true })).toBeVisible();
  const picks = card.getByRole('button', { name: /^Pratimo kortelė: / });
  await expect(picks.first()).toBeVisible({ timeout: 15_000 });
  const n = await picks.count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(5);
  await expect(card.getByText(/tie patys raumenys/).first()).toBeVisible();
  // never itself, never a stretch
  expect(await picks.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).not.toContain(lt.alt.openLabel('Bench Press (Barbell)'));
  const first = (await picks.first().getAttribute('aria-label'))!.replace('Pratimo kortelė: ', '');
  await picks.first().click();
  await expect(card.getByRole('heading', { name: first })).toBeVisible();
  await card.getByRole('button', { name: lt.card.close, exact: true }).click();

  // in a workout: Change exercise -> the alternatives of that exercise are on top
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill('Bench Press (Barbell)');
  await page.getByRole('button', { name: 'Bench Press (Barbell)', exact: true }).first().click();
  const exCard = page.getByRole('group', { name: 'Bench Press (Barbell)', exact: true });
  await exCard.getByRole('button', { name: `${lt.live.exerciseMenu}: Bench Press (Barbell)`, exact: true }).click();
  await exCard.getByRole('button', { name: lt.live.changeExercise, exact: true }).click();
  await expect(page.getByText(lt.alt.title, { exact: true })).toBeVisible();
  const choose = page.getByRole('button', { name: /^Pakeisti į: / }).first();
  await expect(choose).toBeVisible({ timeout: 15_000 });
  const chosen = (await choose.getAttribute('aria-label'))!.replace('Pakeisti į: ', '');
  await choose.click();
  await expect(page.getByRole('group', { name: chosen, exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Bench Press (Barbell)', exact: true })).toHaveCount(0);
});
