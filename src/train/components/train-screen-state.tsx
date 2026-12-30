import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { ScreenState } from '@/components/screen-state';
import { Text } from '@/components/text';
import { lt } from '@/i18n/lt';
import { SPACE } from '@/theme/shapes';
import { useTokens } from '@/theme/theme-override';
import { StyleSheet, View } from 'react-native';

type Props =
  | { kind: 'loading' }
  /** `info`: a short error code (never a message) and whether the database is just missing a newer migration. */
  | { kind: 'error'; onRetry?: () => void; info?: { code: string | null; dbMissing: boolean } }
  /** No connection and nothing on the phone to show. `hint` says what is missing (default: the general one). */
  | { kind: 'offline'; hint?: string; onRetry?: () => void }
  /** `icon="klaida"`: the empty state is a problem (no permission, must sign in): error icon and colour. */
  | { kind: 'empty'; title: string; hint: string; icon?: IconName };

/**
 * TRAIN's states of a screen without data: loading, error (with a short code), offline and empty. The shared `ScreenState` (the same file as in EAT)
 * draws the plain ones; the error code and "no connection" are TRAIN's and use the same pieces (Icon, Text, Button, Notice).
 */
export function TrainScreenState(props: Props) {
  const t = useTokens();

  if (props.kind === 'loading') return <ScreenState kind="loading" />;
  if (props.kind === 'empty') return <ScreenState kind="empty" title={props.title} hint={props.hint} icon={props.icon} />;
  if (props.kind === 'error' && !props.info?.code && !props.info?.dbMissing) return <ScreenState kind="error" onRetry={props.onRetry} />;

  if (props.kind === 'error') {
    const info = props.info;
    return (
      <View style={styles.box} accessibilityRole="alert">
        <Icon name="klaida" size={32} color={t.state.error.text} />
        <Text variant="h2" tone="error" style={styles.center}>
          {info?.dbMissing ? lt.states.dbOutdatedTitle : lt.states.errorTitle}
        </Text>
        <Text tone="textMuted" style={styles.center}>
          {info?.dbMissing ? lt.states.dbOutdatedHint : lt.states.errorHint}
        </Text>
        {info?.code ? (
          <Text variant="small" tone="textMuted" style={styles.center}>
            {lt.states.errorCode(info.code)}
          </Text>
        ) : null}
        {props.onRetry ? <Button label={lt.states.retry} onPress={props.onRetry} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.box} accessibilityRole="alert">
      <Icon name="klaida" size={32} color={t.state.error.text} />
      <Text variant="h2" tone="error" style={styles.center}>
        {lt.states.offlineTitle}
      </Text>
      <Text tone="textMuted" style={styles.center}>
        {props.hint ?? lt.states.offlineHint}
      </Text>
      {props.onRetry ? <Button label={lt.states.retry} onPress={props.onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: SPACE.sm, padding: SPACE.lg },
  center: { textAlign: 'center' },
});
