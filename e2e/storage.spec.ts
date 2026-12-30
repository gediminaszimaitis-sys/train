import { expect, test, type Page } from '@playwright/test';

// The workout storage in a real browser (Chromium everywhere; WebKit, Safari's engine, in CI): ticked sets survive closing,
// a slow or failing storage is told, two windows never overwrite each other. Fictional data only.
const URL = '/train/saugyklos-bandymas';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// The page is "settled" when the service worker has taken control (WebKit used to reload the page itself at that moment: fixed
// in PR #44, but a test must still not press while the page is still starting) and the start button can be pressed.
const settled = async (page: Page) => {
  await page.waitForFunction(() => !('serviceWorker' in navigator) || !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Pradėti bandymo treniruotę', exact: true }).or(page.getByText(/^Būsena: /)).first()).toBeVisible();
};
const open = async (page: Page, query = '') => {
  await page.goto(URL + query);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  await settled(page);
};
const start = async (page: Page) => {
  const button = page.getByRole('button', { name: 'Pradėti bandymo treniruotę', exact: true });
  await expect(button).toBeEnabled(); // not pressed while the app is still getting ready
  await button.click();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
};
const tick = (page: Page, n: string) => page.getByRole('button', { name: `Pažymėti ${n}`, exact: true }).click();
const json = async (page: Page) => JSON.parse(((await page.getByText(/^JSON: /).textContent()) ?? '').replace(/^JSON: /, ''));
const doneOf = async (page: Page) => (await json(page)).exercises.flatMap((e: { sets: { done: boolean }[] }) => e.sets.map((s) => s.done));

test.beforeEach(async ({ page }) => {
  await page.goto('/train');
  await page.evaluate(() => new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase('train-workouts');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  }));
});

test('the storage is its own database, and every id is a UUID', async ({ page }) => {
  await open(page);
  await start(page);
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(dbs).toContain('train-workouts');
  const w = await json(page);
  for (const id of [w.id, w.exercises[0].id, w.exercises[0].sets[0].id, w.exercises[1].sets[0].id, w.writeId]) expect(id).toMatch(UUID);
});

test('a ticked set is there after a reload and after the app is closed right after the tick', async ({ page, context }) => {
  await open(page);
  await start(page);
  await tick(page, '1.1');
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible(); // shown as done only after it is stored
  await page.reload();
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  await expect(page.getByText('Būsena: saved')).toBeVisible();

  // the app is closed at once after the tick appears
  await tick(page, '1.2');
  await expect(page.getByText('Serija 1.2: ✓')).toBeVisible();
  await page.close();
  const next = await context.newPage();
  await open(next);
  await expect(next.getByText('Serija 1.1: ✓')).toBeVisible();
  await expect(next.getByText('Serija 1.2: ✓')).toBeVisible();
  expect(await doneOf(next)).toEqual([true, true, false, false]);
});

test('several quick ticks are stored in order and all are there after a reload', async ({ page }) => {
  await open(page);
  await start(page);
  await page.getByRole('button', { name: 'Pažymėti visas greitai', exact: true }).click();
  await expect(page.getByText('Serija 2.1: ✓')).toBeVisible();
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  await page.reload();
  expect(await doneOf(page)).toEqual([true, true, true, true]);
});

test('a slow storage: a set is not shown as done until it is stored, and then screen and storage agree', async ({ page }) => {
  await open(page);
  await start(page);
  await open(page, '?lete=3000'); // from now on every storage operation takes 3 s ("slow" shows after 1.5 s: a window of seconds, not a blink)
  await expect(page.getByText('Būsena: saved')).toBeVisible({ timeout: 15_000 });
  await tick(page, '1.1');
  await tick(page, '1.2');
  await expect(page.getByText('Serija 1.1: –')).toBeVisible(); // not yet stored: no tick
  await expect(page.getByText('Būsena: slow')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Nepavyko išsaugoti telefone', { exact: true })).toBeVisible();
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Serija 1.2: ✓')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Būsena: saved')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Nepavyko išsaugoti telefone', { exact: true })).toHaveCount(0);
  const shown = await doneOf(page);
  await open(page);
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  expect(await doneOf(page)).toEqual(shown); // what was on the screen is what is stored
});

test('a storage that fails: the tick is not shown, the owner is told, and it is stored when the storage works again', async ({ page }) => {
  await open(page);
  await start(page);
  await tick(page, '1.1');
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  await open(page, '?klaida=1'); // from now on every write fails
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  await tick(page, '1.2');
  await expect(page.getByText('Būsena: failed')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Nepavyko išsaugoti telefone', { exact: true })).toBeVisible();
  await expect(page.getByText('Serija 1.2: –')).toBeVisible(); // not shown as done
  await page.getByRole('button', { name: 'Taisyti saugyklą', exact: true }).click();
  await expect(page.getByText('Serija 1.2: ✓')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Būsena: saved')).toBeVisible();
  await open(page);
  await expect(page.getByText('Serija 1.2: ✓')).toBeVisible();
});

test('two windows: only one changes the workout, the other can take it over, nothing is overwritten', async ({ page, context }) => {
  await open(page);
  await start(page);
  await tick(page, '1.1');
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();

  const other = await context.newPage();
  await open(other);
  await expect(other.getByText('Atidaryta kitame lange')).toBeVisible();
  await expect(other.getByText(/Pažymėti 1\.1/)).toHaveCount(0);

  await other.getByRole('button', { name: 'Perimti', exact: true }).click();
  await expect(other.getByText('Serija 1.1: ✓')).toBeVisible();
  await expect(page.getByText('Treniruotę pakeitė kitas langas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pažymėti 1.2', exact: true })).toBeDisabled();

  await tick(other, '1.2');
  await expect(other.getByText('Serija 1.2: ✓')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Atidaryta kitame lange')).toBeVisible();
  await other.reload();
  await expect(other.getByText('Serija 1.1: ✓')).toBeVisible();
  await expect(other.getByText('Serija 1.2: ✓')).toBeVisible();
});

test('a record written by a newer version of the app is told about and left exactly as it is', async ({ page }) => {
  await open(page);
  await start(page);
  const id = (await json(page)).id;
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('train-workouts', 1);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({ format: 999, id: 'x', userId: 'diagnostic', version: 1, mystery: 'yes' }, 'w.diagnostic.newer');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.reload();
  await tick(page, '1.1');
  await expect(page.getByText('Serija 1.1: ✓')).toBeVisible();
  await expect(page.getByText(/neskaitomų: 1/)).toBeVisible();
  const raw = await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('train-workouts', 1);
    open.onsuccess = () => {
      const g = open.result.transaction('kv').objectStore('kv').get('w.diagnostic.newer');
      g.onsuccess = () => resolve(g.result);
    };
  }));
  expect(raw).toEqual({ format: 999, id: 'x', userId: 'diagnostic', version: 1, mystery: 'yes' });
  expect(id).toMatch(UUID);
});
