import { useSyncExternalStore } from 'react';

import { readPref, writePref } from '@/platform/rest-signal';

/** Device settings for the workout: both on until the owner turns them off. Kept on this phone only. */
export type Prefs = { keepAwake: boolean; sound: boolean; /** Which name is the main one in exercise lists. */ nameLang: 'en' | 'lt' };
const DEFAULTS: Prefs = { keepAwake: true, sound: true, nameLang: 'en' };
const KEY = 'train.prefs.v1';
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Prefs } | null = null;

function read(): Prefs {
  const raw = readPref(KEY);
  if (cache && cache.raw === raw) return cache.value;
  let value: Prefs = DEFAULTS;
  try {
    const p = JSON.parse(raw ?? '{}') as Partial<Prefs>;
    value = { keepAwake: p.keepAwake !== false, sound: p.sound !== false, nameLang: p.nameLang === 'lt' ? 'lt' : 'en' };
  } catch {
    // unreadable: defaults
  }
  cache = { raw, value };
  return value;
}

export function setPrefs(patch: Partial<Prefs>): void {
  writePref(KEY, JSON.stringify({ ...read(), ...patch }));
  listeners.forEach((l) => l());
}

export const getPrefs = read;

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    read,
    () => (DEFAULTS),
  );
}
