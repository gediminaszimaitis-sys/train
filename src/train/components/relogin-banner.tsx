import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useAuthOptional } from '../data/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';

/** Shown while the server does not accept this phone's sign-in. The app itself keeps working. */
export function ReloginBanner() {
  const { colors } = useTheme();
  const auth = useAuthOptional();
  if (!auth || auth.status !== 'needsSignIn') return null;
  return (
    <View role="alert" accessibilityRole="alert" style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.danger }]}>
      <Text style={[styles.text, { color: colors.text }]}>{'⚠ ' + lt.auth.reloginBanner}</Text>
      <Btn variant="primary" label={lt.auth.reloginButton} onPress={auth.openLogin} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 8, gap: 6, borderBottomWidth: 2 },
  text: { fontSize: 15, fontWeight: '600' },
});
