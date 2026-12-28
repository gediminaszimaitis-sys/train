import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime } from '../domain/history';
import { lastSetFor, type LastTime } from '../domain/last-times';
import { doneCountOf, type Hint, type SetPatch } from '../domain/workout-edit';
import type { StoredExercise } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';
import { LiveSetRow, type BarField } from './live-set-row';
import { Btn, Card, Muted } from './ui';
import { useExerciseCard } from './exercise-card-host';

type Props = {
  /** What was typed (the numbers in the fields). */
  exercise: StoredExercise;
  /** What the phone's storage has confirmed (the ticks). `null` = not stored yet. */
  stored: StoredExercise | null;
  last: LastTime | undefined;
  lastState: 'loading' | 'ready' | 'missing';
  stepKg: number;
  bar: { setId: string; field: BarField } | null;
  onOpenBar: (setId: string, field: BarField) => void;
  onPatchSet: (setId: string, patch: SetPatch) => void;
  onTick: (setId: string, hint: Hint) => void;
  onUntick: (setId: string) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onNote: (note: string) => void;
  onPain: (pain: boolean) => void;
  onRemove: () => void;
  onChange: () => void;
  onMove: (dir: 'up' | 'down') => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** The exercise below can be joined into a superset with this one. */
  canJoin: boolean;
  onJoin: () => void;
  onSplit: () => void;
  disabled?: boolean;
  /** A finished workout is being edited: no "last time" line and no rest. */
  edit?: boolean;
  /** The suggestion for this exercise (its own loading, offline and decided states), shown BELOW the sets: it arrives late and must not move a set row. */
  suggestion?: ReactNode;
  /** The names to show, by the language chosen in Settings (the stored name is Lithuanian). */
  shownName?: { main: string; sub: string | null };
};

/** One exercise of the real workout: its sets, the previous workout's numbers beside them, note, pain flag and removal. */
export function LiveExerciseCard(p: Props) {
  const { colors } = useTheme();
  const e = p.exercise;
  const card = useExerciseCard();
  const name = p.shownName?.main ?? e.name ?? lt.hist.unknownExercise;
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(e.note !== '');
  const [confirm, setConfirm] = useState(false);
  const [rpeFor, setRpeFor] = useState<string | null>(null);
  const ticked = doneCountOf(e);
  const storedDone = new Set((p.stored?.sets ?? []).filter((s) => s.done).map((s) => s.id));
  const types = e.sets.map((s) => s.type);
  const unit = e.kind === 'time' ? lt.live.durationLabel : e.loadKind === 'per_hand' ? lt.workout.weightPerHand : e.loadKind === 'assisted' ? lt.live.weightAssisted : e.loadKind === 'bodyweight' ? lt.live.weightExtra : lt.workout.weightKg;

  return (
    <Card label={name} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>{name}</Text>
          {p.shownName?.sub ? <Muted>{p.shownName.sub}</Muted> : null}
          <Muted>{unit}</Muted>
          {e.supersetGroup !== null ? <Text style={[styles.badge, { color: colors.primary }]}>{lt.live.supersetBadge(e.supersetGroup)}</Text> : null}
        </View>
        <View style={styles.order}>
          <Btn label="" icon="chevron-up" accessibilityLabel={lt.live.moveUpLabel(name)} disabled={!p.canMoveUp} onPress={() => p.onMove('up')} />
          <Btn label="" icon="chevron-down" accessibilityLabel={lt.live.moveDownLabel(name)} disabled={!p.canMoveDown} onPress={() => p.onMove('down')} />
        </View>
        <Btn label="" icon="ellipsis-horizontal" accessibilityLabel={`${lt.live.exerciseMenu}: ${name}`} onPress={() => setMenuOpen((o) => !o)} />
      </View>
      {p.edit ? null : (
        <Muted>
          {p.last
            ? lt.live.lastTimeOn(p.last.localDate ?? formatVilniusDateTime(p.last.at).slice(0, 10))
            : p.lastState === 'loading' ? lt.live.lastLoading : p.lastState === 'missing' ? lt.live.lastMissing : lt.live.lastNone}
        </Muted>
      )}
      {e.pain ? <Text accessibilityRole="alert" style={[styles.pain, { color: colors.danger }]}>{lt.live.painOn}</Text> : null}

      {menuOpen ? (
        <View style={[styles.menu, { borderColor: colors.border, backgroundColor: colors.background }]} role="group" aria-label={lt.live.exerciseMenu}>
          <Btn label={lt.card.open} icon="information-circle-outline" accessibilityLabel={lt.card.openLabel(name)} onPress={() => { setMenuOpen(false); card.openCard(e.exerciseId); }} />
          <Btn label={lt.workout.menuNote} icon="create-outline" onPress={() => { setNoteOpen(true); setMenuOpen(false); }} />
          <Btn label={e.pain ? lt.live.painClear : lt.live.painToggle} icon="alert-circle-outline" onPress={() => { p.onPain(!e.pain); setMenuOpen(false); }} />
          <Btn label={lt.live.changeExercise} icon="swap-horizontal-outline" onPress={() => { setMenuOpen(false); p.onChange(); }} />
          {p.canJoin ? <Btn label={lt.live.supersetJoin} icon="link-outline" onPress={() => { p.onJoin(); setMenuOpen(false); }} /> : null}
          {e.supersetGroup !== null ? <Btn label={lt.live.supersetSplit} icon="unlink-outline" onPress={() => { p.onSplit(); setMenuOpen(false); }} /> : null}
          <Btn label={lt.live.removeExercise} icon="trash-outline" onPress={() => { setConfirm(true); setMenuOpen(false); }} />
        </View>
      ) : null}

      {confirm ? (
        <View style={[styles.menu, { borderColor: colors.border, backgroundColor: colors.background }]} role="group" aria-label={lt.live.removeExerciseTitle}>
          <Text accessibilityRole="alert" style={[styles.confirmTitle, { color: colors.text }]}>{'⚠ ' + lt.live.removeExerciseTitle}</Text>
          <Muted>{lt.live.removeExerciseBody(ticked)}</Muted>
          <Btn label={lt.live.removeExerciseYes} onPress={() => { setConfirm(false); p.onRemove(); }} />
          <Btn label={lt.live.removeExerciseNo} variant="primary" onPress={() => setConfirm(false)} />
        </View>
      ) : null}

      {noteOpen ? (
        <TextInput
          accessibilityLabel={`${lt.live.exerciseNoteLabel}: ${name}`}
          aria-label={`${lt.live.exerciseNoteLabel}: ${name}`}
          value={e.note}
          onChangeText={p.onNote}
          placeholder={lt.workout.notePlaceholder}
          placeholderTextColor={colors.textMuted}
          multiline
          style={[styles.note, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        />
      ) : null}

      {e.sets.map((s, i) => (
        <LiveSetRow
          key={s.id}
          sets={e.sets}
          index={i}
          kind={e.kind}
          loadKind={e.loadKind}
          doneStored={storedDone.has(s.id)}
          lastState={p.lastState}
          last={lastSetFor(p.last, types, i)}
          prev={i > 0 ? e.sets[i - 1] : null}
          stepKg={p.stepKg}
          barField={p.bar?.setId === s.id ? p.bar.field : null}
          onOpenBar={(f) => p.onOpenBar(s.id, f)}
          onPatch={(patch) => p.onPatchSet(s.id, patch)}
          onTick={(hint) => p.onTick(s.id, hint)}
          onUntick={() => p.onUntick(s.id)}
          onRemove={() => p.onRemoveSet(s.id)}
          rpeOpen={rpeFor === s.id}
          onRpeOpen={(open) => setRpeFor(open ? s.id : rpeFor === s.id ? null : rpeFor)}
        />
      ))}

      {/* below the sets, so that when it arrives (or changes) no set row under a finger moves */}
      {p.suggestion ?? null}

      <Btn label={lt.live.addSet} accessibilityLabel={lt.live.addSetLabel(name)} onPress={p.onAddSet} disabled={p.disabled} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  headText: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: '700' },
  badge: { fontSize: 14, fontWeight: '700' },
  order: { flexDirection: 'row', gap: 4 },
  pain: { fontSize: 14, fontWeight: '700' },
  menu: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 8 },
  confirmTitle: { fontSize: 16, fontWeight: '700' },
  note: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16, minHeight: 48 },
});
