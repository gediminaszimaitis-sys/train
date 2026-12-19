import { UnsentWorkouts } from '@/train/components/unsent-workouts';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/use-theme';
import { ROUTINES } from '@/train/data/sketch-data';
import { getSupabase } from '@/train/data/supabase';
import { TodayRoutines } from '@/train/components/today-routines';
import { useSketch } from '@/train/data/sketch-store';
import { cardioMetric, CardioForm } from '@/train/components/cardio-form';
import { previewState } from '@/train/components/state-preview';
import { Btn, Card, Muted, SectionTitle, SketchBadge } from '@/train/components/ui';
import { formatDecimal } from '@/train/domain/numbers';
import { trainLt as lt } from '@/train/i18n/lt';

export default function TodayScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const s = useSketch();
  const [cardioOpen, setCardioOpen] = useState(false);
  const draft = s.state.draft;
  const running = draft !== null && draft.status !== 'done';
  const preview = previewState('today');
  const connected = getSupabase() !== null;

  const start = (routineId: string | null) => {
    s.start(routineId);
    router.navigate('/train/treniruote');
  };

  return (
    <Screen title={lt.screens.today.title}>
      {preview ?? (
        connected ? (
          <>
            <UnsentWorkouts />
            <TodayRoutines />
            <View style={[styles.trial, { borderColor: colors.textMuted }]}>
              <Text accessibilityRole="header" style={[styles.h, { color: colors.text }]}>{lt.trial.cardTitle}</Text>
              <SketchBadge text={lt.trial.cardBody} />
              {running ? (
                <>
                  <Text style={[styles.line, { color: colors.text }]}>{`${lt.today.runningTitle}: ${draft.name}`}</Text>
                  <Btn label={lt.today.resume} variant="primary" onPress={() => router.navigate('/train/treniruote')} />
                </>
              ) : (
                <Btn label={lt.trial.start} variant="primary" size={56} onPress={() => start(ROUTINES[0].id)} />
              )}
            </View>
          </>
        ) : (
        <>
          <SketchBadge text={lt.sketch.badge} />
          {running ? (
            <Card label={lt.today.runningTitle}>
              <Text style={[styles.h, { color: colors.text }]}>{`${lt.today.runningTitle}: ${draft.name}`}</Text>
              <Btn label={lt.today.resume} variant="primary" onPress={() => router.navigate('/train/treniruote')} />
              <Muted>{lt.today.finishFirst}</Muted>
            </Card>
          ) : (
            <View style={styles.gap}>
              <SectionTitle>{lt.today.startTitle}</SectionTitle>
              {ROUTINES.map((r) => (
                <Btn
                  key={r.id}
                  label={`${r.name} · ${lt.today.routineSub(r.items.length)}`}
                  accessibilityLabel={r.name}
                  variant="primary"
                  size={56}
                  onPress={() => start(r.id)}
                />
              ))}
              <Btn label={lt.today.startEmpty} size={56} onPress={() => start(null)} />
            </View>
          )}

          <SectionTitle>{lt.today.cardioTitle}</SectionTitle>
          <Btn
            label={cardioOpen ? lt.today.cardioClose : lt.today.cardioOpen}
            icon={cardioOpen ? 'chevron-up' : 'bicycle-outline'}
            onPress={() => setCardioOpen((o) => !o)}
          />
          {cardioOpen ? <CardioForm /> : null}
          {s.state.cardio.length > 0 ? (
            <Card label={lt.today.cardioDoneTitle}>
              <Text style={[styles.h, { color: colors.text }]}>{lt.today.cardioDoneTitle}</Text>
              {s.state.cardio.map((c) => (
                <Text key={c.id} style={[styles.line, { color: colors.text }]}>
                  {[
                    lt.cardioKinds[c.kind],
                    lt.cardioTypes[c.type].toLowerCase(),
                    `${c.minutes} ${lt.units.min}`,
                    c.distanceKm === null ? null : `${formatDecimal(c.distanceKm)} ${lt.units.km}`,
                    cardioMetric(c.kind, c.minutes, c.distanceKm),
                    c.avgHr === null ? null : `${c.avgHr} ${lt.units.bpm}`,
                    c.rpe === null ? null : `RPE ${c.rpe}`,
                  ].filter(Boolean).join(' · ')}
                </Text>
              ))}
            </Card>
          ) : null}
        </>
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  trial: { borderWidth: 2, borderStyle: 'dashed', borderRadius: 12, padding: 12, gap: 8 },
  h: { fontSize: 17, fontWeight: '700' },
  line: { fontSize: 15 },
});
