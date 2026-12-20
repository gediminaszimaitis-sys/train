/** Native builds: no rest sound yet and no device preferences (they stay in memory). Nothing here ever throws. */
const mem = new Map<string, string>();

/** Called from a touch (ticking a set): the browser only lets sound start after one. */
export function prepareSound(): void {}
/** A short double beep. Silent when the device cannot play it. */
export function playBeep(): void {}
export function readPref(key: string): string | null {
  return mem.get(key) ?? null;
}
export function writePref(key: string, value: string): void {
  mem.set(key, value);
}
