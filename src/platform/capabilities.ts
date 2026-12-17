/** Browser capability checks for the phone test screen. Native builds report "unsupported". */
import type { CheckId, CheckResult } from './capability-types';

export { CHECK_IDS } from './capability-types';
export type { CheckId, CheckResult, CheckStatus } from './capability-types';

const unsupported: CheckResult = { status: "unsupported", detail: "native" };

export async function runCheck(_id: CheckId): Promise<CheckResult> {
  return unsupported;
}
/** Schedules a short beep `afterS` seconds from now on the audio clock. */
export function scheduleBeep(_afterS: number): void {}
export function onVisibility(_listener: (hidden: boolean) => void): () => void {
  return () => {};
}
export function loadStored(): string | null {
  return null;
}
export function saveStored(_value: string): void {}
export async function copyText(_text: string): Promise<boolean> {
  return false;
}

/** Keeps the screen awake until `release()`. `onLost` runs if the phone ends it (e.g. the screen was locked or the app hidden). */
export async function acquireWakeLock(_onLost: () => void): Promise<{ status: CheckResult['status']; detail: string; release: () => void }> {
  return { status: 'unsupported', detail: 'native', release: () => {} };
}
