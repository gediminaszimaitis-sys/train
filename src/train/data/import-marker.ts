import { useSyncExternalStore } from 'react';

import { authStorage } from '@/platform/auth-storage';

/**
 * A note on this phone that a Hevy import was started and not finished. The app reads it the moment it opens (no
 * network), so the owner sees "import unfinished" at once, even offline. The server's import row is the truth; the
 * import screen removes the note when the server says there is nothing unfinished.
 */
export const IMPORT_MARKER_KEY = 'train.import.running';
export type ImportMarker = { id: string; planned: number };

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: ImportMarker | null } | null = null;

function parse(raw: string | null): ImportMarker | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ImportMarker>;
    return typeof v.id === 'string' ? { id: v.id, planned: typeof v.planned === 'number' ? v.planned : 0 } : null;
  } catch {
    return null;
  }
}

export function getImportMarker(): ImportMarker | null {
  const raw = authStorage.getItem(IMPORT_MARKER_KEY);
  if (!cache || cache.raw !== raw) cache = { raw, value: parse(raw) };
  return cache.value;
}
export function setImportMarker(m: ImportMarker): void {
  authStorage.setItem(IMPORT_MARKER_KEY, JSON.stringify(m));
  listeners.forEach((l) => l());
}
export function clearImportMarker(): void {
  authStorage.removeItem(IMPORT_MARKER_KEY);
  listeners.forEach((l) => l());
}
export function useImportMarker(): ImportMarker | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getImportMarker,
    () => null,
  );
}
