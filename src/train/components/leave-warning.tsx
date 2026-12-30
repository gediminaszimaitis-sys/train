import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { useUnsaved } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** Shown over everything while the owner is about to leave a screen with unsaved changes. */
export function LeaveWarning() {
  const tok = useTokens();
  const g = useUnsaved();
  if (!g.warning) return null;
  return (
    <View accessibilityRole="alert" style={[styles.box, { backgroundColor: tok.color.surface, borderColor: tok.state.error.text }]}>
      <Notice tone="unclear" variant="bodyStrong">{lt.leave.title}</Notice>
      <Text tone="textMuted">{lt.leave.body}</Text>
      <Btn label={lt.leave.stay} variant="primary" onPress={g.stay} />
      <Btn label={lt.leave.go} onPress={g.confirmLeave} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { margin: 8, padding: 12, borderWidth: 2, borderRadius: 12, gap: 8 },
});
