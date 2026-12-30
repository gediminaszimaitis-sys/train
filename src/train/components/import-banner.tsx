import { useRouter, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { useAuthOptional } from '../data/auth';
import { countSaved } from '../data/hevy-import-client';
import { useImportMarker } from '../data/import-marker';
import { getSupabase } from '../data/supabase';
import { trainLt as lt } from '../i18n/lt';
import { Btn } from './ui';
import { Notice } from '@/components/notice';

/** Shown on every screen while a Hevy import is unfinished, from the moment the app opens. */
export function ImportBanner() {
  const tok = useTokens();
  const marker = useImportMarker();
  const auth = useAuthOptional();
  const router = useRouter();
  const path = usePathname();
  const [saved, setSaved] = useState<number | null>(null);
  const id = marker?.id ?? null;
  useEffect(() => {
    const sb = getSupabase();
    if (!id || !sb) return;
    let live = true;
    countSaved(sb, id).then((n) => live && setSaved(n), () => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  if (!marker || !auth || (auth.status !== 'signedIn' && auth.status !== 'needsSignIn') || path.endsWith('/importas')) return null;
  const text = saved === null || marker.planned === 0 ? lt.hevy.unfinishedBanner : lt.hevy.unfinishedBannerProgress(saved, marker.planned);
  return (
    <View role="alert" accessibilityRole="alert" style={[styles.box, { backgroundColor: tok.color.surface, borderColor: tok.state.error.text }]}>
      <Notice tone="unclear" variant="smallStrong">{text}</Notice>
      <Btn variant="primary" label={lt.hevy.continueNow} onPress={() => router.push('/train/importas')} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 8, gap: 6, borderBottomWidth: 2 },
});
