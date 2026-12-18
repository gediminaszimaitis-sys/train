import { expect, test, type Locator, type Page } from '@playwright/test';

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
/** First touch on a number field: selects it and opens the − / + bar. The real input is covered, so no focus and no keyboard. */
const select = (field: Locator) => field.click({ force: true });
/** Second touch on the same field lands on the real input: it gets focus and its number is selected. */
const openKeyboard = async (field: Locator) => {
  await select(field);
  await field.click();
};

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
      await expect(setRow(page, PRESS, '1').getByRole('button', { name: 'RPE 8,5', exact: true })).toBeVisible();

      // Set 2: ticked without RPE – allowed, RPE stays unknown.
      await tick(page, PRESS, '2').click();
      await expect(tick(page, PRESS, '2')).toBeChecked();
      await setRow(page, PRESS, '2').getByRole('group', { name: lt.workout.rpePrompt }).getByRole('button', { name: lt.workout.rpeClose }).click();
      await expect(setRow(page, PRESS, '2').getByRole('button', { name: `${lt.workout.rpeButton}: ${lt.workout.rpeClear.toLowerCase()}` })).toBeVisible();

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
      await select(weight(page, SHOULDER, '2')); // touching the field opens the − / + bar
      await setRow(page, SHOULDER, '2').getByRole('button', { name: lt.workout.weightPlus }).click();
      await expect(weight(page, SHOULDER, '2')).toHaveValue('21,25'); // grey 20 + the default step 1.25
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

      // Replace (SPEC L6): the ticked set stays with the old exercise; the new one appears below it.
      const ROW = 'Štangos trauka pasilenkus';
      await card(page, ROW).getByRole('button', { name: `${lt.workout.menu}: ${ROW}` }).click();
      await card(page, ROW).getByRole('button', { name: lt.workout.menuReplace }).click();
      await page.getByRole('button', { name: 'Rumuniška trauka su hanteliais', exact: true }).click();
      await expect(card(page, ROW)).toBeVisible();
      await expect(tick(page, ROW, '1')).toBeChecked();
      await expect(card(page, 'Rumuniška trauka su hanteliais')).toBeVisible();
      await expect(tick(page, 'Rumuniška trauka su hanteliais', '1')).not.toBeChecked();
      const order = await page.evaluate(
        (names) => Array.from(document.querySelectorAll('[role=group][aria-label]')).map((e) => e.getAttribute('aria-label') ?? '').filter((n) => names.includes(n)),
        [PRESS, ROW, 'Rumuniška trauka su hanteliais', 'Pritūpimai su štanga'],
      );
      expect(order).toEqual([PRESS, ROW, 'Rumuniška trauka su hanteliais', 'Pritūpimai su štanga']);

      // With no ticked set the exercise is simply replaced.
      await add('kojų', 'Kojų spaudimas treniruokliu', []);
      await card(page, 'Kojų spaudimas treniruokliu').getByRole('button', { name: `${lt.workout.menu}: Kojų spaudimas treniruokliu` }).click();
      await card(page, 'Kojų spaudimas treniruokliu').getByRole('button', { name: lt.workout.menuReplace }).click();
      await page.getByRole('button', { name: 'Blauzdų kėlimas treniruokliu', exact: true }).click();
      await expect(card(page, 'Blauzdų kėlimas treniruokliu')).toBeVisible();
      await expect(card(page, 'Kojų spaudimas treniruokliu')).toBeHidden();

      // A search with no result shows an empty state.
      await page.getByRole('button', { name: lt.workout.addExercise }).click();
      await page.getByRole('textbox', { name: lt.workout.pickerSearch }).fill('zzz');
      await expect(page.getByText(lt.workout.pickerEmpty)).toBeVisible();
    });

    test('reps: whole number from 1; a ticked set cannot lose them', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      const r = reps(page, PRESS, '1');
      const w = weight(page, PRESS, '1');

      // Decimals and letters are not accepted in the reps field.
      await r.fill('12');
      await r.press(',');
      await r.press('.');
      await r.press('a');
      await expect(r).toHaveValue('12');
      await r.fill('');

      // 0 is not a number of reps: the field falls back to the grey value from last time (12), which is what gets ticked.
      await r.fill('0');
      await select(w);
      await expect(r).toHaveValue('');
      await expect(r).toHaveAttribute('placeholder', '12');
      await tick(page, PRESS, '1').click();
      await expect(reps(page, PRESS, '1')).toHaveValue('12');
      await tick(page, PRESS, '1').click(); // untick

      // The − button stops at 1.
      await r.fill('1');
      await select(r); // opens the reps bar
      await setRow(page, PRESS, '1').getByRole('button', { name: lt.workout.repsMinus }).click();
      await expect(r).toHaveValue('1');

      // Ticked set: emptying the field and leaving it brings the number back.
      await r.fill('9');
      await w.fill('60');
      await tick(page, PRESS, '1').click();
      await expect(tick(page, PRESS, '1')).toBeChecked();
      await openKeyboard(r);
      await r.press('End');
      await r.press('Backspace');
      await r.press('Backspace');
      await expect(r).toHaveValue('');
      await select(w); // leave the field
      await expect(r).toHaveValue('9');
      await expect(tick(page, PRESS, '1')).toBeChecked();
      await openKeyboard(r);
      await r.press('End');
      await r.press('Backspace');
      await r.press('0');
      await select(w);
      await expect(r).toHaveValue('9');

      // A new number typed over is kept.
      await r.fill('7');
      await select(w);
      await expect(r).toHaveValue('7');
      await assertFits(page);
    });

    test('deleting a ticked set\'s reps digit by digit brings back the number that was there', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      const r = reps(page, PRESS, '1');
      await r.fill('12');
      await tick(page, PRESS, '1').click();
      await expect(tick(page, PRESS, '1')).toBeChecked();
      await openKeyboard(r);
      // The field selects all its text after focus (selectTextOnFocus). Wait until that has happened, otherwise
      // the selection can land after "End" and the first Backspace would delete everything.
      await expect
        .poll(() => r.evaluate((el: HTMLInputElement) => `${el.selectionStart}-${el.selectionEnd}`))
        .toBe('0-2');
      await r.press('End');
      await expect
        .poll(() => r.evaluate((el: HTMLInputElement) => `${el.selectionStart}-${el.selectionEnd}`))
        .toBe('2-2');
      await r.press('Backspace'); // "1"
      await expect(r).toHaveValue('1');
      await r.press('Backspace'); // ""
      await expect(r).toHaveValue('');
      await select(weight(page, PRESS, '1')); // leave the field
      await expect(r).toHaveValue('12');
      await expect(tick(page, PRESS, '1')).toBeChecked();
    });

    test('a set with no usable reps cannot be ticked', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: lt.today.startEmpty }).click();
      await page.getByRole('button', { name: lt.workout.addExercise }).click();
      await page.getByRole('button', { name: 'Blauzdų kėlimas treniruokliu', exact: true }).click(); // never done: no grey numbers
      const name = 'Blauzdų kėlimas treniruokliu';
      await tick(page, name, '1').click();
      await expect(tick(page, name, '1')).not.toBeChecked();
      await expect(page.getByText(lt.workout.needReps)).toBeVisible();
      await assertFits(page);
      await reps(page, name, '1').fill('0');
      await tick(page, name, '1').click();
      await expect(tick(page, name, '1')).not.toBeChecked();
      await reps(page, name, '1').fill('15');
      await tick(page, name, '1').click();
      await expect(tick(page, name, '1')).toBeChecked();
    });

    test('a new workout starts without an open cancel confirmation', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Kojos', exact: true }).click();
      await page.getByRole('button', { name: lt.workout.cancel }).click();
      await expect(page.getByText('⚠ ' + lt.workout.cancelTitle)).toBeVisible();
      await page.getByRole('button', { name: lt.workout.cancelNo }).click();
      await tick(page, 'Pritūpimai su štanga', '1').click();
      await page.getByRole('button', { name: lt.workout.cancel }).click(); // open again, then leave it open
      await page.getByRole('tab', { name: lt.tabs.today }).click();
      await page.getByRole('tab', { name: lt.tabs.workout }).click();
      await expect(page.getByText('⚠ ' + lt.workout.cancelTitle)).toBeVisible(); // same workout: still open
      await page.getByRole('button', { name: lt.workout.cancelNo }).click();

      // Finish this workout and start another one.
      await page.getByRole('button', { name: lt.workout.finish }).click();
      await page.getByRole('button', { name: lt.workout.finishConfirm }).click();
      await page.getByRole('button', { name: lt.workout.summaryClose }).click();
      await page.getByRole('button', { name: 'Traukimas', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Traukimas' })).toBeVisible();
      await expect(page.getByText('⚠ ' + lt.workout.cancelTitle)).toBeHidden();
      await expect(page.getByRole('button', { name: lt.workout.cancel })).toBeVisible();
    });

    test('cancel workout asks for confirmation', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Kojos', exact: true }).click();
      await tick(page, 'Pritūpimai su štanga', '1').click();

      await page.getByRole('button', { name: lt.workout.cancel }).click();
      await expect(page.getByText('⚠ ' + lt.workout.cancelTitle)).toBeVisible();
      await expect(page.getByText(lt.workout.cancelBody(1))).toBeVisible();
      // Both buttons are fully visible at once, above the bottom bar, without scrolling.
      const tabBar = await page.getByRole('tablist').boundingBox();
      for (const name of [lt.workout.cancelYes, lt.workout.cancelNo]) {
        const box = await page.getByRole('button', { name }).boundingBox();
        expect(box, name).not.toBeNull();
        expect(box!.y, name).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height, name).toBeLessThanOrEqual(tabBar!.y);
        await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      }
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/14-atsaukti-${scheme}.png`, fullPage: true });

      // "No" keeps everything, including the ticked set.
      await page.getByRole('button', { name: lt.workout.cancelNo }).click();
      await expect(page.getByText('⚠ ' + lt.workout.cancelTitle)).toBeHidden();
      await expect(tick(page, 'Pritūpimai su štanga', '1')).toBeChecked();

      // "Yes" throws it away and returns to Today, where a new workout can be started.
      await page.getByRole('button', { name: lt.workout.cancel }).click();
      await expect(page.getByRole('button', { name: lt.workout.cancelYes })).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: lt.workout.cancelYes }).click();
      await expect(page).toHaveURL(/\/train$/);
      await expect(page.getByRole('button', { name: 'Kojos', exact: true })).toBeVisible();
      await page.getByRole('tab', { name: lt.tabs.workout }).click();
      await expect(page.getByText(lt.screens.workout.emptyTitle)).toBeVisible();
    });

    test('one set is one row at 360 px: 101,25 kg × 12, RPE 9,5', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      await weight(page, PRESS, '1').fill('101,25');
      await reps(page, PRESS, '1').fill('12');
      await tick(page, PRESS, '1').click();
      await setRow(page, PRESS, '1').getByRole('group', { name: lt.workout.rpePrompt }).getByRole('button', { name: 'RPE 9,5', exact: true }).click();
      const row = setRow(page, PRESS, '1');
      await expect(row.getByRole('button', { name: 'RPE 9,5', exact: true })).toBeVisible();
      await expect(weight(page, PRESS, '1')).toHaveValue('101,25');
      await tick(page, PRESS, '1').click(); // untick so the bar-free row can be measured; ticked state is checked below
      await tick(page, PRESS, '1').click();
      await expect(tick(page, PRESS, '1')).toBeChecked();
      // The tick opens the RPE picker again; close it so only the row is measured.
      const picker = row.getByRole('group', { name: lt.workout.rpePrompt });
      if (await picker.isVisible()) await picker.getByRole('button', { name: lt.workout.rpeClose }).click();

      const parts = [
        row.getByRole('button', { name: /keisti tipą/ }),
        weight(page, PRESS, '1'),
        reps(page, PRESS, '1'),
        row.getByRole('button', { name: 'RPE 9,5', exact: true }),
        tick(page, PRESS, '1'),
      ];
      const boxes = [];
      for (const p of parts) {
        const b = await p.boundingBox();
        expect(b).not.toBeNull();
        boxes.push(b!);
      }
      // All in one row (same top), left to right in order, inside the 360 px screen, each at least 48 px high.
      for (const b of boxes) {
        expect(Math.abs(b.y - boxes[0].y)).toBeLessThanOrEqual(1);
        expect(b.height).toBeGreaterThanOrEqual(47.5);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(360);
      }
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 0.5);
      // Touch targets that are buttons are at least 48 px wide too.
      for (const i of [0, 3, 4]) expect(boxes[i].width).toBeGreaterThanOrEqual(47.5);
      // "kg" and "×" are on the same row, and the numbers are not cut off.
      await expect(row.getByText(lt.units.kg, { exact: true })).toBeVisible();
      await expect(row.getByText('×', { exact: true })).toBeVisible();
      for (const input of [weight(page, PRESS, '1'), reps(page, PRESS, '1')]) {
        expect(await input.evaluate((el) => (el as HTMLInputElement).scrollWidth <= (el as HTMLInputElement).clientWidth)).toBe(true);
      }
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/15-viena-eilute-${scheme}.png` });
    });

    test('the − / + bar opens on the first touch (no keyboard), the second touch opens the keyboard', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      const bars = page.getByRole('group', { name: /keitimas$/ });
      const minusPlus = page.getByRole('button', { name: /^(Sumažinti|Padidinti) (svorį|pakartojimus)$/ });
      const typing = () => page.evaluate(() => document.activeElement?.tagName === 'INPUT');
      const selection = (f: Locator) => f.evaluate((el: HTMLInputElement) => `${el.selectionStart}-${el.selectionEnd}`);
      const border = (f: Locator) => f.evaluate((el) => getComputedStyle(el).borderTopWidth);

      // Not shown all the time, and no field is marked.
      await expect(minusPlus).toHaveCount(0);
      await expect(weight(page, PRESS, '1')).not.toBeFocused();

      // First touch: the bar opens under that row with the hint; the chosen field is marked; the input has no focus.
      await weight(page, PRESS, '1').fill('60');
      await select(weight(page, PRESS, '1'));
      await expect(bars).toHaveCount(1);
      await expect(weight(page, PRESS, '1')).not.toBeFocused();
      expect(await typing()).toBe(false);
      expect(await border(weight(page, PRESS, '1'))).toBe('3px');
      expect(await border(reps(page, PRESS, '1'))).toBe('1px');
      await expect(setRow(page, PRESS, '1').getByText(lt.workout.barHint)).toBeVisible();
      const row1 = await setRow(page, PRESS, '1').getByRole('button', { name: /keisti tipą/ }).boundingBox();
      const plus = setRow(page, PRESS, '1').getByRole('button', { name: lt.workout.weightPlus });
      expect((await plus.boundingBox())!.y).toBeGreaterThan(row1!.y + row1!.height - 1);
      await expect(setRow(page, PRESS, '1').getByText('žingsnis 1,25 kg')).toBeVisible();
      await assertFits(page);
      await page.screenshot({ path: `${SHOT_DIR}/16-juosta-svoris-${scheme}.png` });

      // − / + work and still leave the field without focus (so the keyboard never pops up or collapses).
      await plus.click();
      await expect(weight(page, PRESS, '1')).toHaveValue('61,25');
      await expect(bars).toHaveCount(1);
      await expect(weight(page, PRESS, '1')).not.toBeFocused();
      await plus.click();
      await expect(weight(page, PRESS, '1')).toHaveValue('62,5');
      await setRow(page, PRESS, '1').getByRole('button', { name: lt.workout.weightMinus }).click();
      await expect(weight(page, PRESS, '1')).toHaveValue('61,25');
      expect(await typing()).toBe(false);

      // Second touch on the same field lands on the real input: it gets focus and its number is selected.
      await weight(page, PRESS, '1').click();
      await expect(weight(page, PRESS, '1')).toBeFocused();
      // The browser selects the text a moment after focus (Safari needs that), so wait for it.
      await expect.poll(() => selection(weight(page, PRESS, '1'))).toBe('0-5');
      await expect(bars).toHaveCount(1);
      await page.screenshot({ path: `${SHOT_DIR}/18-juosta-ranka-${scheme}.png` });

      // Touching the reps of the same set moves the bar there: focus is gone, no keyboard.
      await select(reps(page, PRESS, '1'));
      await expect(setRow(page, PRESS, '1').getByRole('group', { name: lt.workout.repsBar })).toBeVisible();
      await expect(bars).toHaveCount(1);
      await expect(weight(page, PRESS, '1')).not.toBeFocused();
      await expect(reps(page, PRESS, '1')).not.toBeFocused();
      expect(await typing()).toBe(false);
      expect(await border(weight(page, PRESS, '1'))).toBe('1px');
      expect(await border(reps(page, PRESS, '1'))).toBe('3px');

      // Touching a reps field in another exercise moves the one open bar there.
      await select(reps(page, SHOULDER, '2'));
      await expect(bars).toHaveCount(1);
      await expect(setRow(page, SHOULDER, '2').getByRole('group', { name: lt.workout.repsBar })).toBeVisible();
      await expect(setRow(page, PRESS, '1').getByRole('group', { name: /keitimas$/ })).toBeHidden();
      await expect(setRow(page, SHOULDER, '2').getByText(`${lt.workout.stepLabel} 1`, { exact: true })).toBeVisible();
      expect(await typing()).toBe(false);
      await page.screenshot({ path: `${SHOT_DIR}/17-juosta-pakartojimai-${scheme}.png` });

      // Ticking the set closes the bar.
      await tick(page, SHOULDER, '2').click();
      await expect(tick(page, SHOULDER, '2')).toBeChecked();
      await expect(bars).toHaveCount(0);

      // Typing by hand still works.
      await weight(page, PRESS, '2').fill('62.5');
      await expect(weight(page, PRESS, '2')).toHaveValue('62.5');
    });

    test('a number can be replaced right after the second touch', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      const w = weight(page, PRESS, '1');
      await w.fill('65');
      await select(w);
      await w.click();
      await expect(w).toBeFocused();
      await expect.poll(() => w.evaluate((el: HTMLInputElement) => `${el.selectionStart}-${el.selectionEnd}`)).toBe('0-2');
      await w.pressSequentially('72,5');
      await expect(w).toHaveValue('72,5');
    });

    test('the weight step is per exercise: 0.5–10 kg, default 1,25', async ({ page }) => {
      await page.goto('/train');
      await page.getByRole('button', { name: 'Stūmimas', exact: true }).click();
      await card(page, PRESS).getByRole('button', { name: `${lt.workout.menu}: ${PRESS}` }).click();
      const menu = card(page, PRESS);
      await expect(menu).toContainText('1,25 kg');
      await menu.getByRole('button', { name: `${lt.workout.stepPlus}: ${PRESS}` }).click();
      await expect(menu).toContainText('2 kg');
      await menu.getByRole('button', { name: `${lt.workout.stepPlus}: ${PRESS}` }).click();
      await menu.getByRole('button', { name: `${lt.workout.stepPlus}: ${PRESS}` }).click();
      await expect(menu).toContainText('5 kg');

      await weight(page, PRESS, '1').fill('60');
      await select(weight(page, PRESS, '1'));
      await setRow(page, PRESS, '1').getByRole('button', { name: lt.workout.weightPlus }).click();
      await expect(weight(page, PRESS, '1')).toHaveValue('65');
      await expect(setRow(page, PRESS, '1').getByText('žingsnis 5 kg')).toBeVisible();

      // Another exercise keeps the default.
      await weight(page, SHOULDER, '1').fill('20');
      await select(weight(page, SHOULDER, '1'));
      await setRow(page, SHOULDER, '1').getByRole('button', { name: lt.workout.weightPlus }).click();
      await expect(weight(page, SHOULDER, '1')).toHaveValue('21,25');

      // The ends of the list: 0,5 and 10.
      for (let i = 0; i < 6; i++) await menu.getByRole('button', { name: `${lt.workout.stepPlus}: ${PRESS}` }).click();
      await expect(menu).toContainText('10 kg');
      for (let i = 0; i < 8; i++) await menu.getByRole('button', { name: `${lt.workout.stepMinus}: ${PRESS}` }).click();
      await expect(menu).toContainText('0,5 kg');
    });
  });
}
