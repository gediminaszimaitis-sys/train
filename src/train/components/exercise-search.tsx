import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { usePrefs } from '../data/prefs';
import { buildSearchIndex, ensureSearchText, searchNames } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Chip, Muted } from './ui';
import { TextField } from './text-field';

const PAGE = 30;

/**
 * Exercises with a search box (no Lithuanian letters needed; English, Lithuanian and Hevy names all find them).
 * Only 30 buttons are drawn at a time ("show more" adds the next 30), so the list stays as quick with 900 exercises as
 * with 60. Stretching and cardio are hidden until "show all" is chosen.
 */
export function ExerciseSearch({ items, label, noneText, render, hint, between }: {
  items: ExerciseName[];
  label: string;
  noneText: string;
  render: (e: ExerciseName, names: { main: string; sub: string | null }) => ReactNode;
  hint?: string;
  /** Shown between the search box and the list. */
  between?: ReactNode;
}) {
  const { nameLang } = usePrefs();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [showAll, setShowAll] = useState(false);
  const index = useMemo(() => buildSearchIndex(items, nameLang), [items, nameLang]);
  // the text to search is made a moment after the list is drawn, not while it opens
  useEffect(() => {
    const t = setTimeout(() => ensureSearchText(index), 100);
    return () => clearTimeout(t);
  }, [index]);
  const { found, hidden } = useMemo(() => searchNames(index, query, showAll), [index, query, showAll]);
  return (
    <View style={styles.gap}>
      <TextField label={label} value={query} onChange={(q) => { setQuery(q); setShown(PAGE); }} />
      {hint ? <Muted>{hint}</Muted> : null}
      {between}
      {found.length === 0 ? <Muted>{noneText}</Muted> : null}
      {found.slice(0, shown).map((e) => <View key={e.item.id}>{render(e.item, { main: e.main, sub: e.sub })}</View>)}
      {found.length > shown ? <Btn label={lt.hist.showMore(Math.min(PAGE, found.length - shown))} onPress={() => setShown(shown + PAGE)} /> : null}
      {hidden > 0 && !showAll ? <Muted>{lt.hist.hiddenMatches(hidden)}</Muted> : null}
      <Chip label={showAll ? lt.hist.hideSome : lt.hist.showAll} selected={showAll} onPress={() => { setShowAll(!showAll); setShown(PAGE); }} />
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 } });
