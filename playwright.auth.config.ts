import { defineConfig } from '@playwright/test';

const PORT = 8082;

// Sign-in tests: a separate build (dist-auth) that is connected to the local Supabase (see scripts/e2e-auth.mjs).
export default defineConfig({
  testDir: './e2e-auth',
  timeout: 45_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 360, height: 740 },
    trace: 'off',
    // The older tests were written with Lithuanian exercise names; the new default is English first, so they start with the
    // Lithuanian-first setting (the English default is tested in exercise-names.spec.ts).
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'train.prefs.v1', value: JSON.stringify({ nameLang: 'lt' }) }] }] },
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: `npx expo export --platform web --output-dir dist-auth && node scripts/postbuild-web.mjs dist-auth && npx serve -s dist-auth -l ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
