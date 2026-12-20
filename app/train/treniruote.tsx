import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { SPACING } from '@/theme/layout';
import { useTheme } from '@/theme/use-theme';
import { Screen } from '@/components/screen';
import { getSupabase } from '@/train/data/supabase';
import { LiveRestBar } from '@/train/components/live-rest-bar';
import { LiveWorkoutView } from '@/train/components/live-workout-view';
import { useSketch } from '@/train/data/sketch-store';
import { formatClock } from '@/train/domain/rest-timer';
import { ExerciseCard } from '@/train/components/exercise-card';
import { ExercisePicker } from '@/train/components/exercise-picker';
import { FinishView } from '@/train/components/finish-view';
import { RestBar } from '@/train/components/rest-bar';
import { previewState } from '@/train/components/state-preview';
import { SummaryView } from '@/train/components/summary-view';
import { Btn, Card, Muted, SketchBadge } from '@/train/components/ui';
import { useNow } from '@/train/components/use-now';
import { trainLt as lt } from '@/train/i18n/lt';

type Picker = { mode: 'add' } | { mode: 'replace'; key: string; exerciseId: string } | null;

/** Signed in: the real workout, kept on the phone. Without a database the sketch below stays until the last PR. */
export default function WorkoutScreen() {
  if (getSupabase() !== null) {
    return (
      <View style={{ flex: 1 }}>
        <LiveRestBar />
        <Screen title={lt.screens.workout.title}>
          <LiveWorkoutView />
        </Screen>
      </View>
    );
  }
  return <SketchWorkoutScreen />;
}

function SketchWorkoutScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const s = useSketch();
  const d = s.state.draft;
  const [picker, setPicker] = useState<Picker>(null);
  /** Id of the workout whose cancel confirmation is open; a new workout never inherits it. */
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const now = useNow(d?.status === 'active');
  const confirmCancel = d !== null && cancelFor === d.id;
  const preview = previewState('workout');
  const doneCount = d ? d.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0) : 0;

  let body;
  if (preview) {
    body = preview;
  } else if (!d) {
    body = (
      <View style={styles.empty}>
        <ScreenState kind="empty" title={lt.screens.workout.emptyTitle} hint={lt.screens.workout.emptyHint} />
        <Btn label={lt.workout.startEmpty} variant="primary" onPress={() => s.start(null)} />
        <Btn label={lt.workout.toToday} onPress={() => router.navigate('/train')} />
      </View>
    );
  } else if (d.status === 'done') {
    body = (
      <SummaryView
        onClose={() => {
          s.discard();
          router.navigate('/train');
        }}
      />
    );
  } else if (d.status === 'finishing') {
    body = <FinishView />;
  } else if (confirmCancel) {
    body = (
      <Card label={lt.workout.cancelTitle}>
        <Text accessibilityRole="alert" style={[styles.title2, { color: colors.text }]}>{'⚠ ' + lt.workout.cancelTitle}</Text>
        <Muted>{lt.workout.cancelBody(doneCount)}</Muted>
        <Btn
          label={lt.workout.cancelYes}
          onPress={() => {
            setCancelFor(null);
            s.discard();
            router.navigate('/train');
          }}
        />
        <Btn label={lt.workout.cancelNo} variant="primary" onPress={() => setCancelFor(null)} />
      </Card>
    );
  } else if (picker) {
    body = (
      <ExercisePicker
        mode={picker.mode}
        currentId={picker.mode === 'replace' ? picker.exerciseId : undefined}
        onBack={() => setPicker(null)}
        onPick={(id) => {
          if (picker.mode === 'add') s.addExercise(id);
          else s.replaceExercise(picker.key, id);
          setPicker(null);
        }}
      />
    );
  } else {
    body = (
      <>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{d.name}</Text>
          <Muted>{lt.trial.mark}</Muted>
          <Muted>{`${lt.workout.elapsed} ${formatClock(Math.floor((now - d.startedAt) / 1000))}`}</Muted>
          <SketchBadge text={lt.sketch.badge} />
        </View>
        {d.exercises.map((e, i) => (
          <ExerciseCard
            key={e.key}
            exercise={e}
            index={i}
            count={d.exercises.length}
            onReplace={() => setPicker({ mode: 'replace', key: e.key, exerciseId: e.exerciseId })}
          />
        ))}
        <Btn label={lt.workout.addExercise} onPress={() => setPicker({ mode: 'add' })} />
        <Btn label={lt.workout.finish} variant="primary" onPress={s.requestFinish} />
        <Btn label={lt.workout.cancel} variant="plain" onPress={() => setCancelFor(d.id)} />
      </>
    );
  }

  const showTitle = !d || preview;
  return (
    <View style={[styles.root, { backgroundColor: colors.background, borderColor: colors.textMuted }]}>
      {/* Outside the scrolling part: the warning stays in view while scrolling and after the workout is finished. */}
      <View style={[styles.trial, { backgroundColor: colors.surface, borderBottomColor: colors.textMuted }]}>
        <Text style={[styles.trialText, { color: colors.text }]}>{lt.trial.banner}</Text>
      </View>
      {d?.status === 'active' && !picker && !preview ? <RestBar /> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {showTitle ? (
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{lt.screens.workout.title}</Text>
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, borderWidth: 2, borderStyle: 'dashed' },
  trial: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1 },
  trialText: { fontSize: 14, fontWeight: '700' },
  content: { padding: 8, gap: SPACING.sm + 4 },
  title: { fontSize: 24, fontWeight: '700' },
  head: { gap: 4 },
  title2: { fontSize: 17, fontWeight: '700' },
  empty: { gap: SPACING.sm },
});
