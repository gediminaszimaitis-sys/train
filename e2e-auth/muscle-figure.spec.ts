import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { tokens } from '../src/theme/tokens';
import { figureColors } from '../src/train/theme/figure-colors';
import { assertFits, SHOT_DIR } from '../e2e/helpers';

// TR-1.8 PR 1: the muscle figure on the exercise card. Local Supabase, a fictional user only.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const admin = createClient(url, process.env.TRAIN_TEST_SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const password = 'bandymo-slaptazodis-123';
const email = `schema-${randomUUID().slice(0, 8)}@example.test`;
let userId = '';

test.use({ storageState: { cookies: [], origins: [] } }); // the default: English names first

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
});
test.afterAll(async () => {
  await admin.auth.admin.deleteUser(userId);
});

async function openPicker(page: Page) {
  await page.goto('/train');
  await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
  await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
  await page.getByRole('button', { name: lt.live.startEmpty, exact: true }).first().click();
  await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
  await expect(page.getByLabel(lt.workout.pickerSearch, { exact: true })).toBeVisible({ timeout: 30_000 });
}
async function openCardOf(page: Page, name: string) {
  await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill(name);
  await page.getByRole('button', { name: lt.card.openLabel(name), exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading', { name })).toBeVisible();
}
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: lt.card.close, exact: true }).click();

/** How many drawn parts have this fill, in the front and in the back figure. */
const painted = (page: Page, fill: string) =>
  page.evaluate((f) => {
    const count = (id: string) => Array.from(document.querySelectorAll(`[data-testid="${id}"] path`)).filter((p) => (p.getAttribute('fill') ?? '').toLowerCase() === f.toLowerCase()).length;
    return { front: count('muscle-figure-front'), back: count('muscle-figure-back') };
  }, fill);

for (const scheme of ['light', 'dark'] as const) {
  test(`card of a bench press and of a lateral raise: the figure marks the muscles, in words too, at 360 px (${scheme})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const c = figureColors(tokens[scheme]);
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, reducedMotion: 'reduce' }); // less motion: the card shows the figure, not the video
    const page = await context.newPage();
    try {
      await openPicker(page);
      await openCardOf(page, 'Bench Press (Barbell)');
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('img', { name: /Raumenų schema, priekis ir nugara\. Pagrindiniai: Krūtinė\./ })).toBeVisible();
      await expect(dialog.getByText(lt.card.figureLegendMain)).toBeVisible();
      await expect(dialog.getByText(lt.card.figureLegendHelping)).toBeVisible();
      // chest (front, main), triceps (both, helping), front deltoids (front, helping)
      await expect.poll(async () => (await painted(page, c.main)).front).toBeGreaterThan(0);
      expect((await painted(page, c.main)).back).toBe(0);
      const helping = await painted(page, c.helping);
      expect(helping.front).toBeGreaterThan(0);
      expect(helping.back).toBeGreaterThan(0); // the triceps are seen from the back too
      await assertFits(page, 44);
      const box = await dialog.getByRole('img').first().boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);
      await dialog.getByText(lt.card.muscles, { exact: true }).first().scrollIntoViewIfNeeded();
      await page.setViewportSize({ width: 360, height: 980 }); // taller, so the figure and its legend are in one picture
      await page.screenshot({ path: `${SHOT_DIR}/tr-1.8-kortele-stangos-spaudimas-${scheme}.png`, fullPage: false });
      await close(page);
      await page.setViewportSize({ width: 360, height: 740 });

      await openCardOf(page, 'Lateral Raise (Dumbbell)');
      await expect(page.getByRole('dialog').getByRole('img', { name: /Pagrindiniai: Šoniniai deltai\./ })).toBeVisible();
      // side deltoids are seen from the front and from the back
      await expect.poll(async () => (await painted(page, c.main)).front).toBeGreaterThan(0);
      expect((await painted(page, c.main)).back).toBeGreaterThan(0);
      await expect(page.getByRole('dialog').getByText(lt.card.figureDeltoid)).toBeVisible();
      await assertFits(page, 44);
      await page.getByRole('dialog').getByText(lt.card.muscles, { exact: true }).first().scrollIntoViewIfNeeded();
      await page.setViewportSize({ width: 360, height: 980 });
      await page.screenshot({ path: `${SHOT_DIR}/tr-1.8-kortele-hanteliu-soninis-kelimas-${scheme}.png`, fullPage: false });
    } finally {
      await context.close();
    }
  });
}

test('a muscle without a region is told in words; an exercise with a guessed split says so', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Hanging Leg Raise');
  await expect(page.getByRole('dialog').getByText(lt.card.figureNoRegion(lt.muscles.hip_flexors))).toBeVisible();
  await close(page);
  // an exercise whose split of muscles is a guess (the catalogue's `needs_review`)
  const g = (await admin.from('train_exercise_muscles').select('exercise_id').eq('needs_review', true).is('deleted_at', null).limit(1)).data ?? [];
  expect(g.length).toBe(1);
  const name = (await admin.from('train_exercises').select('name_en').eq('id', g[0].exercise_id).single()).data!.name_en as string;
  await openCardOf(page, name);
  await expect(page.getByRole('dialog').getByText(lt.card.figureGuessed + lt.card.musclesAuto)).toBeVisible();
  await close(page);
});

test('offline: the figure is drawn from the phone, no connection needed', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the video has its own test (exercise-video.spec.ts)
  await page.setViewportSize({ width: 360, height: 740 });
  await openPicker(page);
  await openCardOf(page, 'Bench Press (Barbell)');
  await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
  await close(page);
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await openCardOf(page, 'Bench Press (Barbell)');
  await expect(page.getByRole('dialog').getByRole('img', { name: /Raumenų schema/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByText(lt.card.fromPhone)).toBeVisible();
  await context.setOffline(false);
});
