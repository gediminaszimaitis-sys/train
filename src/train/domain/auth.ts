export type SignInProblem = 'email' | 'password' | 'invalid' | 'offline' | 'error';

/** Checks the form before asking the server. Returns the first problem, or null. */
export function validateSignIn(email: string, password: string): 'email' | 'password' | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'email';
  if (password.length === 0) return 'password';
  return null;
}

type ErrorLike = { status?: number; name?: string; code?: string } | null | undefined;

/** A missing connection (as opposed to the server saying no). */
export function isNetworkError(error: ErrorLike): boolean {
  return !!error && (error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status === undefined);
}

/** Maps what the server or the network said to something the owner can act on. */
export function classifySignInError(error: ErrorLike): SignInProblem {
  if (!error) return 'error';
  if (isNetworkError(error)) return 'offline';
  if (error.code === 'invalid_credentials' || error.status === 400 || error.status === 401) return 'invalid';
  return 'error';
}

/**
 * signedIn: the session is (or is assumed to be) good. needsSignIn: the server refused the session or it is gone;
 * the app and the phone's data stay usable, but data cannot be sent until the owner signs in again.
 * signedOut: only the owner's own "Sign out", or a phone that never signed in.
 */
export type AuthStatus = 'signedOut' | 'signedIn' | 'needsSignIn' | 'notConfigured';

/** Decided at once from what is saved on the phone: no network request may delay opening the app. */
export function startStatus(input: { configured: boolean; hasStoredSession: boolean; sawSignIn: boolean }): AuthStatus {
  if (!input.configured) return 'notConfigured';
  return input.hasStoredSession || input.sawSignIn ? 'signedIn' : 'signedOut';
}

/** What the background session check found. A network error says nothing about the session. */
export type SessionCheck = 'session' | 'none' | 'network';

export function checkResult(result: { session: unknown; error: ErrorLike }): SessionCheck {
  if (result.session) return 'session';
  return isNetworkError(result.error) ? 'network' : 'none';
}

export function statusAfterCheck(prev: AuthStatus, check: SessionCheck): AuthStatus {
  if (prev === 'notConfigured' || prev === 'signedOut') return prev;
  if (check === 'session') return 'signedIn';
  if (check === 'none') return 'needsSignIn';
  return prev; // no connection: keep what we had
}

/** Auth events. Only the owner's own sign-out leads to the sign-in screen; a server-side sign-out asks to sign in again. */
export function statusAfterEvent(prev: AuthStatus, event: string, hasSession: boolean): AuthStatus {
  if (prev === 'notConfigured') return prev;
  if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') && hasSession) return 'signedIn';
  if (event === 'SIGNED_OUT') return prev === 'signedOut' ? prev : 'needsSignIn';
  return prev;
}

/** Reads the saved session without any network call. */
export function hasUsableStoredSession(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const v = JSON.parse(raw) as { refresh_token?: unknown };
    return typeof v.refresh_token === 'string' && v.refresh_token.length > 0;
  } catch {
    return false;
  }
}

/** The signed-in user's id from the saved session, read with no network call (also when the token has run out). */
export function storedUserId(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const id = (JSON.parse(raw) as { user?: { id?: unknown } }).user?.id;
    return typeof id === 'string' && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}
