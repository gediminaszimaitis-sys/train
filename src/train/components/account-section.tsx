import { useState } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useAuthOptional } from '../data/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

/** Shown only when the app is connected to a database. */
export function AccountSection() {
  const { colors } = useTheme();
  const auth = useAuthOptional();
  const [confirm, setConfirm] = useState(false);
  if (!auth || (auth.status !== 'signedIn' && auth.status !== 'needsSignIn')) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle>{lt.auth.account}</SectionTitle>
      <Card label={lt.auth.account}>
        {auth.email && auth.email.includes('@') ? <Text style={{ color: colors.text, fontSize: 16 }}>{lt.auth.signedInAs(auth.email)}</Text> : null}
        {auth.status === 'needsSignIn' ? (
          <>
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '600' }}>{'⚠ ' + lt.auth.stateNeedsSignIn}</Text>
            <Btn variant="primary" label={lt.auth.reloginButton} onPress={auth.openLogin} />
          </>
        ) : (
          <Text style={{ color: colors.text, fontSize: 15 }}>{'✓ ' + lt.auth.stateSignedIn}</Text>
        )}
        <Muted>{lt.auth.sketchNote}</Muted>
        {confirm ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{lt.auth.signOutTitle}</Text>
            <Muted>{lt.auth.signOutBody}</Muted>
            <Btn label={lt.auth.signOutYes} onPress={() => void auth.signOut()} />
            <Btn label={lt.auth.signOutNo} onPress={() => setConfirm(false)} />
          </View>
        ) : (
          <Btn label={lt.auth.signOut} onPress={() => setConfirm(true)} />
        )}
      </Card>
    </View>
  );
}
