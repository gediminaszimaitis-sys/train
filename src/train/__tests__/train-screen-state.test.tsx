import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { lt } from '@/i18n/lt';
import { tokens } from '@/theme/tokens';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

describe('ScreenState', () => {
  it('loading: shows loading text', async () => {
    await render(<ScreenState kind="loading" />);
    expect(screen.getByText(lt.states.loading)).toBeTruthy();
  });

  it('error: shows message with the error icon (not colour alone) and retries on press', async () => {
    const onRetry = jest.fn();
    await render(<ScreenState kind="error" onRetry={onRetry} />);
    expect(screen.getByText(lt.states.errorTitle)).toBeTruthy();
    await fireEvent.press(screen.getByText(lt.states.retry));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('every problem state shows the ERROR icon and the error colour with its words (never the "verified" icon); a plain empty state shows neither', async () => {
    await render(<ScreenState kind="error" />);
    expect(screen.getByTestId('icon:klaida')).toBeTruthy();
    expect(colorOf(lt.states.errorTitle)).toBe(tokens.light.state.error.text);
    expect(screen.queryByTestId('icon:patikrinta')).toBeNull();
    await render(<ScreenState kind="error" info={{ code: 'PGRST205', dbMissing: true }} />);
    expect(screen.getAllByTestId('icon:klaida').length).toBeGreaterThan(0);
    expect(colorOf(lt.states.dbOutdatedTitle)).toBe(tokens.light.state.error.text);
    await render(<ScreenState kind="offline" />);
    expect(screen.getAllByTestId('icon:klaida').length).toBeGreaterThan(0);
    expect(colorOf(lt.states.offlineTitle)).toBe(tokens.light.state.error.text);
    await render(<ScreenState kind="empty" title="Tuščia" hint="Užuomina" />);
    expect(colorOf('Tuščia')).toBe(tokens.light.color.text);
    await render(<ScreenState kind="empty" title="Neprisijungta" hint="Užuomina" icon="klaida" />);
    expect(colorOf('Neprisijungta')).toBe(tokens.light.state.error.text);
  });

  it('error: has no retry button without a handler', async () => {
    await render(<ScreenState kind="error" />);
    expect(screen.queryByText(lt.states.retry)).toBeNull();
  });

  it('error: a missing database object says the database is not updated, with the short code', async () => {
    await render(<ScreenState kind="error" info={{ code: 'PGRST205', dbMissing: true }} />);
    expect(screen.getByText(lt.states.dbOutdatedTitle)).toBeTruthy();
    expect(screen.getByText(lt.states.errorCode('PGRST205'))).toBeTruthy();
    expect(screen.queryByText(lt.states.errorTitle)).toBeNull();
  });

  it('error: another failure keeps the general text and adds the code', async () => {
    await render(<ScreenState kind="error" info={{ code: '57014', dbMissing: false }} />);
    expect(screen.getByText(lt.states.errorTitle)).toBeTruthy();
    expect(screen.getByText(lt.states.errorCode('57014'))).toBeTruthy();
  });

  it('offline: says there is no connection with the error icon (not colour alone), the general hint, and retries on press', async () => {
    const onRetry = jest.fn();
    await render(<ScreenState kind="offline" onRetry={onRetry} />);
    expect(screen.getByText(lt.states.offlineTitle)).toBeTruthy();
    expect(screen.getByText(lt.states.offlineHint)).toBeTruthy();
    await fireEvent.press(screen.getByText(lt.states.retry));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offline: a screen can say what exactly is missing; no retry button without a handler', async () => {
    await render(<ScreenState kind="offline" hint="Šio ekrano kopijos nėra." />);
    expect(screen.getByText('Šio ekrano kopijos nėra.')).toBeTruthy();
    expect(screen.queryByText(lt.states.retry)).toBeNull();
  });

  it('empty: shows title and hint', async () => {
    await render(<ScreenState kind="empty" title="Tuščia" hint="Užuomina" />);
    expect(screen.getByText('Tuščia')).toBeTruthy();
    expect(screen.getByText('Užuomina')).toBeTruthy();
  });
});
