import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { expectNotice } from '../e2e/helpers';

// TR-1.6 PR 4 (L10): the text of a workout, copied with one button. LOCAL Supabase, fictional data only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
const RUN = '4f565d22-81b7-54d8-af14-c6393bafd0f6';
const users: string[] = [];
test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

async function seed() {
  const email = `tekstas-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  users.push(data.user!.id);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const set = (position: number, weight: number | null, reps: number | null, rpe: number | null, type = 'normal') =>
    ({ id: randomUUID(), position, set_type: type, weight_kg: weight, reps, rpe, completed_at: '2026-12-22T16:10:00Z' });
  const r = await owner.rpc('train_save_workout', { p: {
    change_id: randomUUID(), base_revision: null,
    workout: { id: randomUUID(), name: 'Stūmimo diena', status: 'done', started_at: '2026-12-22T16:05:00Z', ended_at: '2026-12-22T17:02:00Z', session_rpe: 8, note: 'petys šiek tiek tempė.' },
    exercises: [{ id: randomUUID(), exercise_id: BENCH, position: 0, pain: true, sets: [set(0, 40, 10, null, 'warmup'), set(1, 60, 8, 7), set(2, 65, null, null)] }],
    cardio: [{ id: randomUUID(), exercise_id: RUN, type: 'easy', started_at: '2026-12-22T16:50:00Z', duration_s: 1690, distance_m: 5200, avg_hr: 148, max_hr: 171, rpe: 6 }],
  } });
  expect(r.data.result).toBe('saved');
  return email;
}
async function openDetail(page: Page, email: string) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await expect(page.getByRole('tab', { name: lt.tabs.today })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: lt.tabs.history }).click();
  await btn(page, new RegExp(`^${lt.history.open}: .*Stūmimo diena`)).click();
  await expect(btn(page, lt.workoutText.copy)).toBeVisible({ timeout: 20_000 });
}

test('one button copies the text of the workout, with unknown values left out and nothing made up', async ({ browser }) => {
  const email = await seed();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await openDetail(page, email);
  await btn(page, lt.workoutText.copy).click();
  await expectNotice(page.getByText(lt.workoutText.copied), 'ok');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Treniruotė: Stūmimo diena');
  expect(text).toContain('2026-12-22 (antradienis) · 18:05–19:02 · 57 min · sesijos RPE 8');
  expect(text).toContain('Svoriai kg; hanteliams – vienos rankos svoris.');
  expect(text).toContain('   apšilimas: 40 × 10');
  expect(text).toContain('   1) 60 × 8 · RPE 7');
  expect(text).toContain('   2) 65 × –'); // the repetitions were not known: a dash, never 0
  expect(text).toContain('⚠ skausmas');
  expect(text).toContain('Kardio: bėgimas · lengvas · 5,2 km · 28:10 · tempas 5:25 /km · pulsas vid. 148, maks. 171 · RPE 6');
  expect(text).toContain('Pastaba: petys šiek tiek tempė.');
  expect(text).not.toMatch(/× 0\b|RPE 0\b/);
  await context.close();
});

test('where copying does not work the text is shown to select by hand', async ({ page }) => {
  const email = await seed();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true });
    document.execCommand = () => false;
  });
  await openDetail(page, email);
  await btn(page, lt.workoutText.copy).click();
  await expectNotice(page.getByText(lt.workoutText.copyFailed), 'error');
  await expect(page.getByText(/Treniruotė: Stūmimo diena/)).toBeVisible();
  await expect(page.getByText(lt.workoutText.copied)).toHaveCount(0);
});
