import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { useTheme } from '@/theme/use-theme';
import { normalizeSearch } from '../domain/numbers';
import { isSetExercise, type ExerciseInfo } from '../domain/workout-edit';
import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import type { ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted, SectionTitle } from './ui';

/** The exercise list (the phone's copy at once, the server read at the same time) for adding an exercise to the workout. */
export function LivePicker({ onPick, onBack }: { onPick: (e: ExerciseInfo) => void; onBack: () => void }) {
  const { colors } = useTheme();
  const res = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = normalizeSearch(q.trim());
    return (res.data ?? [])
      .filter((e) => isSetExercise(e.kind))
      .filter((e) => normalizeSearch([e.name, ...e.aliases].join(' ')).includes(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'lt'));
  }, [res.data, q]);
  return (
    <View style={styles.root}>
      <Btn label={lt.workout.pickerBack} icon="chevron-back" onPress={onBack} style={styles.back} />
      <SectionTitle>{lt.workout.pickerAddTitle}</SectionTitle>
      <TextInput
        accessibilityLabel={lt.workout.pickerSearch}
        aria-label={lt.workout.pickerSearch}
        value={q}
        onChangeText={setQ}
        placeholder={lt.workout.pickerSearch}
        placeholderTextColor={colors.textMuted}
        style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <Muted>{lt.workout.pickerSearchHint}</Muted>
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'noConnection' || res.phase === 'error' ? (
        <View style={styles.empty}>
          <Text accessibilityRole="alert" style={[styles.emptyTitle, { color: colors.text }]}>{'⚠ ' + lt.live.pickerNoConn}</Text>
          <Btn label={lt.live.pickerRetry} onPress={res.refresh} />
        </View>
      ) : null}
      {res.phase === 'ready' && list.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{lt.workout.pickerEmpty}</Text>
          <Muted>{lt.workout.pickerEmptyHint}</Muted>
        </View>
      ) : null}
      {list.map((e) => (
        <Btn key={e.id} label={e.name} accessibilityLabel={e.name} onPress={() => onPick({ id: e.id, name: e.name, kind: e.kind, loadKind: e.loadKind })} style={styles.item} size={56} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  back: { alignSelf: 'flex-start' },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  item: { justifyContent: 'flex-start', alignItems: 'center' },
  empty: { alignItems: 'center', gap: 4, padding: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '600' },
});
