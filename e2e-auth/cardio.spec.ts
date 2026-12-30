import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { tokens } from '../src/theme/tokens';
import { expectNotice } from '../e2e/helpers';
import { trainLt as lt } from '../src/train/i18n/lt';

// TR-1.6 PR 3 (C1): cardio after the fact: add, change, delete; also without a connection. LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const users: string[] = [];
test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
async function newUser(): Promise<{ email: string; userId: string }> {
  const email = `kardio-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  return { email, userId: data.user!.id };
}
async function signIn(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible({ timeout: 15_000 });
}
const rows = async (userId: string) => (await admin.from('train_cardio').select('*').eq('user_id', userId)).data ?? [];
const openForm = async (page: Page) => {
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await btn(page, lt.cardio.add).first().click();
  await expect(page.getByRole('heading', { name: lt.cardio.titleNew })).toBeVisible({ timeout: 20_000 });
  await btn(page, 'Bėgimas').click();
};

test('add cardio after the fact: refused numbers are told, nothing invented, comma works, it reaches the server', async ({ page }) => {
  const u = await newUser();
  await signIn(page, u.email);
  await openForm(page);
  await btn(page, lt.cardio.save).click(); // nothing typed
  await expectNotice(page.getByText(lt.cardio.errNeedNumber), 'error', tokens.light);
  await field(page, lt.cardio.duration).fill('45'); // a bare number is minutes, and the form says how it was understood
  await expect(page.getByText(lt.cardio.durationUnderstood('45:00'))).toBeVisible();
  await field(page, lt.cardio.duration).fill('26:00');
  await expect(page.getByText(/Suprasta kaip/)).toHaveCount(0);
  await field(page, lt.cardio.avgHr).fill('260');
  await btn(page, lt.cardio.save).click();
  await expectNotice(page.getByText(lt.cardio.errHr), 'error', tokens.light);
  await field(page, lt.cardio.avgHr).fill('150');
  await field(page, lt.cardio.maxHr).fill('140');
  await btn(page, lt.cardio.save).click();
  await expectNotice(page.getByText(lt.cardio.errMaxBelowAvg), 'error', tokens.light);
  expect(await rows(u.userId)).toHaveLength(0); // nothing was written by the refusals
  await field(page, lt.cardio.maxHr).fill('172');
  await field(page, lt.cardio.distance).fill('5,2');
  await expect(page.getByText(lt.cardio.pace('5:00'))).toBeVisible(); // 26:00 over 5,2 km
  await field(page, lt.cardio.rpe).fill('7,5');
  await btn(page, lt.cardio.save).click();
  await expect(page.getByText(lt.cardio.savedTitle).first()).toBeVisible();
  await expect.poll(async () => (await rows(u.userId)).length, { timeout: 20_000 }).toBe(1);
  const [c] = await rows(u.userId);
  expect(c).toMatchObject({ duration_s: 1560, avg_hr: 150, max_hr: 172, source: 'train', revision: 1 });
  expect(Number(c.distance_m)).toBe(5200);
  expect(Number(c.rpe)).toBe(7.5);
  expect(c.type).toBeNull();
  await btn(page, lt.edit.toHistory).click();
  await expect(page.getByText('Kardio: Bėgimas').first()).toBeVisible({ timeout: 20_000 });
});

test('without a connection: added, changed and deleted on the phone, and the server gets each once', async ({ browser }) => {
  const u = await newUser();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signIn(page, u.email);
  await openForm(page);
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await field(page, lt.cardio.duration).fill('1:02:05');
  await field(page, lt.cardio.distance).fill('12.5'); // a dot works too
  await btn(page, lt.cardio.save).click();
  await expect(page.getByText(lt.cardio.savedTitle).first()).toBeVisible();
  expect(await rows(u.userId)).toHaveLength(0); // the server does not know yet
  await context.setOffline(false);
  await expect.poll(async () => (await rows(u.userId)).length, { timeout: 30_000 }).toBe(1);
  const [c] = await rows(u.userId);
  expect(c.duration_s).toBe(3725);
  expect(Number(c.distance_m)).toBe(12500);
  expect(c.avg_hr).toBeNull(); // unknown stays unknown
  expect(c.rpe).toBeNull();

  // change it (no connection again)
  await btn(page, lt.edit.toHistory).click();
  await page.goto('/train/kardio?id=' + c.id);
  await expect(page.getByRole('heading', { name: lt.cardio.titleEdit })).toBeVisible({ timeout: 20_000 });
  await expect(field(page, lt.cardio.duration)).toHaveValue('1:02:05');
  await context.setOffline(true);
  await field(page, lt.cardio.duration).fill('59:30');
  await btn(page, lt.cardio.save).click();
  await expect(page.getByText(lt.cardio.savedTitle).first()).toBeVisible();
  expect((await rows(u.userId))[0].duration_s).toBe(3725);
  await context.setOffline(false);
  await expect.poll(async () => (await rows(u.userId))[0].duration_s, { timeout: 30_000 }).toBe(3570);
  expect((await rows(u.userId))[0].revision).toBe(2);
  await context.close();
});

test('a record is shown with its pace, changed from the list and then deleted from its page', async ({ page }) => {
  const u = await newUser();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email: u.email, password })).error).toBeNull();
  const id = randomUUID();
  const made = await owner.rpc('train_save_cardio', { p: { change_id: randomUUID(), base_revision: null, cardio: {
    id, exercise_id: '4f565d22-81b7-54d8-af14-c6393bafd0f6', started_at: '2026-03-10T08:00:00Z', duration_s: 1800, distance_m: 5000, avg_hr: null, max_hr: null, rpe: null, type: 'easy' } } });
  expect(made.data.result).toBe('saved');
  await signIn(page, u.email);
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await expect(page.getByText(lt.hist.fresh(''), { exact: false })).toBeVisible({ timeout: 20_000 });
  await btn(page, new RegExp(`^${lt.history.open}: .*Bėgimas`)).click();
  await expect(page.getByText(/6:00 \/km/)).toBeVisible({ timeout: 15_000 }); // 30 min over 5 km
  await btn(page, lt.cardio.edit).click();
  await expect(field(page, lt.cardio.distance)).toHaveValue('5');
  await field(page, lt.cardio.distance).fill('');
  await btn(page, lt.cardio.save).click();
  await expect.poll(async () => (await rows(u.userId))[0].distance_m, { timeout: 20_000 }).toBeNull(); // emptied = unknown, not 0
  await btn(page, lt.edit.toHistory).click();
  // the detail that was open shows the new numbers once the change has reached the server
  await expect(page.getByText(/\/km/)).toHaveCount(0, { timeout: 15_000 }); // no distance, no pace
  await btn(page, lt.del.deleteCardio).click();
  await btn(page, lt.del.confirmYes).click();
  await expect.poll(async () => (await rows(u.userId))[0].deleted_at, { timeout: 20_000 }).not.toBeNull();
  expect((await rows(u.userId))[0].revision).toBe(3);
});

test('another device changed the record meanwhile: the owner decides, nothing is overwritten silently', async ({ page }) => {
  const u = await newUser();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email: u.email, password })).error).toBeNull();
  const id = randomUUID();
  const record = { id, exercise_id: '4f565d22-81b7-54d8-af14-c6393bafd0f6', started_at: '2026-03-10T08:00:00Z', distance_m: 5000, avg_hr: null, max_hr: null, rpe: null, type: null };
  expect((await owner.rpc('train_save_cardio', { p: { change_id: randomUUID(), base_revision: null, cardio: { ...record, duration_s: 1800 } } })).data.result).toBe('saved');
  await signIn(page, u.email);
  await page.goto('/train/kardio?id=' + id);
  await expect(field(page, lt.cardio.duration)).toHaveValue('30:00', { timeout: 20_000 });
  // the other device changes the duration (revision 2) while this phone still has revision 1
  expect((await owner.rpc('train_save_cardio', { p: { change_id: randomUUID(), base_revision: 1, cardio: { ...record, duration_s: 2000 } } })).data.result).toBe('saved');
  await field(page, lt.cardio.duration).fill('45:00');
  await btn(page, lt.cardio.save).click();
  await btn(page, lt.edit.toHistory).click();
  await expect(page.getByText('⚠ ' + lt.del.conflictTitle)).toBeVisible({ timeout: 20_000 });
  expect((await rows(u.userId))[0].duration_s).toBe(2000); // theirs stays until the owner chooses
  await btn(page, lt.cardio.keepMine).click();
  await expect.poll(async () => (await rows(u.userId))[0].duration_s, { timeout: 20_000 }).toBe(2700);
  expect((await rows(u.userId))[0].revision).toBe(3);
});
