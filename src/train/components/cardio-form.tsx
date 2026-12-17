import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { cardioMetricKind, paceSecPerKm, speedKmh, type CardioKind, type CardioType } from '../domain/cardio';
import { formatDecimal } from '../domain/numbers';
import { formatClock } from '../domain/rest-timer';
import { nextId } from '../domain/workout-draft';
import { useSketch, type CardioEntry } from '../data/sketch-store';
import { trainLt as lt } from '../i18n/lt';
import { NumberField } from './number-field';
import { Btn, Card, Chip, Muted } from './ui';

const KINDS: CardioKind[] = ['running', 'cycling', 'walking'];
const TYPES: CardioType[] = ['easy', 'tempo', 'interval', 'long'];
const RPES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Pace for running and walking, speed for cycling; null when distance or time is unknown. */
export function cardioMetric(kind: CardioKind, minutes: number | null, km: number | null): string | null {
  if (cardioMetricKind(kind) === 'speed') {
    const v = speedKmh(minutes, km);
    return v === null ? null : `${lt.today.speed} ${formatDecimal(Math.round(v * 10) / 10)} ${lt.units.kmh}`;
  }
  const p = paceSecPerKm(minutes, km);
  return p === null ? null : `${lt.today.pace} ${formatClock(Math.round(p))} ${lt.units.perKm}`;
}

export function CardioForm() {
  const { colors } = useTheme();
  const s = useSketch();
  const [kind, setKind] = useState<CardioKind>('running');
  const [type, setType] = useState<CardioType>('easy');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [km, setKm] = useState<number | null>(null);
  const [hr, setHr] = useState<number | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const [error, setError] = useState(false);

  const save = () => {
    if (minutes === null || minutes <= 0) {
      setError(true);
      return;
    }
    const entry: CardioEntry = { id: nextId('c'), kind, type, minutes, distanceKm: km, avgHr: hr, rpe };
    s.addCardio(entry);
    setMinutes(null); setKm(null); setHr(null); setRpe(null); setError(false);
  };

  const live = cardioMetric(kind, minutes, km);
  const field = (label: string, value: number | null, set: (v: number | null) => void, max?: number) => (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <NumberField label={label} value={value} onChange={(v) => { setError(false); set(v); }} width={120} max={max} />
    </View>
  );

  return (
    <Card label={lt.today.cardioTitle}>
      <Text style={[styles.label, { color: colors.text }]}>{lt.today.cardioKind}</Text>
      <View style={styles.wrap}>
        {KINDS.map((k) => <Chip key={k} label={lt.cardioKinds[k]} selected={kind === k} onPress={() => setKind(k)} minWidth={72} />)}
      </View>
      <Text style={[styles.label, { color: colors.text }]}>{lt.today.cardioType}</Text>
      <View style={styles.wrap}>
        {TYPES.map((t) => <Chip key={t} label={lt.cardioTypes[t]} selected={type === t} onPress={() => setType(t)} minWidth={72} />)}
      </View>
      <View style={styles.wrap}>
        {field(lt.today.duration, minutes, setMinutes)}
        {field(lt.today.distance, km, setKm)}
        {field(lt.today.avgHr, hr, setHr, 250)}
      </View>
      {live ? <Text style={[styles.live, { color: colors.text }]}>{live}</Text> : null}
      <Text style={[styles.label, { color: colors.text }]}>{lt.today.cardioRpe}</Text>
      <View style={styles.wrap}>
        {RPES.map((v) => (
          <Chip key={v} label={String(v)} accessibilityLabel={`RPE ${v}`} selected={rpe === v} onPress={() => setRpe(rpe === v ? null : v)} />
        ))}
      </View>
      {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{'⚠ ' + lt.today.cardioNeedDuration}</Text> : null}
      <Btn label={lt.today.cardioSave} variant="primary" onPress={save} />
      <Muted>{lt.today.cardioNote}</Muted>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { gap: 4 },
  label: { fontSize: 15, fontWeight: '600' },
  live: { fontSize: 17, fontWeight: '700' },
  error: { fontSize: 15 },
});
