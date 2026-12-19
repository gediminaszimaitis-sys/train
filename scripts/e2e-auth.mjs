// Sign-in tests in a real browser against LOCAL Supabase (`npx supabase start` first). Not part of `npm run check`.
// Reads the local keys from `supabase status`, builds a separate copy of the site (dist-auth) with them and runs Playwright.
import { execFileSync, spawnSync } from 'node:child_process';

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const env = {
  ...process.env,
  EXPO_PUBLIC_TEST_HARNESS: '1', // the test-only storage screen (never set for the real build)
  EXPO_PUBLIC_SUPABASE_URL: status.API_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  // Used only by the test setup to create a throw-away fictional user; never built into the site.
  TRAIN_TEST_SUPABASE_SECRET_KEY: status.SECRET_KEY ?? status.SERVICE_ROLE_KEY,
};
const result = spawnSync('npx', ['playwright', 'test', '-c', 'playwright.auth.config.ts', ...process.argv.slice(2)], { stdio: 'inherit', env });
process.exit(result.status ?? 1);
