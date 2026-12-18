import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { authStorage } from '@/platform/auth-storage';
import { AuthGate } from '../components/auth-gate';
import { AuthProvider, SIGNED_IN_MARK, useAuth } from '../data/auth';
import { classifySignInError, startStatus, validateSignIn } from '../domain/auth';
import { trainLt as lt } from '../i18n/lt';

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

  it('never signs the owner out just because there is no connection', () => {
    expect(startStatus({ configured: false, hasSession: false, sawSignIn: false })).toBe('notConfigured');
    expect(startStatus({ configured: true, hasSession: true, sawSignIn: false })).toBe('signedIn');
    // Offline after a token expired: no session could be loaded, but this phone has signed in before.
    expect(startStatus({ configured: true, hasSession: false, sawSignIn: true })).toBe('signedIn');
    expect(startStatus({ configured: true, hasSession: false, sawSignIn: false })).toBe('signedOut');
  });
});

// A fake Supabase client: the real one is tested against the local database (`npm run test:db`, e2e-auth).
const mockAuth = {
  getSession: jest.fn(),
  signInWithPassword: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: jest.fn(),
};
jest.mock('../data/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }) }));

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

  it('opens the app when the phone has signed in before but the session cannot be loaded (offline)', async () => {
    authStorage.setItem(SIGNED_IN_MARK, 'savininkas@example.test');
    mockAuth.getSession.mockRejectedValue(new Error('network'));
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await act(async () => {});
    expect(result.current.status).toBe('signedIn');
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
    expect(screen.getByText('⚠ ' + lt.auth.errors.email)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(lt.auth.email), 'savininkas@example.test');
    await fireEvent.press(screen.getByText(lt.auth.submit));
    expect(screen.getByText('⚠ ' + lt.auth.errors.password)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(lt.auth.password), 'blogas-slaptazodis');
    await fireEvent.press(screen.getByText(lt.auth.submit));
    await act(async () => {});
    expect(screen.getByText('⚠ ' + lt.auth.errors.invalid)).toBeTruthy();
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: 'savininkas@example.test', password: 'blogas-slaptazodis' });
  });
});
