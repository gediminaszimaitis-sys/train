import { Screen } from '@/components/screen';
import { ImportScreen } from '@/train/components/import-screen';
import { trainLt as lt } from '@/train/i18n/lt';

export default function ImportRoute() {
  return (
    <Screen title={lt.hevy.title}>
      <ImportScreen />
    </Screen>
  );
}
