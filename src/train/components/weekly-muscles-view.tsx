import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';

import { loadMuscleShares, type MuscleSharesByExercise } from '../data/progress-client';
import { useCachedResource } from '../data/use-cached-resource';
import { formatVilniusDateTime } from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { PROGRESS_RULES, weeklyMuscles, type MuscleRow, type ProgressWorkout } from '../domain/progress';
import { localDateOf } from '../domain/vilnius-time';
import { trainLt as lt } from '../i18n/lt';
import { Card, Muted } from './ui';
import { WeeklyFigure } from './weekly-figure';

const shareWords = (share: number): string => (share === 0.5 ? lt.progress.shareHalf : `${Math.round(share * 100)} %`);

/** The explanations are one tap away, not in front of the numbers. */
function How({ guessed }: { guessed: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.gap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lt.progress.howTitle}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={[styles.how, { borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        <Text style={{ color: colors.text, fontWeight: '700' }}>{lt.progress.howTitle}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.text} />
      </Pressable>
      {open ? (
        <View style={styles.gap}>
          <Muted>{lt.progress.weekHint}</Muted>
          <Muted>{lt.progress.weekRule(PROGRESS_RULES.laggingBaselineWeeks, formatDecimal(PROGRESS_RULES.laggingBelowShare), PROGRESS_RULES.laggingMinBaseline)}</Muted>
          <Muted>{lt.progress.weekNowNote}</Muted>
          {guessed ? <Muted>{lt.progress.guessedNote}</Muted> : null}
        </View>
      ) : null}
    </View>
  );
}

const muscleName = (code: string): string => (lt.muscles as Record<string, string>)[code] ?? code;
const weekLabel = (monday: string): string => monday.slice(5); // MM-DD

/** Lagging first, then the muscles with the most sets lately. */
function ordered(rows: MuscleRow[]): MuscleRow[] {
  const recent = (r: MuscleRow) => r.weeks.slice(-4).reduce((a, b) => a + b, 0);
  return [...rows].sort((a, b) => Number(b.status === 'lagging') - Number(a.status === 'lagging') || recent(b) - recent(a) || (a.muscle < b.muscle ? -1 : 1));
}

function WeekCells({ weeks, weekStarts, label }: { weeks: number[]; weekStarts: string[]; label: string }) {
  const { colors } = useTheme();
  const last = weeks.length - 1;
  return (
    <View style={styles.cells}>
      {weeks.map((v, i) => (
        <View
          key={weekStarts[i]}
          accessible
          accessibilityLabel={lt.progress.cellA11y(label, i === last ? `${lt.progress.weekOf(weekStarts[i])}, ${lt.progress.weekNow}` : lt.progress.weekOf(weekStarts[i]), formatDecimal(v))}
          style={[styles.cell, { borderColor: i === last ? colors.primary : colors.border, borderStyle: i === last ? 'dashed' : 'solid', backgroundColor: colors.surface }]}
        >
          <Text style={[styles.val, { color: colors.text }]}>{formatDecimal(v)}</Text>
          <Text style={[styles.cap, { color: colors.textMuted }]}>{i === last ? lt.progress.weekNow.split(',')[0] : weekLabel(weekStarts[i])}</Text>
        </View>
      ))}
    </View>
  );
}

/** Sets per muscle for the last 8 weeks. The current week is shown "so far" and never judged. */
export function WeeklyMusclesView({ workouts }: { workouts: ProgressWorkout[] }) {
  const { colors } = useTheme();
  const muscles = useCachedResource<MuscleSharesByExercise>('muscle-shares', loadMuscleShares);
  const today = localDateOf(new Date().toISOString());
  const table = useMemo(
    () => (muscles.data ? weeklyMuscles(workouts, (id) => muscles.data![id], today) : null),
    [workouts, muscles.data, today],
  );
  const rows = useMemo(() => (table ? ordered(table.rows) : []), [table]);

  if (muscles.phase === 'loading' && !muscles.data) return <ScreenState kind="loading" />;
  if (!table) return <ScreenState kind="offline" hint={lt.progress.weekNoConnHint} onRetry={muscles.refresh} />;
  const empty = rows.length === 0 && table.unassigned.every((v) => v === 0);
  const anyGuessed = rows.some((r) => r.guessed);

  return (
    <View style={styles.gap}>
      <Text style={{ color: colors.text, fontSize: 15 }}>{lt.progress.weekLead(PROGRESS_RULES.laggingBaselineWeeks, shareWords(PROGRESS_RULES.laggingBelowShare))}</Text>
      <How guessed={anyGuessed} />
      {rows.length > 0 ? <Card label={lt.progress.figTitle}><WeeklyFigure rows={rows} /></Card> : null}
      {empty ? <ScreenState kind="empty" title={lt.progress.weekEmptyTitle} hint={lt.progress.weekEmptyHint} /> : null}
      {rows.map((r) => {
        const name = muscleName(r.muscle);
        const last = r.weeks[r.weeks.length - 2];
        const status =
          r.status === 'lagging' ? lt.progress.statusLagging(formatDecimal(last), formatDecimal(r.baseline ?? 0)) : r.status === 'ok' ? lt.progress.statusOk : lt.progress.statusUnknown;
        return (
          <Card key={r.muscle} label={name}>
            <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
            <Text style={{ color: r.status === 'lagging' ? colors.danger : colors.textMuted, fontWeight: r.status === 'lagging' ? '700' : '400' }}>{status}</Text>
            {r.guessed ? <Muted>{'⚠ ' + lt.progress.guessed}</Muted> : null}
            <WeekCells weeks={r.weeks} weekStarts={table.weekStarts} label={name} />
          </Card>
        );
      })}
      {table.unassigned.some((v) => v > 0) ? (
        <Card label={lt.progress.unassignedTitle}>
          <Text style={[styles.name, { color: colors.text }]}>{lt.progress.unassignedTitle}</Text>
          <Muted>{lt.progress.unassignedBody}</Muted>
          <WeekCells weeks={table.unassigned} weekStarts={table.weekStarts} label={lt.progress.unassignedTitle} />
        </Card>
      ) : null}
      {muscles.refreshFailed || muscles.fromPhone ? <Muted>{'⚠ ' + lt.progress.fromPhone(muscles.savedAt ? formatVilniusDateTime(muscles.savedAt) : '')}</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  name: { fontSize: 16, fontWeight: '700' },
  cells: { flexDirection: 'row', gap: 3, marginTop: 4 },
  cell: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 6, alignItems: 'center', paddingVertical: 4 },
  val: { fontSize: 14, fontWeight: '700' },
  cap: { fontSize: 9 },
  how: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
