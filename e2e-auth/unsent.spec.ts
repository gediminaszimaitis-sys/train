import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// Finished workouts that are only on the phone, sent to LOCAL Supabase; fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const emails = [`neisiusta-${randomUUID().slice(0, 8)}@example.test`, `kitas-${randomUUID().slice(0, 8)}@example.test`];
const ids: string[] = [];
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const SQUAT = uuidV5('exercise:Squat (Barbell)', SEED);
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const HARNESS = `/train/saugyklos-bandymas?pratimai=${SQUAT},${BENCH}`;
const NOT_AN_EXERCISE = '00000000-0000-4000-8000-0000000000a1'; // the database refuses it (the database refuses it)
const BAD_HARNESS = `/train/saugyklos-bandymas?pratimai=${NOT_AN_EXERCISE},${NOT_AN_EXERCISE}`;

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

async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
}
async function signOut(page: Page) {
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.auth.signOut).click();
  await btn(page, lt.auth.signOutYes).click();
  await expect(page.getByRole('textbox', { name: lt.auth.email, exact: true })).toBeVisible({ timeout: 15_000 });
}
const serverWorkouts = async (userId: string) =>
  (await admin.from('train_workouts').select('id,status,source,revision').eq('user_id', userId)).data ?? [];
const serverSets = async (userId: string) => (await admin.from('train_sets').select('id,reps,duration_s,weight_kg').eq('user_id', userId).is('deleted_at', null)).data ?? [];

/** The test screen: start, tick the given sets, finish. */
async function recordAndFinish(page: Page, harness: string, ticks: string[]) {
  await page.goto(harness);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  await btn(page, lt.harness.start).click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  for (const t of ticks) {
    await btn(page, `Pažymėti ${t}`).click();
    await expect(page.getByText(`Serija ${t}: ✓`)).toBeVisible();
  }
  await btn(page, lt.harness.finish).click();
}
const goToday = async (page: Page) => page.getByRole('tab', { name: lt.tabs.today }).click();

test.describe.configure({ mode: 'serial' });

test('a finished workout is sent by itself, once; only the ticked sets arrive and it leaves the phone', async ({ page }) => {
  await signIn(page, emails[0]);
  await recordAndFinish(page, HARNESS, ['1.1', '2.1']); // 2 of the 4 sets are ticked
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 15_000 }).toBe(1);
  const [w] = await serverWorkouts(ids[0]);
  expect(w).toMatchObject({ status: 'done', source: 'train', revision: 1 });
  const sets = await serverSets(ids[0]);
  expect(sets).toHaveLength(2); // the unticked ones never arrived as done
  expect(sets.map((s) => [s.reps, s.duration_s]).sort()).toEqual([[null, 45], [8, null]].sort());
  await goToday(page);
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  // a second try sends nothing more
  await page.reload();
  await goToday(page);
  await expect(btn(page, lt.live.startEmpty).first()).toBeVisible();
  expect(await serverWorkouts(ids[0])).toHaveLength(1);
});

test('no connection: the finished workout stays on the phone, is listed, survives a reload and is sent once afterwards', async ({ page }) => {
  await signIn(page, emails[0]);
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => route.abort('connectionreset'));
  await recordAndFinish(page, HARNESS, ['1.1']);
  await goToday(page);
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
  await expect(page.getByText(/Išsaugota telefone · /).first()).toBeVisible();
  expect(await serverWorkouts(ids[0])).toHaveLength(1); // only the first test's

  await page.reload(); // the app is closed and opened again, still without a connection to the save function
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible();
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await btn(page, lt.work.sendNow).click();
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 15_000 }).toBe(2);
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  await page.reload();
  expect(await serverWorkouts(ids[0])).toHaveLength(2); // not a third
});

test('the answer is lost: the same workout is sent again and the server has it once', async ({ page }) => {
  await signIn(page, emails[0]);
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', async (route) => {
    calls++;
    if (calls === 1) {
      await route.fetch(); // the server writes it...
      await route.abort('connectionreset'); // ...and the answer never arrives
    } else await route.continue();
  });
  const before = (await serverWorkouts(ids[0])).length;
  await recordAndFinish(page, HARNESS, ['1.1']);
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 15_000 }).toBe(before + 1);
  await goToday(page);
  await expect(page.getByText(lt.work.unsentTitle)).toBeVisible(); // the phone does not know yet
  await btn(page, lt.work.sendNow).click();
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  expect(await serverWorkouts(ids[0])).toHaveLength(before + 1);
  expect(calls).toBe(2);
});

test('the server refuses one workout: it stays on the phone with its code and can be copied; the others are still sent', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  await signIn(page, emails[0]);
  const before = (await serverWorkouts(ids[0])).length;
  await recordAndFinish(page, BAD_HARNESS, ['1.1']); // an exercise that does not exist
  await goToday(page);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(lt.work.code('42501'))).toBeVisible();
  await recordAndFinish(page, HARNESS, ['1.1']); // a good one after it
  await expect.poll(async () => (await serverWorkouts(ids[0])).length, { timeout: 15_000 }).toBe(before + 1);
  await goToday(page);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible(); // still there, not deleted
  await btn(page, lt.work.copy).click();
  await expect(page.getByText(lt.work.copied).or(page.getByText('⚠ ' + lt.work.copyFailed))).toBeVisible();
  await btn(page, lt.work.retry).click();
  await expect(page.getByText(lt.work.code('42501'))).toBeVisible(); // refused again, kept again
  await page.reload();
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible();
  expect(await serverWorkouts(ids[0])).toHaveLength(before + 1);
});

test('the data copy says what is only on the phone, and signing out warns about it', async ({ page }) => {
  await signIn(page, emails[0]);
  await recordAndFinish(page, BAD_HARNESS, ['1.1']); // refused, so it stays only on this phone
  await goToday(page);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.hevy.backupPrepare).click();
  await expect(page.getByText(lt.work.phoneBackup(1))).toBeVisible({ timeout: 30_000 });
  await btn(page, lt.auth.signOut).click();
  await expect(page.getByText('⚠ ' + lt.auth.signOutUnsent(1))).toBeVisible();
});

test('another user does not see, change or send it; the first user finds it again after signing back in', async ({ page }) => {
  await signIn(page, emails[0]);
  await recordAndFinish(page, BAD_HARNESS, ['1.1']);
  await goToday(page);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible({ timeout: 15_000 });
  await signOut(page);
  await signIn(page, emails[1]);
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  await page.reload();
  await expect(btn(page, lt.live.startEmpty)).toBeVisible();
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  expect(await serverWorkouts(ids[1])).toHaveLength(0);
  await signOut(page);
  await signIn(page, emails[0]);
  await expect(page.getByText('⚠ ' + lt.work.rejectedTitle)).toBeVisible();
});
