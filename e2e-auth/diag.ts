import type { Page } from '@playwright/test';

import { trainLt as lt } from '../src/train/i18n/lt';

/**
 * Diagnostics for tests that wait for the app: when a wait fails, WHAT the screen said and WHICH server reads had
 * finished at the moment of the tap is printed, so a flaky run says whether the app was slow or the test too quick.
 */
export type Loads = { lastSetsAt: number | null; settingsAt: number | null; historyAt: number | null };

export function trackLoads(page: Page): Loads {
  const loads: Loads = { lastSetsAt: null, settingsAt: null, historyAt: null };
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/rpc/train_last_sets')) loads.lastSetsAt ??= Date.now();
    else if (u.includes('/train_exercise_settings')) loads.settingsAt ??= Date.now();
    else if (u.includes('train_history_summary')) loads.historyAt ??= Date.now();
  });
  return loads;
}

const SHOWN = [
  lt.live.statusSaved, lt.live.statusSaving, lt.live.statusSlow, lt.live.statusFailed, lt.live.waitingLast, lt.live.lastLoading,
  lt.workout.needReps, lt.live.needDuration, lt.hist.refreshing,
];

export async function diag(page: Page, loads: Loads, tappedAt: number, what: string): Promise<void> {
  const body = await page.locator('body').innerText().catch(() => '');
  const lines = body.split('\n').map((l) => l.trim()).filter((l) => SHOWN.some((s) => l.includes(s.replace(/^[⚠✓⏳] ?/, '')) ));
  const rel = (t: number | null) => (t === null ? 'not yet' : `${t - tappedAt} ms ${t <= tappedAt ? '(before the tap)' : '(after the tap)'}`);
  console.log('DIAG', JSON.stringify({ what, screen: lines, lastSetsRead: rel(loads.lastSetsAt), settingsRead: rel(loads.settingsAt), historyRead: rel(loads.historyAt) }));
}
