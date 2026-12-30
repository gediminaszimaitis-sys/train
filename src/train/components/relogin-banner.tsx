import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { useAuthOptional } from '../data/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { Notice } from '@/components/notice';

/** Shown while the server does not accept this phone's sign-in. The app itself keeps working. */
export function ReloginBanner() {
  const tok = useTokens();
  const auth = useAuthOptional();
  if (!auth || auth.status !== 'needsSignIn') return null;
  return (
    <View role="alert" accessibilityRole="alert" style={[styles.box, { backgroundColor: tok.color.surface, borderColor: tok.state.error.text }]}>
      <Notice tone="unclear" variant="smallStrong">{lt.auth.reloginBanner}</Notice>
      <Btn variant="primary" label={lt.auth.reloginButton} onPress={auth.openLogin} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 8, gap: 6, borderBottomWidth: 2 },
});
