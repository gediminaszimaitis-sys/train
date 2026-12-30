import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { admin, created, password, ROUTINE, seed, url } from './ui1-seed';

// The "Kardio" filter in the exercise picker starts with the cardio the owner has done, as the search does. Walking is done once (the last in the
// alphabet); Running is only in the routine (second tier) and Cycling is first by name: without the order Walking would be last. Built app, LOCAL
// Supabase, fictional data.
test.use({ serviceWorkers: 'block' });
test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

test('"Kardio" filter: the cardio done before is the first in the list', async ({ browser }) => {
  test.setTimeout(90_000);
  const email = await seed();
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const WALK = uuidV5('exercise:Walking', '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11');
  const saved = await owner.rpc('train_save_workout', {
    p: {
      change_id: randomUUID(), base_revision: null,
      workout: { id: randomUUID(), name: 'Pasivaikščiojimas', status: 'done', started_at: '2026-12-10T15:00:00Z', ended_at: '2026-12-10T16:00:00Z', session_rpe: null, note: null, source: 'train', external_key: null, import_id: null },
      exercises: [],
      cardio: [{ id: randomUUID(), exercise_id: WALK, type: 'easy', started_at: '2026-12-10T15:00:00Z', duration_s: 3000, distance_m: 4000, avg_hr: null, max_hr: null, rpe: null }],
    },
  });
  expect(saved.error).toBeNull();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
  await expect(page.getByRole('button', { name: lt.live.addExercise, exact: true })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3000); // the copy of what was done is made a moment after the workout opens
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  await expect(page.getByLabel(lt.workout.pickerSearch, { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: lt.rout.cardioFilter, exact: true }).click();
  const cards = page.getByRole('button', { name: /^Pratimo kortelė: / });
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(3); // many cardio exercises, so "first" means something
  await expect(cards.first()).toHaveAttribute('aria-label', /Walking|Ėjimas/i);
  await context.close();
});
