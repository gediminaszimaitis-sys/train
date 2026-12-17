/** Shared by the native stub and the browser implementation (kept apart: `./capabilities` resolves to the .web file in the browser). */
export type CheckStatus = 'ok' | 'fail' | 'unsupported';
export type CheckResult = { status: CheckStatus; detail: string };
export type CheckId =
  | 'secure'
  | 'standalone'
  | 'serviceWorker'
  | 'localStorage'
  | 'indexedDb'
  | 'persist'
  | 'wakeLock'
  | 'audio'
  | 'online';

export const CHECK_IDS: CheckId[] = ['secure', 'standalone', 'serviceWorker', 'localStorage', 'indexedDb', 'persist', 'wakeLock', 'audio', 'online'];
