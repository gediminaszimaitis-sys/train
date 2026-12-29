import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import type { ExerciseName, NameIndex } from '../domain/history';
import {
  addExercise, changeSets, exerciseOptions, isCardioRow, isChanged, moveExercise, problemOf, removeExercise,
  type Routine, type RoutineDraft,
} from '../domain/routines';
import type { CloseOutcome } from '../domain/save-flow';
import { useChangeQueue } from '../data/change-queue';
import { useUnsavedChanges, useUnsavedOptional } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { ExerciseSearch } from './exercise-search';
import { useExerciseCard } from './exercise-card-host';
import { useLocalizedNames } from '../data/use-localized-names';
import { TextField } from './text-field';
import { Btn, Card, Muted, SectionTitle } from './ui';

type Status = 'idle' | 'saving' | 'failed' | 'blocked';

/**
 * Edits one routine. Nothing is written until "Išsaugoti". Leaving with changes asks first. "Išsaugoti" writes the change
 * on the phone (the queue) and closes; sending it is the queue's job, so a lost connection or answer never blocks editing.
 */
export function RoutineEditor({
  initial, original, serverRevision, names, notes, onClose,
}: {
  initial: RoutineDraft;
  /** The routine as the server has it; null for a new one. */
  original: Routine | null;
  /** The revision the server had at the last read (null: the routine is not on the server). */
  serverRevision: number | null;
  names: NameIndex;
  notes: string[];
  /** `saved`: it is on the phone, waiting to be sent; `reread`: only read the list again; `none`: nothing changed. */
  onClose: (o: CloseOutcome) => void;
}) {
  const { colors } = useTheme();
  const guard = useUnsavedOptional();
  const [draft, setDraft] = useState(initial);
  const shown = useLocalizedNames(names);
  const card = useExerciseCard();
  const queue = useChangeQueue();
  const [status, setStatus] = useState<Status>('idle');
  const [picking, setPicking] = useState(false);

  const dirty = isChanged(draft, original);
  const closing = (): CloseOutcome => 'none';
  useUnsavedChanges(dirty, () => onClose(closing()));
  const problem = problemOf(draft);
  const busy = status === 'saving';

  const leave = () => (guard ? guard.leave(() => onClose(closing())) : onClose(closing()));

  async function save() {
    setStatus('saving');
    const r = await queue.enqueueRoutine(draft, serverRevision);
    if (r === 'storageFailed') return setStatus('failed');
    if (r === 'blocked') return setStatus('blocked');
    setStatus('idle');
    // the editor is closed through the guard-free path: it is on the phone
    guard?.register(false, () => undefined);
    onClose(r === 'replaced' ? 'replaced' : 'saved');
  }

  if (picking) {
    return (
      <View style={styles.gap}>
        <Btn label={lt.rout.pickBack} icon="chevron-back" onPress={() => setPicking(false)} style={styles.back} />
        <SectionTitle>{lt.rout.pickTitle}</SectionTitle>
        <ExerciseSearch
          items={exerciseOptions(names)}
          label={lt.rout.pickSearch}
          cardioFilter
          noneText={lt.rout.pickNone}
          render={(e: ExerciseName, n) => (
            <Btn label={n.sub ? `${n.main}\n${n.sub}` : n.main} accessibilityLabel={n.main} size={48} onPress={() => { setDraft(addExercise(draft, e.id)); setPicking(false); }} />
          )}
        />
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
            {isCardioRow(names, e.exerciseId) ? (
              <Text style={[styles.value, { color: colors.text }]}>{lt.rout.cardioTag}</Text>
            ) : (
              <View style={styles.row}>
                <Btn label="−" accessibilityLabel={`${lt.rout.minus}: ${name}`} disabled={busy} onPress={() => setDraft(changeSets(draft, i, -1))} />
                <Text accessibilityLiveRegion="polite" style={[styles.value, { color: colors.text }]}>{lt.rout.sets(e.sets)}</Text>
                <Btn label="+" accessibilityLabel={`${lt.rout.plus}: ${name}`} disabled={busy} onPress={() => setDraft(changeSets(draft, i, 1))} />
              </View>
            )}
          </Card>
        );
      })}
      <Btn label={lt.rout.addExercise} icon="add" disabled={busy} onPress={() => setPicking(true)} />

      {status === 'failed' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.queue.noStorage}</Text> : null}
      {status === 'blocked' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.queue.blocked}</Text> : null}

      <Btn label={busy ? lt.rout.saving : lt.rout.save} variant="primary" size={56} disabled={busy || problem !== null || !dirty} onPress={() => void save()} />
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
