import { expect, test } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from './helpers';

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('Today: cardio with pace, and a running workout can be resumed', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: lt.today.cardioOpen }).click();
      // Required duration.
      await page.getByRole('button', { name: lt.today.cardioSave }).click();
      await expect(page.getByText('⚠ ' + lt.today.cardioNeedDuration)).toBeVisible();

      await page.getByRole('button', { name: lt.cardioKinds.running, exact: true }).click();
      await page.getByRole('textbox', { name: lt.today.duration, exact: true }).fill('30');
      await page.getByRole('textbox', { name: lt.today.distance, exact: true }).fill('5,5');
      await expect(page.getByText('Tempas 5:27 /km')).toBeVisible();
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/9-kardio-${scheme}.png`, fullPage: true });
      await page.getByRole('button', { name: lt.today.cardioSave }).click();
      await expect(page.getByText(lt.today.cardioDoneTitle)).toBeVisible();
      await expect(page.getByText(/Bėgimas · lengvas · 30 min · 5,5 km · Tempas 5:27 \/km/)).toBeVisible();

      // Cycling shows speed.
      await page.getByRole('button', { name: lt.cardioKinds.cycling, exact: true }).click();
      await page.getByRole('textbox', { name: lt.today.duration, exact: true }).fill('60');
      await page.getByRole('textbox', { name: lt.today.distance, exact: true }).fill('25.5');
      await expect(page.getByText('Greitis 25,5 km/val.')).toBeVisible();

      // Start a workout, go back to Today: it offers to continue instead of starting another.
      await page.getByRole('button', { name: lt.today.cardioClose }).click();
      await page.getByRole('button', { name: 'Kojos', exact: true }).click();
      await page.getByRole('tab', { name: lt.tabs.today }).click();
      await expect(page.getByRole('button', { name: lt.today.resume })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Kojos', exact: true })).toBeHidden();
      await page.getByRole('button', { name: lt.today.resume }).click();
      await expect(page).toHaveURL(/\/train\/treniruote$/);
    });

    test('History: list and one workout', async ({ page }) => {
      await page.goto('/train/istorija');
      await page.screenshot({ path: `${SHOT_DIR}/10-istorija-${scheme}.png` });
      await page.getByRole('button', { name: `${lt.history.open}: 2026-12-14 Stūmimas` }).click();
      await expect(page.getByRole('heading', { name: '2026-12-14', exact: false })).toBeVisible();
      await expect(page.getByText('Krūtinės spaudimas treniruokliu').first()).toBeVisible();
      await expect(page.getByText(/apšilimas/).first()).toBeVisible();
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/11-istorija-treniruote-${scheme}.png`, fullPage: true });
      await page.getByRole('button', { name: lt.history.back }).click();
      await expect(page.getByText(lt.history.listTitle)).toBeVisible();
    });

    test('Progress: exercise chart and weekly sets per muscle', async ({ page }) => {
      await page.goto('/train/pazanga');
      await expect(page.getByRole('img', { name: new RegExp(lt.progress.chartTitle.slice(0, 20)) })).toBeVisible();
      await expect(page.getByLabel('Krūtinė: 3 serijų, atsilieka', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Nugara: 0 serijų, atsilieka', { exact: true })).toBeVisible();
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/12-pazanga-${scheme}.png`, fullPage: true });
      // Another exercise has its own chart; the picker is a list that opens on demand.
      await page.getByRole('button', { name: `${lt.progress.pickExercise}: Krūtinės spaudimas treniruokliu` }).click();
      await page.screenshot({ path: `${SHOT_DIR}/12b-pazanga-pratimu-sarasas-${scheme}.png` });
      await page.getByRole('button', { name: 'Pritūpimai su štanga', exact: true }).click();
      await expect(page.getByRole('img', { name: /2026-12-11 / })).toBeVisible();
      await page.getByRole('button', { name: lt.progress.lastWeek }).click();
      await expect(page.getByLabel('Nugara: 6 serijų, pakanka', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Krūtinė: 3 serijų, atsilieka', { exact: true })).toBeVisible();
    });

    test('Settings: rest time per exercise changes in steps of 15 s', async ({ page }) => {
      await page.goto('/train/nustatymai');
      const press = page.getByRole('group', { name: 'Krūtinės spaudimas treniruokliu', exact: true });
      await expect(press).toContainText('1:30 (numatytasis)');
      await press.getByRole('button', { name: `${lt.settings.restPlus}: Krūtinės spaudimas treniruokliu` }).click();
      await expect(press).toContainText('1:45');
      await expect(press).not.toContainText('1:45 (numatytasis)');
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/13-nustatymai-${scheme}.png` });

      // The weight − / + step is set per exercise here too (default 1,25 kg).
      await expect(press).toContainText('1,25 kg (numatytasis)');
      await press.getByRole('button', { name: `${lt.workout.stepPlus}: Krūtinės spaudimas treniruokliu` }).click();
      await expect(press).toContainText('2 kg');
      await expect(page.getByRole('group', { name: 'Hantelių spaudimas virš galvos', exact: true }).first()).toContainText('1,25 kg (numatytasis)');

      // The same setting is used in the workout screen.
      await page.getByRole('tab', { name: lt.tabs.today }).click();
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      await expect(page.getByRole('group', { name: 'Krūtinės spaudimas treniruokliu', exact: true }).filter({ hasText: 'Poilsis 1:45' })).toBeVisible();
      const chest = page.getByRole('group', { name: 'Krūtinės spaudimas treniruokliu', exact: true }).filter({ hasText: 'Poilsis 1:45' });
      await chest.getByRole('textbox', { name: lt.workout.weightLabel }).first().fill('60');
      await chest.getByRole('textbox', { name: lt.workout.weightLabel }).first().click({ force: true }); // first touch: opens the − / + bar
      await chest.getByRole('button', { name: lt.workout.weightPlus }).first().click();
      await expect(chest.getByRole('textbox', { name: lt.workout.weightLabel }).first()).toHaveValue('62'); // step 2 kg from Settings
    });
  });
}
