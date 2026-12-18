import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { classifySignInError, startStatus, type AuthStatus, type SignInProblem } from '../domain/auth';
import { getSupabase } from './supabase';

/** Remembers that the owner signed in on this phone, so the app opens with no connection. */
export const SIGNED_IN_MARK = 'train.auth.signedIn';

type Api = {
  status: AuthStatus;
  email: string | null;
  signIn: (email: string, password: string) => Promise<SignInProblem | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Api | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (getSupabase() ? 'loading' : 'notConfigured'));
  const [email, setEmail] = useState<string | null>(authStorage.getItem(SIGNED_IN_MARK));

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let alive = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        const session = data.session;
        if (session) {
          authStorage.setItem(SIGNED_IN_MARK, session.user.email ?? '1');
          setEmail(session.user.email ?? null);
        }
        setStatus(startStatus({ configured: true, hasSession: !!session, sawSignIn: authStorage.getItem(SIGNED_IN_MARK) !== null }));
      })
      .catch(() => {
        if (alive) setStatus(startStatus({ configured: true, hasSession: false, sawSignIn: authStorage.getItem(SIGNED_IN_MARK) !== null }));
      });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        authStorage.setItem(SIGNED_IN_MARK, session.user.email ?? '1');
        setEmail(session.user.email ?? null);
        setStatus('signedIn');
      } else if (event === 'SIGNED_OUT') {
        authStorage.removeItem(SIGNED_IN_MARK);
        setEmail(null);
        setStatus('signedOut');
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (mail: string, password: string): Promise<SignInProblem | null> => {
    const supabase = getSupabase();
    if (!supabase) return 'error';
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: mail.trim(), password });
      return error ? classifySignInError(error) : null;
    } catch {
      return 'offline';
    }
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    authStorage.removeItem(SIGNED_IN_MARK);
    setEmail(null);
    setStatus('signedOut');
    // Local sign-out even without a connection: the session is dropped on this phone.
    await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
  }, []);

  const api = useMemo(() => ({ status, email, signIn, signOut }), [status, email, signIn, signOut]);
  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): Api {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** For parts of the UI that also render without a provider (tests, previews): `null` means no account. */
export function useAuthOptional(): Api | null {
  return useContext(AuthContext);
}
