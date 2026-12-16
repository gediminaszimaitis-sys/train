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
  stepKg: number;
  onChange: (patch: Partial<Pick<DraftSet, 'weight' | 'reps' | 'rpe' | 'type'>>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onRepsEnter: () => void;
  onRepsLeave: () => void;
  /** The card keeps one RPE picker open at a time, so ticking the next set closes the previous one. */
  rpeOpen: boolean;
  onRpeOpen: (open: boolean) => void;
};

const TYPES: SetType[] = ['normal', 'warmup', 'drop', 'failure'];

/**
 * One set. At 360 px a single row with 48 px buttons does not fit, so it is two rows:
 * type, weight − / + and tick; then reps and RPE.
 */
export function SetRow({ sets, index, stepKg, onChange, onToggle, onRemove, onRepsEnter, onRepsLeave, rpeOpen, onRpeOpen }: Props) {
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
        <Btn label="−" accessibilityLabel={lt.workout.weightMinus} onPress={() => onChange({ weight: stepWeight(set, stepKg, -1) })} />
        <NumberField label={lt.workout.weightLabel} value={set.weight} placeholder={set.hint.weight} onChange={(weight) => onChange({ weight })} width={64} />
        <Btn label="+" accessibilityLabel={lt.workout.weightPlus} onPress={() => onChange({ weight: stepWeight(set, stepKg, 1) })} />
        <Text style={[styles.unit, { color: colors.textMuted }]}>{lt.units.kg}</Text>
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

      <View style={styles.row}>
        <Text style={[styles.unit, { color: colors.textMuted }]}>×</Text>
        <Btn label="−" accessibilityLabel={lt.workout.repsMinus} onPress={() => onChange({ reps: stepReps(set, -1) })} />
        <NumberField label={lt.workout.repsLabel} value={set.reps} placeholder={set.hint.reps} onChange={(reps) => { setNeedReps(false); onChange({ reps }); }} width={56} max={1000} integer onFocus={onRepsEnter} onBlur={onRepsLeave} />
        <Btn label="+" accessibilityLabel={lt.workout.repsPlus} onPress={() => onChange({ reps: stepReps(set, 1) })} />
        <Btn
          label={set.rpe === null ? lt.workout.rpeNone : `${lt.workout.rpeButton} ${formatDecimal(set.rpe)}`}
          accessibilityLabel={set.rpe === null ? `${lt.workout.rpeButton}: ${lt.workout.rpeClear.toLowerCase()}` : `${lt.workout.rpeButton} ${formatDecimal(set.rpe)}`}
          onPress={() => onRpeOpen(!rpeOpen)}
          style={styles.rpeBtn}
        />
      </View>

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
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badge: { width: WORKOUT_TOUCH, height: WORKOUT_TOUCH, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 16, fontWeight: '700' },
  unit: { fontSize: 15, width: 24, textAlign: 'center' },
  check: { width: 52, height: WORKOUT_TOUCH, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  checkText: { fontSize: 24, fontWeight: '700' },
  rpeBtn: { marginLeft: 'auto', minWidth: 84 },
  error: { fontSize: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
