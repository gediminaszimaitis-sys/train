import { useState } from 'react';
import { View } from 'react-native';

import { useAuthOptional } from '../data/auth';
import { useChangeQueueOptional } from '../data/change-queue';
import { useWorkoutsOptional } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

/** Shown only when the app is connected to a database. */
export function AccountSection() {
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
        {auth.email && auth.email.includes('@') ? <Text>{lt.auth.signedInAs(auth.email)}</Text> : null}
        {auth.status === 'needsSignIn' ? (
          <>
            <Notice tone="error" variant="smallStrong" role="alert">{lt.auth.stateNeedsSignIn}</Notice>
            <Btn variant="primary" label={lt.auth.reloginButton} onPress={auth.openLogin} />
          </>
        ) : (
          <Notice tone="ok" variant="small">{lt.auth.stateSignedIn}</Notice>
        )}
        {confirm ? (
          <View style={{ gap: 8 }}>
            <Text variant="bodyStrong" accessibilityRole="header">{lt.auth.signOutTitle}</Text>
            <Muted>{lt.auth.signOutBody}</Muted>
            {unsent > 0 ? <Notice tone="error" variant="smallStrong" role="alert">{lt.auth.signOutUnsent(unsent)}</Notice> : null}
            {queued > 0 ? <Notice tone="error" variant="smallStrong" role="alert">{lt.queue.signOutWaiting(queued)}</Notice> : null}
            {ws?.active ? <Notice tone="error" variant="smallStrong" role="alert">{lt.auth.signOutActive}</Notice> : null}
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
