import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';

// TR-1.11 PR 3: the exercise video on the card. Local Supabase, a fictional user only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `video-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';

test.use({ storageState: { cookies: [], origins: [] } });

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
async function openCardOf(page: Page, name: string) {
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(name);
  await page.getByRole('button', { name: lt.card.openLabel(name), exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading', { name })).toBeVisible();
}
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();

test('the card asks for the video of the exercise, in the theme of the phone, only when opened; an exercise without one asks for nothing', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme });
    const page = await context.newPage();
    try {
      const asked: string[] = [];
      page.on('request', (r) => { if (r.url().includes('/media/')) asked.push(new URL(r.url()).pathname); });
      await openPicker(page);
      expect(asked).toEqual([]); // nothing before a card is opened
      await openCardOf(page, 'Bench Press (Barbell)');
      await expect(page.getByRole('dialog').locator('video')).toHaveCount(1);
      await expect.poll(() => asked.length).toBeGreaterThan(0);
      expect(new Set(asked)).toEqual(new Set([`/media/exercises/bench-press-barbell-${scheme}.mp4`]));
      await close(page);
      asked.length = 0;
      await openCardOf(page, 'Bench Press (Dumbbell)');
      await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
      await expect(page.getByRole('dialog').locator('video')).toHaveCount(0);
      expect(asked).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('no connection when the card opens: the muscle figure, no video', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Bench Press (Barbell)');
  await close(page);
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await openCardOf(page, 'Bench Press (Barbell)');
  await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
  await expect(page.getByRole('dialog').locator('video')).toHaveCount(0);
  await context.setOffline(false);
});

test('a video the server cannot give (404) leaves the muscle figure on screen', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/media/exercises/*.mp4', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' }));
  await openPicker(page);
  await openCardOf(page, 'Bench Press (Barbell)');
  await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
  await expect(page.getByRole('dialog').locator('video')).toHaveCount(0); // gave up after the error
});

test('the phone asks for less motion: the muscle figure, no video requested', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/media/')) asked.push(r.url()); });
    await openPicker(page);
    await openCardOf(page, 'Bench Press (Barbell)');
    await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
    await expect(page.getByRole('dialog').locator('video')).toHaveCount(0);
    expect(asked).toEqual([]);
  } finally {
    await context.close();
  }
});
