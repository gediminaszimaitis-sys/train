import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { useChangeQueue } from '../data/change-queue';
import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useDetail } from '../data/use-history';
import { newId } from '../domain/ids';
import { pendingDeletes } from '../domain/change-queue';
import {
  cardioKindOf, cardioMetricKind, CARDIO_TYPES, formatDuration, formatPace, isBareMinutes, parseDuration, formatSpeed, formOf, paceSecPerKm, readForm, speedKmh, type CardioField, type CardioForm, type CardioRecord,
} from '../domain/cardio';
import { pendingCardioDetail } from '../domain/cardio-overlay';
import { formatVilniusDateTime, type CardioDetail, type ExerciseName } from '../domain/history';
import { localToUtcIso, timesToText } from '../domain/workout-edit-flow';
import { trainLt as lt } from '../i18n/lt';
import { TextField } from './text-field';
import { Btn, Card, Chip, Muted } from './ui';

/** Adding cardio after the fact, or changing a record. Goes through the change queue, so it works without a connection. */
export function CardioFormView({ id }: { id: string | null }) {
  const q = useChangeQueue();
  const router = useRouter();
  const names = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const back = <Btn label={lt.cardio.back} icon="chevron-back" onPress={() => router.navigate('/train/istorija')} style={styles.back} />;
  const [newRecordId] = useState(newId);
  const editing = id !== null;
  const server = useDetail({ kind: 'cardio', id: id ?? '' });
  const pending = useMemo(() => (id ? pendingCardioDetail(id, q.doc, server.phase === 'ready' && server.detail.kind === 'cardio' ? server.detail : null) : null), [id, q.doc, server]);

  if (names.phase === 'loading') return <View style={styles.gap}>{back}<ScreenState kind="loading" /></View>;
  const cardioNames = (names.data ?? []).filter((n) => n.kind === 'cardio');
  if (cardioNames.length === 0) {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="offline" hint={lt.cardio.noExercises} onRetry={names.refresh} />
      </View>
    );
  }
  if (editing) {
    if (id && pendingDeletes(q.doc).cardio.get(id) === true) return <View style={styles.gap}>{back}<ScreenState kind="empty" title={'⚠ ' + lt.cardio.deletedWaits} hint={lt.cardio.deletedHint} /></View>;
    if (!pending && server.phase === 'loading') return <View style={styles.gap}>{back}<ScreenState kind="loading" /></View>;
    if (!pending && server.phase === 'gone') return <View style={styles.gap}>{back}<ScreenState kind="empty" title={lt.cardio.goneTitle} hint={lt.cardio.goneHint} /></View>;
    if (!pending && server.phase !== 'ready') {
      return (
        <View style={styles.gap}>
          {back}
          <ScreenState kind="empty" title={'⚠ ' + lt.hist.detailNoConnTitle} hint={lt.cardio.offlineHint} />
          <Btn label={lt.hist.retry} onPress={server.retry} />
        </View>
      );
    }
  }
  const source: CardioDetail | null = pending ?? (server.phase === 'ready' && server.detail.kind === 'cardio' ? server.detail : null);
  if (editing && !source) return <View style={styles.gap}>{back}<ScreenState kind="loading" /></View>;
  return <Editor key={id ?? newRecordId} recordId={id ?? newRecordId} source={editing ? source : null} names={cardioNames} />;
}

const FIELD_TEXT = (f: CardioField, code: string): string =>
  code === 'max_below_avg' ? lt.cardio.errMaxBelowAvg
  : f === 'exercise' ? lt.cardio.errRequired
  : f === 'duration' ? (code === 'required' ? lt.cardio.errNeedNumber : lt.cardio.errDuration)
  : f === 'distance' ? lt.cardio.errDistance
  : f === 'rpe' ? lt.cardio.errRpe
  : f === 'time' ? lt.cardio.timeError
  : lt.cardio.errHr;

function Editor({ recordId, source, names }: { recordId: string; source: CardioDetail | null; names: ExerciseName[] }) {
  const { colors } = useTheme();
  const router = useRouter();
  const q = useChangeQueue();
  const now = useMemo(() => new Date().toISOString(), []);
  const initialTime = useMemo(() => {
    const t = timesToText(source?.started_at ?? now, source?.started_at ?? now);
    return { date: t.date, start: t.start };
  }, [source, now]);
  const [form, setForm] = useState<CardioForm>(() => (source ? formOf({ ...source, type: CARDIO_TYPES.find((t) => t === source.type) ?? null }) : { exerciseId: names.length === 1 ? names[0].id : null, type: null, duration: '', distanceKm: '', avgHr: '', maxHr: '', rpe: '' }));
  const [time, setTime] = useState(initialTime);
  const [errors, setErrors] = useState<Partial<Record<CardioField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<CardioForm>) => setForm((f) => ({ ...f, ...patch }));

  const typed = parseDuration(form.duration);
  const understood = isBareMinutes(form.duration) && typed.ok && typed.value !== null ? formatDuration(typed.value) : null;
  const nameOf = (exId: string | null) => names.find((n) => n.id === exId);
  const read = readForm(form);
  // pace or speed, only when both numbers are known
  const preview = (() => {
    if (!read.ok) return null;
    const kind = cardioMetricKind(cardioKindOf(nameOf(form.exerciseId)?.nameEn ?? nameOf(form.exerciseId)?.aliases?.[0] ?? null));
    if (kind === 'speed') {
      const v = speedKmh(read.values.duration_s, read.values.distance_m);
      return v === null ? null : lt.cardio.speed(formatSpeed(v));
    }
    const v = paceSecPerKm(read.values.duration_s, read.values.distance_m);
    return v === null ? null : lt.cardio.pace(formatPace(v));
  })();

  async function save() {
    if (busy) return;
    setMessage(null);
    const r = readForm(form);
    const startedAt = source && time.date === initialTime.date && time.start === initialTime.start ? source.started_at : localToUtcIso(time.date, time.start);
    const errs: Partial<Record<CardioField, string>> = {};
    if (!r.ok) for (const [k, v] of Object.entries(r.errors)) errs[k as CardioField] = FIELD_TEXT(k as CardioField, v as string);
    if (!startedAt) errs.time = lt.cardio.timeError;
    setErrors(errs);
    if (!r.ok || !startedAt) return;
    const record: CardioRecord = { id: recordId, started_at: startedAt, ...r.values };
    const exName = nameOf(record.exercise_id)?.name ?? '';
    setBusy(true);
    const out = await q.enqueueCardio(record, source && source.revision > 0 ? source.revision : null, `${exName} · ${formatVilniusDateTime(startedAt).slice(0, 10)}`);
    setBusy(false);
    if (out === 'storageFailed') return setMessage(lt.cardio.storageFailed);
    if (out === 'blocked') return setMessage(lt.cardio.blocked);
    setSaved(true);
  }

  if (saved) {
    return (
      <Card label={lt.cardio.savedTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{lt.cardio.savedTitle}</Text>
        <Muted>{lt.cardio.savedBody}</Muted>
        <Btn label={lt.edit.toHistory} variant="primary" onPress={() => router.navigate('/train/istorija')} />
      </Card>
    );
  }

  return (
    <View style={styles.gap}>
      <Btn label={lt.cardio.back} icon="chevron-back" onPress={() => router.navigate('/train/istorija')} style={styles.back} />
      <Card label={lt.cardio.cardWhat}>
        <Text style={[styles.label, { color: colors.text }]}>{lt.cardio.exercise}</Text>
        <View style={styles.wrap}>
          {names.map((n) => (
            <Chip key={n.id} label={n.name} selected={form.exerciseId === n.id} onPress={() => set({ exerciseId: n.id })} minWidth={88} />
          ))}
        </View>
        {errors.exercise ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + errors.exercise}</Text> : null}
        <Text style={[styles.label, { color: colors.text }]}>{lt.cardio.type}</Text>
        <View style={styles.wrap}>
          <Chip label={lt.cardio.typeNone} selected={form.type === null} onPress={() => set({ type: null })} minWidth={88} />
          {CARDIO_TYPES.map((t) => (
            <Chip key={t} label={lt.cardioTypes[t]} selected={form.type === t} onPress={() => set({ type: t })} minWidth={88} />
          ))}
        </View>
      </Card>
      <Card label={lt.cardio.cardWhen}>
        <TextField label={lt.cardio.date} value={time.date} onChange={(date) => setTime({ ...time, date })} error={errors.time} />
        <TextField label={lt.cardio.start} value={time.start} onChange={(start) => setTime({ ...time, start })} />
      </Card>
      <Card label={lt.cardio.cardNumbers}>
        <Muted>{lt.cardio.unknownHint}</Muted>
        <TextField label={lt.cardio.duration} value={form.duration} onChange={(duration) => set({ duration })} placeholder="26:00" error={errors.duration} />
        {understood ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{lt.cardio.durationUnderstood(understood)}</Text> : null}
        <TextField label={lt.cardio.distance} value={form.distanceKm} onChange={(distanceKm) => set({ distanceKm })} numeric placeholder="5,2" error={errors.distance} />
        {preview ? <Text accessibilityLiveRegion="polite" style={[styles.label, { color: colors.text }]}>{preview}</Text> : null}
        <TextField label={lt.cardio.avgHr} value={form.avgHr} onChange={(avgHr) => set({ avgHr })} numeric error={errors.avgHr} />
        <TextField label={lt.cardio.maxHr} value={form.maxHr} onChange={(maxHr) => set({ maxHr })} numeric error={errors.maxHr} />
        <TextField label={lt.cardio.rpe} value={form.rpe} onChange={(rpe) => set({ rpe })} numeric error={errors.rpe} />
      </Card>
      {message ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + message}</Text> : null}
      <Btn label={busy ? lt.cardio.saving : lt.cardio.save} variant="primary" size={56} disabled={busy} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 20, fontWeight: '700' },
  label: { fontSize: 15, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
