import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt } from '@/train/i18n/lt';

export default function TodayScreen() {
  return (
    <Screen title={trainLt.screens.today.title}>
      <ScreenState kind="empty" title={trainLt.screens.today.emptyTitle} hint={trainLt.screens.today.emptyHint} />
    </Screen>
  );
}
