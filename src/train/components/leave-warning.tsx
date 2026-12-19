import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useUnsaved } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';

/** Shown over everything while the owner is about to leave a screen with unsaved changes. */
export function LeaveWarning() {
  const { colors } = useTheme();
  const g = useUnsaved();
  if (!g.warning) return null;
  return (
    <View accessibilityRole="alert" style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.danger }]}>
      <Text style={[styles.title, { color: colors.text }]}>{'⚠ ' + lt.leave.title}</Text>
      <Text style={{ color: colors.textMuted }}>{lt.leave.body}</Text>
      <Btn label={lt.leave.stay} variant="primary" onPress={g.stay} />
      <Btn label={lt.leave.go} onPress={g.confirmLeave} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { margin: 8, padding: 12, borderWidth: 2, borderRadius: 12, gap: 8 },
  title: { fontSize: 17, fontWeight: '700' },
});
