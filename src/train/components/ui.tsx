import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { SPACING } from '@/theme/layout';
import { useTheme } from '@/theme/use-theme';

/** Workout screen buttons are at least 48 px (CLAUDE.md). */
export const WORKOUT_TOUCH = 48;

type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain';
  size?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  grow?: boolean;
};

export function Btn({ label, onPress, variant = 'secondary', size = WORKOUT_TOUCH, disabled, accessibilityLabel, icon, style, grow }: BtnProps) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.surface : 'transparent';
  const fg = variant === 'primary' ? colors.onPrimary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        { minHeight: size, minWidth: size, backgroundColor: bg, borderColor: variant === 'primary' ? colors.primary : colors.border, opacity: disabled ? 0.5 : 1 },
        grow ? { flexGrow: 1 } : null,
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

type ChipProps = { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string; minWidth?: number };

/** Selection is shown by a check mark and a filled background, not by colour alone. */
export function Chip({ label, selected, onPress, accessibilityLabel, minWidth = WORKOUT_TOUCH }: ChipProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      style={[
        styles.chip,
        { minWidth, backgroundColor: selected ? colors.primary : colors.surface, borderColor: selected ? colors.primary : colors.border },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.text }]}>{(selected ? '✓ ' : '') + label}</Text>
    </Pressable>
  );
}

export function Card({ children, style, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; label?: string }) {
  const { colors } = useTheme();
  return (
    <View
      role={label ? 'group' : undefined}
      aria-label={label}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.section, { color: colors.text }]}>
      {children}
    </Text>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <Text style={[styles.muted, { color: colors.textMuted }, style as object]}>{children}</Text>;
}

export function SketchBadge({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { borderColor: colors.border }]}>
      <Text style={[styles.badgeText, { color: colors.textMuted }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnText: { fontSize: 16, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  chip: {
    minHeight: WORKOUT_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 24,
    borderWidth: 1,
  },
  chipText: { fontSize: 15, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.sm + 4, gap: SPACING.sm },
  section: { fontSize: 18, fontWeight: '700' },
  muted: { fontSize: 14 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 12 },
});
