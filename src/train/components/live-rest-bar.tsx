import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { isDone, secondsLeft } from '../domain/rest-state';
import { formatClock } from '../domain/rest-timer';
import { useRest } from '../data/rest-timer';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { useNow } from './use-now';

/**
 * The rest timer, above the scrolling part of the workout screen: it stays in view while scrolling and takes its own room,
 * so it never covers a set. Counts to a fixed end time.
 */
export function LiveRestBar() {
  const { colors } = useTheme();
  const r = useRest();
  const rest = r.rest;
  const now = useNow(rest !== null);
  if (!rest) return null;
  const done = isDone(rest, now);
  const left = secondsLeft(rest, now);
  return (
    <View role="timer" aria-label={lt.workout.restLabel} style={[styles.bar, { backgroundColor: colors.surface, borderColor: done ? colors.primary : colors.border }]}>
      {done ? (
        <Text accessibilityLiveRegion="polite" style={[styles.doneText, { color: colors.text }]}>{'✓ ' + lt.workout.restDone}</Text>
      ) : (
        <View style={styles.text}>
          <Text style={[styles.sub, { color: colors.textMuted }]}>{lt.workout.restLabel}</Text>
          <Text style={[styles.clock, { color: colors.text }]}>{formatClock(left)}</Text>
        </View>
      )}
      {!done ? <Btn label={lt.workout.restMinus} accessibilityLabel={lt.workout.restAdjustDown} onPress={() => r.adjust(-15)} /> : null}
      {!done ? <Btn label={lt.workout.restPlus} accessibilityLabel={lt.workout.restAdjustUp} onPress={() => r.adjust(15)} /> : null}
      <Btn label={done ? lt.workout.rpeClose : lt.workout.restSkip} accessibilityLabel={done ? lt.workout.rpeClose : lt.workout.restSkipLabel} onPress={r.skip} variant={done ? 'primary' : 'secondary'} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 2, paddingHorizontal: 12, paddingVertical: 6 },
  text: { width: 64 },
  clock: { fontSize: 24, fontWeight: '700' },
  sub: { fontSize: 12 },
  doneText: { flex: 1, fontSize: 16, fontWeight: '700' },
});
