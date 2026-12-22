import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { lt } from '@/i18n/lt';
import { MIN_TOUCH, SPACING } from '@/theme/layout';
import { useTheme } from '@/theme/use-theme';

type Props =
  | { kind: 'loading' }
  /** `info`: a short error code (never a message) and whether the database is just missing a newer migration. */
  | { kind: 'error'; onRetry?: () => void; info?: { code: string | null; dbMissing: boolean } }
  /** No connection and nothing on the phone to show. `hint` says what is missing (default: the general one). */
  | { kind: 'offline'; hint?: string; onRetry?: () => void }
  | { kind: 'empty'; title: string; hint: string };

/** One place for the three non-data states every screen must have. */
export function ScreenState(props: Props) {
  const { colors } = useTheme();

  if (props.kind === 'loading') {
    return (
      <View style={styles.box} accessibilityRole="progressbar" accessibilityLabel={lt.states.loading}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.hint, { color: colors.textMuted }]}>{lt.states.loading}</Text>
      </View>
    );
  }

  if (props.kind === 'error') {
    return (
      <View style={styles.box} accessibilityRole="alert">
        <Text style={[styles.title, { color: colors.danger }]}>{'⚠ ' + (props.info?.dbMissing ? lt.states.dbOutdatedTitle : lt.states.errorTitle)}</Text>
        <Text style={[styles.hint, { color: colors.textMuted }]}>{props.info?.dbMissing ? lt.states.dbOutdatedHint : lt.states.errorHint}</Text>
        {props.info?.code ? <Text style={[styles.hint, { color: colors.textMuted }]}>{lt.states.errorCode(props.info.code)}</Text> : null}
        {props.onRetry ? (
          <Pressable
            accessibilityRole="button"
            onPress={props.onRetry}
            style={[styles.button, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{lt.states.retry}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (props.kind === 'offline') {
    return (
      <View style={styles.box} accessibilityRole="alert">
        <Text style={[styles.title, { color: colors.text }]}>{'⚠ ' + lt.states.offlineTitle}</Text>
        <Text style={[styles.hint, { color: colors.textMuted }]}>{props.hint ?? lt.states.offlineHint}</Text>
        {props.onRetry ? (
          <Pressable accessibilityRole="button" onPress={props.onRetry} style={[styles.button, { backgroundColor: colors.primary }]}>
            <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{lt.states.retry}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={[styles.title, { color: colors.text }]}>{props.title}</Text>
      <Text style={[styles.hint, { color: colors.textMuted }]}>{props.hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: SPACING.sm, padding: SPACING.lg },
  title: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
  hint: { fontSize: 15, textAlign: 'center' },
  button: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: 8,
    marginTop: SPACING.sm,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
});
