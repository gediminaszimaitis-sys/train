import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt } from '@/train/i18n/lt';

export default function SettingsScreen() {
  return (
    <Screen title={trainLt.screens.settings.title}>
      <ScreenState kind="empty" title={trainLt.screens.settings.emptyTitle} hint={trainLt.screens.settings.emptyHint} />
    </Screen>
  );
}
