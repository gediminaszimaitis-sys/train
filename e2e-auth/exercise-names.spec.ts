import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';

// TR-1.7 PR 3: names in the exercise picker (English or Lithuanian first, search by either, Hevy names), stretching hidden until
// asked for, and only a page of buttons drawn. Needs the local database with both catalogue migrations. Fictional user only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `pavadinimai-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';

test.use({ storageState: { cookies: [], origins: [] } }); // the default: English first

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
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
const buttons = (page: Page) => page.locator('[role=button]').count();

test('picker: English first with Lithuanian under it, search by either name, stretching hidden, only a page drawn', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  const search = page.getByLabel(lt.workout.pickerSearch, { exact: true });

  // only a page of buttons is drawn out of ~800 strength exercises
  await expect(page.getByRole('button', { name: /Rodyti dar/ })).toBeVisible();
  expect(await buttons(page)).toBeLessThan(80);

  // the owner's exercise: English (Hevy) name is the main one, the Lithuanian one is under it
  await search.fill('Bench Press (Barbell)');
  const bench = page.getByRole('button', { name: 'Bench Press (Barbell)', exact: true });
  await expect(bench).toBeVisible();
  await expect(bench).toContainText('Štangos spaudimas gulint');

  // Lithuanian name without diacritics finds the same exercise
  await search.fill('stangos spaudimas gulint');
  await expect(page.getByRole('button', { name: 'Bench Press (Barbell)', exact: true })).toBeVisible();

  // stretching is hidden by default, with a note, and shown when asked for
  await search.fill('quad stretch');
  await expect(page.getByText(/Paslėpta tempimo pratimų: \d+/)).toBeVisible();
  await page.getByRole('button', { name: lt.hist.showAll, exact: true }).click();
  await expect(page.getByRole('button', { name: /stretch/i }).first()).toBeVisible();
});
