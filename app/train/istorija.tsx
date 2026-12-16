import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt } from '@/train/i18n/lt';

export default function HistoryScreen() {
  return (
    <Screen title={trainLt.screens.history.title}>
      <ScreenState kind="empty" title={trainLt.screens.history.emptyTitle} hint={trainLt.screens.history.emptyHint} />
    </Screen>
  );
}
