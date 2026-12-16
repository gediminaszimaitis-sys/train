import { expect, test, type Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';
import { assertFits, SHOT_DIR } from './helpers';

const PRESS = 'Krūtinės spaudimas treniruokliu';
const SHOULDER = 'Hantelių spaudimas virš galvos';
const TRICEPS = 'Tricepso tiesimas žemyn su virve';

const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const setRow = (page: Page, exercise: string, label: string) =>
  card(page, exercise).getByRole('group', { name: `Serija ${label}`, exact: true });
const tick = (page: Page, exercise: string, label: string) => setRow(page, exercise, label).getByRole('checkbox');
const weight = (page: Page, exercise: string, label: string) =>
  setRow(page, exercise, label).getByRole('textbox', { name: lt.workout.weightLabel, exact: true });
const reps = (page: Page, exercise: string, label: string) =>
  setRow(page, exercise, label).getByRole('textbox', { name: lt.workout.repsLabel, exact: true });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('3-exercise workout from a routine: sets, RPE, timer, finish and summary', async ({ page }) => {
      await page.clock.install();
      await page.goto('/train');
      await expect(page.getByRole('button', { name: 'Stūmimas', exact: true })).toBeVisible();
      await assertFits(page, 44);
      await page.screenshot({ path: `${SHOT_DIR}/1-siandien-${scheme}.png` });

      // L1: 1 tap from the start screen.
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      await expect(page).toHaveURL(/\/train\/treniruote$/);
      await expect(page.getByRole('heading', { name: 'Stūmimas' })).toBeVisible();
      for (const name of [PRESS, SHOULDER, TRICEPS]) await expect(card(page, name)).toBeVisible();

      // L3: last time's numbers are shown, and the sets are pre-filled in grey (placeholders, not real values).
      await expect(card(page, PRESS)).toContainText('Praėjusį kartą: 65 × 12, 12, 11 · RPE 9');
      await expect(weight(page, PRESS, '1')).toHaveAttribute('placeholder', '65');
      await expect(weight(page, PRESS, '1')).toHaveValue('');
      await expect(reps(page, PRESS, '1')).toHaveAttribute('placeholder', '12');
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/2-treniruote-pradzia-${scheme}.png` });

      // Rest can be changed per exercise (default 1:30).
      await expect(card(page, PRESS)).toContainText('Poilsis 1:30');
      await card(page, PRESS).getByRole('button', { name: `${lt.workout.menu}: ${PRESS}` }).click();
      await card(page, PRESS).getByRole('button', { name: `${lt.settings.restPlus}: ${PRESS}` }).click();
      await expect(card(page, PRESS)).toContainText('Poilsis 1:45');
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/3-pratimo-meniu-${scheme}.png` });
      await card(page, PRESS).getByRole('button', { name: `${lt.workout.menu}: ${PRESS}` }).click();

      // Exercise 1, set 1: one tick; RPE is offered and chosen.
      await tick(page, PRESS, '1').click();
      await expect(tick(page, PRESS, '1')).toBeChecked();
      await expect(weight(page, PRESS, '1')).toHaveValue('65');
      await expect(reps(page, PRESS, '1')).toHaveValue('12');
      await expect(page.getByRole('timer')).toContainText(/Poilsis\s*1:4[45]/);
      const picker = setRow(page, PRESS, '1').getByRole('group', { name: lt.workout.rpePrompt });
      await expect(picker).toBeVisible();
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/4-serija-rpe-poilsis-${scheme}.png` });
      await picker.getByRole('button', { name: 'RPE 8,5', exact: true }).click();
      await expect(picker).toBeHidden();
      await expect(setRow(page, PRESS, '1').getByText('RPE 8,5')).toBeVisible();

      // Set 2: ticked without RPE – allowed, RPE stays unknown.
      await tick(page, PRESS, '2').click();
      await expect(tick(page, PRESS, '2')).toBeChecked();
      await setRow(page, PRESS, '2').getByRole('group', { name: lt.workout.rpePrompt }).getByRole('button', { name: lt.workout.rpeClose }).click();
      await expect(setRow(page, PRESS, '2').getByText(lt.workout.rpeNone)).toBeVisible();

      // Set 3: typed with a comma in the weight.
      await weight(page, PRESS, '3').fill('67,5');
      await reps(page, PRESS, '3').fill('10');
      await tick(page, PRESS, '3').click();
      await expect(tick(page, PRESS, '3')).toBeChecked();
      await expect(weight(page, PRESS, '3')).toHaveValue('67,5');

      // The timer follows an end time: after 2 minutes it says the rest is over.
      await page.clock.fastForward(120_000);
      await expect(page.getByRole('timer')).toContainText(lt.workout.restDone);
      await page.getByRole('timer').getByRole('button', { name: lt.workout.rpeClose }).click();
      await expect(page.getByRole('timer')).toBeHidden();

      // Exercise 2: dot in weight, + button, only 2 of 3 sets ticked.
      await weight(page, SHOULDER, '1').fill('22.5');
      await reps(page, SHOULDER, '1').fill('8');
      await tick(page, SHOULDER, '1').click();
      await expect(weight(page, SHOULDER, '1')).toHaveValue('22,5');
      await setRow(page, SHOULDER, '2').getByRole('button', { name: lt.workout.weightPlus }).click();
      await expect(weight(page, SHOULDER, '2')).toHaveValue('22,5'); // grey 20 + one step of 2.5
      await tick(page, SHOULDER, '2').click();
      await expect(tick(page, SHOULDER, '2')).toBeChecked();

      // Move the exercise up and add a note.
      await card(page, SHOULDER).getByRole('button', { name: `${lt.workout.menu}: ${SHOULDER}` }).click();
      await card(page, SHOULDER).getByRole('button', { name: lt.workout.menuUp }).click();
      await card(page, SHOULDER).getByRole('button', { name: lt.workout.menuNote }).click();
      await page.getByRole('textbox', { name: `${lt.workout.noteLabel}: ${SHOULDER}` }).fill('Sėdynė 4');
      const order = await page.evaluate(
        (names) => Array.from(document.querySelectorAll('[role=group][aria-label]')).map((e) => e.getAttribute('aria-label') ?? '').filter((n) => names.includes(n)),
        [PRESS, SHOULDER, TRICEPS],
      );
      expect(order).toEqual([SHOULDER, PRESS, TRICEPS]);
      await assertFits(page);

      // Exercise 3: first set becomes a warm-up (letter A, text label in the picker), then all sets ticked.
      await card(page, TRICEPS).scrollIntoViewIfNeeded();
      await setRow(page, TRICEPS, '1').getByRole('button', { name: /keisti tipą/ }).click();
      await setRow(page, TRICEPS, '1').getByRole('button', { name: lt.setTypes.warmup, exact: true }).click();
      await expect(setRow(page, TRICEPS, 'A')).toBeVisible();
      await tick(page, TRICEPS, 'A').click();
      await tick(page, TRICEPS, '1').click();
      await tick(page, TRICEPS, '2').click();
      await expect(tick(page, TRICEPS, 'A')).toBeChecked();
      await expect(tick(page, TRICEPS, '2')).toBeChecked();
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/5-treniruote-viduryje-${scheme}.png` });

      // Finish: one set was left unticked; overall RPE is asked.
      await page.getByRole('button', { name: lt.workout.finish }).click();
      await expect(page.getByText(lt.workout.finishUndone(1))).toBeVisible();
      await page.getByRole('button', { name: `${lt.workout.summaryRpe} 8`, exact: true }).click();
      await page.getByRole('textbox', { name: lt.workout.finishNote }).fill('Sekėsi gerai');
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/6-pabaiga-${scheme}.png` });
      await page.getByRole('button', { name: lt.workout.finishConfirm }).click();

      // Summary: warm-up not counted among working sets; unticked set not counted at all.
      await expect(page.getByText(lt.workout.summaryTitle)).toBeVisible();
      const stats = card(page, 'Stūmimas');
      await expect(stats).toContainText(/3\s*Pratimų/);
      await expect(stats).toContainText(/7\s*Darbinių serijų/);
      await expect(stats).toContainText(/1\s*Apšilimo serijų/);
      await expect(stats).toContainText(/8\s*Bendras RPE/);
      await expect(stats).not.toContainText(lt.workout.summaryUnknown);
      await expect(page.getByText('Sėdynė 4')).toBeVisible();
      await expect(page.getByText('67,5 kg × 10 · RPE –')).toBeVisible();
      await expect(page.getByText('65 kg × 12 · RPE 8,5')).toBeVisible();
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/7-santrauka-${scheme}.png`, fullPage: true });

      await page.getByRole('button', { name: lt.workout.summaryClose }).click();
      await expect(page).toHaveURL(/\/train$/);
    });

    test('3 exercises added to an empty workout, one replaced', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: lt.today.startEmpty }).click();
      await expect(page).toHaveURL(/\/train\/treniruote$/);

      const add = async (query: string, name: string, others: string[]) => {
        await page.getByRole('button', { name: lt.workout.addExercise }).click();
        await page.getByRole('textbox', { name: lt.workout.pickerSearch }).fill(query);
        await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
        for (const o of others) await expect(page.getByRole('button', { name: o, exact: true })).toBeHidden();
        await assertFits(page);
        if (query === 'krutines') await page.screenshot({ path: `${SHOT_DIR}/8-pratimo-paieska-${scheme}.png` });
        await page.getByRole('button', { name, exact: true }).click();
        await expect(card(page, name)).toBeVisible();
      };

      await add('krutines', PRESS, ['Štangos trauka pasilenkus']);
      await add('stangos', 'Štangos trauka pasilenkus', [PRESS]);
      await add('pritupimai', 'Pritūpimai su štanga', ['Štangos trauka pasilenkus']);

      for (const name of [PRESS, 'Štangos trauka pasilenkus', 'Pritūpimai su štanga']) {
        await tick(page, name, '1').click();
        await expect(tick(page, name, '1')).toBeChecked();
      }
      await assertFits(page);

      // Replace keeps the ticked set.
      await card(page, 'Štangos trauka pasilenkus').getByRole('button', { name: `${lt.workout.menu}: Štangos trauka pasilenkus` }).click();
      await card(page, 'Štangos trauka pasilenkus').getByRole('button', { name: lt.workout.menuReplace }).click();
      await page.getByRole('button', { name: 'Rumuniška trauka su hanteliais', exact: true }).click();
      await expect(card(page, 'Rumuniška trauka su hanteliais')).toBeVisible();
      await expect(tick(page, 'Rumuniška trauka su hanteliais', '1')).toBeChecked();
      await expect(card(page, 'Štangos trauka pasilenkus')).toBeHidden();

      // A search with no result shows an empty state.
      await page.getByRole('button', { name: lt.workout.addExercise }).click();
      await page.getByRole('textbox', { name: lt.workout.pickerSearch }).fill('zzz');
      await expect(page.getByText(lt.workout.pickerEmpty)).toBeVisible();
    });
  });
}
