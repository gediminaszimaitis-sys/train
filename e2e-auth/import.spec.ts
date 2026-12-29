import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// The "no connection" of these tests is `page.route(...abort)`. Playwright's routes do not see the requests of a page that the service worker has
// taken over (found with test Nr. 6), so the service worker is not allowed here unless a test needs it (offline start): those contexts say
// `serviceWorkers: 'allow'` and first wait until the service worker has settled.
test.use({ serviceWorkers: 'block' });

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
  await expect(btn(page, lt.live.startEmpty)).toBeVisible();
}
async function openImport(page: Page) {
  await page.getByRole('tab', { name: lt.tabs.settings }).click();
  await btn(page, lt.hevy.open).click();
  await expect(page.getByRole('heading', { name: lt.hevy.title, exact: true }).first()).toBeVisible();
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
  const newest = fs.readdirSync('supabase/migrations').filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort().at(-1)!.slice(0, 14);
  expect(doc.schema_version).toBe(newest); // the copy records the newest migration the database knows
  expect(doc.tables.train_workouts.filter((w: { deleted_at: string | null }) => w.deleted_at !== null).length).toBeGreaterThan(0); // deleted rows are in the copy
  expect(doc.tables.train_workouts.length).toBe(doc.row_counts.train_workouts.total);

  const download = page.waitForEvent('download');
  await btn(page, lt.hevy.backupDownload).click();
  const d = await download;
  const text = fs.readFileSync((await d.path())!, 'utf8');
  expect(JSON.parse(text).tables.train_sets.length).toBe(doc.tables.train_sets.length);
  expect(doc.version).toBe(2);
  expect(typeof doc.checksum).toBe('string');

  // the CSV for a spreadsheet: one row per set, no deleted rows, and it is not a copy (the reminder does not change)
  const csvDownload = page.waitForEvent('download');
  await btn(page, lt.hevy.csvDownload).click();
  const csvFile = await csvDownload;
  expect(csvFile.suggestedFilename()).toMatch(/^train-treniruotes-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = fs.readFileSync((await csvFile.path())!, 'utf8');
  expect(csv.startsWith('\uFEFFdata,pradžia,pabaiga,treniruotė,įrašas,pratimas,serijos_nr,tipas,svoris_kg')).toBe(true);
  type R = { id: string; deleted_at: string | null; workout_id?: string; workout_exercise_id?: string; workout_id_?: string };
  const liveW = new Set((doc.tables.train_workouts as R[]).filter((x) => x.deleted_at === null).map((x) => x.id));
  const liveE = new Set((doc.tables.train_workout_exercises as R[]).filter((x) => x.deleted_at === null && liveW.has(x.workout_id!)).map((x) => x.id));
  const liveSets = (doc.tables.train_sets as R[]).filter((x) => x.deleted_at === null && liveE.has(x.workout_exercise_id!)).length;
  const liveCardio = (doc.tables.train_cardio as R[]).filter((x) => x.deleted_at === null && (!x.workout_id || liveW.has(x.workout_id))).length;
  expect(csv.trimEnd().split('\r\n').length - 1).toBe(liveSets + liveCardio);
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

// ---------------------------------------------------------------------------- resume must not duplicate exercises, rejected workouts are not "done"
const NEW_EX = 'Išgalvotas šoninis pratimas';
const nx = (day: number, name: string) => `"Diena ${day}","${day} May 2026, 18:00","${day} May 2026, 18:40","","${name}",,"",0,"normal",30,10,,,\n`;
// 4 workouts, oldest first; the unknown exercise is in the third one (a brand new exercise is made before sending starts)
const FILE_N = FIXTURE.split('\n').slice(0, 1).join('\n') + '\n' + nx(1, 'Plank').replace(',30,10,,,', ',,,,45,') + nx(2, 'Plank').replace(',30,10,,,', ',,,,45,') + nx(3, NEW_EX) + nx(4, 'Plank').replace(',30,10,,,', ',,,,45,');

async function ownExercises() {
  return (await admin.from('train_exercises').select('id,name_lt').eq('user_id', userId).eq('name_lt', NEW_EX).is('archived_at', null)).data!;
}
async function expectOneNewExercise() {
  const ex = await ownExercises();
  expect(ex).toHaveLength(1);
  const alias = (await admin.from('train_exercise_aliases').select('exercise_id').eq('user_id', userId).eq('source', 'hevy').eq('external_name', NEW_EX).is('deleted_at', null)).data!;
  expect(alias.map((a) => a.exercise_id)).toEqual([ex[0].id]);
  const used = (await admin.from('train_workout_exercises').select('exercise_id').eq('user_id', userId).eq('exercise_id', ex[0].id).is('deleted_at', null)).data!;
  expect(used).toHaveLength(1); // the workout of day 3 uses it
  const strange = (await admin.from('train_exercises').select('id').eq('user_id', userId).ilike('name_lt', '%šoninis%').is('archived_at', null)).data!;
  expect(strange).toHaveLength(1);
}
async function resetAll(page: Page) {
  await signIn(page);
  await undoAll(page);
  // the earlier test's new exercise and alias are put away, so each test counts only its own
  await admin.from('train_exercise_aliases').update({ deleted_at: new Date().toISOString() }).eq('user_id', userId).eq('external_name', NEW_EX).is('deleted_at', null);
  await admin.from('train_exercises').update({ archived_at: new Date().toISOString() }).eq('user_id', userId).eq('name_lt', NEW_EX).is('archived_at', null);
}

test('"Create new", connection lost after some workouts, "Continue": one new exercise, all workouts and the alias point to it', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) => (++calls > 1 ? route.abort() : route.continue()));
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.interruptedTitle)).toBeVisible({ timeout: 30_000 });
  expect(await ownExercises()).toHaveLength(1);
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await btn(page, lt.hevy.continueNow).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(4);
  await expectOneNewExercise();
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
});

test('"Create new", the exercise is made but its answer is lost: "Continue" uses it, no second exercise', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  let made = 0;
  await page.route('**/rest/v1/train_exercises*', async (route) => {
    if (route.request().method() !== 'POST' || ++made > 1) return route.continue();
    await route.fetch(); // the server saves it...
    await route.abort(); // ...but the phone never hears
  });
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.interruptedTitle)).toBeVisible({ timeout: 30_000 });
  expect(await ownExercises()).toHaveLength(1);
  await btn(page, lt.hevy.continueNow).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(4);
  await expectOneNewExercise();
});

test('"Create new", the alias answer is lost: "Continue" keeps the alias that exists', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  let n = 0;
  await page.route('**/rest/v1/train_exercise_aliases*', async (route) => {
    if (route.request().method() !== 'POST' || ++n > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.interruptedTitle)).toBeVisible({ timeout: 30_000 });
  await btn(page, lt.hevy.continueNow).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(4);
  await expectOneNewExercise();
});

test('a workout the server refuses: the import is NOT done, it says what failed, and "try again" saves it without duplicates', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) =>
    ++calls === 2
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: 'conflict', revision: 3, last_change_id: null }) })
      : route.continue(),
  );
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.failedTitle(1))).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toHaveCount(0);
  await expect(page.getByText(/conflict/)).toBeVisible();
  await assertFits(page, 44);
  await shot(page, 'neirasyta', 'light');
  expect(await live()).toBe(3);
  const imp = (await admin.from('train_imports').select('counts').eq('user_id', userId).is('undone_at', null)).data!;
  expect((imp[0].counts as { status: string }).status).toBe('running');
  await page.goto('/train'); // still shown as unfinished
  await expect(page.getByText('⚠ ' + lt.hevy.unfinishedBanner, { exact: false })).toBeVisible();
  await page.goto('/train/importas');
  await page.unroute('**/rest/v1/rpc/train_save_workout');
  await pick(page, lt.hevy.continueSame, file('n.csv', FILE_N));
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(lt.hevy.verifyOk)).toBeVisible();
  expect(await live()).toBe(4);
  const keys = (await admin.from('train_workouts_live').select('external_key').eq('user_id', userId)).data!.map((r) => r.external_key);
  expect(new Set(keys).size).toBe(4);
});

test('a workout the server refuses, then "Try the unsaved ones again" on the same screen', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  let calls = 0;
  await page.route('**/rest/v1/rpc/train_save_workout', (route) =>
    ++calls === 2
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: 'conflict', revision: 3, last_change_id: null }) })
      : route.continue(),
  );
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.failedTitle(1))).toBeVisible({ timeout: 30_000 });
  await btn(page, lt.hevy.retryFailed).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(4);
  expect((await admin.from('train_imports').select('id').eq('user_id', userId).is('undone_at', null)).data).toHaveLength(1);
});

test('a difference in the check table keeps the import open; trying again with a correct answer finishes it', async ({ page }) => {
  await resetAll(page);
  await page.goto('/train/importas');
  await page.route('**/rest/v1/rpc/train_hevy_summary', async (route) => {
    const r = await route.fetch();
    const j = (await r.json()) as Record<string, unknown>;
    await route.fulfill({ response: r, json: { ...j, sets: Number(j.sets) - 1 } });
  });
  await pick(page, lt.hevy.pickFile, file('n.csv', FILE_N));
  await btn(page, lt.hevy.mapNew).click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('⚠ ' + lt.hevy.incompleteTitle)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(lt.hevy.verifyBad)).toBeVisible();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toHaveCount(0);
  const imp = (await admin.from('train_imports').select('counts').eq('user_id', userId).is('undone_at', null)).data!;
  expect((imp[0].counts as { status: string }).status).toBe('running');
  await page.unroute('**/rest/v1/rpc/train_hevy_summary');
  await btn(page, lt.hevy.retryFailed).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 30_000 });
  expect(await live()).toBe(4);
});

test('the history screen, already open, shows an import and its undo without reloading the page', async ({ page }) => {
  await signIn(page);
  await undoAll(page);
  await page.goto('/train');
  await expect(btn(page, lt.live.startEmpty)).toBeVisible();
  // the history is opened (and read) first: it stays mounted behind the other tabs
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expect(page.getByText(lt.hist.emptyTitle, { exact: true })).toBeVisible();
  await openImport(page);
  await pick(page, lt.hevy.pickFile, file('hevy.csv', FIXTURE));
  await expect(page.getByText(lt.hevy.summaryWorkouts(2) + ' · ' + lt.hevy.summarySets(10) + ' · ' + lt.hevy.summaryCardio(1))).toBeVisible();
  const mapNew = btn(page, lt.hevy.mapNew);
  if (await mapNew.isVisible()) await mapNew.click();
  await btn(page, lt.hevy.importButton).click();
  await expect(page.getByText('✓ ' + lt.hevy.doneTitle)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expect(page.getByText(lt.hist.emptyTitle, { exact: true })).toHaveCount(0);
  await expect(btn(page, '2026')).toBeVisible();

  // undo on the same page: the history is empty again
  await openImport(page);
  await btn(page, lt.hevy.cancelImport).first().click();
  await btn(page, lt.hevy.undoYes).click();
  await expect(page.getByText(/^✓ Atšaukta/)).toBeVisible();
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expect(page.getByText(lt.hist.emptyTitle, { exact: true })).toBeVisible();
  expect(await live()).toBe(0);
});
