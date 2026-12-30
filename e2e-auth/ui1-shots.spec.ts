import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { SHOT_DIR } from '../e2e/helpers';
import { admin, created, password, ROUTINE, seed } from './ui1-seed';

// TR-UI.1: screenshots of the same screens before and after each PR, light and dark, 360 px: the workout in progress (with a cardio card),
// the history and the progress. `UI1_PHASE=before|after` (default `after`) is part of the file name. Built app, LOCAL Supabase, fictional data.
test.use({ serviceWorkers: 'block' });
const PHASE = process.env.UI1_PHASE ?? 'after';

test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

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
