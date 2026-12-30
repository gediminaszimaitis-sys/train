import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { noTextOverflow, SHOT_DIR, textContrastProblems } from '../e2e/helpers';
import { admin, created, password, ROUTINE, seed } from './ui1-seed';

// TR-UI.1 PR 2: the workout (with a cardio card), the exercise card, the routines and Today on the shared design, 360 px, light and dark:
// no text leaves its box, every text is readable (4.5 : 1), buttons are big enough (workout 48, the rest 44), and the done tick is told apart by
// an icon and a frame, not by colour. Built app, LOCAL Supabase, fictional data.
test.use({ serviceWorkers: 'block' });
test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

const small = async (page: Page, min: number, within?: string) => {
  const bad = await page.evaluate(
    ([m, sel]) => {
      const root = sel ? document.querySelector(sel as string) : document.body;
      const out: string[] = [];
      for (const el of Array.from((root ?? document.body).querySelectorAll('[role="button"],[role="checkbox"],button,input'))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
        if (r.height < (m as number) - 0.5 || r.width < (m as number) - 0.5) out.push(`${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 30)}: ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    },
    [min, within ?? ''] as const,
  );
  return bad;
};

for (const scheme of ['light', 'dark'] as const) {
  test(`PR 2 screens (${scheme}): nothing overflows, text readable, touch sizes, done tick by icon`, async ({ browser }) => {
    test.setTimeout(150_000);
    const email = await seed();
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    const check = async (name: string, minTouch = 44) => {
      await page.waitForTimeout(500);
      expect(await noTextOverflow(page), `${name} overflow`).toEqual([]);
      expect(await textContrastProblems(page, 4.5), `${name} contrast`).toEqual([]);
      expect(await small(page, minTouch), `${name} touch`).toEqual([]);
      await page.screenshot({ path: `${SHOT_DIR}/tr-ui1-pr2-${name}-${scheme}.png`, fullPage: true });
    };
    await page.goto('/train');
    await page.getByRole('textbox', { name: lt.auth.email, exact: true }).fill(email);
    await page.getByLabel(lt.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: lt.auth.submit, exact: true }).click();
    await expect(page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true })).toBeVisible({ timeout: 20_000 });
    await check('siandien');

    await page.getByRole('button', { name: lt.live.startRoutineLabel(ROUTINE), exact: true }).click();
    const set1 = page.getByRole('checkbox', { name: `${lt.workout.setLabel} 1`, exact: true }).first();
    await expect(set1).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(lt.live.cardioTag).first()).toBeVisible();
    await check('treniruote-pries-zymejima', 48);
    await set1.click();
    await expect(set1).toHaveAttribute('aria-checked', 'true');
    // the ticked set is told apart by an icon (an svg inside the box) and a thicker frame, not only by colour
    expect(await set1.locator('svg').count()).toBeGreaterThan(0);
    const frames = await set1.evaluate((el) => getComputedStyle(el).borderTopWidth);
    expect(parseFloat(frames)).toBeGreaterThanOrEqual(3);
    await check('treniruote', 48);

    // the exercise card, opened from the picker
    await page.getByRole('button', { name: lt.live.addExercise, exact: true }).click();
    await expect(page.getByLabel(lt.workout.pickerSearch, { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel(lt.workout.pickerSearch, { exact: true }).fill('Squat (Barbell)');
    await page.getByRole('button', { name: /^Pratimo kortelė: / }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('pratimo-kortele');
    await page.keyboard.press('Escape');

    await page.goto('/train/rutinos');
    await expect(page.getByText(ROUTINE).first()).toBeVisible({ timeout: 20_000 });
    await check('rutinos');
    await page.goto('/train/kardio');
    await page.waitForTimeout(1500);
    await check('kardio-forma');
    await context.close();
  });
}
