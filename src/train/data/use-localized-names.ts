import { useMemo } from 'react';

import { displayNames } from '../domain/exercise-names';
import type { NameIndex } from '../domain/history';
import { usePrefs } from './prefs';

/**
 * The same exercises with `name` = the main name of the language chosen in Settings (English first or Lithuanian first),
 * for screens that only show names. Lists that search keep using the original index (it has both names).
 */
export function useLocalizedNames(names: NameIndex): NameIndex {
  const { nameLang } = usePrefs();
  return useMemo(() => new Map([...names].map(([id, e]) => [id, { ...e, name: displayNames(e, nameLang).main }])), [names, nameLang]);
}
