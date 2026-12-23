import { Screen } from '@/components/screen';
import { DeletedView } from '@/train/components/deleted-view';
import { NotConnected } from '@/train/components/not-connected';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

export default function DeletedScreen() {
  return (
    <Screen title={lt.del.title}>{getSupabase() ? <DeletedView /> : <NotConnected />}</Screen>
  );
}
