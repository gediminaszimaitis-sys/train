import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/use-theme';
import { EXERCISES, exerciseById, ROUTINES } from '@/train/data/sketch-data';
import { useSketch } from '@/train/data/sketch-store';
import { previewState } from '@/train/components/state-preview';
import { Btn, Card, Muted, SectionTitle, SketchBadge } from '@/train/components/ui';
import { DEFAULT_REST_S, formatClock, REST_STEP_S } from '@/train/domain/rest-timer';
import { trainLt as lt } from '@/train/i18n/lt';

export default function SettingsScreen() {
  const { colors } = useTheme();
  const s = useSketch();
  const preview = previewState('settings');
  return (
    <Screen title={lt.screens.settings.title}>
      {preview ?? (
        <>
          <SketchBadge text={lt.sketch.badge} />
          <SectionTitle>{lt.settings.restTitle}</SectionTitle>
          <Muted>{lt.settings.restHint}</Muted>
          {EXERCISES.map((e) => {
            const rest = s.state.restByExercise[e.id] ?? DEFAULT_REST_S;
            return (
              <Card key={e.id} label={e.nameLt}>
                <Text style={[styles.name, { color: colors.text }]}>{e.nameLt}</Text>
                <View style={styles.row}>
                  <Btn label="−" accessibilityLabel={`${lt.settings.restMinus}: ${e.nameLt}`} onPress={() => s.setRest(e.id, rest - REST_STEP_S)} />
                  <Text accessibilityLiveRegion="polite" style={[styles.value, { color: colors.text }]}>
                    {formatClock(rest) + (rest === DEFAULT_REST_S ? ` (${lt.settings.restDefault})` : '')}
                  </Text>
                  <Btn label="+" accessibilityLabel={`${lt.settings.restPlus}: ${e.nameLt}`} onPress={() => s.setRest(e.id, rest + REST_STEP_S)} />
                </View>
              </Card>
            );
          })}

          <SectionTitle>{lt.settings.routinesTitle}</SectionTitle>
          {ROUTINES.map((r) => (
            <Card key={r.id} label={r.name}>
              <Text style={[styles.name, { color: colors.text }]}>{`${r.name} · ${lt.settings.routineExercises(r.items.length)}`}</Text>
              {r.items.map((i) => <Muted key={i.exerciseId}>{`${exerciseById(i.exerciseId).nameLt} · ${i.sets}`}</Muted>)}
            </Card>
          ))}
          <Muted>{lt.settings.routinesHint}</Muted>

          <SectionTitle>{lt.settings.soundTitle}</SectionTitle>
          <Muted>{lt.settings.soundBody}</Muted>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  value: { fontSize: 18, fontWeight: '700', flex: 1, textAlign: 'center' },
});
