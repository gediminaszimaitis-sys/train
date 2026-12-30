import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { formatDecimal, parseDecimal } from '../domain/numbers';
import { WORKOUT_TOUCH, useInputType } from './ui';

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
  /** `emptied`: the text was empty when the field was left (the shown value then returns to the stored one). */
  onBlur?: (emptied: boolean) => void;
  /**
   * Two-touch mode (set rows). Until `selected`, a transparent cover takes the touch: the first touch only calls
   * `onSelect` and the real input gets no focus, so no keyboard. Once selected the cover is gone, so the second touch
   * lands directly on the real input; iPhone only opens the keyboard from a touch on the input itself.
   */
  selected?: boolean;
  onSelect?: () => void;
  /** Spoken name of the cover while the field is not selected. */
  selectLabel?: string;
};

/** Accepts both "62,5" and "62.5". Unknown stays null, never 0. */
export function NumberField({ value, placeholder = null, onChange, label, max = 1000, width = 60, height = WORKOUT_TOUCH, integer = false, onFocus, onBlur, selected = false, onSelect, selectLabel }: Props) {
  const tok = useTokens();
  const inputType = useInputType('bodyStrong');
  const [text, setText] = useState(formatDecimal(value));

  // Follow outside changes (the − / + buttons) but do not fight typing like "62,".
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (parseDecimal(text) !== value && !(value === null && text.trim() === '')) setText(formatDecimal(value));
  }

  const twoTouch = onSelect !== undefined;
  const covered = twoTouch && !selected;

  const input = (
    <TextInput
      accessibilityLabel={label}
      aria-label={label}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      placeholder={formatDecimal(placeholder)}
      placeholderTextColor={tok.color.textMuted}
      selectTextOnFocus
      pointerEvents={covered ? 'none' : 'auto'}
      onChangeText={(t) => {
        if (integer && !/^\d*$/.test(t)) return;
        setText(t);
        if (t.trim() === '') return onChange(null);
        const n = parseDecimal(t);
        if (n !== null && n <= max) onChange(n);
      }}
      onFocus={onFocus}
      onBlur={() => {
        onBlur?.(text.trim() === '');
        setText(formatDecimal(value));
      }}
      style={[
        styles.input,
        inputType,
        { width, height, color: tok.color.text, borderColor: selected ? tok.color.primary : tok.color.lineStrong, borderWidth: selected ? 3 : 1, backgroundColor: tok.color.bg },
      ]}
    />
  );
  if (!twoTouch) return input;
  return (
    <View style={{ width, height }}>
      {input}
      {covered ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectLabel ?? label}
          onPress={() => {
            // A field that still has the keyboard open must let go of it: the bar moves, the keyboard does not follow.
            Keyboard.dismiss();
            onSelect?.();
          }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, textAlign: 'center', paddingHorizontal: 2 },
});
