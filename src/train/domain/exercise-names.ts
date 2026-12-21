import type { ExerciseName } from './history';
import { normalizeSearch } from './numbers';

/** Which name is the main one in lists: the English catalogue name or the Lithuanian one. */
export type NameLang = 'en' | 'lt';

/** Stretching and cardio are in the catalogue but out of the way until the owner asks for them. */
const HIDDEN = new Set(['stretching', 'cardio']);
export const isHiddenByDefault = (e: Pick<ExerciseName, 'category'>): boolean => e.category != null && HIDDEN.has(e.category);

/** The main name and (when it differs) the other language's name to show under it. */
export function displayNames(e: Pick<ExerciseName, 'name' | 'nameEn'>, lang: NameLang): { main: string; sub: string | null } {
  const en = e.nameEn?.trim() || null;
  const lt = e.name;
  if (lang === 'lt') return { main: lt, sub: en && en !== lt ? en : null };
  return { main: en ?? lt, sub: en && en !== lt ? lt : null };
}

export type SearchEntry = { item: ExerciseName; main: string; sub: string | null; /** The text to search; made when first needed (see ensureSearchText). */ text: string | null; key: string };
export type SearchIndex = { entries: SearchEntry[] };

/**
 * Built once per list and language, not on every key press: the text to search (both names and every other name the
 * exercise is known by, without Lithuanian letters) is made here, and the entries are sorted by the main name here.
 */
export function buildSearchIndex(items: ExerciseName[], lang: NameLang): SearchIndex {
  const entries = items.map((item) => {
    const { main, sub } = displayNames(item, lang);
    return { item, main, sub, text: null, key: normalizeSearch(main) };
  });
  // A plain comparison of the names without diacritics (č next to c): a locale collator takes ~10x longer for 900 names on a phone.
  entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.main < b.main ? -1 : a.main > b.main ? 1 : 0));
  return { entries };
}

/**
 * Makes the text to search of every entry (both names and all other names, without diacritics). Not done when the list opens:
 * the screen calls this a moment after it is drawn, and a search that comes earlier makes it itself.
 */
export function ensureSearchText(index: SearchIndex): void {
  for (const e of index.entries) {
    if (e.text === null) e.text = normalizeSearch([e.item.name, e.item.nameEn ?? '', ...e.item.aliases].join(' \n '));
  }
}

/** Every word of the query must be found. Hidden-by-default exercises are left out unless `showAll`; `hidden` counts the ones left out. */
export function searchNames(index: SearchIndex, query: string, showAll: boolean): { found: SearchEntry[]; hidden: number } {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length > 0) ensureSearchText(index);
  const found: SearchEntry[] = [];
  let hidden = 0;
  for (const e of index.entries) {
    if (words.length > 0 && !words.every((w) => e.text!.includes(w))) continue;
    if (!showAll && isHiddenByDefault(e.item)) hidden += 1;
    else found.push(e);
  }
  return { found, hidden };
}
