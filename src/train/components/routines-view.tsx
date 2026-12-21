import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { lt as sharedLt } from '@/i18n/lt';
import { useTheme } from '@/theme/use-theme';
import { describeError } from '../domain/db-error';
import { formatVilniusDateTime, indexNames } from '../domain/history';
import { newId } from '../domain/ids';
import { activeRoutines, archivedRoutines, draftOf, emptyDraft, type Routine, type RoutineDraft } from '../domain/routines';
import { notifyChanged } from '../data/data-changed';
import { DataError } from '../data/hevy-import-client';
import { loadRoutinesData, setRoutineArchived, type RoutinesData } from '../data/routines-client';
import { takeRoutineSeed, type RoutineSeed } from '../data/routine-seed';
import { withSaveLimit } from '../data/save-limit';
import { getSupabase } from '../data/supabase';
import { useCachedResource } from '../data/use-cached-resource';
import { useLocalizedNames } from '../data/use-localized-names';
import { trainLt as lt } from '../i18n/lt';
import { ReadError } from './read-error';
import { RoutineEditor } from './routine-editor';
import { Btn, Card, Muted, SectionTitle } from './ui';

type Editing = { draft: RoutineDraft; original: Routine | null; notes: string[]; key: string } | null;

/** The routines of the connected database: list, create (from nothing or from a done workout), edit, archive, restore. */
export function RoutinesView() {
  const { colors } = useTheme();
  const res = useCachedResource<RoutinesData>('routines', loadRoutinesData);
  const [editing, setEditing] = useState<Editing>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** An archive / restore whose answer did not arrive: the same change is sent again on "try again". */
  const [unsure, setUnsure] = useState<{ routine: Routine; archived: boolean } | null>(null);
  /** A routine made from a workout waits for the list, so that it can be put at the end of it. */
  const [seed, setSeed] = useState<RoutineSeed | null>(null);
  /** The change_id of an archive / restore, kept until it is answered, so a lost answer is not a conflict with itself. */
  const ops = useRef(new Map<string, string>());

  // A routine made from a workout waits here until this screen is shown.
  useFocusEffect(
    useCallback(() => {
      const s = takeRoutineSeed();
      if (s) setSeed(s);
    }, []),
  );

  const names = useMemo(() => indexNames(res.data?.names ?? []), [res.data]);
  const shownNames = useLocalizedNames(names);
  const all = res.data?.routines ?? [];
  const nextPosition = all.reduce((m, r) => Math.max(m, r.position + 1), 0);
  // A routine from a workout opens once the list was read from the server (it goes after the last routine). From then
  // on it is an ordinary open editor: losing the connection afterwards must not close it or change its draft.
  const seedReady = !!seed && !editing && res.phase === 'ready' && res.canChange;
  if (seed && seedReady) {
    setEditing({ draft: { ...seed.draft, position: nextPosition }, original: null, notes: seed.notes, key: seed.draft.id });
    setSeed(null);
  }

  async function archive(r: Routine, archived: boolean) {
    const sb = getSupabase();
    if (!sb) return;
    const key = `${r.id}:${archived}:${r.revision}`;
    const changeId = ops.current.get(key) ?? newId();
    ops.current.set(key, changeId);
    setBusyId(r.id);
    setMessage(null);
    try {
      const a = await withSaveLimit(setRoutineArchived(sb, r.id, r.revision, changeId, archived));
      if (a.result === 'conflict') setMessage(lt.rout.conflictTitle + '. ' + lt.hist.refreshing);
      ops.current.delete(key);
      setUnsure(null);
    } catch (e) {
      if (!(e instanceof DataError) || e.network) {
        setUnsure({ routine: r, archived });
      } else {
        const code = describeError(e).code;
        setMessage('⚠ ' + lt.rout.failed + (code ? ` ${sharedLt.states.errorCode(code)}` : ''));
      }
    } finally {
      setBusyId(null);
      notifyChanged('routines');
    }
  }

  if (editing) {
    return (
      <Screen title={lt.rout.title}>
        <RoutineEditor
          key={editing.key}
          initial={editing.draft}
          original={editing.original}
          names={names}
          notes={editing.notes}
          onClose={(outcome) => {
            setEditing(null);
            setSeed(null);
            if (outcome === 'saved') setMessage(lt.rout.saved);
            if (outcome !== 'none') notifyChanged('routines');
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
          <>
            <ScreenState kind="empty" title={'⚠ ' + lt.hist.noConnTitle} hint={lt.hist.noConnHint} />
            <Btn label={lt.hist.retry} onPress={res.refresh} />
          </>
        )}
      </Screen>
    );
  }

  const active = activeRoutines(all);
  const archived = archivedRoutines(all);
  const can = res.canChange;
  const locked = busyId !== null;
  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';

  const row = (r: Routine, isArchived: boolean) => (
    <Card key={r.id} label={r.name}>
      <Text style={[styles.h, { color: colors.text }]}>{r.name}</Text>
      <Muted>{lt.rout.exercises(r.exercises.length)}</Muted>
      {r.exercises.map((e) => (
        <Text key={e.id} style={{ color: colors.text }}>{`${shownNames.get(e.exercise_id)?.name ?? lt.hist.unknownExercise} · ${lt.rout.sets(e.sets)}`}</Text>
      ))}
      <View style={styles.row}>
        {isArchived ? (
          <Btn label={lt.rout.restore} accessibilityLabel={`${lt.rout.restore}: ${r.name}`} disabled={!can || locked} onPress={() => void archive(r, false)} grow />
        ) : (
          <>
            <Btn label={lt.rout.edit} accessibilityLabel={`${lt.rout.edit}: ${r.name}`} disabled={!can || locked} onPress={() => setEditing({ draft: draftOf(r), original: r, notes: [], key: r.id + r.revision })} grow />
            <Btn label={lt.rout.archive} accessibilityLabel={`${lt.rout.archive}: ${r.name}`} disabled={!can || locked} onPress={() => void archive(r, true)} grow />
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
      {!can ? (
        <Card label={lt.rout.offlineTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.rout.offlineTitle}</Text>
          <Muted>{lt.rout.offlineBody}</Muted>
          <Btn label={lt.hist.retry} onPress={res.refresh} />
        </Card>
      ) : null}
      {unsure ? (
        <Card label={lt.rout.unsureTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.rout.unsureTitle + ': ' + unsure.routine.name}</Text>
          <Muted>{lt.rout.unsureBody}</Muted>
          <Btn label={lt.rout.unsureRetry} variant="primary" disabled={locked} onPress={() => void archive(unsure.routine, unsure.archived)} />
        </Card>
      ) : null}
      {message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{message}</Text> : null}
      <Btn label={lt.rout.create} icon="add" variant="primary" size={56} disabled={!can || locked} onPress={() => setEditing({ draft: emptyDraft(nextPosition), original: null, notes: [], key: 'new' + Date.now() })} />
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
