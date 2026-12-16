import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import type { ReactElement } from 'react';

import TodayScreen from '../../../app/train/index';
import HistoryScreen from '../../../app/train/istorija';
import SettingsScreen from '../../../app/train/nustatymai';
import ProgressScreen from '../../../app/train/pazanga';
import WorkoutScreen from '../../../app/train/treniruote';
import { lt } from '@/i18n/lt';
import { SketchProvider, useSketch } from '@/train/data/sketch-store';
import { trainLt } from '@/train/i18n/lt';

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }) }));
jest.mock('@/platform/query-param', () => ({ getQueryParam: jest.fn(() => null) }));

const cases = [
  ['today', TodayScreen],
  ['workout', WorkoutScreen],
  ['history', HistoryScreen],
  ['progress', ProgressScreen],
  ['settings', SettingsScreen],
] as const;

const withStore = (ui: ReactElement) => <SketchProvider>{ui}</SketchProvider>;

describe.each(cases)('%s screen', (key, Component) => {
  it('shows its title', async () => {
    await render(withStore(<Component />));
    expect(screen.getAllByText(trainLt.screens[key].title).length).toBeGreaterThan(0);
  });
});

describe('sketch states', () => {
  const { getQueryParam } = jest.requireMock('@/platform/query-param') as { getQueryParam: jest.Mock };
  afterEach(() => getQueryParam.mockReturnValue(null));

  it.each(cases)('%s screen has an empty state', async (key, Component) => {
    getQueryParam.mockReturnValue('tuscia');
    await render(withStore(<Component />));
    expect(screen.getByText(trainLt.screens[key].emptyTitle)).toBeTruthy();
  });

  it.each(cases)('%s screen has a loading state', async (_key, Component) => {
    getQueryParam.mockReturnValue('krovimas');
    await render(withStore(<Component />));
    expect(screen.getByText(lt.states.loading)).toBeTruthy();
  });

  it.each(cases)('%s screen has an error state', async (_key, Component) => {
    getQueryParam.mockReturnValue('klaida');
    await render(withStore(<Component />));
    expect(screen.getByText('⚠ ' + lt.states.errorTitle)).toBeTruthy();
  });

  it.each(cases)('%s screen has an offline state', async (_key, Component) => {
    getQueryParam.mockReturnValue('be-rysio');
    await render(withStore(<Component />));
    expect(screen.getByText('⚠ ' + trainLt.sketch.stateOffline)).toBeTruthy();
  });
});

it('the workout screen without a started workout offers to start one', async () => {
  await render(withStore(<WorkoutScreen />));
  expect(screen.getByText(trainLt.screens.workout.emptyTitle)).toBeTruthy();
  expect(screen.getByRole('button', { name: trainLt.workout.startEmpty })).toBeTruthy();
});

describe('cancelling a workout', () => {
  function Starter() {
    const s = useSketch();
    return (
      <>
        <Pressable accessibilityRole="button" onPress={() => s.start('push')}>
          <Text>start-test</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={s.finish}>
          <Text>finish-test</Text>
        </Pressable>
      </>
    );
  }
  const setup = async () => {
    await render(
      <SketchProvider>
        <Starter />
        <WorkoutScreen />
      </SketchProvider>,
    );
    await fireEvent.press(screen.getByText('start-test'));
  };

  it('asks for confirmation, and "no" keeps the workout', async () => {
    await setup();
    await fireEvent.press(screen.getByText(trainLt.workout.cancel));
    expect(screen.getByText('⚠ ' + trainLt.workout.cancelTitle)).toBeTruthy();
    await fireEvent.press(screen.getByText(trainLt.workout.cancelNo));
    expect(screen.queryByText('⚠ ' + trainLt.workout.cancelTitle)).toBeNull();
    expect(screen.getByText(trainLt.workout.finish)).toBeTruthy();
  });

  it('"yes" throws the workout away', async () => {
    await setup();
    await fireEvent.press(screen.getByText(trainLt.workout.cancel));
    await fireEvent.press(screen.getByText(trainLt.workout.cancelYes));
    expect(screen.getByText(trainLt.screens.workout.emptyTitle)).toBeTruthy();
    expect(screen.queryByText(trainLt.workout.finish)).toBeNull();
  });

  it('a new workout starts without the confirmation, even if the previous one left it open', async () => {
    await setup();
    await fireEvent.press(screen.getByText(trainLt.workout.cancel));
    expect(screen.getByText('⚠ ' + trainLt.workout.cancelTitle)).toBeTruthy();
    await fireEvent.press(screen.getByText('finish-test')); // the workout ends while the confirmation is open
    await fireEvent.press(screen.getByText('start-test')); // next workout
    expect(screen.queryByText('⚠ ' + trainLt.workout.cancelTitle)).toBeNull();
    expect(screen.getByText(trainLt.workout.finish)).toBeTruthy();
    expect(screen.getByText(trainLt.workout.cancel)).toBeTruthy();
  });
});
