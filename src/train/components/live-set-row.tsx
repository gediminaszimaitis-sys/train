import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { roundTo, formatDecimal } from '../domain/numbers';
import type { LastSet } from '../domain/last-times';
import type { SetType } from '../domain/metrics';
import type { Hint, SetPatch } from '../domain/workout-edit';
import type { ExerciseKind, StoredSet } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';
import { NumberField } from './number-field';
import { RpePicker } from './rpe-picker';
import { Btn, Chip, WORKOUT_TOUCH } from './ui';

export type BarField = 'weight' | 'reps' | 'duration';

type Props = {
  sets: StoredSet[];
  index: number;
  kind: ExerciseKind;
  loadKind: string;
  /** From the phone's storage: only this says a set is recorded. The numbers in the fields come from `sets` (what was typed). */
  doneStored: boolean;
  /** Whether the previous workout's numbers have been read yet: a tick pressed before that waits for them. */
  lastState: 'loading' | 'ready' | 'missing';
  last: LastSet | null;
  /** The set before this one in this workout: its numbers stand in when there is no previous workout. */
  prev: StoredSet | null;
  stepKg: number;
  barField: BarField | null;
  onOpenBar: (f: BarField) => void;
  onPatch: (patch: SetPatch) => void;
  onTick: (hint: Hint) => void;
  onUntick: () => void;
  onRemove: () => void;
  rpeOpen: boolean;
  onRpeOpen: (open: boolean) => void;
};

const TYPES: SetType[] = ['normal', 'warmup', 'drop', 'failure'];
const DURATION_STEP = 5;

export function badgeOf(sets: { type: SetType }[], index: number): string {
  const t = sets[index].type;
  if (t === 'warmup') return 'A';
  if (t === 'drop') return 'D';
  if (t === 'failure') return 'N';
  return String(sets.slice(0, index + 1).filter((x) => x.type === 'normal').length);
}

/** "60 kg × 8 · RPE 8", "45 s": what the previous workout's set looked like. */
export function formatLastSet(l: LastSet): string {
  const parts: string[] = [];
  if (l.durationS !== null) parts.push(`${l.durationS} ${lt.live.secondsUnit}`);
  else if (l.weight !== null) parts.push(`${formatDecimal(l.weight)} ${lt.units.kg} × ${l.reps ?? '–'}`);
  else parts.push(l.reps === null ? '–' : `× ${l.reps}`);
  if (l.type !== 'normal') parts.push(lt.setTypes[l.type].toLowerCase());
  if (l.rpe !== null) parts.push(lt.live.lastRpe(formatDecimal(l.rpe)));
  return parts.join(' · ');
}

/**
 * One set in one 360 px row: type, number(s), RPE, tick (all 48 px). The tick is drawn from what the phone's storage
 * confirmed (`doneStored`), the numbers from what was typed. Touching a number opens − / +; touching it again opens the keyboard.
 */
export function LiveSetRow(p: Props) {
  const { colors } = useTheme();
  const { sets, index, kind } = p;
  const set = sets[index];
  const badge = badgeOf(sets, index);
  const [typeOpen, setTypeOpen] = useState(false);
  const [need, setNeed] = useState(false);
  /** Ticked before the previous numbers arrived and with nothing typed: the tick is made as soon as they are there. */
  const [waiting, setWaiting] = useState(false);
  const hintWeight = p.last?.weight ?? p.prev?.weight ?? null;
  const hintReps = p.last?.reps ?? p.prev?.reps ?? null;
  const hintDuration = p.last?.durationS ?? p.prev?.durationS ?? null;
  const hint: Hint = useMemo(() => ({ weight: hintWeight, reps: hintReps, durationS: hintDuration }), [hintWeight, hintReps, hintDuration]);
  const time = kind === 'time';
  const weightLabel = p.loadKind === 'assisted' ? lt.live.weightAssisted : p.loadKind === 'bodyweight' ? lt.live.weightExtra : lt.workout.weightLabel;
  // The number the field had when the owner started editing it: a ticked set whose field is emptied and left gets it back.
  const [before, setBefore] = useState<number | null>(null);
  const enter = (v: number | null) => () => setBefore(v);
  const leave = (field: 'reps' | 'durationS') => (emptied: boolean) => {
    if (emptied && set.done && before !== null) p.onPatch({ [field]: before });
  };

  const countOf = time ? set.durationS ?? hint.durationS : set.reps ?? hint.reps;
  const countOk = typeof countOf === 'number' && Number.isInteger(countOf) && countOf >= 1;
  const openCountBar = () => p.onOpenBar(time ? 'duration' : 'reps');

  const tick = () => {
    if (p.doneStored) {
      setNeed(false);
      setWaiting(false);
      p.onUntick();
      p.onRpeOpen(false);
      return;
    }
    if (waiting) {
      setWaiting(false); // a second touch cancels the waiting
      return;
    }
    if (!countOk) {
      // never silent: either the numbers are still being read (the tick follows), or the owner is told what is missing
      if (p.lastState === 'loading') setWaiting(true);
      else {
        setNeed(true);
        openCountBar();
      }
      return;
    }
    setNeed(false);
    p.onTick(hint);
    p.onRpeOpen(true); // RPE is offered after every ticked set, but the set is already recorded without it
  };

  // The previous numbers arrived (or the owner typed the count): the waiting tick is made, or the owner is told.
  const { onTick, onRpeOpen, onOpenBar } = p;
  useEffect(() => {
    if (!waiting) return;
    if (!countOk && p.lastState === 'loading') return;
    const t = setTimeout(() => {
      setWaiting(false);
      if (countOk) {
        setNeed(false);
        onTick(hint);
        onRpeOpen(true);
      } else {
        setNeed(true);
        onOpenBar(time ? 'duration' : 'reps');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [waiting, countOk, p.lastState, hint, time, onTick, onRpeOpen, onOpenBar]);

  const stepWeight = (dir: -1 | 1) => Math.max(0, roundTo((set.weight ?? hint.weight ?? 0) + dir * p.stepKg));
  const stepWhole = (cur: number | null, h: number | null, step: number, dir: -1 | 1) => Math.max(1, (cur ?? h ?? 0) + dir * step);
  const rpeText = set.rpe === null ? '–' : formatDecimal(set.rpe);
  const typeLabel = lt.setTypes[set.type];

  return (
    <View style={[styles.set, { borderColor: colors.border }]} role="group" aria-label={`${lt.workout.setLabel} ${badge}`}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${lt.workout.setLabel} ${badge}, ${typeLabel.toLowerCase()}. ${lt.workout.typeChange}`}
          onPress={() => setTypeOpen((o) => !o)}
          style={[styles.badge, { borderColor: colors.border, backgroundColor: set.type === 'normal' ? colors.background : colors.surface }]}
        >
          <Text style={[styles.badgeText, { color: colors.text }]}>{badge}</Text>
        </Pressable>
        {time ? (
          <>
            <NumberField
              label={lt.live.durationLabel} value={set.durationS} placeholder={hint.durationS} integer width={96} max={36000}
              onChange={(durationS) => { setNeed(false); p.onPatch({ durationS }); }}
              onFocus={enter(set.durationS)} onBlur={leave('durationS')}
              selected={p.barField === 'duration'} onSelect={() => p.onOpenBar('duration')} selectLabel={lt.live.durationSelect}
            />
            <Text style={[styles.unit, { color: colors.textMuted }]}>{lt.live.secondsUnit}</Text>
          </>
        ) : (
          <>
            <NumberField
              label={weightLabel} value={set.weight} placeholder={hint.weight} width={66}
              onChange={(weight) => p.onPatch({ weight })}
              selected={p.barField === 'weight'} onSelect={() => p.onOpenBar('weight')} selectLabel={`${weightLabel}: ${lt.workout.selectField}`}
            />
            <Text style={[styles.unit, { color: colors.textMuted }]}>{lt.units.kg}</Text>
            <Text style={[styles.times, { color: colors.textMuted }]}>×</Text>
            <NumberField
              label={lt.workout.repsLabel} value={set.reps} placeholder={hint.reps} width={48} integer
              onChange={(reps) => { setNeed(false); p.onPatch({ reps }); }}
              onFocus={enter(set.reps)} onBlur={leave('reps')}
              selected={p.barField === 'reps'} onSelect={() => p.onOpenBar('reps')} selectLabel={`${lt.workout.repsLabel}: ${lt.workout.selectField}`}
            />
          </>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={set.rpe === null ? `${lt.workout.rpeButton}: ${lt.workout.rpeClear.toLowerCase()}` : `${lt.workout.rpeButton} ${formatDecimal(set.rpe)}`}
          onPress={() => p.onRpeOpen(!p.rpeOpen)}
          style={[styles.rpe, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Text style={[styles.rpeLabel, { color: colors.textMuted }]}>{lt.workout.rpeButton}</Text>
          <Text style={[styles.rpeValue, { color: colors.text }]}>{rpeText}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${lt.workout.setLabel} ${badge}`}
          accessibilityState={{ checked: p.doneStored }}
          aria-checked={p.doneStored}
          onPress={tick}
          style={[styles.check, { backgroundColor: p.doneStored ? colors.primary : colors.surface, borderColor: p.doneStored ? colors.primary : colors.border }]}
        >
          <Text style={[styles.checkText, { color: p.doneStored ? colors.onPrimary : colors.textMuted }]}>{p.doneStored ? '✓' : ''}</Text>
        </Pressable>
      </View>

      {p.last ? (
        <Text style={[styles.lastLine, { color: colors.textMuted }]}>{lt.live.lastTimeSet(formatLastSet(p.last))}</Text>
      ) : p.lastState === 'loading' ? (
        // room for the line that arrives with the previous numbers, so the rows below do not jump under a finger
        <Text aria-hidden style={[styles.lastLine, { color: colors.textMuted }]}>{'\u00A0'}</Text>
      ) : null}

      {p.barField ? (
        <View style={styles.barBox} role="group" aria-label={p.barField === 'weight' ? lt.workout.weightBar : p.barField === 'reps' ? lt.workout.repsBar : lt.live.durationBar}>
          <View style={styles.bar}>
            {p.barField === 'weight' ? (
              <>
                <Btn label="−" accessibilityLabel={lt.workout.weightMinus} onPress={() => p.onPatch({ weight: stepWeight(-1) })} />
                <Text accessibilityLiveRegion="polite" style={[styles.barText, { color: colors.text }]}>{`${lt.workout.stepLabel} ${formatDecimal(p.stepKg)} ${lt.units.kg}`}</Text>
                <Btn label="+" accessibilityLabel={lt.workout.weightPlus} onPress={() => p.onPatch({ weight: stepWeight(1) })} />
              </>
            ) : p.barField === 'reps' ? (
              <>
                <Btn label="−" accessibilityLabel={lt.workout.repsMinus} onPress={() => p.onPatch({ reps: stepWhole(set.reps, hint.reps, 1, -1) })} />
                <Text style={[styles.barText, { color: colors.text }]}>{`${lt.workout.stepLabel} 1`}</Text>
                <Btn label="+" accessibilityLabel={lt.workout.repsPlus} onPress={() => p.onPatch({ reps: stepWhole(set.reps, hint.reps, 1, 1) })} />
              </>
            ) : (
              <>
                <Btn label="−" accessibilityLabel={lt.live.durationMinus} onPress={() => p.onPatch({ durationS: stepWhole(set.durationS, hint.durationS, DURATION_STEP, -1) })} />
                <Text style={[styles.barText, { color: colors.text }]}>{lt.live.durationStep}</Text>
                <Btn label="+" accessibilityLabel={lt.live.durationPlus} onPress={() => p.onPatch({ durationS: stepWhole(set.durationS, hint.durationS, DURATION_STEP, 1) })} />
              </>
            )}
          </View>
          <Text style={[styles.barHint, { color: colors.textMuted }]}>{lt.workout.barHint}</Text>
        </View>
      ) : null}

      {waiting ? <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={[styles.error, { color: colors.text }]}>{lt.live.waitingLast}</Text> : null}
      {need ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{'⚠ ' + (time ? lt.live.needDuration : lt.workout.needReps)}</Text> : null}

      {typeOpen ? (
        <View style={styles.wrap} role="group" aria-label={`${lt.workout.setLabel} ${badge}: ${lt.workout.typeChange}`}>
          {TYPES.map((t) => (
            <Chip key={t} label={lt.setTypes[t]} selected={set.type === t} onPress={() => { p.onPatch({ type: t }); setTypeOpen(false); }} minWidth={72} />
          ))}
          {!p.doneStored ? <Btn label={lt.live.removeSet} onPress={p.onRemove} /> : null}
        </View>
      ) : null}

      {p.rpeOpen ? <RpePicker value={set.rpe} onPick={(rpe) => p.onPatch({ rpe })} onClose={() => p.onRpeOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  set: { gap: 6, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  badge: { width: WORKOUT_TOUCH, height: WORKOUT_TOUCH, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 16, fontWeight: '700' },
  unit: { fontSize: 13, width: 20 },
  times: { fontSize: 15, width: 12, textAlign: 'center' },
  rpe: { width: 52, height: WORKOUT_TOUCH, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  rpeLabel: { fontSize: 11, lineHeight: 12 },
  rpeValue: { fontSize: 16, fontWeight: '700', lineHeight: 20 },
  check: { width: WORKOUT_TOUCH, height: WORKOUT_TOUCH, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 24, fontWeight: '700' },
  lastLine: { fontSize: 13, paddingLeft: 2 },
  barBox: { gap: 4 },
  barHint: { fontSize: 13, textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  barText: { fontSize: 16, fontWeight: '600', flex: 1, textAlign: 'center' },
  error: { fontSize: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
