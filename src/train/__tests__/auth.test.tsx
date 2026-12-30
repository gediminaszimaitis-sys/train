import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { AuthGate } from '../components/auth-gate';
import { AuthProvider, SIGNED_IN_MARK, useAuth } from '../data/auth';
import { checkResult, classifySignInError, hasUsableStoredSession, startStatus, statusAfterCheck, statusAfterEvent, validateSignIn } from '../domain/auth';
import { trainLt as lt } from '../i18n/lt';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

describe('sign-in rules', () => {
  it('checks the form before asking the server', () => {
    expect(validateSignIn('', 'x')).toBe('email');
    expect(validateSignIn('ne-adresas', 'x')).toBe('email');
    expect(validateSignIn(' a@b.lt ', '')).toBe('password');
    expect(validateSignIn(' a@b.lt ', 'slaptazodis')).toBeNull();
  });

  it('tells a wrong password from a missing connection', () => {
    expect(classifySignInError({ status: 400, code: 'invalid_credentials' })).toBe('invalid');
    expect(classifySignInError({ name: 'AuthRetryableFetchError', status: 0 })).toBe('offline');
    expect(classifySignInError({ status: 500 })).toBe('error');
    expect(classifySignInError(null)).toBe('error');
  });

  it('opens at once from what is saved on the phone', () => {
    expect(startStatus({ configured: false, hasStoredSession: false, sawSignIn: false })).toBe('notConfigured');
    expect(startStatus({ configured: true, hasStoredSession: true, sawSignIn: false })).toBe('signedIn');
    expect(startStatus({ configured: true, hasStoredSession: false, sawSignIn: true })).toBe('signedIn');
    expect(startStatus({ configured: true, hasStoredSession: false, sawSignIn: false })).toBe('signedOut');
    expect(hasUsableStoredSession(null)).toBe(false);
    expect(hasUsableStoredSession('{broken')).toBe(false);
    expect(hasUsableStoredSession('{"refresh_token":"abc"}')).toBe(true);
  });

  it('a missing connection never changes the status; a refused or missing session asks to sign in again', () => {
    expect(checkResult({ session: null, error: { name: 'AuthRetryableFetchError', status: 0 } })).toBe('network');
    expect(checkResult({ session: null, error: { status: 400, code: 'refresh_token_not_found' } })).toBe('none');
    expect(checkResult({ session: null, error: null })).toBe('none');
    expect(checkResult({ session: {}, error: null })).toBe('session');
    expect(statusAfterCheck('signedIn', 'network')).toBe('signedIn');
    expect(statusAfterCheck('needsSignIn', 'network')).toBe('needsSignIn');
    expect(statusAfterCheck('signedIn', 'none')).toBe('needsSignIn');
    expect(statusAfterCheck('needsSignIn', 'session')).toBe('signedIn');
    expect(statusAfterCheck('signedOut', 'none')).toBe('signedOut');
  });

  it('only the owner signing out leads to the sign-in screen', () => {
    expect(statusAfterEvent('signedIn', 'SIGNED_OUT', false)).toBe('needsSignIn');
    expect(statusAfterEvent('signedOut', 'SIGNED_OUT', false)).toBe('signedOut');
    expect(statusAfterEvent('needsSignIn', 'SIGNED_IN', true)).toBe('signedIn');
    expect(statusAfterEvent('signedIn', 'TOKEN_REFRESHED', true)).toBe('signedIn');
    expect(statusAfterEvent('signedIn', 'INITIAL_SESSION', false)).toBe('signedIn');
  });
});

// A fake Supabase client: the real one is tested against the local database (`npm run test:db`, e2e-auth).
const mockAuth = {
  getSession: jest.fn(),
  signInWithPassword: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: jest.fn(),
};
jest.mock('../data/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }), SESSION_KEY: 'train.auth.session' }));

let emit: (event: string, session: unknown) => void = () => {};
const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

beforeEach(() => {
  authStorage.removeItem(SIGNED_IN_MARK);
  mockAuth.getSession.mockReset().mockResolvedValue({ data: { session: null } });
  mockAuth.signInWithPassword.mockReset();
  mockAuth.signOut.mockClear();
  mockAuth.onAuthStateChange.mockReset().mockImplementation((cb: typeof emit) => {
    emit = cb;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
});

describe('AuthProvider', () => {
  it('shows the sign-in screen when there is no session and no earlier sign-in', async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(result.current.status).toBe('signedOut');
  });

  it('opens the app at once, without waiting for the session check', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    mockAuth.getSession.mockReturnValue(new Promise(() => {})); // never answers, as when the connection is dead
    const { result } = await renderHook(() => useAuth(), { wrapper });
    expect(result.current.status).toBe('signedIn');
  });

  it('keeps the app open when the check fails for lack of a connection', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(result.current.status).toBe('signedIn');
  });

  it('asks to sign in again when the server refuses the session, and the same when the session is gone', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: { status: 400, code: 'refresh_token_not_found' } });
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(result.current.status).toBe('needsSignIn');
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const second = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(second.result.current.status).toBe('needsSignIn');
  });

  it('a sign-out the server does is not the owner signing out; signing in again clears it', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    mockAuth.getSession.mockResolvedValue({ data: { session: { user: { email: 'savininkas@example.test' } } }, error: null });
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(result.current.status).toBe('signedIn');
    await act(async () => emit('SIGNED_OUT', null));
    expect(result.current.status).toBe('needsSignIn');
    await act(async () => result.current.openLogin());
    expect(result.current.loginOpen).toBe(true);
    await act(async () => emit('SIGNED_IN', { user: { email: 'savininkas@example.test' } }));
    expect(result.current.status).toBe('signedIn');
    expect(result.current.loginOpen).toBe(false);
    await act(async () => result.current.signOut());
    expect(result.current.status).toBe('signedOut');
    await act(async () => emit('SIGNED_OUT', null));
    expect(result.current.status).toBe('signedOut');
  });

  it('signs in, remembers it, and signs out locally', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: null });
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    let problem: unknown = 'unset';
    await act(async () => {
      problem = await result.current.signIn('savininkas@example.test', 'slaptazodis');
    });
    expect(problem).toBeNull();
    await act(async () => emit('SIGNED_IN', { user: { email: 'savininkas@example.test' } }));
    expect(result.current.status).toBe('signedIn');
    expect(authStorage.getItem(SIGNED_IN_MARK)).toBe('savininkas@example.test');
    await act(async () => result.current.signOut());
    expect(result.current.status).toBe('signedOut');
    expect(authStorage.getItem(SIGNED_IN_MARK)).toBeNull();
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('reports a refused password and a missing connection differently', async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    mockAuth.signInWithPassword.mockResolvedValueOnce({ error: { status: 400, code: 'invalid_credentials' } });
    mockAuth.signInWithPassword.mockRejectedValueOnce(new Error('Failed to fetch'));
    let a: unknown;
    let b: unknown;
    await act(async () => {
      a = await result.current.signIn('a@b.lt', 'x');
      b = await result.current.signIn('a@b.lt', 'x');
    });
    expect(a).toBe('invalid');
    expect(b).toBe('offline');
  });
});

describe('sign-in screen', () => {
  it('asks for both fields, shows the server answer, and never asks while busy', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: { status: 400, code: 'invalid_credentials' } });
    await render(
      <AuthProvider>
        <AuthGate>{null}</AuthGate>
      </AuthProvider>,
    );
    await act(async () => {});
    await fireEvent.press(screen.getByText(lt.auth.submit));
    expect(screen.getByText(lt.auth.errors.email)).toBeTruthy();
    expect(screen.getByTestId('icon:klaida')).toBeTruthy(); // an error: the error icon
    await fireEvent.changeText(screen.getByLabelText(lt.auth.email), 'savininkas@example.test');
    await fireEvent.press(screen.getByText(lt.auth.submit));
    expect(screen.getByText(lt.auth.errors.password)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(lt.auth.password), 'blogas-slaptazodis');
    await fireEvent.press(screen.getByText(lt.auth.submit));
    await act(async () => {});
    expect(screen.getByText(lt.auth.errors.invalid)).toBeTruthy();
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: 'savininkas@example.test', password: 'blogas-slaptazodis' });
  });
});
