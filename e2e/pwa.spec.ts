import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { trainLt as lt } from "../src/train/i18n/lt";
import { serveCopyOfDist } from "./static-server";
import { expectNotice } from "./helpers";

test("manifest and icons are installable on a phone home screen", async ({
  page,
  request,
}) => {
  await page.goto("/train");
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator("link[rel=apple-touch-icon]")).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );
  await expect(
    page.locator("meta[name=apple-mobile-web-app-capable]"),
  ).toHaveAttribute("content", "yes");
  await expect(page.locator("html")).toHaveAttribute("lang", "lt");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    name: "TRAIN",
    start_url: "/train",
    display: "standalone",
    lang: "lt",
  });
  for (const icon of manifest.icons as { src: string; sizes: string }[]) {
    const res = await request.get(icon.src);
    expect(res.ok(), icon.src).toBe(true);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  expect((await request.get("/icons/apple-touch-icon.png")).ok()).toBe(true);
});

test("the build ships no secrets and the public page says nothing is connected", async ({
  page,
}) => {
  await page.goto("/train");
  await expectNotice(page.getByText(lt.notConnected.title).first(), 'error');
  const sw = readFileSync("dist/sw.js", "utf8");
  expect(sw).not.toMatch(/service_role|SUPABASE/i);
});

test("opens with no connection after the first visit", async ({ browser }) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${site.url}/train`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() =>
        page.evaluate(async () => !!(await caches.match("/"))),
      )
      .toBe(true);
    // Nothing redirected may be kept: the browser refuses to open a page from a stored redirect.
    const redirected = await page.evaluate(async () => {
      const out: string[] = [];
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const req of await cache.keys()) if ((await cache.match(req))?.redirected) out.push(req.url);
      }
      return out;
    });
    expect(redirected).toEqual([]);
    await page.reload(); // now controlled by the service worker
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true);

    await context.setOffline(true);
    await page.goto(`${site.url}/train/istorija`);
    await expect(
      page
        .getByRole("heading", { name: lt.screens.history.title, exact: true })
        .first(),
    ).toBeVisible();
    await page.goto(`${site.url}/train`);
    await expect(
      page.getByText(lt.notConnected.title).first(),
    ).toBeVisible();
  } finally {
    await context.close();
    await site.close();
  }
});

test("a new version waits, is offered, and takes over when the owner agrees", async ({
  browser,
}) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  const banner = page.getByRole("button", {
    name: lt.update.button,
    exact: true,
  });
  const running = page.getByText(new RegExp(`^${lt.phoneTest.versionLabel}: `));
  try {
    await page.goto(`${site.url}/train/nustatymai`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true);
    const oldVersion = site.publishNewVersion("nauja-versija-123");
    await expect(running).toContainText(oldVersion);
    await expect(banner).toHaveCount(0);

    // The owner (or the program, periodically) looks for a new version: it installs but does not take over.
    await page
      .getByRole("button", { name: lt.phoneTest.checkUpdate, exact: true })
      .click();
    await expect(page.getByText(lt.phoneTest.updateAvailable)).toBeVisible();
    await expect(banner).toBeVisible();
    await expect(running).toContainText(oldVersion);

    // (Hidden during a workout: tested with the phone's own storage in src/train/__tests__/update.test.tsx.)

    // Updating reloads into the new version, and the old cache is gone.
    await page.getByRole("tab", { name: lt.tabs.settings }).click();
    await banner.click();
    await expect(running).toContainText("nauja-versija-123", {
      timeout: 15_000,
    });
    await expect(banner).toHaveCount(0);
    const caches = await page.evaluate(async () =>
      (await window.caches.keys()).filter((k) => k.startsWith("train-")),
    );
    expect(caches).toEqual(["train-nauja-versija-123"]);
  } finally {
    await context.close();
    await site.close();
  }
});

test('the 2-minute wake test reports a lock the phone took back, and can be restarted', async ({ page }) => {
  await page.addInitScript(() => {
    const listeners: (() => void)[] = [];
    (window as unknown as { __loseLock: () => void }).__loseLock = () => listeners.splice(0).forEach((l) => l());
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => ({
          release: async () => {},
          addEventListener: (_t: string, l: () => void) => listeners.push(l),
        }),
      },
    });
  });
  await page.goto('/train/nustatymai');
  const start = page.getByRole('button', { name: lt.phoneTest.wakeStart, exact: true });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  await expect(page.getByText(/^Budėjimas įjungtas, liko 1:5\d|^Budėjimas įjungtas, liko 2:00/)).toBeVisible();
  await page.evaluate(() => (window as unknown as { __loseLock: () => void }).__loseLock());
  await expect(page.getByText(/Telefonas nutraukė budėjimą po \d+ s/)).toBeVisible();
  await expect(page.getByText(/Budėjimas įjungtas, liko/)).toHaveCount(0);
  await start.click();
  await expect(page.getByText(/Budėjimas įjungtas, liko/)).toBeVisible();
  await page.getByRole('button', { name: lt.phoneTest.wakeStop, exact: true }).click();
  await expect(start).toBeVisible();
});

// TR-UI.1 PR 4: icon variant A (dark square, lime "T", muted "E") everywhere, and a phone that kept the old icon gets the new one.
const ICON_FILES = ["icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
// a 1 x 1 green PNG: stands for the old icon
const OLD_ICON = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==", "base64");

/** Fraction of pixels (of an image the page can load) near the dark square colour, the lime and the muted grey, and the colour of the corner. */
const inkOf = (page: Page, url: string) =>
  page.evaluate(async (u) => {
    const img = await createImageBitmap(await (await fetch(u, { cache: "reload" })).blob());
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, img.height).data;
    const near = (i: number, r: number, gg: number, b: number) => Math.abs(px[i] - r) + Math.abs(px[i + 1] - gg) + Math.abs(px[i + 2] - b) < 30;
    let lime = 0, muted = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (near(i, 200, 240, 49)) lime++;
      else if (near(i, 138, 145, 140)) muted++;
    }
    const n = px.length / 4;
    return { w: img.width, lime: lime / n, muted: muted / n, corner: [px[4], px[5], px[6]], alpha: px[7] };
  }, url);

test("the icons are variant A: dark square, lime T, muted E (manifest, home screen, tab)", async ({ page, request }) => {
  await page.goto("/train");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.background_color).toBe("#111312");
  expect(manifest.theme_color).toBe("#111312");
  await expect(page.locator("meta[name=theme-color]")).toHaveAttribute("content", "#111312");
  for (const icon of manifest.icons as { src: string }[]) {
    const ink = await inkOf(page, icon.src);
    expect(ink.corner, icon.src).toEqual([17, 19, 18]);
    expect(ink.lime, `${icon.src}: lime T`).toBeGreaterThan(0.02);
    expect(ink.muted, `${icon.src}: muted E`).toBeGreaterThan(0.02);
  }
  const touch = await inkOf(page, "/icons/apple-touch-icon.png");
  expect(touch.w).toBe(180);
  expect(touch.corner).toEqual([17, 19, 18]);
  expect(touch.alpha).toBe(255); // iOS wants an opaque square
  // the tab icon the page points to (Expo's favicon link)
  const fav = await page.locator("link[rel~=icon]").first().getAttribute("href");
  expect(fav).toBeTruthy();
  const tab = await inkOf(page, fav!);
  expect(tab.lime).toBeGreaterThan(0.02);
});

test("a phone that kept the old icon in its service worker cache gets the new one with the new version, and no old copy stays", async ({ browser }) => {
  const site = await serveCopyOfDist();
  const real = Object.fromEntries(ICON_FILES.map((f) => [f, readFileSync(`dist/${f}`)]));
  for (const f of ICON_FILES) site.writeFile(f, OLD_ICON); // the site as it was: the old icons
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  const cached = (f: string) =>
    page.evaluate(async (path) => {
      const out: string[] = [];
      for (const key of await window.caches.keys()) {
        const res = await (await window.caches.open(key)).match(path);
        if (res) out.push(`${key}:${Array.from(new Uint8Array(await res.arrayBuffer())).join(",")}`);
      }
      return out;
    }, `/${f}`);
  const bytes = (b: Buffer) => Array.from(b).join(",");
  try {
    await page.goto(`${site.url}/train/nustatymai`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect.poll(async () => (await cached("icons/icon-192.png")).length).toBe(1);
    const before = await cached("icons/icon-192.png");
    expect(before[0].endsWith(bytes(OLD_ICON))).toBe(true); // the phone really holds the old icon

    // the new site: the new icons and a new version (the real build's version also changes with any file's bytes: see postbuild-web.mjs)
    for (const f of ICON_FILES) site.writeFile(f, real[f]);
    site.publishNewVersion("nauja-ikona-1");
    await page.getByRole("button", { name: lt.phoneTest.checkUpdate, exact: true }).click();
    await page.getByRole("button", { name: lt.update.button, exact: true }).click();
    await expect(page.getByText(new RegExp(`^${lt.phoneTest.versionLabel}: `))).toContainText("nauja-ikona-1", { timeout: 15_000 });
    for (const f of ICON_FILES) {
      const held = await cached(f);
      expect(held, `${f}: one cache only, the new one`).toHaveLength(1);
      expect(held[0], `${f}: new bytes, not the old icon`).toBe(`train-nauja-ikona-1:${bytes(real[f])}`);
    }
    expect((await cached("icons/icon-192.png"))[0]).not.toContain(bytes(OLD_ICON));
    // what the page gets from the worker is the new icon too
    expect((await inkOf(page, "/icons/icon-192.png")).lime).toBeGreaterThan(0.02);
  } finally {
    await context.close();
    await site.close();
  }
});
