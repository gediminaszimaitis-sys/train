import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TrainIcon } from '@/train/components/train-icon';
import { useTokens } from '@/theme/theme-override';

import { usePrefs } from '../data/prefs';
import { useExerciseOrder } from '../data/use-exercise-order';
import { buildSearchIndex, ensureSearchText, searchNames, type SearchEntry } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Chip, Muted } from './ui';
import { useExerciseCard } from './exercise-card-host';
import { TextField } from './text-field';

const PAGE = 30;

/**
 * Exercises with a search box (no Lithuanian letters needed; English, Lithuanian and Hevy names all find them).
 * Only 30 buttons are drawn at a time ("show more" adds the next 30), so the list stays as quick with 900 exercises as
 * with 60. Stretching and cardio are hidden until "show all" is chosen.
 */
export function ExerciseSearch({ items, label, noneText, render, hint, between, showAllFirst = false, cardioFilter = false }: {
  items: ExerciseName[];
  label: string;
  noneText: string;
  render: (e: ExerciseName, names: { main: string; sub: string | null }) => ReactNode;
  hint?: string;
  /** Shown between the search box and the list. */
  between?: ReactNode;
  /** Nothing is hidden at first (the Hevy mapping must reach cardio and stretching too). */
  showAllFirst?: boolean;
  /** Adds a "Kardio" chip that leaves only cardio exercises (cardio is otherwise hidden until "show all"). */
  cardioFilter?: boolean;
}) {
  const { nameLang } = usePrefs();
  const order = useExerciseOrder();
  const card = useExerciseCard();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [showAll, setShowAll] = useState(showAllFirst);
  const [onlyCardio, setOnlyCardio] = useState(false);
  const listed = useMemo(() => (onlyCardio ? items.filter((e) => e.kind === 'cardio') : items), [items, onlyCardio]);
  const index = useMemo(() => buildSearchIndex(listed, nameLang), [listed, nameLang]);
  // the text to search is made a moment after the list is drawn, not while it opens
  useEffect(() => {
    const t = setTimeout(() => ensureSearchText(index), 100);
    return () => clearTimeout(t);
  }, [index]);
  const { found, hidden } = useMemo(() => searchNames(index, query, showAll || onlyCardio, order), [index, query, showAll, onlyCardio, order]);
  return (
    <View style={styles.gap}>
      <TextField label={label} value={query} onChange={(q) => { setQuery(q); setShown(PAGE); }} />
      {hint ? <Muted>{hint}</Muted> : null}
      {between}
      {found.length === 0 ? <Muted>{noneText}</Muted> : null}
      {found.slice(0, shown).map((e) => <Row key={e.item.id} entry={e} render={render} onCard={card.openCard} />)}
      {found.length > shown ? <Btn label={lt.hist.showMore(Math.min(PAGE, found.length - shown))} onPress={() => setShown(shown + PAGE)} /> : null}
      {hidden > 0 && !showAll && !onlyCardio ? <Muted>{lt.hist.hiddenMatches(hidden)}</Muted> : null}
      {cardioFilter ? <Chip label={lt.rout.cardioFilter} selected={onlyCardio} onPress={() => { setOnlyCardio(!onlyCardio); setShown(PAGE); }} /> : null}
      <Chip label={showAll ? lt.hist.hideSome : lt.hist.showAll} selected={showAll} onPress={() => { setShowAll(!showAll); setShown(PAGE); }} />
    </View>
  );
}

/** One result. Memoised: typing another letter redraws only the rows that are new in the list, not the whole page. */
const Row = memo(function Row({ entry, render, onCard }: { entry: SearchEntry; render: (e: ExerciseName, names: { main: string; sub: string | null }) => ReactNode; onCard: (id: string) => void }) {
  const tok = useTokens();
  return (
    <View style={styles.item}>
      <View style={styles.grow}>{render(entry.item, { main: entry.main, sub: entry.sub })}</View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lt.card.openLabel(entry.main)}
        onPress={() => onCard(entry.item.id)}
        style={[styles.info, { borderColor: tok.color.lineStrong, backgroundColor: tok.color.surface }]}
      >
        <TrainIcon name="informacija" size={22} color={tok.color.text} />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({ gap: { gap: 8 }, item: { flexDirection: 'row', alignItems: 'stretch', gap: 6 }, grow: { flex: 1 }, info: { width: 48, minHeight: 48, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' } });
