import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { lt as sharedLt } from '@/i18n/lt';
import { useTheme } from '@/theme/use-theme';
import { describeError } from '../domain/db-error';
import type { ExerciseName, NameIndex } from '../domain/history';
import { newId } from '../domain/ids';
import {
  addExercise, changeSets, exerciseOptions, isChanged, moveExercise, problemOf, removeExercise, sameContent, toPayload,
  type Routine, type RoutineDraft,
} from '../domain/routines';
import { runSave, type CloseOutcome } from '../domain/save-flow';
import { DataError } from '../data/hevy-import-client';
import { loadRoutinesData, saveRoutine } from '../data/routines-client';
import { withSaveLimit } from '../data/save-limit';
import { getSupabase } from '../data/supabase';
import { useUnsavedChanges, useUnsavedOptional } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { ExerciseSearch } from './exercise-search';
import { useExerciseCard } from './exercise-card-host';
import { useLocalizedNames } from '../data/use-localized-names';
import { TextField } from './text-field';
import { Btn, Card, Muted, SectionTitle } from './ui';

type Status = 'idle' | 'saving' | 'unsure' | 'failed' | 'archived' | 'conflict' | 'gone';

const exLine = (r: { exercises: { exerciseId?: string; exercise_id?: string; sets: number | null }[] }, names: NameIndex): string =>
  r.exercises.length === 0
    ? lt.rout.noneExercises
    : r.exercises.map((e) => `${names.get((e.exerciseId ?? e.exercise_id) as string)?.name ?? lt.hist.unknownExercise}${e.sets === null ? '' : ` ×${e.sets}`}`).join(', ');

/**
 * Edits one routine. Nothing is written until "Išsaugoti". Leaving with changes asks first. If the answer to a save is
 * lost, "try again" sends the same change again, so there is still one routine, with the latest changes.
 */
export function RoutineEditor({
  initial, original, names, notes, onClose,
}: {
  initial: RoutineDraft;
  /** The routine as the server has it; null for a new one. */
  original: Routine | null;
  names: NameIndex;
  notes: string[];
  /** `saved`: say so and read the list again; `reread`: only read the list again; `none`: nothing changed. */
  onClose: (o: CloseOutcome) => void;
}) {
  const { colors } = useTheme();
  const guard = useUnsavedOptional();
  const [draft, setDraft] = useState(initial);
  const shown = useLocalizedNames(names);
  const card = useExerciseCard();
  const [status, setStatus] = useState<Status>('idle');
  const [code, setCode] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [server, setServer] = useState<Routine | null>(null);

  const dirty = isChanged(draft, original) || draft.pending !== null;
  // "leave without saving" closes the editor and drops the draft; if it is unknown whether the server wrote it, the list is read again
  const closing = (): CloseOutcome => (draft.pending !== null ? 'reread' : 'none');
  useUnsavedChanges(dirty, () => onClose(closing()));
  const problem = problemOf(draft);
  const busy = status === 'saving';

  const leave = () => (guard ? guard.leave(() => onClose(closing())) : onClose(closing()));

  async function save(from: RoutineDraft = draft) {
    const sb = getSupabase();
    if (!sb) return;
    setStatus('saving');
    const out = await runSave(
      from, (p) => withSaveLimit(saveRoutine(sb, p)), toPayload, sameContent, newId,
      (e) => !(e instanceof DataError) || e.network,
    );
    setDraft(out.draft);
    if (out.kind === 'saved') {
      setStatus('idle');
      // the editor is closed through the guard-free path: it is saved
      guard?.register(false, () => undefined);
      onClose('saved');
    } else if (out.kind === 'conflict') {
      try {
        const fresh = await loadRoutinesData(sb);
        setServer(fresh.routines.find((r) => r.id === draft.id) ?? null);
        setStatus('conflict');
      } catch {
        setStatus('failed');
      }
    } else if (out.kind === 'archived') setStatus('archived');
    else if (out.kind === 'not_found') setStatus('gone');
    else if (out.kind === 'unsure') setStatus('unsure');
    else {
      setCode(describeError(out.error).code);
      setStatus('failed');
    }
  }

  if (picking) {
    return (
      <View style={styles.gap}>
        <Btn label={lt.rout.pickBack} icon="chevron-back" onPress={() => setPicking(false)} style={styles.back} />
        <SectionTitle>{lt.rout.pickTitle}</SectionTitle>
        <ExerciseSearch
          items={exerciseOptions(names)}
          label={lt.rout.pickSearch}
          noneText={lt.rout.pickNone}
          render={(e: ExerciseName, n) => (
            <Btn label={n.sub ? `${n.main}\n${n.sub}` : n.main} accessibilityLabel={n.main} size={48} onPress={() => { setDraft(addExercise(draft, e.id)); setPicking(false); }} />
          )}
        />
      </View>
    );
  }

  if (status === 'conflict') {
    return (
      <View style={styles.gap}>
        <Card label={lt.rout.conflictTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.rout.conflictTitle}</Text>
          <Muted>{lt.rout.conflictBody}</Muted>
        </Card>
        <Card label={lt.rout.mine}>
          <Text style={[styles.h, { color: colors.text }]}>{lt.rout.mine}</Text>
          <Text style={{ color: colors.text }}>{lt.rout.versionLine(draft.name.trim(), exLine(draft, shown))}</Text>
          <Btn
            label={lt.rout.keepMine}
            variant="primary"
            disabled={!server || busy}
            onPress={() => server && void save({ ...draft, baseRevision: server.revision, changeId: newId(), pending: null })}
          />
        </Card>
        <Card label={lt.rout.theirs}>
          <Text style={[styles.h, { color: colors.text }]}>{lt.rout.theirs}</Text>
          <Text style={{ color: colors.text }}>{server ? lt.rout.versionLine(server.name, exLine(server, shown)) : lt.rout.gone}</Text>
          <Btn
            label={lt.rout.keepTheirs}
            disabled={busy}
            onPress={() => {
              guard?.register(false, () => undefined);
              onClose('reread');
            }}
          />
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      <Btn label={lt.rout.back} icon="chevron-back" disabled={busy} onPress={leave} style={styles.back} />
      <SectionTitle>{original ? lt.rout.edit : lt.rout.create}</SectionTitle>
      {notes.map((n) => <Muted key={n}>{'ℹ ' + n}</Muted>)}
      <TextField label={lt.rout.nameLabel} value={draft.name} disabled={busy} onChange={(name) => setDraft({ ...draft, name })} error={problem === 'name' ? lt.rout.nameNeeded : undefined} />
      {draft.exercises.length === 0 ? <Muted>{lt.rout.noExercises}</Muted> : null}
      {draft.exercises.map((e, i) => {
        const name = shown.get(e.exerciseId)?.name ?? lt.hist.unknownExercise;
        return (
          <Card key={e.id} label={name}>
            <Text style={[styles.h, { color: colors.text }]}>{`${i + 1}. ${name}`}</Text>
            {e.supersetGroup !== null ? <Muted>{lt.rout.superset(e.supersetGroup)}</Muted> : null}
            <Btn label={lt.card.open} icon="information-circle-outline" accessibilityLabel={lt.card.openLabel(name)} onPress={() => card.openCard(e.exerciseId)} />
            <View style={styles.row}>
              <Btn label="↑" accessibilityLabel={`${lt.rout.up}: ${name}`} disabled={busy || i === 0} onPress={() => setDraft(moveExercise(draft, i, -1))} />
              <Btn label="↓" accessibilityLabel={`${lt.rout.down}: ${name}`} disabled={busy || i === draft.exercises.length - 1} onPress={() => setDraft(moveExercise(draft, i, 1))} />
              <Btn label={lt.rout.remove} accessibilityLabel={`${lt.rout.remove}: ${name}`} disabled={busy} onPress={() => setDraft(removeExercise(draft, i))} grow />
            </View>
            <View style={styles.row}>
              <Btn label="−" accessibilityLabel={`${lt.rout.minus}: ${name}`} disabled={busy} onPress={() => setDraft(changeSets(draft, i, -1))} />
              <Text accessibilityLiveRegion="polite" style={[styles.value, { color: colors.text }]}>{lt.rout.sets(e.sets)}</Text>
              <Btn label="+" accessibilityLabel={`${lt.rout.plus}: ${name}`} disabled={busy} onPress={() => setDraft(changeSets(draft, i, 1))} />
            </View>
          </Card>
        );
      })}
      <Btn label={lt.rout.addExercise} icon="add" disabled={busy} onPress={() => setPicking(true)} />

      {status === 'unsure' ? (
        <Card label={lt.rout.unsureTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.rout.unsureTitle}</Text>
          <Muted>{lt.rout.unsureBody}</Muted>
          <Btn label={lt.rout.unsureRetry} variant="primary" disabled={busy} onPress={() => void save()} />
        </Card>
      ) : null}
      {status === 'failed' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.rout.failed + (code ? ` ${sharedLt.states.errorCode(code)}` : '')}</Text> : null}
      {status === 'archived' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.rout.archivedNoEdit}</Text> : null}
      {status === 'gone' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.rout.gone}</Text> : null}

      {status !== 'unsure' ? (
        <Btn label={busy ? lt.rout.saving : lt.rout.save} variant="primary" size={56} disabled={busy || problem !== null || !dirty} onPress={() => void save()} />
      ) : null}
      <Btn label={lt.rout.cancel} variant="plain" disabled={busy} onPress={leave} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
});
