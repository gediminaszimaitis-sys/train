import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatDecimal } from '../domain/numbers';
import { stallKey, STALL_RULES, type Stall } from '../domain/stall';
import { dismissStall } from '../data/stall-dismissed';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Muted } from './ui';

const kg = (v: number): string => formatDecimal(Math.round(v * 10) / 10);

/**
 * "The last three workouts of this exercise did not beat the one before." It says what the numbers show and what could be looked at;
 * it does not say why (no cause, no diagnosis) and does not change any weight. "Supratau" hides it until a newer workout of the exercise.
 */
export function StallNotice({ stall, name }: { stall: Stall; name: string }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" accessibilityLabel={lt.stall.region(name)} style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[styles.title, { color: colors.text }]}>{'⚠ ' + lt.stall.title(STALL_RULES.recent)}</Text>
      <Text style={{ color: colors.text }}>{lt.stall.body(kg(stall.bestRecent), kg(stall.before.value), stall.before.localDate)}</Text>
      <Text style={{ color: colors.text }}>{lt.stall.hint}</Text>
      <Muted>{lt.stall.rule(stall.ruleVersion)}</Muted>
      <Btn label={lt.stall.dismiss} accessibilityLabel={lt.stall.dismissLabel(name)} onPress={() => dismissStall(stallKey(stall))} style={styles.btn} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  title: { fontSize: 15, fontWeight: '700' },
  btn: { alignSelf: 'flex-start' },
});
