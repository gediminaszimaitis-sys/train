import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { formatDecimal } from '../domain/numbers';
import { isWorkingSet, sessionLoad } from '../domain/metrics';
import { doneSets, summarize } from '../domain/workout-draft';
import { exerciseById } from '../data/sketch-data';
import { useSketch } from '../data/sketch-store';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle, SketchBadge } from './ui';

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}

export function SummaryView({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const s = useSketch();
  const d = s.state.draft;
  if (!d) return null;
  const sum = summarize(d);
  const load = sessionLoad(d.sessionRpe, sum.minutes);
  const unknown = lt.workout.summaryUnknown;
  return (
    <View style={styles.root}>
      <SectionTitle>{lt.workout.summaryTitle}</SectionTitle>
      <SketchBadge text={lt.workout.summaryNotSaved} />
      <Card label={d.name}>
        <Text style={[styles.name, { color: colors.text }]}>{d.name}</Text>
        <View style={styles.stats}>
          <Stat label={lt.workout.summaryDuration} value={sum.minutes !== null && sum.minutes >= 1 ? `${sum.minutes} ${lt.units.min}` : lt.workout.summaryLessThanMinute} />
          <Stat label={lt.workout.summaryExercises} value={String(sum.exercises)} />
          <Stat label={lt.workout.summaryWorkingSets} value={String(sum.workingSets)} />
          <Stat label={lt.workout.summaryWarmups} value={String(sum.warmupSets)} />
          <Stat label={lt.workout.summaryRpe} value={d.sessionRpe === null ? unknown : formatDecimal(d.sessionRpe)} />
          <Stat label={lt.workout.summaryLoad} value={load === null ? unknown : formatDecimal(load)} />
        </View>
      </Card>
      <SectionTitle>{lt.workout.summarySets}</SectionTitle>
      {sum.exercises === 0 ? <Muted>{lt.workout.summaryNoSets}</Muted> : null}
      {d.exercises.map((e) => {
        const sets = doneSets(e);
        if (sets.length === 0) return null;
        return (
          <Card key={e.key} label={exerciseById(e.exerciseId).nameLt}>
            <Text style={[styles.exName, { color: colors.text }]}>{exerciseById(e.exerciseId).nameLt}</Text>
            {sets.map((st) => (
              <Text key={st.id} style={[styles.line, { color: colors.text }]}>
                {`${st.weight === null ? '–' : formatDecimal(st.weight)} ${lt.units.kg} × ${st.reps ?? '–'} · ${st.rpe === null ? lt.workout.rpeNone : `${lt.workout.rpeButton} ${formatDecimal(st.rpe)}`}${isWorkingSet(st) ? '' : ` · ${lt.workout.warmupSuffix}`}`}
              </Text>
            ))}
            {e.note ? <Muted>{`${lt.workout.menuNote}: ${e.note}`}</Muted> : null}
          </Card>
        );
      })}
      {d.note ? <Muted>{`${lt.history.note}: ${d.note}`}</Muted> : null}
      <Btn label={lt.workout.summaryClose} variant="primary" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  name: { fontSize: 18, fontWeight: '700' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { minWidth: 120, gap: 0 },
  statValue: { fontSize: 20, fontWeight: '700' },
  exName: { fontSize: 16, fontWeight: '600' },
  line: { fontSize: 15 },
});
