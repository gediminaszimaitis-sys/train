import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ExerciseName } from '../domain/history';
import { normalizeSearch } from '../domain/numbers';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted } from './ui';
import { TextField } from './text-field';

const PAGE = 40;

/** Exercises with a search box (no Lithuanian letters needed; Hevy names find them too). 40 at a time. */
export function ExerciseSearch({ items, label, noneText, render }: { items: ExerciseName[]; label: string; noneText: string; render: (e: ExerciseName) => ReactNode }) {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const found = useMemo(() => {
    const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return items;
    return items.filter((e) => {
      const text = normalizeSearch([e.name, ...e.aliases].join(' \n '));
      return words.every((w) => text.includes(w));
    });
  }, [items, query]);
  return (
    <View style={styles.gap}>
      <TextField label={label} value={query} onChange={(q) => { setQuery(q); setShown(PAGE); }} />
      {found.length === 0 ? <Muted>{noneText}</Muted> : null}
      {found.slice(0, shown).map((e) => <View key={e.id}>{render(e)}</View>)}
      {found.length > shown ? <Btn label={lt.hist.showMore(Math.min(PAGE, found.length - shown))} onPress={() => setShown(shown + PAGE)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 } });
