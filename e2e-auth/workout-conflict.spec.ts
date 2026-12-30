import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { expectNotice } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

// A finished workout the server already has in another version (another device): the owner chooses. LOCAL Supabase, fictional data.
const admin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `konfliktas-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const HARNESS = `/train/saugyklos-bandymas?pratimai=${uuidV5('exercise:Squat (Barbell)', SEED)},${uuidV5('exercise:Bench Press (Barbell)', SEED)}`;
const SAVE = '**/rest/v1/rpc/train_save_workout';
const SERVER_NAME = 'Serverio treniruotė';

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const rows = async () => (await admin.from('train_workouts').select('id,name,revision,note').eq('user_id', userId).is('deleted_at', null).order('created_at')).data ?? [];

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, lt.live.startEmpty)).toBeVisible({ timeout: 15_000 });
}

/**
 * Makes a conflict: the server gets "the other device's" version of the workout (same workout id, another change_id,
 * another name), the answer never arrives, and the phone is left holding its own finished version.
 */
async function makeConflict(page: Page) {
  let first = true;
  await page.route(SAVE, async (route) => {
    if (first) {
      first = false;
      const sent = JSON.parse(route.request().postData() ?? '{}');
      const body = sent.p ?? sent;
      body.change_id = randomUUID();
      body.workout.name = SERVER_NAME;
      body.exercises = body.exercises.slice(0, 1);
      body.exercises[0].sets = body.exercises[0].sets.slice(0, 1);
      await route.fetch({ postData: JSON.stringify(sent.p ? { p: body } : body) });
      await route.abort('connectionreset');
    } else await route.continue();
  });
  await page.goto(HARNESS);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  await btn(page, lt.harness.start).click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  for (const t of ['1.1', '2.1']) {
    await btn(page, `Pažymėti ${t}`).click();
    await expect(page.getByText(`Serija ${t}: ✓`)).toBeVisible();
  }
  await btn(page, lt.harness.finish).click();
  await expect.poll(async () => (await rows()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.getByRole('tab', { name: lt.tabs.today }).click();
  await btn(page, lt.work.sendNow).click();
  await expectNotice(page.getByText(lt.conflict.title), 'error', undefined, 20_000);
}

test('a conflict shows both versions and three choices, and changes nothing by itself', async ({ page }) => {
  await signIn(page);
  await makeConflict(page);
  await expect(page.getByText(lt.conflict.mine, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(lt.conflict.theirs, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(lt.work.rowSub(2, 2)).first()).toBeVisible(); // mine: 2 sets in 2 exercises
  await expect(page.getByText(lt.work.rowSub(1, 1)).first()).toBeVisible(); // the server's: 1 set
  for (const b of [lt.conflict.keepMine, lt.conflict.keepTheirs, lt.conflict.keepBoth]) await expect(btn(page, b)).toBeVisible();
  const [w] = await rows();
  expect(w).toMatchObject({ name: SERVER_NAME, revision: 1 });
  await page.reload(); // still there after closing and opening the app
  await expectNotice(page.getByText(lt.conflict.title), 'error');
  expect(await rows()).toHaveLength(1);
});

test('keep mine: the server gets the phone\'s version as revision 2 and the server\'s own stays 30 days on the phone', async ({ page }) => {
  await signIn(page);
  const before = await rows();
  await makeConflict(page);
  const theirs = (await rows()).find((r) => !before.some((b) => b.id === r.id))!;
  await btn(page, lt.conflict.keepMine).click();
  await expect.poll(async () => (await rows()).find((r) => r.id === theirs.id)?.revision, { timeout: 20_000 }).toBe(2);
  expect(await rows()).toHaveLength(before.length + 1); // still one workout, not two
  expect((await rows()).find((r) => r.id === theirs.id)!.name).not.toBe(SERVER_NAME);
  await expect(page.getByText(lt.conflict.title)).toHaveCount(0);
  await expect(page.getByText(lt.conflict.rejectedTitle)).toBeVisible();
  await expect(page.getByText(lt.conflict.sideServer)).toBeVisible();
  await expect(page.getByText(/Laikoma iki \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await page.reload(); // the kept version survives a reload
  await expect(page.getByText(lt.conflict.sideServer)).toBeVisible();
});

test('keep the server\'s: nothing is sent, the phone\'s version stays readable for 30 days', async ({ page }) => {
  await signIn(page);
  const before = await rows();
  await makeConflict(page);
  const mid = await rows();
  expect(mid).toHaveLength(before.length + 1);
  await btn(page, lt.conflict.keepTheirs).click();
  await expect(page.getByText(lt.conflict.title)).toHaveCount(0);
  await expect(page.getByText(lt.conflict.sideMine)).toBeVisible();
  expect(await rows()).toEqual(mid); // the server is exactly as the other device left it
  await page.reload();
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  await expect(page.getByText(lt.conflict.sideMine)).toBeVisible();
});

test('keep both: first says that day will have two workouts; only then the phone\'s version becomes a separate, marked workout', async ({ page }) => {
  await signIn(page);
  const before = await rows();
  await makeConflict(page);
  const mid = await rows();
  expect(mid).toHaveLength(before.length + 1);
  await btn(page, lt.conflict.keepBoth).click();
  await expectNotice(page.getByText(/^Tą dieną \(\d{4}-\d{2}-\d{2}\) bus dvi treniruotės/), 'unclear');
  expect(await rows()).toEqual(mid); // asking is not doing
  await btn(page, lt.conflict.bothNo).click();
  await expect(btn(page, lt.conflict.keepBoth)).toBeVisible();
  await btn(page, lt.conflict.keepBoth).click();
  await btn(page, lt.conflict.bothYes).click();
  await expect.poll(async () => (await rows()).length, { timeout: 20_000 }).toBe(mid.length + 1);
  const after = await rows();
  const theServers = after.find((r) => r.id === mid[mid.length - 1].id)!;
  expect(theServers).toMatchObject({ name: SERVER_NAME, revision: 1 }); // untouched
  const copy = after.find((r) => !mid.some((m) => m.id === r.id))!;
  expect(copy.name).toContain(lt.conflict.nameSuffix.trim());
  expect(copy.note).toContain(lt.conflict.notePrefix);
  await expect(page.getByText(lt.work.unsentTitle)).toHaveCount(0);
  const { data: sets } = await admin.from('train_sets').select('id').eq('user_id', userId).is('deleted_at', null);
  expect((sets ?? []).length).toBeGreaterThanOrEqual(3); // the server's set and the copy's two, none doubled silently into one workout
});

test('restore the rejected version: it becomes a NEW workout marked as a copy; the server\'s own is not touched', async ({ page }) => {
  await signIn(page);
  const before = await rows();
  await makeConflict(page);
  const mid = await rows();
  await btn(page, lt.conflict.keepTheirs).click();
  await expect(page.getByText(lt.conflict.sideMine)).toBeVisible();
  await btn(page, lt.conflict.restore).click();
  await expectNotice(page.getByText(lt.conflict.restoreAsk), 'unclear');
  expect(await rows()).toEqual(mid); // asking is not doing
  await btn(page, lt.conflict.restoreYes).click();
  await expect.poll(async () => (await rows()).length, { timeout: 20_000 }).toBe(mid.length + 1);
  const after = await rows();
  const copy = after.find((r) => !mid.some((m) => m.id === r.id))!;
  expect(copy.name ?? '').toContain(lt.conflict.copyNameSuffix.trim());
  expect(copy.note ?? '').toContain(lt.conflict.copyNote);
  const theirs = after.find((r) => !before.some((b) => b.id === r.id) && r.id !== copy.id)!;
  expect(theirs.name).toBe(SERVER_NAME);
  expect(theirs.revision).toBe(1); // untouched
});
