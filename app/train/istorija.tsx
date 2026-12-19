import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/use-theme';
import { exerciseById, HISTORY, type HistoryCardio, type HistoryItem, type HistoryWorkout } from '@/train/data/sketch-data';
import { cardioMetric } from '@/train/components/cardio-form';
import { previewState } from '@/train/components/state-preview';
import { Btn, Card, Muted, SectionTitle, SketchBadge } from '@/train/components/ui';
import { HistoryView } from '@/train/components/history-view';
import { getSupabase } from '@/train/data/supabase';
import { formatLastTime, isWorkingSet, sessionLoad } from '@/train/domain/metrics';
import { formatDecimal } from '@/train/domain/numbers';
import { trainLt as lt } from '@/train/i18n/lt';

function cardioLine(c: HistoryCardio): string {
  return [
    `${lt.cardioKinds[c.cardioKind]} (${lt.cardioTypes[c.cardioType].toLowerCase()})`,
    `${c.minutes} ${lt.units.min}`,
    `${formatDecimal(c.distanceKm)} ${lt.units.km}`,
    cardioMetric(c.cardioKind, c.minutes, c.distanceKm),
  ].filter(Boolean).join(' · ');
}

function Detail({ w, onBack }: { w: HistoryWorkout; onBack: () => void }) {
  const { colors } = useTheme();
  const load = sessionLoad(w.sessionRpe, w.minutes);
  return (
    <View style={styles.gap}>
      <Btn label={lt.history.back} icon="chevron-back" onPress={onBack} style={styles.back} />
      <Text accessibilityRole="header" style={[styles.h, { color: colors.text }]}>{`${w.name} · ${w.date}`}</Text>
      <Muted>
        {[
          `${lt.history.duration}: ${w.minutes} ${lt.units.min}`,
          `${lt.history.rpe}: ${w.sessionRpe === null ? lt.workout.summaryUnknown : formatDecimal(w.sessionRpe)}`,
          `${lt.history.load}: ${load === null ? lt.workout.summaryUnknown : formatDecimal(load)}`,
        ].join(' · ')}
      </Muted>
      {w.exercises.map((e) => (
        <Card key={e.exerciseId} label={exerciseById(e.exerciseId).nameLt}>
          <Text style={[styles.exName, { color: colors.text }]}>{exerciseById(e.exerciseId).nameLt}</Text>
          {e.sets.map((s, i) => (
            <Text key={i} style={[styles.line, { color: colors.text }]}>
              {`${i + 1}. ${s.weight === null ? '–' : formatDecimal(s.weight)} ${lt.units.kg} × ${s.reps ?? '–'} · ${s.rpe === null ? lt.workout.rpeNone : `RPE ${formatDecimal(s.rpe)}`}${isWorkingSet(s) ? '' : ` · ${lt.workout.warmupSuffix}`}`}
            </Text>
          ))}
          <Muted>{formatLastTime(e.sets, formatDecimal)}</Muted>
        </Card>
      ))}
    </View>
  );
}

function SketchHistory() {
  const { colors } = useTheme();
  const [openId, setOpenId] = useState<string | null>(null);
  const preview = previewState('history');
  const open = HISTORY.find((h): h is HistoryWorkout => h.id === openId && h.kind === 'strength');

  const row = (h: HistoryItem) =>
    h.kind === 'strength' ? (
      <Btn
        key={h.id}
        label={`${h.date} · ${h.name}\n${h.exercises.length} ${lt.today.routineSub(h.exercises.length).split(' ')[1]} · ${h.minutes} ${lt.units.min}`}
        accessibilityLabel={`${lt.history.open}: ${h.date} ${h.name}`}
        size={56}
        onPress={() => setOpenId(h.id)}
      />
    ) : (
      <Card key={h.id} label={`${h.date} ${lt.history.cardioSummary}`}>
        <Text style={[styles.exName, { color: colors.text }]}>{`${h.date} · ${lt.history.cardioSummary}`}</Text>
        <Text style={[styles.line, { color: colors.text }]}>{cardioLine(h)}</Text>
      </Card>
    );

  return (
    <Screen title={lt.screens.history.title}>
      {preview ??
        (open ? (
          <Detail w={open} onBack={() => setOpenId(null)} />
        ) : (
          <>
            <SketchBadge text={lt.sketch.badge} />
            <SectionTitle>{lt.history.listTitle}</SectionTitle>
            {HISTORY.map(row)}
            <Muted>{lt.history.importSoon}</Muted>
          </>
        ))}
    </Screen>
  );
}

/** Connected to a database: the real history, and none of the sketch's made-up workouts. Otherwise the sketch (public build). */
export default function HistoryScreen() {
  return getSupabase() ? <HistoryView /> : <SketchHistory />;
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 20, fontWeight: '700' },
  exName: { fontSize: 16, fontWeight: '600' },
  line: { fontSize: 15 },
});
