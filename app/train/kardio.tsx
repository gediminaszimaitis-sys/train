import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/screen';
import { CardioFormView } from '@/train/components/cardio-form-view';
import { NotConnected } from '@/train/components/not-connected';
import { getSupabase } from '@/train/data/supabase';
import { trainLt as lt } from '@/train/i18n/lt';

/** Cardio after the fact: /train/kardio (new) or /train/kardio?id=... (change). */
export default function CardioScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <Screen title={id ? lt.cardio.titleEdit : lt.cardio.titleNew}>{getSupabase() ? <CardioFormView id={id ? String(id) : null} /> : <NotConnected />}</Screen>;
}
