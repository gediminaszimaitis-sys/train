import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTokens } from '@/theme/theme-override';
import { formatDecimal } from '../domain/numbers';
import type { Decision, SuggestionOffer } from '../domain/suggestion-flow';
import { reasonText } from '../domain/suggestion-text';
import type { StoredExercise } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';
import { NumberField } from './number-field';
import { Btn, Muted } from './ui';
import { Text } from '@/components/text';
import { Notice } from '@/components/notice';

export type SuggestionDecision = { decision: Decision; weight: number | null; reps: number[] };

type Props = {
  exercise: StoredExercise;
  name: string;
  phase: 'loading' | 'ready' | 'unavailable';
  offer: SuggestionOffer | null;
  fromPhone: boolean;
  /** What happened to the suggestion that was just decided (kept after the suggestion itself is gone). */
  note: string | null;
  onDecide: (d: SuggestionDecision) => void;
};

/** "1" -> "10", reps of the sets as "10/10/9". */
const repsText = (reps: number[]) => reps.join('/');

/**
 * The suggestion for the next sets of an exercise, above its sets: the numbers, the reason, and Accept / Change / Reject.
 * Accepting only fills in the planned numbers of the sets that are not ticked yet; no set is ticked by it.
 * It has its own loading, nothing-to-read and no-connection states and stays out of the way when there is nothing to suggest.
 */
export function SuggestionBar({ exercise, name, phase, offer, fromPhone, note, onDecide }: Props) {
  const tok = useTokens();
  const [editing, setEditing] = useState(false);
  if (exercise.kind !== 'strength') return null;

  if (!offer) {
    if (note) return <Text tone="textMuted" accessibilityRole="text" accessibilityLiveRegion="polite">{note}</Text>;
    if (phase === 'loading') return <Muted>{lt.suggestBar.loading}</Muted>;
    if (phase === 'unavailable') return <Muted>{lt.suggestBar.unavailable}</Muted>;
    return null; // nothing to suggest: no earlier workout of this exercise
  }

  const s = offer.suggestion;
  const plan = s.weight === null ? lt.suggestBar.planRepsOnly(repsText(s.reps)) : lt.suggestBar.planWeightReps(formatDecimal(s.weight), repsText(s.reps));

  if (editing) {
    return <Editor key={offer.key} name={name} weight={s.weight} reps={s.reps} onCancel={() => setEditing(false)} onSave={(weight, reps) => { setEditing(false); onDecide({ decision: 'edit', weight, reps }); }} />;
  }

  return (
    <View style={[styles.box, { borderColor: tok.color.primary, backgroundColor: tok.color.bg }]} role="group" aria-label={`${lt.suggest.title}: ${name}`}>
      {note ? <Notice tone="error" variant="smallStrong" role="alert">{note}</Notice> : null}
      <Text variant="bodyStrong">{`${lt.suggest.title}: ${plan}`}</Text>
      {s.code === 'pain' ? <Notice tone="error" variant="smallStrong" role="alert">{lt.suggestBar.painNoRaise}</Notice> : null}
      <Text>{reasonText(s)}</Text>
      <Muted>{`${lt.suggest.rule(s.ruleVersion)}${fromPhone ? ' · ' + lt.suggestBar.fromPhone : ''}`}</Muted>
      <Muted>{lt.suggestBar.acceptNote}</Muted>
      <View style={styles.row}>
        <Btn label={lt.suggestBar.accept} accessibilityLabel={lt.suggestBar.acceptLabel(name)} variant="primary" grow onPress={() => onDecide({ decision: 'accept', weight: s.weight, reps: s.reps })} />
        <Btn label={lt.suggestBar.edit} accessibilityLabel={lt.suggestBar.editLabel(name)} grow onPress={() => setEditing(true)} />
        <Btn label={lt.suggestBar.reject} accessibilityLabel={lt.suggestBar.rejectLabel(name)} grow onPress={() => onDecide({ decision: 'reject', weight: null, reps: [] })} />
      </View>
    </View>
  );
}

function Editor({ name, weight, reps, onCancel, onSave }: { name: string; weight: number | null; reps: number[]; onCancel: () => void; onSave: (weight: number | null, reps: number[]) => void }) {
  const tok = useTokens();
  const [w, setW] = useState<number | null>(weight);
  const [r, setR] = useState<(number | null)[]>(reps);
  const valid = r.every((x) => x !== null) && (weight === null || w !== null);
  return (
    <View style={[styles.box, { borderColor: tok.color.primary, backgroundColor: tok.color.bg }]} role="group" aria-label={`${lt.suggestBar.editTitle}: ${name}`}>
      <Text variant="bodyStrong">{`${lt.suggestBar.editTitle}: ${name}`}</Text>
      <View style={styles.row}>
        {weight !== null ? <NumberField value={w} onChange={setW} label={`${lt.suggestBar.weightLabel}: ${name}`} width={96} /> : null}
        {r.map((x, i) => (
          <NumberField key={i} integer value={x} onChange={(v) => setR((cur) => cur.map((y, j) => (j === i ? v : y)))} label={`${lt.suggestBar.repsLabel(i + 1)}: ${name}`} width={64} />
        ))}
      </View>
      {!valid ? <Muted>{lt.suggestBar.editInvalid}</Muted> : null}
      <View style={styles.row}>
        <Btn label={lt.suggestBar.editSave} variant="primary" grow disabled={!valid} onPress={() => onSave(weight === null ? null : w, r as number[])} />
        <Btn label={lt.suggestBar.editCancel} grow onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, borderRadius: 10, padding: 10, gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
