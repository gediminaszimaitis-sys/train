import { Screen } from '@/components/screen';
import { HistoryView } from '@/train/components/history-view';
import { NotConnected } from '@/train/components/not-connected';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

export default function HistoryScreen() {
  if (getSupabase()) return <HistoryView />;
  return (
    <Screen title={lt.screens.history.title}>
      <NotConnected />
    </Screen>
  );
}
