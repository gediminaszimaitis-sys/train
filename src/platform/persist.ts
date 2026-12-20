/** Asking the browser to keep the phone's data even when the device is short of space. Native builds keep it in files and need no asking. */
export type PersistResult = 'granted' | 'denied' | 'unsupported';

export async function requestPersist(): Promise<PersistResult> {
  return 'unsupported';
}
