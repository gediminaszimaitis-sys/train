import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatDecimal } from '../domain/numbers';
import { formatLastTime } from '../domain/metrics';
import { DEFAULT_REST_S, formatClock, REST_STEP_S } from '../domain/rest-timer';
import { DEFAULT_WEIGHT_STEP_KG, shiftWeightStep } from '../domain/weight-step';
import type { DraftExercise } from '../domain/workout-draft';
import { exerciseById, lastTime } from '../data/sketch-data';
import { useSketch } from '../data/sketch-store';
import { trainLt as lt } from '../i18n/lt';
import { SetRow } from './set-row';
import { Btn, Card, Muted } from './ui';

type Props = { exercise: DraftExercise; index: number; count: number; onReplace: () => void };

export function ExerciseCard({ exercise, index, count, onReplace }: Props) {
  const { colors } = useTheme();
  const s = useSketch();
  const info = exerciseById(exercise.exerciseId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rpeFor, setRpeFor] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(exercise.note !== '');
  const restS = s.state.restByExercise[exercise.exerciseId] ?? DEFAULT_REST_S;
  const stepKg = s.state.stepByExercise[exercise.exerciseId] ?? DEFAULT_WEIGHT_STEP_KG;
  const last = formatLastTime(lastTime(exercise.exerciseId), formatDecimal);

  return (
    <Card label={info.nameLt} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>{info.nameLt}</Text>
          <Muted>{`${lt.workout.restLabel} ${formatClock(restS)} · ${info.loadKind === 'per_hand' ? lt.workout.weightPerHand : lt.workout.weightKg}`}</Muted>
        </View>
        <Btn label="" icon="ellipsis-horizontal" accessibilityLabel={`${lt.workout.menu}: ${info.nameLt}`} onPress={() => setMenuOpen((o) => !o)} />
      </View>
      <Muted>{last ? `${lt.workout.lastTime}: ${last}` : lt.workout.noLastTime}</Muted>

      {menuOpen ? (
        <View style={[styles.menu, { borderColor: colors.border, backgroundColor: colors.background }]} role="group" aria-label={lt.workout.menu}>
          <Btn label={lt.workout.menuReplace} icon="swap-horizontal-outline" onPress={() => { setMenuOpen(false); onReplace(); }} />
          <View style={styles.pair}>
            <Btn label={lt.workout.menuUp} icon="arrow-up" disabled={index === 0} onPress={() => s.move(exercise.key, -1)} grow />
            <Btn label={lt.workout.menuDown} icon="arrow-down" disabled={index === count - 1} onPress={() => s.move(exercise.key, 1)} grow />
          </View>
          <Btn label={lt.workout.menuNote} icon="create-outline" onPress={() => { setNoteOpen(true); setMenuOpen(false); }} />
          <View style={styles.restRow}>
            <Text style={[styles.restLabel, { color: colors.text }]}>{lt.workout.menuRest}</Text>
            <Btn label="−" accessibilityLabel={`${lt.settings.restMinus}: ${info.nameLt}`} onPress={() => s.setRest(exercise.exerciseId, restS - REST_STEP_S)} />
            <Text accessibilityLiveRegion="polite" style={[styles.restValue, { color: colors.text }]}>{formatClock(restS)}</Text>
            <Btn label="+" accessibilityLabel={`${lt.settings.restPlus}: ${info.nameLt}`} onPress={() => s.setRest(exercise.exerciseId, restS + REST_STEP_S)} />
          </View>
          <View style={styles.restRow}>
            <Text style={[styles.restLabel, { color: colors.text }]}>{lt.workout.menuStep}</Text>
            <Btn label="−" accessibilityLabel={`${lt.workout.stepMinus}: ${info.nameLt}`} onPress={() => s.setStep(exercise.exerciseId, shiftWeightStep(stepKg, -1))} />
            <Text accessibilityLiveRegion="polite" style={[styles.restValue, { color: colors.text, minWidth: 72 }]}>{`${formatDecimal(stepKg)} ${lt.units.kg}`}</Text>
            <Btn label="+" accessibilityLabel={`${lt.workout.stepPlus}: ${info.nameLt}`} onPress={() => s.setStep(exercise.exerciseId, shiftWeightStep(stepKg, 1))} />
          </View>
        </View>
      ) : null}

      {noteOpen ? (
        <TextInput
          accessibilityLabel={`${lt.workout.noteLabel}: ${info.nameLt}`}
          aria-label={`${lt.workout.noteLabel}: ${info.nameLt}`}
          value={exercise.note}
          onChangeText={(t) => s.setNote(exercise.key, t)}
          placeholder={lt.workout.notePlaceholder}
          placeholderTextColor={colors.textMuted}
          multiline
          style={[styles.note, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        />
      ) : null}

      {exercise.sets.map((set, i) => (
        <SetRow
          key={set.id}
          sets={exercise.sets}
          index={i}
          stepKg={stepKg}
          barField={s.state.bar?.setId === set.id ? s.state.bar.field : null}
          onOpenBar={(field) => s.openBar({ key: exercise.key, setId: set.id, field })}
          onChange={(patch) => s.updateSet(exercise.key, set.id, patch)}
          onToggle={() => s.toggleSet(exercise.key, set.id)}
          onRemove={() => s.removeSet(exercise.key, set.id)}
          onRepsEnter={() => s.rememberReps(exercise.key, set.id)}
          onRepsLeave={() => s.restoreReps(exercise.key, set.id)}
          rpeOpen={rpeFor === set.id}
          onRpeOpen={(open) => setRpeFor(open ? set.id : rpeFor === set.id ? null : rpeFor)}
        />
      ))}

      <Btn label={lt.workout.addSet} accessibilityLabel={`${lt.workout.addSet}: ${info.nameLt}`} onPress={() => s.addSet(exercise.key)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  headText: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: '700' },
  menu: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 8 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  restLabel: { fontSize: 15, flexGrow: 1 },
  restValue: { fontSize: 18, fontWeight: '700', minWidth: 48, textAlign: 'center' },
  note: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16, minHeight: 48 },
});
