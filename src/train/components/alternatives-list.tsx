import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { loadExerciseNames } from '../data/history-client';
import { loadMuscleMap } from '../data/muscles-client';
import { usePrefs } from '../data/prefs';
import { useCachedResource } from '../data/use-cached-resource';
import { useExerciseOrder } from '../data/use-exercise-order';
import { rankAlternatives, type MuscleMap } from '../domain/alternatives';
import { displayNames } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted, SectionTitle } from './ui';

/**
 * Up to five close exercises with the reason for each ("same muscles, other equipment"). Worked out here from the catalogue
 * (domain/alternatives.ts), not by AI; nothing changes until one is chosen.
 */
export function AlternativesList({ exerciseId, onPick, actionLabel }: { exerciseId: string; onPick: (e: ExerciseName) => void; actionLabel: (name: string) => string }) {
  const { colors } = useTheme();
  const { nameLang } = usePrefs();
  const names = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const muscles = useCachedResource<MuscleMap>('muscles', loadMuscleMap);
  const order = useExerciseOrder();
  const list = useMemo(() => {
    const target = names.data?.find((e) => e.id === exerciseId);
    if (!names.data || !muscles.data) return null;
    return target ? rankAlternatives(target, names.data, muscles.data, order) : []; // an exercise made on the phone is not in the catalogue
  }, [names.data, muscles.data, order, exerciseId]);
  const failed = (names.phase === 'noConnection' || names.phase === 'error' || muscles.phase === 'noConnection' || muscles.phase === 'error');
  return (
    <View style={styles.gap}>
      <SectionTitle>{lt.alt.title}</SectionTitle>
      <Muted>{lt.alt.hint}</Muted>
      {list === null && !failed ? <Muted>{lt.alt.loading}</Muted> : null}
      {list === null && failed ? (
        <View style={styles.gap}>
          <Text accessibilityRole="alert" style={{ color: colors.text, fontWeight: '700' }}>{'⚠ ' + lt.alt.noConnection}</Text>
          <Btn label={lt.alt.retry} onPress={() => { names.refresh(); muscles.refresh(); }} />
        </View>
      ) : null}
      {list !== null && list.length === 0 ? <Muted>{lt.alt.none}</Muted> : null}
      {list?.map((a) => {
        const n = displayNames(a.exercise, nameLang);
        return (
          <View key={a.exercise.id} style={styles.item}>
            <Btn label={n.sub ? `${n.main}\n${n.sub}` : n.main} accessibilityLabel={actionLabel(n.main)} size={56} onPress={() => onPick(a.exercise)} style={styles.btn} />
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>{lt.alt.reasons[a.reason] + (order?.lastDone.has(a.exercise.id) ? ` · ${lt.alt.done}` : '')}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 }, item: { gap: 2 }, btn: { justifyContent: 'flex-start' } });
