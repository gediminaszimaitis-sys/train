import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { useTheme } from '@/theme/use-theme';
import { indexNames } from '../domain/history';
import { activeRoutines } from '../domain/routines';
import { loadRoutinesData, type RoutinesData } from '../data/routines-client';
import { useCachedResource } from '../data/use-cached-resource';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

/** The owner's real routines on the "Šiandien" screen. Starting a workout from one comes with TR-1.4. */
export function TodayRoutines() {
  const { colors } = useTheme();
  const router = useRouter();
  const res = useCachedResource<RoutinesData>('routines', loadRoutinesData);
  const names = indexNames(res.data?.names ?? []);
  const list = activeRoutines(res.data?.routines ?? []);
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{lt.trial.realTitle}</SectionTitle>
      {res.phase === 'loading' ? <ScreenState kind="loading" /> : null}
      {res.phase === 'error' ? <ScreenState kind="error" onRetry={res.refresh} info={res.errorInfo ?? undefined} /> : null}
      {res.phase === 'noConnection' ? <ScreenState kind="empty" title={'⚠ ' + lt.hist.noConnTitle} hint={lt.hist.noConnHint} /> : null}
      {res.phase === 'ready' && list.length === 0 ? <ScreenState kind="empty" title={lt.rout.emptyTitle} hint={lt.rout.emptyHint} /> : null}
      {list.map((r) => (
        <Card key={r.id} label={r.name}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{r.name}</Text>
          <Muted>{r.exercises.map((e) => names.get(e.exercise_id)?.name ?? lt.hist.unknownExercise).join(', ') || lt.rout.noneExercises}</Muted>
        </Card>
      ))}
      {res.phase === 'ready' ? <Muted>{lt.rout.startLater}</Muted> : null}
      <Btn label={lt.rout.open} icon="list" onPress={() => router.navigate('/train/rutinos')} />
    </View>
  );
}
