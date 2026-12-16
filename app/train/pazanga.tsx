import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt } from '@/train/i18n/lt';

export default function ProgressScreen() {
  return (
    <Screen title={trainLt.screens.progress.title}>
      <ScreenState kind="empty" title={trainLt.screens.progress.emptyTitle} hint={trainLt.screens.progress.emptyHint} />
    </Screen>
  );
}
