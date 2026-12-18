import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';

const admin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const email = `savininkas-${randomUUID().slice(0, 8)}@example.test`;
const password = 'bandymo-slaptazodis-123';
let userId = '';

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

const emailField = (page: Page) => page.getByRole('textbox', { name: lt.auth.email, exact: true });
const passwordField = (page: Page) => page.getByLabel(lt.auth.password, { exact: true });
const signInButton = (page: Page) => page.getByRole('button', { name: lt.auth.submit, exact: true });
const appIsOpen = (page: Page) => expect(page.getByRole('button', { name: 'Stūmimas', exact: true })).toBeVisible();

async function signIn(page: Page) {
  await page.goto('/train');
  await emailField(page).fill(email);
  await passwordField(page).fill(password);
  await signInButton(page).click();
  await appIsOpen(page);
}

test('without signing in only the sign-in screen is shown', async ({ page }) => {
  await page.goto('/train');
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stūmimas', exact: true })).toHaveCount(0);
});

test('a wrong password and an empty form are refused with a clear message', async ({ page }) => {
  await page.goto('/train');
  await signInButton(page).click();
  await expect(page.getByText('⚠ ' + lt.auth.errors.email)).toBeVisible();
  await emailField(page).fill(email);
  await passwordField(page).fill('netinkamas-slaptazodis');
  await signInButton(page).click();
  await expect(page.getByText('⚠ ' + lt.auth.errors.invalid)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stūmimas', exact: true })).toHaveCount(0);
});

test('signing in opens the app, and a reload keeps the owner signed in', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText(lt.sketch.badge).first()).toBeVisible(); // sketch data stays labelled
  await page.reload();
  await appIsOpen(page);
});

test('after one sign-in the app opens with no connection and does not sign out', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    await signIn(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // now controlled by the service worker
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match('/')))).toBe(true);

    await context.setOffline(true);
    await page.goto('/train');
    await appIsOpen(page);

    // Even if the saved session cannot be read (as after a long time offline), the phone remembers the earlier sign-in.
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('sb-')) localStorage.removeItem(key);
    });
    await page.reload();
    await appIsOpen(page);
    await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('signing out asks first, then shows the sign-in screen again, also after a reload', async ({ page }) => {
  await signIn(page);
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await expect(page.getByText(lt.auth.signedInAs(email))).toBeVisible();
  await page.getByRole('button', { name: lt.auth.signOut, exact: true }).click();
  await expect(page.getByText(lt.auth.signOutBody)).toBeVisible();
  await page.getByRole('button', { name: lt.auth.signOutNo, exact: true }).click();
  await expect(page.getByRole('button', { name: lt.auth.signOut, exact: true })).toBeVisible();
  await page.getByRole('button', { name: lt.auth.signOut, exact: true }).click();
  await page.getByRole('button', { name: lt.auth.signOutYes, exact: true }).click();
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
});
