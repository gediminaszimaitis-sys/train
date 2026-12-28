import { useSyncExternalStore } from 'react';

import { readPref, writePref } from '@/platform/rest-signal';

/** Stall warnings the owner has dismissed ("Supratau"), kept on this phone only. A key holds the exercise's last workout, so a newer workout lets the warning come back. */
const KEY = 'train.stall.dismissed.v1';
const MAX = 300;
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: ReadonlySet<string> } | null = null;
const EMPTY: ReadonlySet<string> = new Set();

function read(): ReadonlySet<string> {
  const raw = readPref(KEY);
  if (cache && cache.raw === raw) return cache.value;
  let value: ReadonlySet<string> = EMPTY;
  try {
    const list = JSON.parse(raw ?? '[]') as unknown;
    if (Array.isArray(list)) value = new Set(list.filter((x): x is string => typeof x === 'string'));
  } catch {
    // unreadable: nothing dismissed
  }
  cache = { raw, value };
  return value;
}

export function dismissStall(key: string): void {
  const list = [...read().values(), key].filter((k, i, a) => a.indexOf(k) === i).slice(-MAX);
  writePref(KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export function useDismissedStalls(): ReadonlySet<string> {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, read, () => EMPTY);
}
