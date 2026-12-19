import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';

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
  const { colors } = useTheme();
  return (
    <View style={styles.box}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        aria-label={label}
        aria-invalid={!!error}
        value={value}
        editable={!disabled}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        inputMode={numeric ? 'decimal' : 'text'}
        style={[styles.input, { color: colors.text, borderColor: error ? colors.danger : colors.border, backgroundColor: colors.surface, opacity: disabled ? 0.6 : 1 }]}
      />
      {error ? <Text style={[styles.hint, { color: colors.danger }]}>{'⚠ ' + error}</Text> : hint ? <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  label: { fontSize: 15, fontWeight: '600' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  hint: { fontSize: 13 },
});
