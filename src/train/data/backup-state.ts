import { useSyncExternalStore } from 'react';

import { readPref, writePref } from '@/platform/rest-signal';

/** When a data copy was last handed to the phone's Files/downloads, and until when the reminder is snoozed. This phone only. */
const KEY = 'train.backup.v1';
export type BackupState = { lastSavedAt: string | null; snoozedUntil: string | null };
const EMPTY: BackupState = { lastSavedAt: null, snoozedUntil: null };
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: BackupState } | null = null;

function read(): BackupState {
  const raw = readPref(KEY);
  if (cache && cache.raw === raw) return cache.value;
  let value = EMPTY;
  try {
    const p = JSON.parse(raw ?? '{}') as Partial<BackupState>;
    value = {
      lastSavedAt: typeof p.lastSavedAt === 'string' ? p.lastSavedAt : null,
      snoozedUntil: typeof p.snoozedUntil === 'string' ? p.snoozedUntil : null,
    };
  } catch {
    // unreadable: as if never saved (the reminder then shows, which is the safe side)
  }
  cache = { raw, value };
  return value;
}

export function setBackupState(patch: Partial<BackupState>): void {
  writePref(KEY, JSON.stringify({ ...read(), ...patch }));
  listeners.forEach((l) => l());
}

export function useBackupState(): BackupState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    read,
    () => EMPTY,
  );
}
