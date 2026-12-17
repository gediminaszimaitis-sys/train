import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatClock, remainingSeconds } from '../domain/rest-timer';
import { useSketch } from '../data/sketch-store';
import { trainLt as lt } from '../i18n/lt';
import { useNow } from './use-now';
import { Btn } from './ui';

/** Sticky rest timer. Counts to a fixed end time, so it is right after the phone was locked. */
export function RestBar() {
  const { colors } = useTheme();
  const s = useSketch();
  const rest = s.state.rest;
  const now = useNow(!!rest);
  if (!rest) return null;
  const left = remainingSeconds(rest.endsAt, Math.max(now, rest.endsAt - rest.totalS * 1000));
  const done = left === 0;
  return (
    <View
      role="timer"
      aria-label={lt.workout.restLabel}
      style={[styles.bar, { backgroundColor: colors.surface, borderColor: done ? colors.primary : colors.border }]}
    >
      {done ? (
        <Text style={[styles.doneText, { color: colors.text }]}>{'✓ ' + lt.workout.restDone}</Text>
      ) : (
        <View style={styles.text}>
          <Text style={[styles.sub, { color: colors.textMuted }]}>{lt.workout.restLabel}</Text>
          <Text style={[styles.clock, { color: colors.text }]}>{formatClock(left)}</Text>
        </View>
      )}
      {!done ? <Btn label={lt.workout.restMinus} accessibilityLabel={lt.workout.restAdjustDown} onPress={() => s.adjustRest(-15)} /> : null}
      {!done ? <Btn label={lt.workout.restPlus} accessibilityLabel={lt.workout.restAdjustUp} onPress={() => s.adjustRest(15)} /> : null}
      <Btn label={done ? lt.workout.rpeClose : lt.workout.restSkip} accessibilityLabel={done ? lt.workout.rpeClose : lt.workout.restSkipLabel} onPress={s.skipRest} variant={done ? 'primary' : 'secondary'} />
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
