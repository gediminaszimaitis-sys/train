import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { useTheme } from '@/theme/use-theme';
import { EXERCISES, exerciseById, HISTORY_WORKOUTS, MUSCLE_ORDER, musclesOf, SKETCH_TODAY } from '@/train/data/sketch-data';
import { getSupabase } from '@/train/data/supabase';
import { previewState } from '@/train/components/state-preview';
import { Btn, Card, Chip, Muted, SectionTitle, SketchBadge } from '@/train/components/ui';
import { bestE1rm, weekStartOf, weeklyMuscleSets, isWorkingSet } from '@/train/domain/metrics';
import { formatDecimal } from '@/train/domain/numbers';
import { trainLt as lt } from '@/train/i18n/lt';

/** Sketch threshold: fewer working sets than this per week is shown as "atsilieka". Final rule: TR-2.1. */
const LAGGING_BELOW = 6;
const CHART_HEIGHT = 120;

function addDays(date: string, days: number): string {
  const t = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + days));
  return t.toISOString().slice(0, 10);
}

function ExerciseChart({ exerciseId }: { exerciseId: string }) {
  const { colors } = useTheme();
  const points = HISTORY_WORKOUTS
    .slice()
    .reverse()
    .map((w) => ({ date: w.date, value: bestE1rm(w.exercises.find((e) => e.exerciseId === exerciseId)?.sets ?? []) }))
    .filter((p): p is { date: string; value: number } => p.value !== null);
  if (points.length === 0) return <ScreenState kind="empty" title={lt.progress.chartEmpty} hint={lt.progress.chartEmptyHint} />;
  const max = Math.max(...points.map((p) => p.value));
  const min = Math.min(...points.map((p) => p.value));
  const floor = Math.max(0, min * 0.8);
  return (
    <View>
      <Text style={[styles.h, { color: colors.text }]}>{lt.progress.chartTitle}</Text>
      <View style={styles.chart} accessibilityRole="image" accessibilityLabel={`${lt.progress.chartTitle}: ${points.map((p) => `${p.date} ${formatDecimal(p.value)}`).join(', ')}`}>
        {points.map((p) => (
          <View key={p.date} style={styles.col}>
            <Text style={[styles.val, { color: colors.text }]}>{formatDecimal(p.value)}</Text>
            <View style={[styles.bar, { height: Math.max(6, ((p.value - floor) / (max - floor || 1)) * CHART_HEIGHT), backgroundColor: colors.primary }]} />
            <Text style={[styles.date, { color: colors.textMuted }]}>{p.date.slice(5)}</Text>
          </View>
        ))}
      </View>
      <Muted style={styles.hint}>{lt.progress.chartHint}</Muted>
    </View>
  );
}

export default function ProgressScreen() {
  const { colors } = useTheme();
  const [exerciseId, setExerciseId] = useState('chest-press-machine');
  const [pickOpen, setPickOpen] = useState(false);
  const [week, setWeek] = useState<'this' | 'last'>('this');
  const preview = previewState('progress');

  const thisWeek = weekStartOf(SKETCH_TODAY);
  const weekStart = week === 'this' ? thisWeek : addDays(thisWeek, -7);
  const sets = useMemo(() => weeklyMuscleSets(HISTORY_WORKOUTS, weekStart, musclesOf), [weekStart]);
  const best = HISTORY_WORKOUTS.flatMap((w) => w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets))
    .filter(isWorkingSet)
    .reduce<{ weight: number; reps: number } | null>((b, s) => {
      if (s.weight === null || s.reps === null) return b;
      return !b || s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps) ? { weight: s.weight, reps: s.reps } : b;
    }, null);

  // Connected to the database the sketch charts are not shown: made-up graphs must not pass for the owner's progress (TR-2.1 makes real ones).
  if (getSupabase() && !preview) {
    return (
      <Screen title={lt.screens.progress.title}>
        <ScreenState kind="empty" title={lt.trial.progressTitle} hint={lt.trial.progressHint} />
      </Screen>
    );
  }

  return (
    <Screen title={lt.screens.progress.title}>
      {preview ?? (
        <>
          <SketchBadge text={lt.sketch.badge} />
          <SectionTitle>{lt.progress.exerciseTitle}</SectionTitle>
          <Btn
            label={`${lt.progress.pickExercise}: ${exerciseById(exerciseId).nameLt}`}
            accessibilityLabel={`${lt.progress.pickExercise}: ${exerciseById(exerciseId).nameLt}`}
            icon={pickOpen ? 'chevron-up' : 'chevron-down'}
            onPress={() => setPickOpen((o) => !o)}
          />
          {pickOpen ? (
            <View style={styles.wrap}>
              {EXERCISES.filter((e) => HISTORY_WORKOUTS.some((w) => w.exercises.some((x) => x.exerciseId === e.id))).map((e) => (
                <Chip key={e.id} label={e.nameLt} selected={exerciseId === e.id} onPress={() => { setExerciseId(e.id); setPickOpen(false); }} />
              ))}
            </View>
          ) : null}
          <Card label={exerciseById(exerciseId).nameLt}>
            <ExerciseChart exerciseId={exerciseId} />
            {best ? <Text style={[styles.line, { color: colors.text }]}>{`${lt.progress.best}: ${formatDecimal(best.weight)} ${lt.units.kg} × ${best.reps}`}</Text> : null}
          </Card>

          <SectionTitle>{lt.progress.weekTitle}</SectionTitle>
          <Muted>{lt.progress.weekHint}</Muted>
          <View style={styles.wrap}>
            <Chip label={lt.progress.thisWeek} selected={week === 'this'} onPress={() => setWeek('this')} />
            <Chip label={lt.progress.lastWeek} selected={week === 'last'} onPress={() => setWeek('last')} />
          </View>
          <Card label={lt.progress.weekTitle}>
            {MUSCLE_ORDER.map((m) => {
              const n = sets[m] ?? 0;
              const lagging = n < LAGGING_BELOW;
              return (
                <View key={m} style={styles.muscle} accessible accessibilityLabel={`${lt.muscles[m]}: ${formatDecimal(n)} ${lt.progress.sets}, ${lagging ? lt.progress.behind : lt.progress.ok}`}>
                  <View style={styles.muscleHead}>
                    <Text style={[styles.mName, { color: colors.text }]}>{lt.muscles[m]}</Text>
                    <Text style={[styles.mVal, { color: colors.text }]}>{`${formatDecimal(n)} · ${lagging ? '⚠ ' + lt.progress.behind : '✓ ' + lt.progress.ok}`}</Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.border }]}>
                    <View style={[styles.fill, { width: `${Math.min(100, (n / LAGGING_BELOW) * 100)}%`, backgroundColor: colors.primary }]} />
                  </View>
                </View>
              );
            })}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  h: { fontSize: 15, fontWeight: '600', marginBottom: 6 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: CHART_HEIGHT + 44, gap: 4 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  bar: { width: '70%', borderRadius: 4 },
  val: { fontSize: 11, fontWeight: '600' },
  date: { fontSize: 11 },
  line: { fontSize: 15 },
  hint: { marginTop: 8 },
  muscle: { gap: 4 },
  muscleHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  mName: { fontSize: 15, flexShrink: 1 },
  mVal: { fontSize: 14, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
