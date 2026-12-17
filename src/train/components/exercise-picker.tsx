import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { normalizeSearch } from '../domain/numbers';
import { EXERCISES, exerciseById } from '../data/sketch-data';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted, SectionTitle } from './ui';

type Props = { mode: 'add' | 'replace'; currentId?: string; onPick: (exerciseId: string) => void; onBack: () => void };

export function ExercisePicker({ mode, currentId, onPick, onBack }: Props) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = normalizeSearch(q.trim());
    return EXERCISES.filter((e) => normalizeSearch(e.nameLt).includes(n));
  }, [q]);

  return (
    <View style={styles.root}>
      <Btn label={lt.workout.pickerBack} icon="chevron-back" onPress={onBack} style={styles.back} />
      <SectionTitle>
        {mode === 'add' ? lt.workout.pickerAddTitle : `${lt.workout.pickerReplaceTitle}: ${exerciseById(currentId ?? '').nameLt}`}
      </SectionTitle>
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
      {list.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>{lt.workout.pickerEmpty}</Text>
          <Muted>{lt.workout.pickerEmptyHint}</Muted>
        </View>
      ) : (
        list.map((e) => (
          <Btn
            key={e.id}
            label={`${e.nameLt}\n${lt.muscles[e.muscles.primary]}`}
            accessibilityLabel={e.nameLt}
            onPress={() => onPick(e.id)}
            style={styles.item}
            size={56}
          />
        ))
      )}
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
