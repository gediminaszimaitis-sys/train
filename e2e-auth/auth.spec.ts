import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { serveCopyOfDist } from '../e2e/static-server';
import { expectNotice } from '../e2e/helpers';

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
const reloginBanner = (page: Page) => page.getByText(lt.auth.reloginBanner);
const SESSION_KEY = 'train.auth.session';
const readSession = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { expires_at: number; refresh_token: string } | null, SESSION_KEY);
const changeSession = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate(([k, p]) => localStorage.setItem(k as string, JSON.stringify({ ...JSON.parse(localStorage.getItem(k as string)!), ...(p as object) })), [SESSION_KEY, patch]);
const removeSession = (page: Page) => page.evaluate((k) => localStorage.removeItem(k), SESSION_KEY);
const appIsOpen = (page: Page) => expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first()).toBeVisible();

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
  await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toHaveCount(0);
});

test('a wrong password and an empty form are refused with a clear message', async ({ page }) => {
  await page.goto('/train');
  await signInButton(page).click();
  await expectNotice(page.getByText(lt.auth.errors.email), 'error');
  await emailField(page).fill(email);
  await passwordField(page).fill('netinkamas-slaptazodis');
  await signInButton(page).click();
  await expectNotice(page.getByText(lt.auth.errors.invalid), 'error');
  await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toHaveCount(0);
});

test('signing in opens the app, and a reload keeps the owner signed in', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText(lt.trial.cardBody)).toHaveCount(0); // signed in: the made-up trial workout is not shown, so it is not mistaken for a real one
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

    // If the saved session is gone, the app still opens (nothing waits for the network) but asks to sign in again.
    await removeSession(page);
    await page.reload();
    await appIsOpen(page);
    await expect(reloginBanner(page)).toBeVisible();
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

async function installOffline(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p = await context.newPage();
  await signIn(p);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => p.evaluate(async () => !!(await caches.match('/')))).toBe(true);
  return { context, page: p };
}

test('offline with an expired token the app opens within 2 s, and the session renews itself when the connection returns', async ({ browser }) => {
  const { context, page } = await installOffline(browser);
  try {
    const before = (await readSession(page))!;
    await changeSession(page, { expires_at: Math.floor(Date.now() / 1000) - 3600 });
    await context.setOffline(true);
    await page.goto('/train');
    await expect(page.getByRole('button', { name: lt.live.startEmpty, exact: true })).toBeVisible({ timeout: 2000 });
    await expect(reloginBanner(page)).toHaveCount(0); // a missing connection is not a refused session

    await context.setOffline(false);
    await expect
      .poll(async () => (await readSession(page))!.expires_at, { timeout: 35_000 })
      .toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect((await readSession(page))!.refresh_token).not.toBe(before.refresh_token); // a fresh refresh token was issued
    await expect(reloginBanner(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the server refuses the refresh token: the app and a workout stay, a banner asks to sign in again, signing in clears it', async ({ page }) => {
  await signIn(page);
  await changeSession(page, { refresh_token: 'neegzistuoja', expires_at: Math.floor(Date.now() / 1000) - 3600 });
  await page.reload();
  await appIsOpen(page);
  await expect(reloginBanner(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toHaveCount(0); // not thrown out

  // A workout can still be started and is not interrupted.
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).click();
  await expect(page.getByRole('button', { name: lt.live.finish, exact: true })).toBeVisible();

  // Settings → Account shows the true state.
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await expectNotice(page.getByText(lt.auth.stateNeedsSignIn), 'error');
  await expect(page.getByText(lt.auth.stateSignedIn)).toHaveCount(0);

  // The sign-in screen opens on top, can be closed, and the workout is still there.
  await page.getByRole('button', { name: lt.auth.reloginButton, exact: true }).first().click();
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: lt.auth.reloginBack, exact: true }).click();
  await page.getByRole('tab', { name: lt.tabs.workout }).click();
  await expect(page.getByRole('button', { name: lt.live.finish, exact: true })).toBeVisible();

  // Signing in again clears the banner and keeps the workout.
  await page.getByRole('button', { name: lt.auth.reloginButton, exact: true }).first().click();
  await emailField(page).fill(email);
  await passwordField(page).fill(password);
  await signInButton(page).click();
  await expect(reloginBanner(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: lt.live.finish, exact: true })).toBeVisible();
  expect((await readSession(page))!.refresh_token).not.toBe('neegzistuoja');
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await expectNotice(page.getByText(lt.auth.stateSignedIn), 'ok');
});

test('no saved session but the phone has signed in before: same banner, app stays open', async ({ page }) => {
  await signIn(page);
  await removeSession(page);
  await page.reload();
  await appIsOpen(page);
  await expect(reloginBanner(page)).toBeVisible({ timeout: 5000 });
});

test('a new version is offered on the sign-in screen and after signing in, but never during a workout', async ({ browser }) => {
  const site = await serveCopyOfDist('dist-auth');
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  const banner = page.getByRole('button', { name: lt.update.button, exact: true });
  try {
    await page.goto(`${site.url}/train`);
    await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(banner).toHaveCount(0);

    // A new build is published while the owner is still on the sign-in screen.
    site.publishNewVersion('nauja-versija-456');
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update();
    });
    await expect(banner).toBeVisible();
    await expect(page.getByRole('heading', { name: lt.auth.title, exact: true })).toBeVisible();

    // Signing in keeps the prompt; starting a workout hides it, finishing or cancelling brings it back.
    await emailField(page).fill(email);
    await passwordField(page).fill(password);
    await signInButton(page).click();
    await appIsOpen(page);
    await expect(banner).toBeVisible();
    await page.getByRole('tab', { name: lt.tabs.today }).click();
    await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).click();
    await expect(page).toHaveURL(/\/train\/treniruote$/);
    await expect(banner).toHaveCount(0);
    await page.getByRole('button', { name: lt.live.cancel, exact: true }).click();
    await page.getByRole('button', { name: lt.live.cancelYes, exact: true }).click();
    await expect(banner).toBeVisible();

    // Taking the new version reloads into it; the owner stays signed in.
    await banner.click();
    await appIsOpen(page);
    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await expect(page.getByText(new RegExp(`^${lt.phoneTest.versionLabel}: `))).toContainText('nauja-versija-456', { timeout: 15_000 });
    await expect(banner).toHaveCount(0);
  } finally {
    await context.close();
    await site.close();
  }
});
