import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Notice } from '@/components/notice';
import { Text } from '@/components/text';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTokens } from '@/theme/theme-override';

import { useProgress } from '../data/use-progress';
import { exerciseStats, setLineOf, type ExerciseSession } from '../domain/exercise-stats';
import { formatDecimal } from '../domain/numbers';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted, SectionTitle } from './ui';

const L = lt.card.stats;

function SessionRow({ s, kind, loadKind, onOpen }: { s: ExerciseSession; kind: 'strength' | 'time'; loadKind: string; onOpen: () => void }) {
  const tok = useTokens();
  const name = s.name ?? L.workoutFallback;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L.historyOpen(s.localDate, name)}
      onPress={onOpen}
      testID={`history-row-${s.localDate}`}
      style={({ pressed }) => [styles.row, { borderColor: tok.color.lineStrong, backgroundColor: pressed ? tok.color.lineStrong : tok.color.surface }]}
    >
      <Text variant="bodyStrong">{`${s.localDate} · ${name}`}</Text>
      {s.isRecord ? <Text variant="smallStrong">{lt.progress.record}</Text> : null}
      {s.sets.map((x, i) => {
        const typed = x.type === 'normal' ? null : lt.setTypes[x.type];
        const rpe = x.rpe !== null ? lt.progress.rpe(formatDecimal(x.rpe)) : null;
        return <Text key={i}>{`${i + 1}. ${[setLineOf(x, kind, loadKind), typed, rpe].filter(Boolean).join(' · ')}`}</Text>;
      })}
      {s.tonnage !== null ? <Muted>{L.tonnage(formatDecimal(s.tonnage))}</Muted> : null}
    </Pressable>
  );
}

/** "Istorija": every finished workout that had this exercise, newest first, with its sets; a tap opens the whole workout. */
export function ExerciseHistory({ exerciseId, onOpenWorkout }: { exerciseId: string; onOpenWorkout: (workoutId: string) => void }) {
  const res = useProgress();
  const stats = useMemo(() => (res.workouts ? exerciseStats(res.workouts, exerciseId) : null), [res.workouts, exerciseId]);
  if (res.phase === 'loading' && !res.workouts) return <ScreenState kind="loading" />;
  if (!res.workouts) {
    return (
      <View style={styles.gap} testID="exercise-history-error">
        <Notice tone="unclear" variant="bodyStrong" role="alert">{L.noConnection}</Notice>
        <Btn label={L.retry} onPress={res.refresh} />
      </View>
    );
  }
  return (
    <View style={styles.gap} testID="exercise-history">
      <SectionTitle>{L.historyTitle}</SectionTitle>
      {res.fromPhone || res.refreshFailed ? <Muted>{L.fromPhone}</Muted> : null}
      {stats ? (
        <>
          <Muted>{L.historyHint}</Muted>
          {stats.sessions.map((s) => <SessionRow key={s.workoutId} s={s} kind={stats.kind} loadKind={stats.loadKind} onOpen={() => onOpenWorkout(s.workoutId)} />)}
        </>
      ) : (
        <Muted>{L.historyNone}</Muted>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  row: { minHeight: 56, borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
});
