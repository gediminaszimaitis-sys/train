import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { isSetExercise, type ExerciseInfo } from '../domain/workout-edit';
import type { Resource } from '../data/use-cached-resource';
import type { ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { CUSTOM_TYPES, makeCustomExercise, nameProblem, type CustomType } from '../domain/custom-exercise';
import type { NewExercise } from '../domain/workout-record';
import { Btn, Chip, Muted, SectionTitle } from './ui';
import { ExerciseSearch } from './exercise-search';
import { AlternativesList } from './alternatives-list';

/** The exercise list (the phone's copy at once, the server read at the same time) for adding an exercise to the workout. */
export function LivePicker({ res, onPick, onCustom, onBack, extra = [], title = lt.workout.pickerAddTitle, hint, alternativesFor, withCardio = false }: {
  /** The exercise list, read by the workout screen (one read, not one more when the list opens). */
  res: Resource<ExerciseName[]>;
  onPick: (e: ExerciseInfo) => void;
  /** The owner's own new exercise (made here, kept on the phone until the workout is sent). */
  onCustom: (e: NewExercise) => void;
  onBack: () => void;
  /** Own exercises made on the phone that the server list does not have yet. */
  extra?: NewExercise[];
  title?: string;
  hint?: string;
  /** "Change exercise": the catalogue id of the exercise being replaced, to offer close ones first. */
  alternativesFor?: string;
  /** Adding to the workout: cardio exercises are offered too (a "Kardio" filter); they become cardio cards. */
  withCardio?: boolean;
}) {
  const { colors } = useTheme();
  const [customOpen, setCustomOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<CustomType>('weight');
  const [problem, setProblem] = useState<'empty' | 'long' | 'exists' | null>(null);
  const all = useMemo<ExerciseName[]>(() => {
    const known = new Set((res.data ?? []).map((e) => e.id));
    const pending = extra.filter((x) => !known.has(x.id)).map((x) => ({ id: x.id, name: x.name, kind: x.kind, loadKind: x.loadKind, stepKg: null, aliases: [] as string[] }));
    return [...(res.data ?? []), ...pending];
  }, [res.data, extra]);
  const items = useMemo(() => all.filter((e) => isSetExercise(e.kind) || (withCardio && e.kind === 'cardio')), [all, withCardio]);
  const addCustom = () => {
    const p = nameProblem(name, all.map((e) => e.name));
    setProblem(p);
    if (p === null) onCustom(makeCustomExercise(name, type));
  };
  return (
    <View style={styles.root}>
      <Btn label={lt.workout.pickerBack} icon="chevron-back" onPress={onBack} style={styles.back} />
      <SectionTitle>{title}</SectionTitle>
      {hint ? <Muted>{hint}</Muted> : null}
      <Btn label={lt.live.customOpen} icon="add-circle-outline" onPress={() => setCustomOpen((o) => !o)} />
      {customOpen ? (
        <View role="group" aria-label={lt.live.customTitle} style={[styles.custom, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <TextInput
            accessibilityLabel={lt.live.customName}
            aria-label={lt.live.customName}
            value={name}
            onChangeText={(t) => { setName(t); setProblem(null); }}
            placeholder={lt.live.customName}
            placeholderTextColor={colors.textMuted}
            maxLength={120}
            style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
          />
          <Muted>{lt.live.customType}</Muted>
          <View style={styles.wrap}>
            {CUSTOM_TYPES.map((t) => (
              <Chip key={t} label={lt.live.customTypes[t]} selected={type === t} onPress={() => setType(t)} />
            ))}
          </View>
          {problem ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.live.customProblem[problem]}</Text> : null}
          <Muted>{lt.live.customNote}</Muted>
          <Btn label={lt.live.customAdd} variant="primary" onPress={addCustom} />
        </View>
      ) : null}
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'noConnection' || res.phase === 'error' ? (
        <View style={styles.empty}>
          <Text accessibilityRole="alert" style={[styles.emptyTitle, { color: colors.text }]}>{'⚠ ' + lt.live.pickerNoConn}</Text>
          <Btn label={lt.live.pickerRetry} onPress={res.refresh} />
        </View>
      ) : null}
      {alternativesFor && res.phase === 'ready' ? (
        <AlternativesList
          exerciseId={alternativesFor}
          actionLabel={lt.alt.pick}
          onPick={(e) => onPick({ id: e.id, name: e.name, kind: e.kind, loadKind: e.loadKind })}
        />
      ) : null}
      {res.phase === 'ready' ? (
        <ExerciseSearch
          items={items}
          cardioFilter={withCardio}
          label={lt.workout.pickerSearch}
          hint={lt.workout.pickerSearchHint}
          noneText={lt.workout.pickerEmpty + '. ' + lt.workout.pickerEmptyHint}
          render={(e, n) => (
            <Btn label={n.sub ? `${n.main}\n${n.sub}` : n.main} accessibilityLabel={n.main} onPress={() => onPick({ id: e.id, name: e.name, kind: e.kind, loadKind: e.loadKind })} style={styles.item} size={56} />
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  back: { alignSelf: 'flex-start' },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  custom: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  item: { justifyContent: 'flex-start', alignItems: 'center' },
  empty: { alignItems: 'center', gap: 4, padding: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '600' },
});
