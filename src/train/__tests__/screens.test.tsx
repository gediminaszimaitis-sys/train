import { render, screen } from '@testing-library/react-native';

import TodayScreen from '../../../app/train/index';
import HistoryScreen from '../../../app/train/istorija';
import SettingsScreen from '../../../app/train/nustatymai';
import ProgressScreen from '../../../app/train/pazanga';
import WorkoutScreen from '../../../app/train/treniruote';
import { trainLt } from '@/train/i18n/lt';

const cases = [
  ['today', TodayScreen],
  ['workout', WorkoutScreen],
  ['history', HistoryScreen],
  ['progress', ProgressScreen],
  ['settings', SettingsScreen],
] as const;

describe.each(cases)('%s screen', (key, Component) => {
  it('shows its title and empty state', async () => {
    await render(<Component />);
    expect(screen.getAllByText(trainLt.screens[key].title).length).toBeGreaterThan(0);
    expect(screen.getByText(trainLt.screens[key].emptyTitle)).toBeTruthy();
  });
});
