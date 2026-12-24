import { Screen } from '@/components/screen';
import { NotConnected } from '@/train/components/not-connected';
import { ProgressView } from '@/train/components/progress-view';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

export default function ProgressScreen() {
  return <Screen title={lt.screens.progress.title}>{getSupabase() ? <ProgressView /> : <NotConnected />}</Screen>;
}
