import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Text, type TextVariant } from '@/components/text';
import { RADII, SPACE } from '@/theme/shapes';
import { useTokens } from '@/theme/theme-override';
import { typeStyle } from '@/theme/typography';
import { useCustomFonts } from '@/theme/use-font-gate';
import { GlyphIcon, type GlyphName } from '@/train/components/train-icon';

/** Workout screen buttons are at least 48 px (CLAUDE.md). */
export const WORKOUT_TOUCH = 48;

type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain';
  size?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  icon?: GlyphName;
  style?: StyleProp<ViewStyle>;
  grow?: boolean;
};

/**
 * TRAIN's button: the look of the shared `Button` (lime main button with dark words, a framed secondary one, a plain one), but it keeps the
 * size, `style` and `grow` that the TRAIN screens lay out with. Never below 44 px; the workout screens ask for 48.
 */
export function Btn({ label, onPress, variant = 'secondary', size = WORKOUT_TOUCH, disabled, accessibilityLabel, icon, style, grow }: BtnProps) {
  const tok = useTokens();
  const primary = variant === 'primary';
  const box =
    variant === 'primary'
      ? { backgroundColor: tok.color.accent, borderColor: tok.color.accent, borderWidth: 0 }
      : variant === 'secondary'
        ? { backgroundColor: tok.color.surface, borderColor: tok.color.lineStrong, borderWidth: 1.5 }
        : { backgroundColor: 'transparent', borderColor: 'transparent', borderWidth: 0 };
  const fg = primary ? tok.color.onAccent : tok.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, { minHeight: Math.max(size, 44), minWidth: Math.max(size, 44) }, box, disabled ? styles.off : null, grow ? { flexGrow: 1 } : null, style]}
    >
      {icon ? <GlyphIcon name={icon} size={20} color={fg} /> : null}
      <Text variant="label" tone={primary ? 'onAccent' : 'text'} style={[styles.btnText, primary ? styles.caps : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

type ChipProps = { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string; minWidth?: number };

/** Selection is shown by a check mark, a thicker dark frame, bold words and a soft lime fill: shape and weight, not colour alone. */
export function Chip({ label, selected, onPress, accessibilityLabel, minWidth = WORKOUT_TOUCH }: ChipProps) {
  const tok = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      style={[
        styles.chip,
        { minWidth },
        selected
          ? { backgroundColor: tok.color.accentSoft, borderColor: tok.color.primary, borderWidth: 2.5 }
          : { backgroundColor: tok.color.surface, borderColor: tok.color.lineStrong, borderWidth: 1.5 },
      ]}
    >
      {selected ? <Icon name="varnele" size={16} color={tok.color.primary} /> : null}
      <Text variant={selected ? 'numberStrong' : 'number'} style={styles.chipText}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Card({ children, style, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; label?: string }) {
  const tok = useTokens();
  return (
    <View
      role={label ? 'group' : undefined}
      aria-label={label}
      style={[styles.card, { backgroundColor: tok.color.surface, borderColor: tok.color.line }, style]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="h2" accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Muted({ children, style, variant = 'small' }: { children: ReactNode; style?: StyleProp<ViewStyle>; variant?: TextVariant }) {
  return (
    <Text variant={variant} tone="textMuted" style={style as object}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md,
    borderRadius: RADII.button,
  },
  off: { opacity: 0.5 },
  btnText: { flexShrink: 1, textAlign: 'center' },
  caps: { textTransform: 'uppercase' },
  chip: {
    minHeight: WORKOUT_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.md,
    borderRadius: RADII.button,
    maxWidth: '100%',
  },
  chipText: { flexShrink: 1 },
  card: { borderWidth: 1, borderRadius: RADII.card, padding: SPACE.md, gap: SPACE.sm },
});

/** The text style of a raw text input (the shared fonts, or the system font while they are not there): `useInputType('body')`. */
export function useInputType(variant: 'body' | 'bodyStrong' | 'numberLarge' = 'body') {
  return typeStyle(variant, useCustomFonts());
}
