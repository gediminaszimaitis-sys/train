import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/use-theme';
import { EXERCISES, exerciseById, ROUTINES } from '@/train/data/sketch-data';
import { useSketch } from '@/train/data/sketch-store';
import { DeviceSettings } from '@/train/components/device-settings';
import { BackupSection } from '@/train/components/backup-section';
import { getSupabase } from '@/train/data/supabase';
import { AccountSection } from '@/train/components/account-section';
import { CapabilityTest } from '@/train/components/capability-test';
import { previewState } from '@/train/components/state-preview';
import { Btn, Card, Muted, SectionTitle, SketchBadge } from '@/train/components/ui';
import { formatDecimal } from '@/train/domain/numbers';
import { DEFAULT_REST_S, formatClock, REST_STEP_S } from '@/train/domain/rest-timer';
import { DEFAULT_WEIGHT_STEP_KG, shiftWeightStep } from '@/train/domain/weight-step';
import { trainLt as lt } from '@/train/i18n/lt';

export default function SettingsScreen() {
  const { colors } = useTheme();
  const s = useSketch();
  const preview = previewState('settings');
  const router = useRouter();
  const connected = getSupabase() !== null;
  return (
    <Screen title={lt.screens.settings.title}>
      {preview ?? (
        <>
          {connected ? (
            <View style={{ gap: 10 }}>
              <SectionTitle>{lt.exset.title}</SectionTitle>
              <Btn label={lt.exset.open} icon="options-outline" onPress={() => router.navigate('/train/pratimai')} />
              <SectionTitle>{lt.rout.title}</SectionTitle>
              <Btn label={lt.rout.open} icon="list" onPress={() => router.navigate('/train/rutinos')} />
            </View>
          ) : (
            <>
            <SketchBadge text={lt.sketch.badge} />
            <SectionTitle>{lt.settings.restTitle}</SectionTitle>
            <Muted>{lt.settings.restHint}</Muted>
            <Muted>{lt.settings.stepHint}</Muted>
            {EXERCISES.map((e) => {
              const rest = s.state.restByExercise[e.id] ?? DEFAULT_REST_S;
              const step = s.state.stepByExercise[e.id] ?? DEFAULT_WEIGHT_STEP_KG;
              return (
                <Card key={e.id} label={e.nameLt}>
                  <Text style={[styles.name, { color: colors.text }]}>{e.nameLt}</Text>
                  <Text style={[styles.sub, { color: colors.textMuted }]}>{lt.workout.menuRest}</Text>
                  <View style={styles.row}>
                    <Btn label="−" accessibilityLabel={`${lt.settings.restMinus}: ${e.nameLt}`} onPress={() => s.setRest(e.id, rest - REST_STEP_S)} />
                    <Text accessibilityLiveRegion="polite" style={[styles.value, { color: colors.text }]}>
                      {formatClock(rest) + (rest === DEFAULT_REST_S ? ` (${lt.settings.restDefault})` : '')}
                    </Text>
                    <Btn label="+" accessibilityLabel={`${lt.settings.restPlus}: ${e.nameLt}`} onPress={() => s.setRest(e.id, rest + REST_STEP_S)} />
                  </View>
                  <Text style={[styles.sub, { color: colors.textMuted }]}>{lt.settings.stepTitle}</Text>
                  <View style={styles.row}>
                    <Btn label="−" accessibilityLabel={`${lt.workout.stepMinus}: ${e.nameLt}`} onPress={() => s.setStep(e.id, shiftWeightStep(step, -1))} />
                    <Text accessibilityLiveRegion="polite" style={[styles.value, { color: colors.text }]}>
                      {`${formatDecimal(step)} ${lt.units.kg}` + (step === DEFAULT_WEIGHT_STEP_KG ? ` (${lt.settings.restDefault})` : '')}
                    </Text>
                    <Btn label="+" accessibilityLabel={`${lt.workout.stepPlus}: ${e.nameLt}`} onPress={() => s.setStep(e.id, shiftWeightStep(step, 1))} />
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
            </>
          )}

          {connected ? <DeviceSettings /> : (
            <>
              <SectionTitle>{lt.settings.soundTitle}</SectionTitle>
              <Muted>{lt.settings.soundBody}</Muted>
            </>
          )}

          {getSupabase() ? (
            <View style={{ gap: 10 }}>
              <SectionTitle>{lt.hevy.title}</SectionTitle>
              <Card label={lt.hevy.title}>
                <Muted>{lt.hevy.settingsIntro}</Muted>
                <Btn variant="primary" label={lt.hevy.open} onPress={() => router.push('/train/importas')} />
              </Card>
              <BackupSection />
            </View>
          ) : null}

          <AccountSection />

          <CapabilityTest />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sub: { fontSize: 14 },
  value: { fontSize: 18, fontWeight: '700', flex: 1, textAlign: 'center' },
});
