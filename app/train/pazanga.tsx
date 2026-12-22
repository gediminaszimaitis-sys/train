import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { trainLt as lt } from '@/train/i18n/lt';

/** No made-up charts: real progress comes with TR-2.1. */
export default function ProgressScreen() {
  return (
    <Screen title={lt.screens.progress.title}>
      <ScreenState kind="empty" title={lt.trial.progressTitle} hint={lt.trial.progressHint} />
    </Screen>
  );
}
