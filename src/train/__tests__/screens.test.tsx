import { render, screen } from '@testing-library/react-native';

import TodayScreen from '../../../app/train/index';
import HistoryScreen from '../../../app/train/istorija';
import SettingsScreen from '../../../app/train/nustatymai';
import ProgressScreen from '../../../app/train/pazanga';
import WorkoutScreen from '../../../app/train/treniruote';
import { trainLt } from '@/train/i18n/lt';

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn(), push: jest.fn() }) }));
jest.mock('@/train/data/supabase', () => ({ getSupabase: () => null, SESSION_KEY: 'train.auth.session' }));

const cases = [
  ['today', TodayScreen],
  ['workout', WorkoutScreen],
  ['history', HistoryScreen],
  ['progress', ProgressScreen],
  ['settings', SettingsScreen],
] as const;

// With no database address in the build there are no made-up screens: each one says so, and nothing can be recorded.
describe.each(cases)('%s screen without a database', (key, Component) => {
  it('shows its title', async () => {
    await render(<Component />);
    expect(screen.getAllByText(trainLt.screens[key].title).length).toBeGreaterThan(0);
  });
});

describe.each(cases.filter(([k]) => k !== 'progress'))('%s screen says that nothing is connected', (_key, Component) => {
  it('and offers nothing to record', async () => {
    await render(<Component />);
    expect(screen.getByText('⚠ ' + trainLt.notConnected.title)).toBeTruthy();
    expect(screen.queryByText(trainLt.workout.startEmpty)).toBeNull();
  });
});

it('progress shows no made-up charts', async () => {
  await render(<ProgressScreen />);
  expect(screen.getByText(trainLt.trial.progressTitle)).toBeTruthy();
});
