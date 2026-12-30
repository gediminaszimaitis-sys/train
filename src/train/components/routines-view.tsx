import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime, indexNames } from '../domain/history';
import { inConflict, overlayRoutines, routineChain, type Entry } from '../domain/change-queue';
import { activeRoutines, archivedRoutines, draftOf, emptyDraft, isCardioRow, type Routine, type RoutineDraft, type SavePayload } from '../domain/routines';
import { useChangeQueue } from '../data/change-queue';
import { notifyChanged } from '../data/data-changed';
import { loadRoutinesData, type RoutinesData } from '../data/routines-client';
import { takeRoutineSeed, type RoutineSeed } from '../data/routine-seed';
import { useCachedResource } from '../data/use-cached-resource';
import { useLocalizedNames } from '../data/use-localized-names';
import { trainLt as lt } from '../i18n/lt';
import { PendingChanges } from './pending-changes';
import { ReadError } from './read-error';
import { RoutineEditor } from './routine-editor';
import { SavedNotice } from './saved-notice';
import { Btn, Card, Muted, SectionTitle } from './ui';

/** The queue entries that belong to this screen (the same ones its "waiting" card lists). */
const isRoutineEntry = (e: Entry): boolean => e.kind === 'routine' || e.kind === 'archive';

type Editing = { draft: RoutineDraft; original: Routine | null; notes: string[]; key: string } | null;

/** The routines of the connected database: list, create (from nothing or from a done workout), edit, archive, restore. */
export function RoutinesView() {
  const { colors } = useTheme();
  const res = useCachedResource<RoutinesData>('routines', loadRoutinesData);
  const [editing, setEditing] = useState<Editing>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** After a save: which line to show (it follows the queue, see SavedNotice). */
  const [saved, setSaved] = useState<'saved' | 'replaced' | null>(null);
  /** A routine made from a workout waits for the list, so that it can be put at the end of it. */
  const [seed, setSeed] = useState<RoutineSeed | null>(null);
  const queue = useChangeQueue();

  // A routine made from a workout waits here until this screen is shown.
  useFocusEffect(
    useCallback(() => {
      const s = takeRoutineSeed();
      if (s) setSeed(s);
    }, []),
  );

  const names = useMemo(() => indexNames(res.data?.names ?? []), [res.data]);
  const shownNames = useLocalizedNames(names);
  // what the server last said, and the same with the owner's waiting changes on top (the phone shows what the owner did)
  const server = useMemo(() => res.data?.routines ?? [], [res.data]);
  const serverRevision = (id: string): number | null => server.find((r) => r.id === id)?.revision ?? null;
  const overlay = useMemo(() => overlayRoutines(server, queue.doc, res.savedAt ?? new Date(0).toISOString()), [server, queue.doc, res.savedAt]);
  const all = overlay.routines;
  const nextPosition = all.reduce((m, r) => Math.max(m, r.position + 1), 0);
  // A routine from a workout opens once the list was read from the server (it goes after the last routine). From then
  // on it is an ordinary open editor: losing the connection afterwards must not close it or change its draft.
  const seedReady = !!seed && !editing && res.phase === 'ready' && res.canChange;
  if (seed && seedReady) {
    setEditing({ draft: { ...seed.draft, position: nextPosition }, original: null, notes: seed.notes, key: seed.draft.id });
    setSeed(null);
  }

  async function archive(r: Routine, archived: boolean) {
    setMessage(null);
    setSaved(null);
    const out = await queue.enqueueArchive(r.id, archived, serverRevision(r.id) ?? 0);
    if (out === 'storageFailed') setMessage('⚠ ' + lt.queue.noStorage);
    else if (out === 'blocked') setMessage('⚠ ' + lt.queue.blocked);
  }

  const describe = (e: Entry) => {
    const p = e.payload as SavePayload;
    const theirsRoutine = server.find((r) => r.id === e.target) ?? null;
    return {
      title: e.kind === 'archive' ? (all.find((r) => r.id === e.target)?.name ?? lt.rout.title) : p.routine.name || lt.rout.title,
      conflictTitle: lt.rout.conflictTitle, conflictBody: lt.rout.conflictBody, mineLabel: lt.rout.mine, theirsLabel: lt.rout.theirs,
      keepMine: lt.rout.keepMine, keepTheirs: lt.rout.keepTheirs,
      mine: e.kind === 'archive' ? (all.find((r) => r.id === e.target)?.archived_at ? lt.rout.archive : lt.rout.restore) : lt.rout.versionLine(p.routine.name, exLine(p.exercises.map((x) => ({ exercise_id: x.exercise_id, sets: x.sets })), shownNames)),
      theirs: theirsRoutine ? lt.rout.versionLine(theirsRoutine.name, exLine(theirsRoutine.exercises, shownNames)) : null,
    };
  };

  if (editing) {
    return (
      <Screen title={lt.rout.title}>
        <RoutineEditor
          key={editing.key}
          initial={editing.draft}
          original={editing.original}
          serverRevision={serverRevision(editing.draft.id)}
          names={names}
          notes={editing.notes}
          onClose={(outcome) => {
            setEditing(null);
            setSeed(null);
            setMessage(null);
            setSaved(outcome === 'saved' || outcome === 'replaced' ? outcome : null);
            if (outcome === 'reread') notifyChanged('routines');
          }}
        />
      </Screen>
    );
  }

  // The routine from the workout cannot be opened yet (no connection / still reading): say why, and let it be cancelled.
  if (seed) {
    return (
      <Screen title={lt.rout.title}>
        <Card label={lt.rout.seedWaitTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.rout.seedWaitTitle}</Text>
          <Muted>{res.phase === 'loading' ? lt.rout.seedWaitLoading : lt.rout.seedWaitBody}</Muted>
          <Btn label={lt.hist.retry} onPress={res.refresh} />
          <Btn label={lt.rout.seedCancel} variant="plain" onPress={() => setSeed(null)} />
        </Card>
      </Screen>
    );
  }

  if (res.phase === 'loading') {
    return (
      <Screen title={lt.rout.title}>
        <ScreenState kind="loading" />
      </Screen>
    );
  }
  if (res.phase === 'noConnection' || res.phase === 'error') {
    return (
      <Screen title={lt.rout.title}>
        {res.phase === 'error' ? (
          <ReadError onRetry={res.refresh} info={res.errorInfo ?? undefined} />
        ) : (
          <ScreenState kind="offline" onRetry={res.refresh} />
        )}
      </Screen>
    );
  }

  const active = activeRoutines(all);
  const archived = archivedRoutines(all);
  const can = true;
  const stuck = (id: string) => inConflict(queue.doc, routineChain(id));
  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';

  const row = (r: Routine, isArchived: boolean) => (
    <Card key={r.id} label={r.name}>
      <Text style={[styles.h, { color: colors.text }]}>{r.name}</Text>
      <Muted>{lt.rout.exercises(r.exercises.length)}</Muted>
      {overlay.waiting.has(r.id) ? <Muted>{'⏳ ' + lt.queue.waitingBadge}</Muted> : null}
      {r.exercises.map((e) => (
        <Text key={e.id} style={{ color: colors.text }}>{`${shownNames.get(e.exercise_id)?.name ?? lt.hist.unknownExercise} · ${isCardioRow(names, e.exercise_id) ? lt.rout.cardioTag : lt.rout.sets(e.sets)}`}</Text>
      ))}
      <View style={styles.row}>
        {isArchived ? (
          <Btn label={lt.rout.restore} accessibilityLabel={`${lt.rout.restore}: ${r.name}`} disabled={!can || stuck(r.id)} onPress={() => void archive(r, false)} grow />
        ) : (
          <>
            <Btn label={lt.rout.edit} accessibilityLabel={`${lt.rout.edit}: ${r.name}`} disabled={!can || stuck(r.id)} onPress={() => setEditing({ draft: draftOf(r), original: r, notes: [], key: r.id + r.revision })} grow />
            <Btn label={lt.rout.archive} accessibilityLabel={`${lt.rout.archive}: ${r.name}`} disabled={!can || stuck(r.id)} onPress={() => void archive(r, true)} grow />
          </>
        )}
      </View>
    </Card>
  );

  return (
    <Screen title={lt.rout.title}>
      <Muted>{lt.rout.intro}</Muted>
      <Muted>{res.fromPhone || res.refreshFailed ? '⚠ ' + lt.hist.fromPhone(when) : lt.hist.fresh(when)}</Muted>
      {res.refreshFailed ? <Muted>{'⚠ ' + lt.hist.refreshFailed}</Muted> : null}
      {res.saveFailed ? <Muted>{'⚠ ' + lt.hist.saveFailed}</Muted> : null}
      <PendingChanges scope="routines" describe={describe} />
      {message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{message}</Text> : null}
      {saved ? <SavedNotice replaced={saved === 'replaced'} mine={isRoutineEntry} /> : null}
      <Btn label={lt.rout.create} icon="add" variant="primary" size={56} disabled={!can} onPress={() => setEditing({ draft: emptyDraft(nextPosition), original: null, notes: [], key: 'new' + Date.now() })} />
      {active.length === 0 ? <ScreenState kind="empty" title={lt.rout.emptyTitle} hint={lt.rout.emptyHint} /> : active.map((r) => row(r, false))}
      {archived.length > 0 ? (
        <>
          <SectionTitle>{lt.rout.archivedTitle}</SectionTitle>
          {archived.map((r) => row(r, true))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
});

const exLine = (list: { exercise_id: string; sets: number | null }[], names: Map<string, { name: string }>): string =>
  list.length === 0
    ? lt.rout.noneExercises
    : list.map((e) => `${names.get(e.exercise_id)?.name ?? lt.hist.unknownExercise}${e.sets === null ? '' : ` ×${e.sets}`}`).join(', ');
