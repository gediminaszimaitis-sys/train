import { expect, test, type Page } from '@playwright/test';

// TEMPORARY (branch claude/flaky-diagnosis only, never merged): the same steps as e2e/storage.spec.ts up to "start a workout",
// repeated many times, and for every run a note of what the page and the phone's storage looked like. A failure is sorted
// into one of the hypotheses of the investigation. Fictional data only; nothing here reads a key or a real record.
const URL = '/train/saugyklos-bandymas';

type Snap = { ms: number; btn: number; ariaDisabled: string | null; text: string; idb: string[] | string; locks: string };
const snap = (page: Page, t0: number): Promise<Snap> =>
  page.evaluate(async (start) => {
    const idb = await new Promise<string[] | string>((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), 2000);
      try {
        const r = indexedDB.open('train-workouts');
        r.onerror = () => { clearTimeout(timer); resolve('error'); };
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('kv')) { db.close(); clearTimeout(timer); resolve('no-store'); return; }
          const q = db.transaction('kv').objectStore('kv').getAllKeys();
          q.onsuccess = () => { db.close(); clearTimeout(timer); resolve(q.result.map(String)); };
          q.onerror = () => { db.close(); clearTimeout(timer); resolve('error'); };
        };
      } catch { clearTimeout(timer); resolve('error'); }
    });
    const b = Array.from(document.querySelectorAll('[role=button]')).find((x) => x.getAttribute('aria-label') === 'Pradėti bandymo treniruotę');
    let locks = 'n/a';
    try { const q = await (navigator as unknown as { locks: { query: () => Promise<{ held: unknown[]; pending: unknown[] }> } }).locks.query(); locks = `held ${q.held.length} pending ${q.pending.length}`; } catch { /* no Web Locks */ }
    return { ms: Math.round(performance.now() - start), btn: b ? 1 : 0, ariaDisabled: b ? b.getAttribute('aria-disabled') : null, text: document.body.innerText.slice(0, 400), idb, locks };
  }, t0);

test('starting a workout: what happens, and what the page and the storage look like if it does not', async ({ page }, info) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`.slice(0, 300)));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message.slice(0, 300)));
  // the same preparation as storage.spec.ts (beforeEach, open)
  await page.goto('/train');
  await page.evaluate(() => new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase('train-workouts');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  }));
  await page.goto(URL);
  await expect(page.getByText('Vartotojas: yra')).toBeVisible({ timeout: 15_000 });
  const t0 = await page.evaluate(() => 0);
  await page.evaluate(() => {
    (window as unknown as { __click: unknown }).__click = null;
    document.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('[role=button]');
      (window as unknown as { __click: unknown }).__click = { label: b?.getAttribute('aria-label') ?? null, ariaDisabled: b?.getAttribute('aria-disabled') ?? null, at: Math.round(performance.now()) };
    }, true);
  });
  const before = await snap(page, t0);
  const button = page.getByRole('button', { name: 'Pradėti bandymo treniruotę', exact: true });
  await button.click();
  let saved = true;
  try {
    await expect(page.getByText('Būsena: saved')).toBeVisible({ timeout: 5000 });
  } catch {
    saved = false;
  }
  const note: Record<string, unknown> = { saved, before: { ms: before.ms, ariaDisabled: before.ariaDisabled, idb: before.idb } };
  if (!saved) {
    const click = await page.evaluate(() => (window as unknown as { __click: unknown }).__click);
    const after = await snap(page, t0);
    // does it only come late?
    let late = false;
    try {
      await expect(page.getByText('Būsena: saved')).toBeVisible({ timeout: 10_000 });
      late = true;
    } catch { /* still not */ }
    // would a second press work?
    let secondWorks = false;
    if (!late) {
      try {
        await button.click({ timeout: 3000 });
        await expect(page.getByText('Būsena: saved')).toBeVisible({ timeout: 5000 });
        secondWorks = true;
      } catch { /* no */ }
    }
    const idbHasRecord = Array.isArray(after.idb) && after.idb.some((k) => k.startsWith('w.'));
    const cls =
      late ? 'D late: it did come, after more than 5 s'
      : /Atidaryta kitame lange/.test(after.text) ? 'E blocked by the window lock'
      : !click ? 'A1 the click did not reach the page'
      : (click as { ariaDisabled: string | null }).ariaDisabled === 'true' ? 'A2 the click landed on a disabled button'
      : idbHasRecord ? 'B record is stored, the screen did not take it up'
      : 'C click delivered on an enabled button, nothing stored';
    Object.assign(note, { class: cls, click, after: { ms: after.ms, btn: after.btn, ariaDisabled: after.ariaDisabled, idb: after.idb, locks: after.locks, text: after.text }, secondWorks, logs: logs.slice(-8) });
  }
  info.annotations.push({ type: 'diag', description: JSON.stringify(note) });
  expect(saved, JSON.stringify(note)).toBe(true);
});
