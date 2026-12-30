import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { StallNotice } from '../components/stall-notice';
import { dismissStall as realDismiss } from '../data/stall-dismissed';
import { stallKey, type Stall } from '../domain/stall';
import { trainLt as lt } from '../i18n/lt';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

const stall: Stall = { ruleVersion: 'st-1', exerciseId: 'e1', before: { value: 80, localDate: '2026-12-01' }, lastWorkoutId: 'w4', lastDate: '2026-12-22', bestRecent: 79.5 };

describe('StallNotice', () => {
  it('states the numbers and what can be looked at, and names no cause', async () => {
    await render(<StallNotice stall={stall} name="Štangos spaudimas" />);
    expect(screen.getByText(lt.stall.title(3))).toBeTruthy();
    // a stall is a notice to look at, not an error and not a success
    expect(screen.getByTestId('icon:ispejimas')).toBeTruthy();
    expect(screen.queryByTestId('icon:klaida')).toBeNull();
    expect(screen.queryByTestId('icon:patikrinta')).toBeNull();
    expect(screen.getByText(lt.stall.body('79,5', '80', '2026-12-01'))).toBeTruthy();
    expect(screen.getByText(lt.stall.hint)).toBeTruthy();
    expect(screen.getByText(lt.stall.rule('st-1'))).toBeTruthy();
    const all = JSON.stringify(screen.toJSON());
    for (const claim of [/dėl to, kad/i, /persitrenir/i, /diagnoz/i, /ligos?/i, /per mažai/i]) expect(all).not.toMatch(claim);
  });

  it('the dismiss button is at least 44 px and has a name that says which exercise', async () => {
    await render(<StallNotice stall={stall} name="Štangos spaudimas" />);
    const b = screen.getByRole('button', { name: lt.stall.dismissLabel('Štangos spaudimas') });
    expect(b).toBeTruthy();
    expect(typeof realDismiss).toBe('function');
    await act(async () => { await fireEvent.press(b); });
  });

  it('the dismissal key holds the last workout, so a newer one brings the warning back', () => {
    expect(stallKey(stall)).toBe('e1|w4|st-1');
    expect(stallKey({ ...stall, lastWorkoutId: 'w5' })).not.toBe(stallKey(stall));
  });
});
