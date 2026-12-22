import { useState } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useAuthOptional } from '../data/auth';
import { useChangeQueueOptional } from '../data/change-queue';
import { useWorkoutsOptional } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

/** Shown only when the app is connected to a database. */
export function AccountSection() {
  const { colors } = useTheme();
  const auth = useAuthOptional();
  const [confirm, setConfirm] = useState(false);
  const ws = useWorkoutsOptional();
  const unsent = ws?.unsent.length ?? 0;
  const queued = useChangeQueueOptional()?.doc.entries.length ?? 0;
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
        {confirm ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{lt.auth.signOutTitle}</Text>
            <Muted>{lt.auth.signOutBody}</Muted>
            {unsent > 0 ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '600' }}>{'⚠ ' + lt.auth.signOutUnsent(unsent)}</Text> : null}
            {queued > 0 ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '600' }}>{'⚠ ' + lt.queue.signOutWaiting(queued)}</Text> : null}
            {ws?.active ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '600' }}>{'⚠ ' + lt.auth.signOutActive}</Text> : null}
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
