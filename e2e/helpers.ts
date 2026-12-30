import { expect, type Locator, type Page } from '@playwright/test';

import { tokens, type Tokens } from '../src/theme/tokens';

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

// --- Taken over unchanged from EAT (commit 04d25be, e2e/helpers.ts): noTextOverflow, KNOWN_ISSUES, textContrastProblems.
/**
 * Text never leaves its own box: a visible text is not wider than its element (cut off or spilling over), does not stick out of a clipping
 * parent, and stays inside the 360 px window. Returns one line per problem (empty = fine). `ignore` lists known problems
 * (a part of the "name: problem" line), each with a reason in the test that passes it.
 */
export async function noTextOverflow(page: Page, ignore: readonly string[] = []): Promise<string[]> {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el || seen.has(el)) continue;
      seen.add(el);
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // the visually hidden heading of a screen (1 × 1 px, for screen readers) is meant to be clipped
      const box = el.getBoundingClientRect();
      if (box.width <= 1 && box.height <= 1) continue;
      const name = `${text.slice(0, 40)}`;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push(`${name}: wider than its box (${el.scrollWidth} > ${el.clientWidth})`);
      if (r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5) out.push(`${name}: outside the window (${Math.round(r.left)}–${Math.round(r.right)})`);
      for (let p: HTMLElement | null = el; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p);
        if (o.overflowX === 'hidden' || o.overflowX === 'clip') {
          const pr = p.getBoundingClientRect();
          if (pr.width > 0 && (r.left < pr.left - 1 || r.right > pr.right + 1)) out.push(`${name}: cut off by its parent (${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(pr.left)}–${Math.round(pr.right)})`);
          break;
        }
      }
    }
    return out;
  });
  return found.filter((line) => !ignore.some((k) => line.includes(k)));
}

/** Places where text does not fit. EMPTY at the end of UI.1: a new problem is a bug of the screen, not a line to add here. */
export const KNOWN_ISSUES: Record<string, readonly string[]> = {};

/**
 * Text is readable in the current theme: every visible text has at least `min` : 1 contrast against the colour it really lies on
 * (the first opaque background up its parents, semi-transparent ones blended), so black on dark or lime on white is found.
 * Text over a picture (the photo, the camera) and disabled controls are skipped. Returns one line per problem (empty = fine).
 */
export async function textContrastProblems(page: Page, min = 3): Promise<string[]> {
  return page.evaluate((minRatio) => {
    type Rgba = [number, number, number, number];
    const parse = (c: string): Rgba | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (m) {
        const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
      }
      return null;
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (top: Rgba, bottom: number[]): number[] => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    const media = Array.from(document.querySelectorAll('img,video,canvas')).map((m) => m.getBoundingClientRect()).filter((r) => r.width > 60 && r.height > 60);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      const el = n.parentElement;
      if (!text || !el || seen.has(el)) continue;
      seen.add(el);
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      if (el.closest('[aria-disabled=true],[disabled]')) continue;
      if (media.some((r) => box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top)) continue;
      // the colour the text lies on: walk up and blend the backgrounds until one is opaque
      const layers: Rgba[] = [];
      let opaque = false;
      for (let p: HTMLElement | null = el; p; p = p.parentElement) {
        const bg = parse(getComputedStyle(p).backgroundColor);
        if (bg && bg[3] > 0) {
          layers.push(bg);
          if (bg[3] >= 1) {
            opaque = true;
            break;
          }
        }
      }
      let under: number[] = opaque ? [0, 0, 0] : [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i -= 1) under = layers[i][3] >= 1 ? layers[i].slice(0, 3) : blend(layers[i], under);
      const fg = parse(st.color);
      if (!fg) continue;
      const text3 = blend(fg, under);
      const [hi, lo] = [lum(text3), lum(under)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      if (ratio < minRatio) out.push(`${text.slice(0, 40)}: contrast ${ratio.toFixed(2)} (text rgb(${text3.map(Math.round)}) on rgb(${under.map(Math.round)}))`);
    }
    return out;
  }, min);
}

// --- TRAIN's own (TR-UI.1): a message must show its SIGN and its TONE, not only its words (an error is not a success).
/** The "rgb(r, g, b)" text of a #RRGGBB colour, as a browser reports a computed colour. */
export const rgbOf = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/**
 * The element is a message of the given tone: its words are in the tone's colour of the current theme AND an icon (an svg) stands in front of
 * them inside the same message. `tone`: 'error' (error colour) | 'unclear' (amber) | 'ok' | 'text' (the plain text colour; the neutral note).
 * Pass the tokens of the theme the page is in (`tokens.light` or `tokens.dark`).
 */
export async function expectNotice(words: Locator, tone: 'error' | 'unclear' | 'ok' | 'text', themeArg?: Tokens, timeout?: number): Promise<void> {
  // no tokens given: the theme the page is in (light or dark) is read from the page itself
  const theme = themeArg ?? ((await words.page().evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)) ? tokens.dark : tokens.light);
  const want = rgbOf(tone === 'error' ? theme.state.error.text : tone === 'unclear' ? theme.state.unclear.text : theme.color.text /* 'ok' and 'text': the plain colour, told apart by the icon and never the error colour */);
  await expect(words).toBeVisible(timeout ? { timeout } : undefined);
  const got = await words.evaluate((el) => getComputedStyle(el).color);
  expect(got, `colour of "${await words.textContent()}"`).toBe(want);
  // an icon stands next to the words: the closest ancestor that holds both
  const hasIcon = await words.evaluate((el) => {
    for (let p: HTMLElement | null = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.querySelector('svg')) return true;
    }
    return false;
  });
  expect(hasIcon, `an icon stands with "${await words.textContent()}"`).toBe(true);
  // and no sign is typed into the words
  expect(((await words.textContent()) ?? '').trim()).not.toMatch(/^[⚠✓ℹ⏳]/u);
}
