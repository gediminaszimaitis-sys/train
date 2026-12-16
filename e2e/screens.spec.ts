import { expect, test } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from './helpers';

/** Something that must be on each sketch screen when it shows content. */
const marker = {
  today: lt.today.startTitle,
  workout: lt.screens.workout.emptyTitle,
  history: lt.history.listTitle,
  progress: lt.progress.exerciseTitle,
  settings: lt.settings.restTitle,
} as const;

const screens = [
  { key: 'today', path: '/train', tab: lt.tabs.today, title: lt.screens.today.title, file: 'siandien' },
  { key: 'workout', path: '/train/treniruote', tab: lt.tabs.workout, title: lt.screens.workout.title, file: 'treniruote' },
  { key: 'history', path: '/train/istorija', tab: lt.tabs.history, title: lt.screens.history.title, file: 'istorija' },
  { key: 'progress', path: '/train/pazanga', tab: lt.tabs.progress, title: lt.screens.progress.title, file: 'pazanga' },
  { key: 'settings', path: '/train/nustatymai', tab: lt.tabs.settings, title: lt.screens.settings.title, file: 'nustatymai' },
] as const;

test('root address opens the Today screen', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/train$/);
  await expect(page.getByRole('heading', { name: lt.screens.today.title })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const s of screens) {
      test(`${s.key} screen opens at 360 px without horizontal scroll`, async ({ page }) => {
        await page.goto(s.path);
        await expect(page.getByRole('heading', { name: s.title, exact: true })).toBeVisible();
        await expect(page.getByText(marker[s.key], { exact: true }).first()).toBeVisible();

        const widths = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
          body: document.body.scrollWidth,
        }));
        expect(widths.client).toBe(360);
        expect(widths.scroll).toBeLessThanOrEqual(360);
        expect(widths.body).toBeLessThanOrEqual(360);

        // All five tabs visible, each at least 44 px tall and inside the viewport.
        for (const t of screens) {
          const tab = page.getByRole('tab', { name: t.tab });
          await expect(tab).toBeVisible();
          const box = await tab.boundingBox();
          expect(box!.height).toBeGreaterThanOrEqual(44);
          expect(box!.width).toBeGreaterThanOrEqual(44);
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(360);
          // Label must not be cut off with "…".
          const truncated = await tab.getByText(t.tab, { exact: true }).evaluate(
            (el) => el.scrollWidth > el.clientWidth,
          );
          expect(truncated, `tab label "${t.tab}" is truncated`).toBe(false);
        }

        await assertFits(page, 44);
        await page.screenshot({ path: `${SHOT_DIR}/${s.file}-${scheme}.png`, fullPage: true });
      });

      // Every screen has an empty, loading, error and offline state.
      const states = [
        ['krovimas', 'Kraunama…'],
        ['klaida', '⚠ Kažkas nepavyko'],
        ['tuscia', lt.screens[s.key].emptyTitle],
        ['be-rysio', '⚠ ' + lt.sketch.stateOffline],
      ] as const;
      for (const [param, text] of states) {
        test(`${s.key} screen state "${param}"`, async ({ page }) => {
          await page.goto(`${s.path}?bukle=${param}`);
          await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
          await assertFits(page, 44);
          if (s.key === 'workout') await page.screenshot({ path: `${SHOT_DIR}/bukle-${param}-${scheme}.png` });
        });
      }
    }

    test('bottom navigation opens every screen', async ({ page }) => {
      await page.goto('/');
      for (const s of screens) {
        await page.getByRole('tab', { name: s.tab }).click();
        await expect(page.getByRole('heading', { name: s.title, exact: true })).toBeVisible();
      }
    });
  });
}
