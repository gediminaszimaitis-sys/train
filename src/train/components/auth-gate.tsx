import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { useAuth } from '../data/auth';
import { LoginScreen } from './login-screen';

/** Without a database configured the app stays in sketch mode; with one, only a signed-in owner sees the screens. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ScreenState kind="loading" />
      </View>
    );
  }
  if (status === 'signedOut') return <LoginScreen />;
  return <>{children}</>;
}
