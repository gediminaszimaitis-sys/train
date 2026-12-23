import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime, type Detail, type DetailCardio, type DetailExercise, type DetailSet, type HistoryRow, type NameIndex, type WorkoutDetail } from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { setRoutineSeed } from '../data/routine-seed';
import { useDetail } from '../data/use-history';
import { useWorkoutsOptional } from '../data/workouts';
import { CopyWorkoutText } from './copy-text';
import { workoutText } from '../domain/workout-text';
import { textFromDetail } from '../domain/workout-text-adapt';
import { cardioKindOf, cardioMetricKind, formatPace, formatSpeed, paceSecPerKm, speedKmh } from '../domain/cardio';
import { pendingCardioDetail } from '../domain/cardio-overlay';
import { baseForDelete } from '../domain/deleted';
import { useChangeQueueOptional } from '../data/change-queue';
import { routineFromWorkout } from '../domain/routines';
import { trainLt as lt } from '../i18n/lt';
import { ReadError } from './read-error';
import { useExerciseCard } from './exercise-card-host';
import { Btn, Card, Muted } from './ui';

const minutes = (s: number | null): number | null => (s === null ? null : Math.round(s / 60));

/** Where the weight is not the whole barbell/machine load, the words say so; an unknown weight is never written as 0 or "– kg". */
export function setLoad(s: DetailSet, loadKind: string | undefined): string {
  if (s.weight_kg === null && s.reps === null && s.duration_s !== null) return `${s.duration_s} s`;
  const time = s.duration_s !== null ? ` · ${s.duration_s} s` : '';
  // Body weight with no added load (weight 0) is just repetitions: "+0 kg" says nothing.
  if (s.weight_kg === null || (loadKind === 'bodyweight' && s.weight_kg === 0)) return `${s.reps === null ? '–' : lt.hist.reps(s.reps)}${time}`;
  const kg = `${formatDecimal(s.weight_kg)} ${lt.units.kg}`;
  const head = loadKind === 'bodyweight' ? `+${kg}` : loadKind === 'assisted' ? `${lt.hist.assistedLoad} ${kg}` : kg;
  return `${head} × ${s.reps ?? '–'}${time}`;
}

/** Under the exercise name: a one-hand weight is written for one hand. */
export const loadNote = (loadKind: string | undefined): string | null => (loadKind === 'per_hand' ? lt.hist.perHand : null);

export function setText(s: DetailSet, loadKind?: string): string {
  const load = setLoad(s, loadKind);
  const rpe = s.rpe === null ? lt.workout.rpeNone : `RPE ${formatDecimal(s.rpe)}`;
  const type = s.set_type === 'normal' ? '' : ` · ${lt.setTypes[s.set_type as keyof typeof lt.setTypes] ?? s.set_type}`;
  return `${load} · ${rpe}${type}`;
}

/** "5:12 /km" (running, walking) or "24,5 km/val." (cycling); nothing while the duration or the distance is unknown. */
export function paceText(c: Pick<DetailCardio, 'exercise_id' | 'duration_s' | 'distance_m'>, names: NameIndex): string | null {
  if (cardioMetricKind(cardioKindOf(names.get(c.exercise_id)?.nameEn ?? null)) === 'speed') {
    const v = speedKmh(c.duration_s, c.distance_m);
    return v === null ? null : `${formatSpeed(v)} ${lt.units.kmh}`;
  }
  const p = paceSecPerKm(c.duration_s, c.distance_m);
  return p === null ? null : `${formatPace(p)} ${lt.units.perKm}`;
}

export function cardioText(c: DetailCardio, names: NameIndex): string {
  const type = c.type ? ` (${lt.cardioTypes[c.type as keyof typeof lt.cardioTypes]?.toLowerCase() ?? c.type})` : '';
  return [
    `${names.get(c.exercise_id)?.name ?? lt.hist.unknownExercise}${type}`,
    c.duration_s === null ? null : `${minutes(c.duration_s)} ${lt.units.min}`,
    c.distance_m === null ? null : `${formatDecimal(c.distance_m / 1000)} ${lt.units.km}`,
    paceText(c, names),
    c.avg_hr === null ? null : `${c.avg_hr} ${lt.units.bpm}`,
    c.rpe === null ? null : `RPE ${formatDecimal(c.rpe)}`,
  ].filter(Boolean).join(' · ');
}

function Exercise({ e, names }: { e: DetailExercise; names: NameIndex }) {
  const { colors } = useTheme();
  const name = names.get(e.exercise_id)?.name ?? lt.hist.unknownExercise;
  const loadKind = names.get(e.exercise_id)?.loadKind;
  const card = useExerciseCard();
  return (
    <Card label={name}>
      <Text style={[styles.exName, { color: colors.text }]}>{name}</Text>
      <Btn label={lt.card.open} icon="information-circle-outline" accessibilityLabel={lt.card.openLabel(name)} onPress={() => card.openCard(e.exercise_id)} />
      {loadNote(loadKind) ? <Muted>{loadNote(loadKind)}</Muted> : null}
      {e.superset_group !== null ? <Muted>{lt.hist.superset(e.superset_group)}</Muted> : null}
      {e.pain ? <Text style={[styles.pain, { color: colors.danger }]}>{lt.hist.pain}</Text> : null}
      {e.sets.length === 0 ? <Muted>{lt.hist.noSets}</Muted> : null}
      {e.sets.map((s, i) => (
        <Text key={s.id} style={[styles.line, { color: colors.text }]}>{lt.hist.setLine(i + 1, setText(s, loadKind))}</Text>
      ))}
      {e.note ? <Muted>{`${lt.history.note}: ${e.note}`}</Muted> : null}
    </Card>
  );
}

function WorkoutBody({ d, names }: { d: WorkoutDetail; names: NameIndex }) {
  const { colors } = useTheme();
  const dur = d.ended_at ? minutes(Math.round((Date.parse(d.ended_at) - Date.parse(d.started_at)) / 1000)) : null;
  return (
    <View style={styles.gap}>
      <Muted>
        {[
          dur === null ? null : lt.hist.duration(dur),
          d.session_rpe === null ? null : lt.hist.sessionRpe(formatDecimal(d.session_rpe)),
        ].filter(Boolean).join(' · ') || ' '}
      </Muted>
      {d.note ? <Text style={[styles.line, { color: colors.text }]}>{`${lt.history.note}: ${d.note}`}</Text> : null}
      {d.exercises.map((e) => (
        <Exercise key={e.id} e={e} names={names} />
      ))}
      {d.cardio.map((c) => (
        <Card key={c.id} label={lt.hist.cardioInside}>
          <Text style={[styles.exName, { color: colors.text }]}>{lt.hist.cardioInside}</Text>
          <Text style={[styles.line, { color: colors.text }]}>{cardioText(c, names)}</Text>
        </Card>
      ))}
    </View>
  );
}

/** One workout or cardio record, read only. Shows the phone's copy when the server cannot be reached; never an empty workout. */
export function HistoryDetail({ row, names, onBack }: { row: HistoryRow; names: NameIndex; onBack: () => void }) {
  const { colors } = useTheme();
  const loaded = useDetail(row);
  const router = useRouter();
  const ws = useWorkoutsOptional();
  const queue = useChangeQueueOptional();
  const pendingCardio = row.kind === 'cardio' && queue ? pendingCardioDetail(row.id, queue.doc, loaded.phase === 'ready' && loaded.detail.kind === 'cardio' ? loaded.detail : null) : null;
  const state = pendingCardio ? ({ phase: 'ready', detail: pendingCardio, fromPhone: false, savedAt: null, saveFailed: false, retry: loaded.retry } as typeof loaded) : loaded;
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const back = <Btn label={lt.hist.detailBack} icon="chevron-back" onPress={onBack} style={styles.back} />;

  if (state.phase === 'loading') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="loading" />
      </View>
    );
  }
  if (state.phase === 'noConnection') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="empty" title={'⚠ ' + lt.hist.detailNoConnTitle} hint={lt.hist.detailNoConnHint} />
        <Btn label={lt.hist.retry} onPress={state.retry} />
      </View>
    );
  }
  if (state.phase === 'gone') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="empty" title={lt.hist.detailGoneTitle} hint={lt.hist.detailGoneHint} />
      </View>
    );
  }
  if (state.phase === 'error') {
    return (
      <View style={styles.gap}>
        {back}
        <ReadError onRetry={state.retry} info={state.info} />
      </View>
    );
  }
  const d: Detail = state.detail;
  const title = d.kind === 'workout' ? d.name ?? lt.hist.workoutFallback : lt.hist.cardioTitle(names.get(d.exercise_id)?.name ?? lt.hist.unknownExercise);
  return (
    <View style={styles.gap}>
      {back}
      <Text accessibilityRole="header" style={[styles.h, { color: colors.text }]}>{`${title} · ${d.local_date}`}</Text>
      {d.source === 'hevy' ? (
        <View style={[styles.badge, { borderColor: colors.border }]}>
          <Text style={[styles.badgeText, { color: colors.textMuted }]}>{lt.hist.hevy}</Text>
        </View>
      ) : null}
      {state.saveFailed ? <Muted>{'⚠ ' + lt.hist.saveFailed}</Muted> : null}
      {state.fromPhone && state.savedAt ? <Muted>{'⚠ ' + lt.hist.fromPhone(formatVilniusDateTime(state.savedAt))}</Muted> : null}
      {d.kind === 'workout' ? (
        <WorkoutBody d={d} names={names} />
      ) : (
        <Card label={lt.hist.cardioInside}>
          <Text style={[styles.line, { color: colors.text }]}>{cardioText(d, names)}</Text>
        </Card>
      )}
      {pendingCardio ? <Text accessibilityRole="alert" style={[styles.line, { color: colors.text }]}>{'⚠ ' + lt.cardio.pendingNote}</Text> : null}
      {d.kind === 'cardio' ? <Btn label={lt.cardio.edit} icon="create-outline" onPress={() => router.navigate({ pathname: '/train/kardio', params: { id: d.id } })} /> : null}
      {d.kind === 'workout' && ws?.unsent.some((u) => u.id === d.id && u.send?.baseRevision !== undefined && u.send.baseRevision !== null) ? (
        <Text accessibilityRole="alert" style={[styles.line, { color: colors.text }]}>{'⚠ ' + lt.edit.pendingNote}</Text>
      ) : null}
      {d.kind === 'workout' ? <CopyWorkoutText text={workoutText(textFromDetail(d, names))} /> : null}
      {d.kind === 'workout' ? (
        <Btn
          label={ws?.edits.some((x) => x.id === d.id) ? lt.edit.draftContinue : lt.edit.open}
          icon="create-outline"
          onPress={() => router.navigate({ pathname: '/train/taisyti', params: { id: d.id } })}
        />
      ) : null}
      {queue ? (
        ask ? (
          <Card label={lt.del.confirmTitle}>
            <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.del.confirmTitle}</Text>
            <Muted>{lt.del.confirmBody}</Muted>
            <Btn
              label={lt.del.confirmYes}
              onPress={() => {
                void (async () => {
                  const label = `${title} · ${d.local_date}`;
                  const confirmed = d.kind === 'workout' ? await ws?.repo?.confirmedRevision(d.id).catch(() => null) ?? null : null;
                  const out = await queue.enqueueDelete(d.kind, d.id, true, baseForDelete(d.revision, confirmed), label);
                  setAsk(false);
                  if (out === 'storageFailed') setNote('⚠ ' + lt.queue.noStorage);
                  else if (out === 'blocked') setNote('⚠ ' + lt.queue.blocked);
                  else onBack();
                })();
              }}
            />
            <Btn label={lt.del.confirmNo} variant="primary" onPress={() => setAsk(false)} />
          </Card>
        ) : (
          <Btn
            label={d.kind === 'workout' ? lt.del.delete : lt.del.deleteCardio}
            icon="trash-outline"
            onPress={() => {
              if (d.kind === 'workout' && ws?.unsent.some((u) => u.id === d.id)) return setNote('⚠ ' + lt.del.blockedUnsent);
              if (d.kind === 'workout' && ws?.edits.some((x) => x.id === d.id)) return setNote('⚠ ' + lt.del.blockedDraft);
              setNote(null);
              setAsk(true);
            }}
          />
        )
      ) : null}
      {note ? <Text accessibilityRole="alert" style={[styles.line, { color: colors.danger, fontWeight: '700' }]}>{note}</Text> : null}
      {d.kind === 'workout' ? (
        <Btn
          label={lt.rout.fromWorkout}
          icon="list"
          onPress={() => {
            // Nothing is saved here: the routines screen opens it for editing (name, exercises) first.
            const made = routineFromWorkout(d, names, 0);
            const notes: string[] = [lt.rout.fromWorkoutNote];
            if (made.skippedCardio.length > 0) notes.push(lt.rout.skippedCardio(made.skippedCardio.map((c) => c.name || lt.hist.unknownExercise).join(', ')));
            if (made.warmupOnly.length > 0) notes.push(lt.rout.warmupOnly(made.warmupOnly.join(', ')));
            setRoutineSeed({ draft: made.draft, notes });
            router.navigate('/train/rutinos');
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 20, fontWeight: '700' },
  exName: { fontSize: 16, fontWeight: '600' },
  line: { fontSize: 15 },
  pain: { fontSize: 15, fontWeight: '700' },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 13, fontWeight: '600' },
});
