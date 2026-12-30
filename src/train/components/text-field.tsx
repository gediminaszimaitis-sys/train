import { StyleSheet, TextInput, View } from 'react-native';
import { useInputType } from './ui';

import { useTokens } from '@/theme/theme-override';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  numeric?: boolean;
  disabled?: boolean;
};

/** A labelled text field, 48 px high. For numbers both "62,5" and "62.5" are accepted (the text is checked when saving). */
export function TextField({ label, value, onChange, placeholder, hint, error, numeric, disabled }: Props) {
  const tok = useTokens();
  const inputType = useInputType('body');
  return (
    <View style={styles.box}>
      <Text variant="smallStrong">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        aria-label={label}
        aria-invalid={!!error}
        value={value}
        editable={!disabled}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={tok.color.textMuted}
        inputMode={numeric ? 'decimal' : 'text'}
        style={[styles.input, inputType, { color: tok.color.text, borderColor: error ? tok.state.error.text : tok.color.lineStrong, backgroundColor: tok.color.surface, opacity: disabled ? 0.6 : 1 }]}
      />
      {error ? <Notice tone="error" variant="small">{error}</Notice> : hint ? <Text variant="small" tone="textMuted">{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
});
