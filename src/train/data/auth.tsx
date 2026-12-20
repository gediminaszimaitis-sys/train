import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { localStore } from '@/platform/local-store';
import { onOnline } from '@/platform/network';
import {
  checkResult,
  classifySignInError,
  hasUsableStoredSession,
  startStatus,
  statusAfterCheck,
  statusAfterEvent,
  type AuthStatus,
  type SignInProblem,
} from '../domain/auth';
import { clearAllCopies } from './history-cache';
import { forgetUserId, rememberUserId } from './last-user';
import { getSupabase, SESSION_KEY } from './supabase';

/** Remembers that the owner signed in on this phone, so the app opens with no connection. */
export const SIGNED_IN_MARK = 'train.auth.signedIn';

type Api = {
  status: AuthStatus;
  email: string | null;
  /** Whether the sign-in screen is open on top of the app (only used when the owner must sign in again). */
  loginOpen: boolean;
  openLogin: () => void;
  closeLogin: () => void;
  signIn: (email: string, password: string) => Promise<SignInProblem | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Api | null>(null);

function initialStatus(): AuthStatus {
  return startStatus({
    configured: getSupabase() !== null,
    hasStoredSession: hasUsableStoredSession(authStorage.getItem(SESSION_KEY)),
    sawSignIn: authStorage.getItem(SIGNED_IN_MARK) !== null,
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Decided at once from what is saved on the phone. The session is then checked in the background.
  const [status, setStatus] = useState<AuthStatus>(initialStatus);
  const [email, setEmail] = useState<string | null>(authStorage.getItem(SIGNED_IN_MARK));
  const [loginOpen, setLoginOpen] = useState(false);
  const statusRef = useRef(status);

  const apply = useCallback((next: AuthStatus) => {
    statusRef.current = next;
    setStatus(next);
    if (next !== 'needsSignIn') setLoginOpen(false);
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let alive = true;

    const check = async () => {
      try {
        // May take long without a connection (the library retries); nothing waits for it.
        const { data, error } = await supabase.auth.getSession();
        if (!alive) return;
        if (data.session) {
          rememberUserId(data.session.user.id);
          authStorage.setItem(SIGNED_IN_MARK, data.session.user.email ?? '1');
          setEmail(data.session.user.email ?? null);
        }
        apply(statusAfterCheck(statusRef.current, checkResult({ session: data.session, error })));
      } catch {
        // A thrown error is a failed request, not a refused session.
      }
    };

    // Subscribe first, so that a sign-out during the first check is not missed.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user.id && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) rememberUserId(session.user.id);
      if (session?.user.email && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        authStorage.setItem(SIGNED_IN_MARK, session.user.email);
        setEmail(session.user.email);
      }
      apply(statusAfterEvent(statusRef.current, event, !!session));
    });

    if (statusRef.current !== 'signedOut') void check();
    // Connection is back: look at the session again; the library refreshes an old token by itself.
    const stopOnline = onOnline(() => {
      if (statusRef.current !== 'signedOut') void check();
    });
    return () => {
      alive = false;
      stopOnline();
      sub.subscription.unsubscribe();
    };
  }, [apply]);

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
    forgetUserId(); // only the owner's own sign-out: the phone no longer shows this user's workouts
    setEmail(null);
    apply('signedOut');
    // Local sign-out even without a connection: the session is dropped on this phone.
    await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    // The phone's copies of the owner's data (history, opened workouts, exercises) do not stay for the next person.
    // After the session is gone, so a read that is still on its way finds nobody signed in and writes nothing.
    await clearAllCopies(localStore).catch(() => {});
  }, [apply]);

  const openLogin = useCallback(() => setLoginOpen(true), []);
  const closeLogin = useCallback(() => setLoginOpen(false), []);

  const api = useMemo(
    () => ({ status, email, loginOpen, openLogin, closeLogin, signIn, signOut }),
    [status, email, loginOpen, openLogin, closeLogin, signIn, signOut],
  );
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
