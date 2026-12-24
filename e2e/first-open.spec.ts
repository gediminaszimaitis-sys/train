import { expect, test } from "@playwright/test";

import { serveCopyOfDist } from "./static-server";

// The very first visit installs the service worker, which then takes control of the page. That must not reload the page:
// a tap in that moment would go to a page that is being thrown away (found with WebKit, Safari's engine, in CI).
// Runs in Chromium and, where it is installed (CI), in WebKit.
test("the first visit loads the page once: the service worker taking control does not reload it", async ({ browser }) => {
  const site = await serveCopyOfDist();
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  try {
    // every document the page loads adds one to a counter that survives a reload
    await page.addInitScript(() => {
      sessionStorage.setItem("loads", String(Number(sessionStorage.getItem("loads") ?? 0) + 1));
    });
    await page.goto(`${site.url}/train`);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 }); // it took control
    await page.waitForTimeout(2500); // long enough for a reload, if one is going to happen
    expect(await page.evaluate(() => sessionStorage.getItem("loads"))).toBe("1");
  } finally {
    await context.close();
    await site.close();
  }
});
