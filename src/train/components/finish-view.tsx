import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useSketch } from '../data/sketch-store';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';

const SESSION_RPE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Overall session RPE (1-10) is asked when finishing. It is not the average of set RPEs. */
export function FinishView() {
  const { colors } = useTheme();
  const s = useSketch();
  const d = s.state.draft;
  if (!d) return null;
  return (
    <View style={styles.root}>
      <SectionTitle>{lt.workout.finishTitle}</SectionTitle>
      {s.undone > 0 ? (
        <Card>
          <Text accessibilityRole="alert" style={[styles.warn, { color: colors.text }]}>{'⚠ ' + lt.workout.finishUndone(s.undone)}</Text>
        </Card>
      ) : null}
      <Card label={lt.workout.finishRpeTitle}>
        <Text style={[styles.h, { color: colors.text }]}>{lt.workout.finishRpeTitle}</Text>
        <Muted>{lt.workout.finishRpeHint}</Muted>
        <View style={styles.wrap}>
          {SESSION_RPE.map((v) => (
            <Chip key={v} label={String(v)} accessibilityLabel={`${lt.workout.summaryRpe} ${v}`} selected={d.sessionRpe === v} onPress={() => s.setSessionRpe(v)} />
          ))}
          <Chip label={lt.workout.finishRpeSkip} selected={d.sessionRpe === null} onPress={() => s.setSessionRpe(null)} />
        </View>
      </Card>
      <TextInput
        accessibilityLabel={lt.workout.finishNote}
        aria-label={lt.workout.finishNote}
        value={d.note}
        onChangeText={s.setSessionNote}
        placeholder={lt.workout.finishNotePlaceholder}
        placeholderTextColor={colors.textMuted}
        multiline
        style={[styles.note, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <Btn label={lt.workout.finishConfirm} variant="primary" onPress={s.finish} />
      <Btn label={lt.workout.finishBack} onPress={s.cancelFinish} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  warn: { fontSize: 15 },
  h: { fontSize: 16, fontWeight: '600' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  note: { minHeight: 72, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16, textAlignVertical: 'top' },
});
