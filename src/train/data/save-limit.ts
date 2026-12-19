import { DataError } from './hevy-import-client';

/** A save that has no answer after this long is "unsure whether saved" (the same change id is sent again on retry). */
export const SAVE_MS = 15_000;

export function withSaveLimit<T>(work: Promise<T>, ms: number = SAVE_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new DataError('timeout', true)), ms);
    work.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
