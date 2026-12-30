import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { lt as common } from '../src/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { tokens } from '../src/theme/tokens';
import { expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// TR-1.4 review fixes, in the built app: a refused session, a busy server, a phone storage that does not answer.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const emails = [`s1-${randomUUID().slice(0, 8)}@example.test`, `s2-${randomUUID().slice(0, 8)}@example.test`];
const ids: string[] = [];
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const HARNESS = `/train/saugyklos-bandymas?pratimai=${uuidV5('exercise:Squat (Barbell)', SEED)},${uuidV5('exercise:Bench Press (Barbell)', SEED)}`;

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

test.beforeAll(async () => {
  for (const email of emails) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(error).toBeNull();
    ids.push(data.user!.id);
  }
});
test.afterAll(async () => {
  for (const id of ids) await admin.auth.admin.deleteUser(id);
});

async function fillLogin(page: Page, email: string) {
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
}
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await fillLogin(page, email);
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
}
const serverWorkouts = async (userId: string) => (await admin.from('train_workouts').select('id').eq('user_id', userId)).data ?? [];
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();

async function recordAndFinish(page: Page) {
  await page.goto(HARNESS);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  await btn(page, lt.harness.start).click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  await btn(page, 'Pažymėti 1.1').click();
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  await btn(page, lt.harness.finish).click();
  await expect(btn(page, lt.harness.start)).toBeVisible(); // finished and stored on the phone
}

test.describe.configure({ mode: 'serial' });

test('the server refuses the saved session: workouts stay on screen, recording goes on, history comes from the phone, and signing in again sends them', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, emails[0]);
  await recordAndFinish(page); // sent at once
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 15_000 }).toBe(1);
  await tab(page, lt.tabs.history);
  await expect(page.getByText('Bandymo treniruotė').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000); // the phone writes its copy of the list just after showing it
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
  await recordAndFinish(page); // stays on the phone

  // the server no longer knows this session
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('train.auth.session')!);
    localStorage.setItem('train.auth.session', JSON.stringify({ ...s, access_token: 'x', refresh_token: 'not-a-token', expires_at: 1 }));
  });
  await page.goto(HARNESS);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('train.auth.session')), { timeout: 20_000 }).toBeNull(); // the key is gone
  // a workout can still be recorded
  await btn(page, lt.harness.start).click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  await btn(page, 'Pažymėti 1.1').click();
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  // the unsent one is listed with the reason; the other is still the one in progress
  await tab(page, lt.tabs.today);
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
  await expect(page.getByText('⚠ ' + lt.work.needsSignIn)).toBeVisible();
  // history, from the phone's copy, not "something failed"
  await tab(page, lt.tabs.history);
  await expect(page.getByText('Bandymo treniruotė').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(common.states.errorTitle)).toHaveCount(0);
  // the routines on "Šiandien" were never read, so there is no copy of them: "sign in again", not "something failed"
  await tab(page, lt.tabs.today);
  // the tab click returns before the app has changed the route (here the refused session also makes it redirect), and the history screen shows
  // the same "sign in again" words: wait for the route itself, or the reload below starts while that navigation is still on its way
  // and is cut off (`page.reload: net::ERR_ABORTED`, or never finishing). Found with a diagnostic round: the app's own history.replaceState('/train')
  // arrived right after the reload had started; the service worker is blocked in this file and the app's own reload (pwa) was never called.
  await expect(page).toHaveURL(/\/train$/);
  await expect(page.getByText(lt.auth.readNeedsSignInTitle).first()).toBeVisible({ timeout: 15_000 }); // (words only: here the unsent workout's own alert carries them; the sign is checked on the history screen below)
  await expect(page.getByText(common.states.errorTitle)).toHaveCount(0);
  // after a reload everything is still there
  await page.reload();
  await tab(page, lt.tabs.today);
  await expect(page.getByText('⚠ ' + lt.work.needsSignIn)).toBeVisible({ timeout: 20_000 });
  expect(await serverWorkouts(ids[0])).toHaveLength(1); // the waiting one never reached the server (only the earlier test's is there)

  // sign in again: what waited is sent
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await btn(page, lt.auth.reloginButton).first().click();
  await fillLogin(page, emails[0]);
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 20_000 }).toBe(2);
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  // and it reached the server ONCE: still two a while later, not three (no duplicate)
  await page.waitForTimeout(3000);
  expect(await serverWorkouts(ids[0])).toHaveLength(2);
});

test('the server refuses the session and the phone has no copy of the history: "sign in again", never "something failed"', async ({ page }) => {
  test.setTimeout(90_000);
  const email = `s3-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  ids.push(data.user!.id);
  await signIn(page, email);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('train.auth.session')!);
    localStorage.setItem('train.auth.session', JSON.stringify({ ...s, access_token: 'x', refresh_token: 'not-a-token', expires_at: 1 }));
  });
  await page.goto('/train/istorija');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('train.auth.session')), { timeout: 20_000 }).toBeNull();
  await expect(page.getByText(lt.auth.readNeedsSignInTitle, { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await expectNotice(page.getByText(lt.auth.readNeedsSignInTitle, { exact: true }).first(), 'error', tokens.light); // the error icon and colour, not only words
  await expect(btn(page, lt.auth.reloginButton).first()).toBeVisible();
  await expect(page.getByText(common.states.errorTitle)).toHaveCount(0);
  // signing in again brings the list back
  await btn(page, lt.auth.reloginButton).first().click();
  await fillLogin(page, email);
  await expect(page.getByText(lt.auth.readNeedsSignInTitle, { exact: true })).toHaveCount(0, { timeout: 20_000 });
});

test('another user signing in does not see the earlier user’s workout', async ({ page }) => {
  await signIn(page, emails[0]);
  const before = (await serverWorkouts(ids[0])).length;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
  await recordAndFinish(page);
  await tab(page, lt.tabs.today);
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
  expect(await serverWorkouts(ids[0])).toHaveLength(before); // really only on the phone
  await tab(page, lt.tabs.settings);
  await btn(page, lt.auth.signOut).click();
  await btn(page, lt.auth.signOutYes).click();
  await expect(page.getByRole('textbox', { name: lt.auth.email, exact: true })).toBeVisible({ timeout: 15_000 });
  await fillLogin(page, emails[1]);
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  await page.unroute('**/rest/v1/rpc/train_save_workout');
});

test('a busy server (503, PGRST002) is "later": the workout is not refused and goes through when the server is back', async ({ page }) => {
  await signIn(page, emails[1]);
  await page.route('**/rest/v1/rpc/train_save_workout', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.' }) }));
  await recordAndFinish(page);
  await tab(page, lt.tabs.today);
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toHaveCount(0);
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await btn(page, lt.work.sendNow).click();
  await expect.poll(async () => (await serverWorkouts(ids[1])).length, { timeout: 15_000 }).toBe(1);
});

test('the phone storage does not answer: a clear warning with "try again", and the server data copy still works and says so', async ({ page }) => {
  await page.addInitScript(() => {
    const real = indexedDB.open.bind(indexedDB);
    indexedDB.open = ((name: string, version?: number) => {
      if (name === 'train-workouts' && sessionStorage.getItem('failStore') === '1') {
        const req: { onerror?: () => void; error: Error } = { error: new Error('blocked on purpose') };
        setTimeout(() => req.onerror?.(), 0);
        return req as unknown as IDBOpenDBRequest;
      }
      return real(name, version);
    }) as typeof indexedDB.open;
  });
  await signIn(page, emails[1]);
  await page.evaluate(() => sessionStorage.setItem('failStore', '1'));
  await page.reload();
  await tab(page, lt.tabs.today);
  await expect(page.getByText('⚠ ' + lt.work.storageFailedTitle)).toBeVisible({ timeout: 15_000 });
  await tab(page, lt.tabs.settings);
  await btn(page, lt.hevy.backupPrepare).click();
  await expect(page.getByText(lt.hevy.backupReady)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('⚠ ' + lt.work.phoneBackupFailed)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('failStore', '0'));
  await tab(page, lt.tabs.today);
  await btn(page, lt.work.retry).click();
  await expect(page.getByText('⚠ ' + lt.work.storageFailedTitle)).toHaveCount(0);
});
