import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { trainLt as lt } from '../i18n/lt';
import { formatDecimal } from '../domain/numbers';
import { Btn, Chip } from './ui';
import { Text } from '@/components/text';

/** RPE 6-10 in steps of 0.5 (SPEC). */
export const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

type Props = { value: number | null; onPick: (v: number | null) => void; onClose: () => void };

/** Offered for every set, never required: closing it without a choice keeps RPE `null`. */
export function RpePicker({ value, onPick, onClose }: Props) {
  const tok = useTokens();
  return (
    <View role="group" aria-label={lt.workout.rpePrompt} style={[styles.box, { borderColor: tok.color.lineStrong, backgroundColor: tok.color.bg }]}>
      <Text variant="small" tone="textMuted">{lt.workout.rpePrompt}</Text>
      <View style={styles.wrap}>
        {RPE_VALUES.map((v) => (
          <Chip
            key={v}
            label={formatDecimal(v)}
            accessibilityLabel={`RPE ${formatDecimal(v)}`}
            selected={value === v}
            onPress={() => {
              onPick(v);
              onClose();
            }}
          />
        ))}
      </View>
      <View style={styles.actions}>
        <Btn label={lt.workout.rpeClear} onPress={() => { onPick(null); onClose(); }} />
        <Btn label={lt.workout.rpeClose} variant="plain" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
