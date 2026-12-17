import { expect, type Page } from '@playwright/test';

export const SHOT_DIR = process.env.SCREENSHOT_DIR ?? 'test-results/screens';

/** 360 px width: no sideways scroll, and every touch target inside the screen and at least 48 px tall. */
export async function assertFits(page: Page, minHeight = 48): Promise<void> {
  const problems = await page.evaluate((min) => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > 360) out.push(`page scrolls sideways: ${root.scrollWidth}`);
    for (const el of Array.from(document.querySelectorAll('[role=button],[role=checkbox],input,textarea'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name = el.getAttribute('aria-label') || el.textContent || el.tagName;
      if (r.left < -0.5 || r.right > 360.5) out.push(`${name}: outside the screen (${Math.round(r.left)}–${Math.round(r.right)})`);
      if (r.height < min - 0.5) out.push(`${name}: height ${Math.round(r.height)} px`);
    }
    return out;
  }, minHeight);
  expect(problems, problems.join('\n')).toEqual([]);
}
