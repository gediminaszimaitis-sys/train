import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt } from '@/train/i18n/lt';

export default function WorkoutScreen() {
  return (
    <Screen title={trainLt.screens.workout.title}>
      <ScreenState kind="empty" title={trainLt.screens.workout.emptyTitle} hint={trainLt.screens.workout.emptyHint} />
    </Screen>
  );
}
