import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { useAuth } from '../data/auth';
import { LoginScreen } from './login-screen';

/**
 * Without a database configured the app shows that nothing is connected. With one, a phone that never signed in sees the
 * sign-in screen. When the owner must sign in again, the app stays mounted (a workout is not interrupted) and the
 * sign-in screen only opens on top of it when asked for.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, loginOpen } = useAuth();
  const { colors } = useTheme();
  if (status === 'signedOut') return <LoginScreen />;
  return (
    <View style={styles.fill}>
      {children}
      {status === 'needsSignIn' && loginOpen ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
          <LoginScreen relogin />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
