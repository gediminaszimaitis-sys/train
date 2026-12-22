import { fireEvent, render, screen } from '@testing-library/react-native';

import { ScreenState } from '@/components/screen-state';
import { lt } from '@/i18n/lt';

describe('ScreenState', () => {
  it('loading: shows loading text', async () => {
    await render(<ScreenState kind="loading" />);
    expect(screen.getByText(lt.states.loading)).toBeTruthy();
  });

  it('error: shows message with a non-colour marker and retries on press', async () => {
    const onRetry = jest.fn();
    await render(<ScreenState kind="error" onRetry={onRetry} />);
    expect(screen.getByText(`⚠ ${lt.states.errorTitle}`)).toBeTruthy();
    await fireEvent.press(screen.getByText(lt.states.retry));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('error: has no retry button without a handler', async () => {
    await render(<ScreenState kind="error" />);
    expect(screen.queryByText(lt.states.retry)).toBeNull();
  });

  it('error: a missing database object says the database is not updated, with the short code', async () => {
    await render(<ScreenState kind="error" info={{ code: 'PGRST205', dbMissing: true }} />);
    expect(screen.getByText(`⚠ ${lt.states.dbOutdatedTitle}`)).toBeTruthy();
    expect(screen.getByText(lt.states.errorCode('PGRST205'))).toBeTruthy();
    expect(screen.queryByText(`⚠ ${lt.states.errorTitle}`)).toBeNull();
  });

  it('error: another failure keeps the general text and adds the code', async () => {
    await render(<ScreenState kind="error" info={{ code: '57014', dbMissing: false }} />);
    expect(screen.getByText(`⚠ ${lt.states.errorTitle}`)).toBeTruthy();
    expect(screen.getByText(lt.states.errorCode('57014'))).toBeTruthy();
  });

  it('offline: says there is no connection with a non-colour marker, the general hint, and retries on press', async () => {
    const onRetry = jest.fn();
    await render(<ScreenState kind="offline" onRetry={onRetry} />);
    expect(screen.getByText(`⚠ ${lt.states.offlineTitle}`)).toBeTruthy();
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
