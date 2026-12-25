import { defineConfig } from '@playwright/test';

const PORT = 8081;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  projects: [
    { name: 'chromium' },
    // WebKit (Safari's engine) runs the phone-storage tests where it is installed: in CI, and wherever TRAIN_WEBKIT=1.
    ...(process.env.TRAIN_WEBKIT ? [{ name: 'webkit', testMatch: /storage\.spec\.ts|storage-diagnosis\.spec\.ts|storage-tick-diagnosis\.spec\.ts|first-open\.spec\.ts|pwa\.spec\.ts/, use: { browserName: 'webkit' as const, launchOptions: {} } }] : []),
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    trace: 'off',
    launchOptions: {
      // Pre-installed browser in the cloud sandbox; in CI the default browser is used.
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    },
  },
  webServer: {
    command: `npm run build:web && npx serve -s dist -l ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { EXPO_PUBLIC_TEST_HARNESS: '1' },
    timeout: 240_000,
  },
});
