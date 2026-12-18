import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatDecimal } from '../domain/numbers';
import type { SetType } from '../domain/metrics';
import { setBadge, stepReps, stepWeight, validReps, type DraftSet } from '../domain/workout-draft';
import { trainLt as lt } from '../i18n/lt';
import { NumberField } from './number-field';
import { RpePicker } from './rpe-picker';
import { Btn, Chip, WORKOUT_TOUCH } from './ui';

type Props = {
  sets: DraftSet[];
  index: number;
  /** Step of the weight − / + buttons for this exercise (not the equipment step). */
  stepKg: number;
  onChange: (patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'rpe' | 'type'>>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onRepsEnter: () => void;
  onRepsLeave: () => void;
  /** Which field of this set has the − / + bar open (only one bar is open in the whole workout). */
  barField: 'weight' | 'reps' | null;
  onOpenBar: (field: 'weight' | 'reps') => void;
  /** The card keeps one RPE picker open at a time, so ticking the next set closes the previous one. */
  rpeOpen: boolean;
  onRpeOpen: (open: boolean) => void;
};

const TYPES: SetType[] = ['normal', 'warmup', 'drop', 'failure'];

/**
 * One set, one row at 360 px: type, weight kg, × reps, RPE, tick. All touch targets are 48 px.
 * The − / + buttons are not always shown: touching the weight or reps field opens them under the row.
 */
export function SetRow({ sets, index, stepKg, onChange, onToggle, onRemove, onRepsEnter, onRepsLeave, barField, onOpenBar, rpeOpen, onRpeOpen }: Props) {
  const { colors } = useTheme();
  const set = sets[index];
  const badge = setBadge(sets, index);
  const [typeOpen, setTypeOpen] = useState(false);
  const [needReps, setNeedReps] = useState(false);

  const tick = () => {
    const willTick = !set.done;
    const reps = validReps(set.reps) ?? validReps(set.hint.reps);
    if (willTick && reps === null) {
      setNeedReps(true);
      return;
    }
    setNeedReps(false);
    onToggle();
    // RPE is offered after every ticked set, but the set is already recorded without it.
    onRpeOpen(willTick);
  };

  const typeLabel = lt.setTypes[set.type];
  const rpeText = set.rpe === null ? '–' : formatDecimal(set.rpe);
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
        <NumberField label={lt.workout.weightLabel} value={set.weight} placeholder={set.hint.weight} onChange={(weight) => onChange({ weight })} selected={barField === 'weight'} onSelect={() => onOpenBar('weight')} selectLabel={`${lt.workout.weightLabel}: ${lt.workout.selectField}`} width={66} />
        <Text style={[styles.unit, { color: colors.textMuted }]}>{lt.units.kg}</Text>
        <Text style={[styles.times, { color: colors.textMuted }]}>×</Text>
        <NumberField
          label={lt.workout.repsLabel}
          value={set.reps}
          placeholder={set.hint.reps}
          onChange={(reps) => { setNeedReps(false); onChange({ reps }); }}
          width={48}
          integer
          selected={barField === 'reps'}
          onSelect={() => onOpenBar('reps')}
          selectLabel={`${lt.workout.repsLabel}: ${lt.workout.selectField}`}
          onFocus={onRepsEnter}
          onBlur={onRepsLeave}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={set.rpe === null ? `${lt.workout.rpeButton}: ${lt.workout.rpeClear.toLowerCase()}` : `${lt.workout.rpeButton} ${formatDecimal(set.rpe)}`}
          onPress={() => onRpeOpen(!rpeOpen)}
          style={[styles.rpe, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Text style={[styles.rpeLabel, { color: colors.textMuted }]}>{lt.workout.rpeButton}</Text>
          <Text style={[styles.rpeValue, { color: colors.text }]}>{rpeText}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`${lt.workout.setLabel} ${badge}`}
          accessibilityState={{ checked: set.done }}
          aria-checked={set.done}
          onPress={tick}
          style={[styles.check, { backgroundColor: set.done ? colors.primary : colors.surface, borderColor: set.done ? colors.primary : colors.border }]}
        >
          <Text style={[styles.checkText, { color: set.done ? colors.onPrimary : colors.textMuted }]}>{set.done ? '✓' : ''}</Text>
        </Pressable>
      </View>

      {barField ? (
        <View style={styles.barBox} role="group" aria-label={barField === 'weight' ? lt.workout.weightBar : lt.workout.repsBar}>
        <View style={styles.bar}>
          {barField === 'weight' ? (
            <>
              <Btn label="−" accessibilityLabel={lt.workout.weightMinus} onPress={() => onChange({ weight: stepWeight(set, stepKg, -1) })} />
              <Text accessibilityLiveRegion="polite" style={[styles.barText, { color: colors.text }]}>{`${lt.workout.stepLabel} ${formatDecimal(stepKg)} ${lt.units.kg}`}</Text>
              <Btn label="+" accessibilityLabel={lt.workout.weightPlus} onPress={() => onChange({ weight: stepWeight(set, stepKg, 1) })} />
            </>
          ) : (
            <>
              <Btn label="−" accessibilityLabel={lt.workout.repsMinus} onPress={() => onChange({ reps: stepReps(set, -1) })} />
              <Text style={[styles.barText, { color: colors.text }]}>{`${lt.workout.stepLabel} 1`}</Text>
              <Btn label="+" accessibilityLabel={lt.workout.repsPlus} onPress={() => onChange({ reps: stepReps(set, 1) })} />
            </>
          )}
        </View>
        <Text style={[styles.barHint, { color: colors.textMuted }]}>{lt.workout.barHint}</Text>
        </View>
      ) : null}

      {needReps ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{'⚠ ' + lt.workout.needReps}</Text>
      ) : null}

      {typeOpen ? (
        <View style={styles.wrap} role="group" aria-label={`${lt.workout.setLabel} ${badge}: ${lt.workout.typeChange}`}>
          {TYPES.map((t) => (
            <Chip key={t} label={lt.setTypes[t]} selected={set.type === t} onPress={() => { onChange({ type: t }); setTypeOpen(false); }} minWidth={72} />
          ))}
          {!set.done ? <Btn label={lt.workout.removeSet} onPress={onRemove} /> : null}
        </View>
      ) : null}

      {rpeOpen ? <RpePicker value={set.rpe} onPick={(rpe) => onChange({ rpe })} onClose={() => onRpeOpen(false)} /> : null}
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
  barBox: { gap: 4 },
  barHint: { fontSize: 13, textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  barText: { fontSize: 16, fontWeight: '600', flex: 1, textAlign: 'center' },
  error: { fontSize: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
