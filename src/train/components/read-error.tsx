import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useAuthOptional } from '../data/auth';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { View } from 'react-native';

type Props = { onRetry: () => void; info?: { code: string | null; dbMissing: boolean } };

/**
 * A server read failed with no phone copy to show. When the server no longer accepts this phone's sign-in, that is not
 * "something went wrong": the owner is told to sign in again (the data on the phone is safe).
 */
export function ReadError({ onRetry, info }: Props) {
  const auth = useAuthOptional();
  if (auth?.status === 'needsSignIn') {
    return (
      <View style={{ gap: 4 }}>
        <ScreenState kind="empty" title={lt.auth.readNeedsSignInTitle} hint={lt.auth.readNeedsSignInHint} icon="klaida" />
        <Btn variant="primary" label={lt.auth.reloginButton} onPress={auth.openLogin} />
      </View>
    );
  }
  return <ScreenState kind="error" onRetry={onRetry} info={info} />;
}
