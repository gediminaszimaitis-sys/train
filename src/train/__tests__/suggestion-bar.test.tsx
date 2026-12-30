import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SuggestionBar } from '../components/suggestion-bar';
import { offerFor } from '../domain/suggestion-flow';
import type { StoredExercise } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

const NAME = 'Štangos spaudimas';
const exercise: StoredExercise = {
  id: 'x1', exerciseId: 'e1', kind: 'strength', loadKind: 'external', supersetGroup: null, note: '', pain: false,
  sets: [{ id: 's1', type: 'normal', weight: null, reps: null, durationS: null, rpe: null, done: false, completedAt: null }],
};
const sets = (weight: number, reps: number, rpe: number) => ({ type: 'normal' as const, weight, reps, durationS: null, rpe });
const offerOf = (pain: boolean) => offerFor({
  exercise, cardioDates: [], today: '2026-12-20', settings: null, defaultStepKg: 2.5,
  workouts: [{ id: 'w1', localDate: '2026-12-17', startedAt: '2026-12-17T08:00:00Z', exercises: [{ exerciseId: 'e1', kind: 'strength', loadKind: 'external', pain, sets: [sets(60, 12, 8.5), sets(60, 12, 9)] }] }],
})!;
const bar = (over: Partial<Parameters<typeof SuggestionBar>[0]> = {}) => (
  <SuggestionBar exercise={exercise} name={NAME} phase="ready" offer={offerOf(false)} fromPhone={false} note={null} onDecide={jest.fn()} {...over} />
);
const height = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) as { minHeight?: number }).minHeight ?? 0;

describe('SuggestionBar', () => {
  it('shows the numbers, the reason, the rule version and three buttons that are at least 48 px', async () => {
    await render(bar());
    expect(screen.getByText(`${lt.suggest.title}: 62,5 kg × 10/10`)).toBeTruthy();
    expect(screen.getByText(/Visos serijos su 60 kg pasiekė 12 pakartojimų/)).toBeTruthy();
    expect(screen.getByText(/taisyklė dp-1/)).toBeTruthy();
    for (const label of [lt.suggestBar.acceptLabel(NAME), lt.suggestBar.editLabel(NAME), lt.suggestBar.rejectLabel(NAME)]) {
      expect(height(screen.getByLabelText(label))).toBeGreaterThanOrEqual(48);
    }
    expect(screen.getByText(lt.suggestBar.acceptNote)).toBeTruthy();
  });

  it('accept and reject report the decision with the suggested numbers; nothing else happens in the bar', async () => {
    const onDecide = jest.fn();
    await render(bar({ onDecide }));
    await fireEvent.press(screen.getByLabelText(lt.suggestBar.acceptLabel(NAME)));
    expect(onDecide).toHaveBeenLastCalledWith({ decision: 'accept', weight: 62.5, reps: [10, 10] });
    await fireEvent.press(screen.getByLabelText(lt.suggestBar.rejectLabel(NAME)));
    expect(onDecide).toHaveBeenLastCalledWith({ decision: 'reject', weight: null, reps: [] });
  });

  it('change: the owner\'s numbers (a comma is fine); an empty reps field cannot be saved', async () => {
    const onDecide = jest.fn();
    await render(bar({ onDecide }));
    await fireEvent.press(screen.getByLabelText(lt.suggestBar.editLabel(NAME)));
    await fireEvent.changeText(screen.getByLabelText(`${lt.suggestBar.weightLabel}: ${NAME}`), '65,5');
    await fireEvent.changeText(screen.getByLabelText(`${lt.suggestBar.repsLabel(2)}: ${NAME}`), '');
    expect(screen.getByText(lt.suggestBar.editInvalid)).toBeTruthy();
    await fireEvent.press(screen.getByText(lt.suggestBar.editSave));
    expect(onDecide).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(`${lt.suggestBar.repsLabel(2)}: ${NAME}`), '9');
    expect(height(screen.getByText(lt.suggestBar.editSave).parent as never)).toBeGreaterThanOrEqual(0);
    await fireEvent.press(screen.getByText(lt.suggestBar.editSave));
    expect(onDecide).toHaveBeenCalledWith({ decision: 'edit', weight: 65.5, reps: [10, 9] });
  });

  it('pain: says the weight is not raised and advises a specialist; the numbers are last time\'s', async () => {
    await render(bar({ offer: offerOf(true) }));
    expect(screen.getByText(lt.suggestBar.painNoRaise)).toBeTruthy();
    // kept in the error colour it had (red, not green); it is advice, so the icon must never be the verified one
    expect(screen.getByTestId('icon:klaida')).toBeTruthy();
    expect(screen.queryByTestId('icon:patikrinta')).toBeNull();
    expect(screen.getByText(/kreipkitės į specialistą/)).toBeTruthy();
    expect(screen.getByText(`${lt.suggest.title}: 60 kg × 12/12`)).toBeTruthy();
  });

  it('offline: says the suggestion is from the phone\'s copy', async () => {
    await render(bar({ fromPhone: true }));
    expect(screen.getByText(new RegExp(lt.suggestBar.fromPhone))).toBeTruthy();
  });

  it('has its own loading and "cannot read" states, and nothing when there is nothing to suggest', async () => {
    const { rerender } = await render(bar({ offer: null, phase: 'loading' }));
    expect(screen.getByText(lt.suggestBar.loading)).toBeTruthy();
    await rerender(bar({ offer: null, phase: 'unavailable' }));
    expect(screen.getByText(lt.suggestBar.unavailable)).toBeTruthy();
    await rerender(bar({ offer: null, phase: 'ready' }));
    expect(screen.queryByText(lt.suggestBar.loading)).toBeNull();
    expect(screen.queryByText(lt.suggestBar.unavailable)).toBeNull();
    expect(screen.queryByText(lt.suggestBar.accept)).toBeNull();
  });

  it('after a decision it says what happened', async () => {
    await render(bar({ offer: null, note: lt.suggestBar.doneAccepted(2) }));
    expect(screen.getByText('Priimta. Užpildyta serijų: 2 (jos nepažymėtos).')).toBeTruthy();
  });

  it('a time exercise gets no suggestion bar', async () => {
    await render(bar({ exercise: { ...exercise, kind: 'time' }, phase: 'unavailable', offer: null }));
    expect(screen.queryByText(lt.suggestBar.unavailable)).toBeNull();
  });
});
