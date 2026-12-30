import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ReadError } from '../components/read-error';
import { lt as common } from '@/i18n/lt';
import { trainLt as lt } from '../i18n/lt';
import { tokens } from '@/theme/tokens';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);


const mockAuth = jest.fn();
jest.mock('../data/auth', () => ({ useAuthOptional: () => mockAuth() }));

/** The ordinary error: its words, in the error colour, with the ERROR icon (not the "verified" one): a sign and a word, not colour alone. */
function expectOrdinaryError() {
  const title = screen.getByText(common.states.errorTitle);
  expect(StyleSheet.flatten(title.props.style).color).toBe(tokens.light.state.error.text);
  expect(screen.getByTestId('icon:klaida')).toBeTruthy();
  expect(screen.queryByTestId('icon:patikrinta')).toBeNull();
  expect(JSON.stringify(screen.toJSON())).toContain('"accessibilityRole":"alert"');
}

describe('ReadError', () => {
  it('says "sign in again" when the server refuses the session', async () => {
    mockAuth.mockReturnValue({ status: 'needsSignIn', openLogin: jest.fn() });
    await render(<ReadError onRetry={jest.fn()} info={{ code: 'PGRST301', dbMissing: false }} />);
    const title = screen.getByText(lt.auth.readNeedsSignInTitle);
    expect(StyleSheet.flatten(title.props.style).color).toBe(tokens.light.state.error.text);
    expect(screen.getByTestId('icon:klaida')).toBeTruthy();
    expect(screen.queryByTestId('icon:patikrinta')).toBeNull();
    expect(screen.getByText(lt.auth.reloginButton)).toBeTruthy();
    expect(screen.queryByText(common.states.errorTitle)).toBeNull();
  });
  it('is the ordinary error when signed in', async () => {
    mockAuth.mockReturnValue({ status: 'signedIn', openLogin: jest.fn() });
    await render(<ReadError onRetry={jest.fn()} info={{ code: 'XX000', dbMissing: false }} />);
    expectOrdinaryError();
  });
  it('is the ordinary error without an auth provider', async () => {
    mockAuth.mockReturnValue(null);
    await render(<ReadError onRetry={jest.fn()} />);
    expectOrdinaryError();
  });
});
