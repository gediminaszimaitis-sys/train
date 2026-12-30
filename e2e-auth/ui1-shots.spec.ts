import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { uuidV5 } from '../src/train/domain/uuid-v5';
import { SHOT_DIR } from '../e2e/helpers';

// TR-UI.1: screenshots of the same screens before and after each PR, light and dark, 360 px: the workout in progress (with a cardio card),
// the history and the progress. `UI1_PHASE=before|after` (default `after`) is part of the file name. Built app, LOCAL Supabase, fictional data.
test.use({ serviceWorkers: 'block' });
const PHASE = process.env.UI1_PHASE ?? 'after';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const SEED = '6f1f3a52-3c1e-4c2e-9d5b-0a7d4e8b2c11';
const BENCH = uuidV5('exercise:Bench Press (Barbell)', SEED);
const RUN = uuidV5('exercise:Running', SEED);
const ROUTINE = 'Jėga ir bėgimas';
const created: string[] = [];

test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

async function seed() {
  const email = `shots-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  created.push(data.user!.id);
  const owner = createClient(url, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
  const r = await owner.rpc('train_save_routine', {
    p: {
      change_id: randomUUID(), base_revision: null, routine: { id: randomUUID(), name: ROUTINE, position: 0 },
      exercises: [
        { id: randomUUID(), exercise_id: BENCH, position: 0, sets: 3, superset_group: null, note: null },
        { id: randomUUID(), exercise_id: RUN, position: 1, sets: null, superset_group: null, note: null },
      ],
    },
  });
  expect(r.error).toBeNull();
  // four finished workouts on different weeks: the history and the progress have something to show
  const days = ['2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01'];
  for (const [i, day] of days.entries()) {
    const w = await owner.rpc('train_save_workout', {
      p: {
        change_id: randomUUID(), base_revision: null,
        workout: { id: randomUUID(), name: ROUTINE, status: 'done', started_at: `${day}T15:00:00Z`, ended_at: `${day}T16:00:00Z`, session_rpe: 7, note: null, source: 'train', external_key: null, import_id: null },
        exercises: [{
          id: randomUUID(), exercise_id: BENCH, pain: false,
          sets: [0, 1, 2].map((k) => ({ id: randomUUID(), set_type: 'normal', weight_kg: 60 + i * 2.5, reps: 8 - k, rpe: 7 + k * 0.5, completed_at: `${day}T15:${10 + k * 4}:00Z` })),
        }],
        cardio: i % 2 === 0 ? [{ id: randomUUID(), exercise_id: RUN, type: 'easy', started_at: `${day}T15:40:00Z`, duration_s: 1500 + i * 60, distance_m: 4200, avg_hr: 148, max_hr: 171, rpe: 6 }] : [],
      },
    });
    expect(w.error).toBeNull();
  }
  return email;
}

const shot = (page: Page, screen: string, scheme: string) => page.screenshot({ path: `${SHOT_DIR}/tr-ui1-${PHASE}-${screen}-${scheme}.png`, fullPage: true });

for (const scheme of ['light', 'dark'] as const) {
  test(`screenshots ${PHASE} (${scheme}): workout with cardio, history, progress`, async ({ browser }) => {
    test.setTimeout(120_000);
    const email = await seed();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/train');
    await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
    await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
    // the workout in progress: a routine with sets and a cardio card; the first set ticked
    await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
    const set1 = page.getByRole('checkbox', { name: `${lt.workout.setLabel} 1`, exact: true }).first();
    await expect(set1).toBeVisible({ timeout: 20_000 });
    await set1.click();
    await expect(set1).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText(lt.live.cardioTag).first()).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, 'treniruote', scheme);
    await page.getByRole('tab', { name: lt.tabs.history }).click();
    await expect(page.getByText(ROUTINE).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await shot(page, 'istorija', scheme);
    await page.getByRole('tab', { name: lt.tabs.progress }).click();
    await page.waitForTimeout(2500);
    await shot(page, 'pazanga', scheme);
    await context.close();
  });
}
