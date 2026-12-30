import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { noTextOverflow, SHOT_DIR, textContrastProblems } from '../e2e/helpers';
import { admin, created, password, ROUTINE, seed } from './ui1-seed';

// TR-UI.1 PR 3: history (list and one workout), progress (exercises and the week's figure), settings, import, deleted and the editor on the
// shared design, 360 px, light and dark: no text leaves its box, every text is readable (4.5 : 1), buttons are at least 44 px. Built app, LOCAL
// Supabase, fictional data.
test.use({ serviceWorkers: 'block' });
test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

const small = (page: Page, min: number) =>
  page.evaluate((m) => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('[role="button"],[role="checkbox"],button'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      if (r.height < m - 0.5 || r.width < m - 0.5) out.push(`${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 30)}: ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  }, min);

for (const scheme of ['light', 'dark'] as const) {
  test(`PR 3 screens (${scheme}): nothing overflows, text readable, touch sizes`, async ({ browser }) => {
    test.setTimeout(240_000);
    const email = await seed();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    const check = async (name: string) => {
      await page.waitForTimeout(600);
      expect(await noTextOverflow(page), `${name} overflow`).toEqual([]);
      expect(await textContrastProblems(page, 4.5), `${name} contrast`).toEqual([]);
      expect(await small(page, 44), `${name} touch`).toEqual([]);
      await page.screenshot({ path: `${SHOT_DIR}/tr-ui1-pr3-${name}-${scheme}.png`, fullPage: true });
    };
    await page.goto('/train');
    await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
    await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
    await expect(page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true })).toBeVisible({ timeout: 20_000 });

    await page.getByRole('tab', { name: lt.tabs.history }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${lt.history.open}`) }).first()).toBeVisible({ timeout: 20_000 });
    await check('istorija');
    await page.getByRole('button', { name: new RegExp(`^${lt.history.open}`) }).first().click();
    await expect(page.getByRole('button', { name: lt.edit.open, exact: true })).toBeVisible({ timeout: 20_000 });
    await check('istorija-treniruote');
    await page.getByRole('button', { name: lt.edit.open, exact: true }).click({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: lt.edit.save, exact: true })).toBeVisible({ timeout: 20_000 });
    await check('taisymas');

    await page.getByRole('tab', { name: lt.tabs.progress }).click();
    await page.waitForTimeout(2500);
    await check('pazanga');
    await page.getByRole('button', { name: lt.progress.tabWeeks }).or(page.getByRole('radio', { name: lt.progress.tabWeeks })).first().click();
    await page.waitForTimeout(2000);
    await check('pazanga-savaites');

    await page.getByRole('tab', { name: lt.tabs.settings }).click();
    await page.waitForTimeout(1200);
    await check('nustatymai');
    await page.goto('/train/importas');
    await page.waitForTimeout(2000);
    await check('importas');
    await page.goto('/train/istrintos');
    await page.waitForTimeout(2000);
    await check('istrintos');
    await page.goto('/train/pratimai');
    await page.waitForTimeout(2500);
    await check('pratimu-nustatymai');
    await context.close();
  });
}
