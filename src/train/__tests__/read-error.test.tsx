import { render, screen } from '@testing-library/react-native';

import { ReadError } from '../components/read-error';
import { lt as common } from '@/i18n/lt';
import { trainLt as lt } from '../i18n/lt';

const mockAuth = jest.fn();
jest.mock('../data/auth', () => ({ useAuthOptional: () => mockAuth() }));

describe('ReadError', () => {
  it('says "sign in again" when the server refuses the session', async () => {
    mockAuth.mockReturnValue({ status: 'needsSignIn', openLogin: jest.fn() });
    await render(<ReadError onRetry={jest.fn()} info={{ code: 'PGRST301', dbMissing: false }} />);
    expect(screen.getByText('⚠ ' + lt.auth.readNeedsSignInTitle)).toBeTruthy();
    expect(screen.getByText(lt.auth.reloginButton)).toBeTruthy();
    expect(screen.queryByText('⚠ ' + common.states.errorTitle)).toBeNull();
  });
  it('is the ordinary error when signed in', async () => {
    mockAuth.mockReturnValue({ status: 'signedIn', openLogin: jest.fn() });
    await render(<ReadError onRetry={jest.fn()} info={{ code: 'XX000', dbMissing: false }} />);
    expect(screen.getByText('⚠ ' + common.states.errorTitle)).toBeTruthy();
  });
  it('is the ordinary error without an auth provider', async () => {
    mockAuth.mockReturnValue(null);
    await render(<ReadError onRetry={jest.fn()} />);
    expect(screen.getByText('⚠ ' + common.states.errorTitle)).toBeTruthy();
  });
});
