export type SignInProblem = 'email' | 'password' | 'invalid' | 'offline' | 'error';

/** Checks the form before asking the server. Returns the first problem, or null. */
export function validateSignIn(email: string, password: string): 'email' | 'password' | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'email';
  if (password.length === 0) return 'password';
  return null;
}

/** Maps what the server or the network said to something the owner can act on. */
export function classifySignInError(error: { status?: number; name?: string; code?: string } | null | undefined): SignInProblem {
  if (!error) return 'error';
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status === undefined) return 'offline';
  if (error.code === 'invalid_credentials' || error.status === 400 || error.status === 401) return 'invalid';
  return 'error';
}

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'notConfigured';

/**
 * Decides what to show at start. A saved "has signed in" mark keeps the app open when the connection is missing:
 * being offline must never sign the owner out. Only an explicit sign-out, or the server refusing the session, does.
 */
export function startStatus(input: { configured: boolean; hasSession: boolean; sawSignIn: boolean }): AuthStatus {
  if (!input.configured) return 'notConfigured';
  if (input.hasSession || input.sawSignIn) return 'signedIn';
  return 'signedOut';
}
