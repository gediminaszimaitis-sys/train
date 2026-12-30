import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { useChangeQueue } from '../data/change-queue';
import { loadDeleted } from '../data/deleted-client';
import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useHistory } from '../data/use-history';
import { deletedList, type DeletedItem } from '../domain/deleted';
import { formatVilniusDateTime, indexNames, type ExerciseName } from '../domain/history';
import { trainLt as lt } from '../i18n/lt';
import type { Entry } from '../domain/change-queue';
import { PendingChanges } from './pending-changes';
import { Btn, Card, Muted } from './ui';

/** The deleted workouts and cardio records, with "Atkurti". Works without a connection: the restore waits in the same queue as the deletion. */
export function DeletedView() {
  const { colors } = useTheme();
  const router = useRouter();
  const q = useChangeQueue();
  const res = useCachedResource<DeletedItem[]>('deleted', loadDeleted);
  const exercises = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const history = useHistory();
  const names = useMemo(() => indexNames(exercises.data ?? []), [exercises.data]);
  const [message, setMessage] = useState<string | null>(null);
  const back = <Btn label={lt.del.back} icon="chevron-back" onPress={() => router.navigate('/train/istorija')} style={styles.back} />;

  const list = useMemo(() => deletedList(res.data ?? [], q.doc, history.rows), [res.data, q.doc, history.rows]);

  if (res.phase === 'loading') return <View style={styles.gap}>{back}<ScreenState kind="loading" /></View>;
  if (res.phase !== 'ready' && list.length === 0) {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="offline" hint={lt.del.noConnHint} onRetry={res.refresh} />
      </View>
    );
  }

  const title = (i: DeletedItem) =>
    i.kind === 'workout' ? (i.name?.trim() || lt.hist.workoutFallback) : lt.hist.cardioTitle(names.get(i.exercise_id ?? '')?.name ?? lt.hist.unknownExercise);

  async function restore(i: DeletedItem) {
    setMessage(null);
    const out = await q.enqueueDelete(i.kind, i.id, false, i.revision, title(i));
    if (out === 'storageFailed') setMessage('⚠ ' + lt.queue.noStorage);
    else if (out === 'blocked') setMessage('⚠ ' + lt.queue.blocked);
  }

  return (
    <View style={styles.gap}>
      {back}
      <Muted>{lt.del.hint}</Muted>
      {res.phase !== 'ready' || res.fromPhone ? <Muted>{'⚠ ' + lt.del.fromPhone(res.savedAt ? formatVilniusDateTime(res.savedAt) : '')}</Muted> : null}
      <HistoryPending />
      {message ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{message}</Text> : null}
      {list.length === 0 ? <ScreenState kind="empty" title={lt.del.emptyTitle} hint={lt.del.emptyHint} /> : null}
      {list.map((v) => (
        <Card key={`${v.item.kind}:${v.item.id}`} label={title(v.item)}>
          <Text style={[styles.h, { color: colors.text }]}>{title(v.item)}</Text>
          <Muted>{[v.item.local_date, lt.del.deletedOn(formatVilniusDateTime(v.item.deleted_at))].filter(Boolean).join(' · ')}</Muted>
          {v.item.deleted_by === 'import' ? <Muted>{lt.del.byImport}</Muted> : null}
          {v.deleting ? <Muted>{'⏳ ' + lt.del.deleteWaits}</Muted> : null}
          {v.restoring ? <Muted>{'⏳ ' + lt.del.restoreWaits}</Muted> : null}
          {v.restorable && !v.restoring ? <Btn label={lt.del.restore} variant="primary" accessibilityLabel={`${lt.del.restore}: ${title(v.item)}`} onPress={() => void restore(v.item)} /> : null}
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 17, fontWeight: '700' },
});

/** Waiting deletes and restores (`scope="history"`) or cardio changes (`scope="cardio"`): what still has to reach the server, and any conflict or refusal. */
export function HistoryPending({ scope = 'history' }: { scope?: 'history' | 'cardio' }) {
  const describe = (e: Entry) => {
    const p = e.payload as { deleted?: boolean };
    return {
      title: e.label ?? lt.del.title,
      conflictTitle: lt.del.conflictTitle, conflictBody: lt.del.conflictBody, mineLabel: lt.del.mine, theirsLabel: lt.del.theirs,
      keepMine: e.kind === 'cardio' ? lt.cardio.keepMine : lt.del.keepMine, keepTheirs: lt.del.keepTheirs,
      mine: `${e.label ?? ''} · ${e.kind === 'cardio' ? lt.cardio.wantSave : p.deleted ? lt.del.wantDelete : lt.del.wantRestore}`,
      theirs: lt.del.theirsText,
    };
  };
  return <PendingChanges scope={scope} describe={describe} />;
}
