import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// Hevy import against LOCAL Supabase, in a real browser, with the fictional file only.
const admin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const email = `importas-${randomUUID().slice(0, 8)}@example.test`;
const password = 'bandymo-slaptazodis-123';
let userId = '';

const FIXTURE = fs.readFileSync(path.join(__dirname, '..', 'src/train/__tests__/fixtures/hevy-pavyzdys.csv'), 'utf8');
const extra = (day: number) => `"Vakaras ${day}","${day} Apr 2026, 18:00","${day} Apr 2026, 18:40","","Plank",,"",0,"normal",,,,60,\n`;
const FILE_A = FIXTURE + extra(1); // 3 workouts
const FILE_B = FILE_A + extra(2); // 4 workouts: A and one more
const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

const live = async () => (await admin.from('train_workouts_live').select('id', { count: 'exact', head: true }).eq('user_id', userId)).count;
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function signIn(page: Page) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(btn(page, 'Stūmimas')).toBeVisible();
}
async function openImport(page: Page) {
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.hevy.open).click();
  await expect(page.getByRole('heading', { name: lt.hevy.title, exact: true })).toBeVisible();
}
async function pick(page: Page, label: string, f: ReturnType<typeof file>) {
  const chooser = page.waitForEvent('filechooser');
  await btn(page, label).click();
  await (await chooser).setFiles(f);
}
const shot = (page: Page, name: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-1.2-${name}-${scheme}.png`, fullPage: true });
async function undoAll(page: Page) {
  for (let n = 0; n < 10; n++) {
    await page.goto('/train/importas');
    // the screen has finished checking when either the start card or the unfinished card is there
    await expect(page.getByText(lt.hevy.idleTitle, { exact: true }).or(page.getByText('⚠ ' + lt.hevy.unfinishedTitle))).toBeVisible();
    const cancel = btn(page, lt.hevy.cancelImport).first();
    if (!(await cancel.isVisible())) return;
    await cancel.click();
    await btn(page, lt.hevy.undoYes).click();
    await expect(page.getByText(/^✓ Atšaukta/)).toBeVisible();
  }
}

test.describe.configure({ mode: 'serial' });

test('preview first, mapping, import, check table, second import adds 0, undo, import again', async ({ page }) => {
  await signIn(page);
  await openImport(page);
  await expect(page.getByText(lt.hevy.idleTitle, { exact: true })).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'pasirinkti', 'light');

  await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
  // summary and the button come first
  await expect(page.getByText(lt.hevy.summaryWorkouts(2) + ' · ' + lt.hevy.summarySets(10) + ' · ' + lt.hevy.summaryCardio(1))).toBeVisible();
  await expect(page.getByText(lt.hevy.summaryPeriod('2026-03-28', '2026-03-30'))).toBeVisible();
  await expect(page.getByText(lt.hevy.summaryNew(2, 2))).toBeVisible();
  const importButton = btn(page, lt.hevy.importButton);
  await expect(importButton).toBeDisabled();
  await expect(page.getByText(lt.hevy.needMapping(1))).toBeVisible();
  const yImport = (await importButton.boundingBox())!.y;
  const yMapping = (await page.getByText(lt.hevy.mappingTitle, { exact: true }).boundingBox())!.y;
  expect(yImport).toBeLessThan(yMapping);
  await assertFits(page, 44);
  await shot(page, 'perziura', 'light');

  await btn(page, lt.hevy.mapNew).click();
  await expect(page.getByText('✓ ' + lt.hevy.mapWillCreate(lt.hevy.mapKind.strength))).toBeVisible();
  await expect(importButton).toBeEnabled();
  await importButton.click();

  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.hevy.historyNote)).toBeVisible();
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
  await expect(page.getByText('✗', { exact: false })).toHaveCount(0);
  expect(await live()).toBe(2);
  await shot(page, 'baigta', 'light');

  // the same file again: nothing new
  await btn(page, lt.hevy.againButton).click();
  await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
  await expect(page.getByText(lt.hevy.summaryNew(0, 2))).toBeVisible();
  await expect(page.getByText(lt.hevy.summaryPresent(2))).toBeVisible();
  await expect(btn(page, lt.hevy.importButton)).toBeDisabled();
  await expect(page.getByText(lt.hevy.nothingNew)).toBeVisible();
  expect(await live()).toBe(2);

  // undo, then import again (the new exercise was remembered, so no mapping is asked for)
  await page.reload();
  await btn(page, lt.hevy.cancelImport).first().click();
  await expect(page.getByText(lt.hevy.undoBody)).toBeVisible();
  await btn(page, lt.hevy.undoYes).click();
  await expect(page.getByText(/^✓ Atšaukta\. Pašalinta treniruočių: 2\./)).toBeVisible();
  expect(await live()).toBe(0);

  await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
  await expect(page.getByText(lt.hevy.summaryNew(2, 2))).toBeVisible();
  await expect(page.getByText(lt.hevy.mappingTitle, { exact: true })).toHaveCount(0);
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
  expect(await live()).toBe(2);

  // a third time adds nothing
  await btn(page, lt.hevy.againButton).click();
  await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
  await expect(page.getByText(lt.hevy.summaryNew(0, 2))).toBeVisible();
  expect(await live()).toBe(2);
});

test('a file with pounds is refused and nothing is converted', async ({ page }) => {
  await signIn(page);
  await page.goto('/train/importas');
  await pick(page, lt.hevy.pickFile, file('lbs.csv', FIXTURE.replace('weight_kg', 'weight_lbs')));
  await expect(page.getByText('⚠ ' + lt.hevy.fileProblem.header_units)).toBeVisible();
  await expect(btn(page, lt.hevy.importButton)).toHaveCount(0);
});

test('the connection drops mid-import: it is unfinished on opening, and the same file finishes it without duplicates', async ({ page }) => {
  await signIn(page);
  await undoAll(page);
  expect(await live()).toBe(0);
  await page.goto('/train/importas');
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => (++calls > 1 ? route.abort() : route.continue()));
  await pick(page, lt.hevy.pickFile, file('a.csv', FILE_A));
  await expect(page.getByText(lt.hevy.summaryNew(3, 3))).toBeVisible();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.interruptedTitle)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(lt.hevy.interruptedBody(1, 3))).toBeVisible();
  await shot(page, 'sustojo', 'light');
  expect(await live()).toBe(1);

  // the app is closed and opened again, still with no connection to the save function
  await page.reload();
  await page.goto('/train');
  await expect(page.getByText('⚠ ' + lt.hevy.unfinishedBannerProgress(1, 3))).toBeVisible();
  await btn(page, lt.hevy.continueNow).click();
  await expect(page.getByText('⚠ ' + lt.hevy.unfinishedTitle)).toBeVisible();
  await expect(page.getByText(/įrašyta 1 iš 3/)).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'nebaigtas', 'light');

  // a different file is refused for "the same file"
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await pick(page, lt.hevy.continueSame, file('other.csv', FILE_B));
  await expect(page.getByText('⚠ ' + lt.hevy.notSameFile)).toBeVisible();

  await pick(page, lt.hevy.continueSame, file('a.csv', FILE_A));
  await expect(page.getByText(lt.hevy.summaryNew(2, 3))).toBeVisible();
  await expect(page.getByText(lt.hevy.summaryPresent(1))).toBeVisible();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
  expect(await live()).toBe(3);
  const keys = (await admin.from('train_workouts_live').select('external_key').eq('user_id', userId)).data!.map((r) => r.external_key);
  expect(new Set(keys).size).toBe(3);
  await page.goto('/train');
  await expect(page.getByText(lt.hevy.unfinishedBanner, { exact: false })).toHaveCount(0);
});

test('an interrupted import is finished with a NEWER file: no duplicates, the old import is closed', async ({ page }) => {
  await signIn(page);
  await undoAll(page);
  await page.goto('/train/importas');
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => (++calls > 2 ? route.abort() : route.continue()));
  await pick(page, lt.hevy.pickFile, file('a.csv', FILE_A));
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.interruptedTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(2);
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await page.reload();

  await pick(page, lt.hevy.continueOther, file('b.csv', FILE_B));
  await expect(page.getByText(lt.hevy.summaryNew(2, 4))).toBeVisible();
  await expect(page.getByText(lt.hevy.continuesNote(2))).toBeVisible();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
  expect(await live()).toBe(4);
  const keys = (await admin.from('train_workouts_live').select('external_key').eq('user_id', userId)).data!.map((r) => r.external_key);
  expect(new Set(keys).size).toBe(4);
  const imports = (await admin.from('train_imports').select('counts,continues_import_id').eq('user_id', userId).is('undone_at', null)).data!;
  expect(imports.map((i) => (i.counts as { status: string }).status).sort()).toEqual(['continued', 'done']);
  await page.goto('/train');
  await expect(page.getByText(lt.hevy.unfinishedBanner, { exact: false })).toHaveCount(0);
});

test('data copy: every table is read and counted, then saved through the share sheet or a download', async ({ page, context }) => {
  await context.grantPermissions([]);
  await page.addInitScript(() => {
    // Desktop Chromium has no share sheet with files: stand in for the phone's.
    (window as unknown as { __shared: unknown[] }).__shared = [];
    navigator.canShare = () => true;
    navigator.share = async (d?: ShareData) => {
      const f = d?.files?.[0];
      (window as unknown as { __shared: unknown[] }).__shared.push({ name: f?.name, text: await f?.text() });
    };
  });
  await signIn(page);
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.hevy.backupPrepare).click();
  await expect(page.getByText(lt.hevy.backupReady)).toBeVisible({ timeout: 20_000 });
  await assertFits(page, 44);
  await shot(page, 'kopija', 'light');

  await btn(page, lt.hevy.backupShare).click();
  await expect(page.getByText(lt.hevy.backupSaved)).toBeVisible();
  const shared = await page.evaluate(() => (window as unknown as { __shared: { name: string; text: string }[] }).__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0].name).toMatch(/^train-kopija-\d{4}-\d{2}-\d{2}\.json$/);
  const doc = JSON.parse(shared[0].text);
  expect(doc.format).toBe('train-backup');
  expect(doc.schema_version).toBe('20261219200000');
  expect(doc.tables.train_workouts.filter((w: { deleted_at: string | null }) => w.deleted_at !== null).length).toBeGreaterThan(0); // deleted rows are in the copy
  expect(doc.tables.train_workouts.length).toBe(doc.row_counts.train_workouts.total);

  const download = page.waitForEvent('download');
  await btn(page, lt.hevy.backupDownload).click();
  const d = await download;
  const text = fs.readFileSync((await d.path())!, 'utf8');
  expect(JSON.parse(text).tables.train_sets.length).toBe(doc.tables.train_sets.length);
});

test('dark theme: preview and finished screens fit 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await signIn(page);
    await undoAll(page);
    await page.goto('/train/importas');
    await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
    await expect(page.getByText(lt.hevy.summaryNew(2, 2))).toBeVisible();
    await assertFits(page, 44);
    await shot(page, 'perziura', 'dark');
    await btn(page, lt.hevy.importButton).click(); // the exercise from the first test is remembered: nothing to map
    await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
    await assertFits(page, 44);
    await shot(page, 'baigta', 'dark');
  } finally {
    await context.close();
  }
});
