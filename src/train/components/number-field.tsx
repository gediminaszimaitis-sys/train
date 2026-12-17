import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatDecimal, parseDecimal } from '../domain/numbers';
import { WORKOUT_TOUCH } from './ui';

type Props = {
  value: number | null;
  /** Grey value shown until the owner enters or ticks something. */
  placeholder?: number | null;
  onChange: (v: number | null) => void;
  label: string;
  max?: number;
  width?: number;
  height?: number;
  /** Whole numbers only (reps): other characters are ignored. */
  integer?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
};

/** Accepts both "62,5" and "62.5". Unknown stays null, never 0. */
export function NumberField({ value, placeholder = null, onChange, label, max = 1000, width = 60, height = WORKOUT_TOUCH, integer = false, onFocus, onBlur }: Props) {
  const { colors } = useTheme();
  const [text, setText] = useState(formatDecimal(value));

  // Follow outside changes (the − / + buttons) but do not fight typing like "62,".
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (parseDecimal(text) !== value && !(value === null && text.trim() === '')) setText(formatDecimal(value));
  }

  return (
    <TextInput
      accessibilityLabel={label}
      aria-label={label}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      placeholder={formatDecimal(placeholder)}
      placeholderTextColor={colors.textMuted}
      selectTextOnFocus
      onChangeText={(t) => {
        if (integer && !/^\d*$/.test(t)) return;
        setText(t);
        if (t.trim() === '') return onChange(null);
        const n = parseDecimal(t);
        if (n !== null && n <= max) onChange(n);
      }}
      onFocus={onFocus}
      onBlur={() => {
        onBlur?.();
        setText(formatDecimal(value));
      }}
      style={[styles.input, { width, height, color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
    />
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, textAlign: 'center', fontSize: 17, fontWeight: '600', paddingHorizontal: 2 },
});
