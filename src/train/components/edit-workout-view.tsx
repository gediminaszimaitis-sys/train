import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { displayNames } from '../domain/exercise-names';
import { loadDetail, loadExerciseNames } from '../data/history-client';
import { getSupabase } from '../data/supabase';
import { useCachedResource } from '../data/use-cached-resource';
import { usePrefs } from '../data/prefs';
import { useWorkouts } from '../data/workouts';
import { useChangeQueueOptional } from '../data/change-queue';
import { pendingDeletes } from '../domain/change-queue';
import { useSession } from '../data/use-session-store';
import { WorkoutSession } from '../data/workout-session';
import { discardEdit, openEdit, saveEdit, type OpenOutcome } from '../data/workout-edit-store';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { DEFAULT_WEIGHT_STEP_KG } from '../domain/weight-step';
import {
  addExercise, addNewExercise, addSet, canMove, exerciseFromInfo, joinSuperset, moveExercise, patchSet, removeExercise, removeSetForce,
  setExerciseNote, setPain, setSessionNote, setSessionRpe, setWorkoutName, setWorkoutTimes, splitSuperset, swapExerciseInEdit, tickSet, withNewExercise,
  type ExerciseInfo,
} from '../domain/workout-edit';
import { timesFromText, timesToText, unticked, validateEdit, type EditProblem } from '../domain/workout-edit-flow';
import type { StoredWorkout } from '../domain/workout-record';
import { trainLt as lt } from '../i18n/lt';
import { LiveExerciseCard } from './live-exercise-card';
import { LivePicker } from './live-picker';
import type { BarField } from './live-set-row';
import { TextField } from './text-field';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';

const RPE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Changing a finished workout: opens the draft (or the one begun earlier), then the editor. */
export function EditWorkoutView({ id }: { id: string }) {
  const ws = useWorkouts();
  const names = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const [outcome, setOutcome] = useState<OpenOutcome | 'loading'>('loading');
  const [attempt, setAttempt] = useState(0);
  const router = useRouter();
  const queue = useChangeQueueOptional();
  const pendingDelete = !!queue && pendingDeletes(queue.doc).workouts.get(id) === true;
  const repo = ws.repo;
  const drafts = ws.drafts;
  const userId = ws.userId;
  const nameById = useMemo(() => new Map((names.data ?? []).map((n) => [n.id, n])), [names.data]);
  const namesReady = names.phase !== 'loading';
  const haveNames = (names.data ?? []).length > 0;

  useEffect(() => {
    if (!ws.ready || !repo || !drafts || !userId || !namesReady) return;
    let alive = true;
    (async () => {
      const sb = getSupabase();
      const r = await openEdit({
        workouts: repo, drafts, userId, workoutId: id,
        load: async () => {
          if (!sb) throw new Error('no server');
          const d = await loadDetail(sb, { kind: 'workout', id });
          return d && d.kind === 'workout' ? d : null;
        },
        meta: (exId) => {
          const n = nameById.get(exId);
          return n ? { name: n.name, kind: n.kind, loadKind: n.loadKind } : undefined;
        },
      });
      if (alive) setOutcome(r);
    })();
    return () => {
      alive = false;
    };
  }, [ws.ready, repo, drafts, userId, namesReady, id, attempt, nameById]);

  const retry = () => {
    setOutcome('loading');
    setAttempt((a) => a + 1);
  };
  const back = <Btn label={lt.edit.back} icon="chevron-back" onPress={() => router.navigate('/train/istorija')} style={styles.back} />;

  if (pendingDelete) return <View style={styles.gap}>{back}<ScreenState kind="empty" title={'⚠ ' + lt.edit.deletedTitle} hint={lt.edit.deletedBody} /></View>;
  if (!ws.ready || outcome === 'loading' || !namesReady) return <View style={styles.gap}>{back}<ScreenState kind="loading" /></View>;
  if (!haveNames && outcome.kind !== 'ok') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="offline" onRetry={retry} />
      </View>
    );
  }
  if (outcome.kind === 'offline') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="empty" title={'⚠ ' + lt.edit.offlineTitle} hint={lt.edit.offlineHint} />
        <Btn label={lt.edit.retry} variant="primary" onPress={retry} />
      </View>
    );
  }
  if (outcome.kind === 'gone') return <View style={styles.gap}>{back}<ScreenState kind="empty" title={lt.edit.goneTitle} hint={lt.edit.goneHint} /></View>;
  if (outcome.kind === 'blocked') return <View style={styles.gap}>{back}<ScreenState kind="empty" title={'⚠ ' + lt.edit.blockedTitle} hint={lt.edit.blockedBody} /></View>;
  if (outcome.kind === 'conflict') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="empty" title={'⚠ ' + lt.edit.conflictTitle} hint={lt.edit.conflictBody} />
        <Btn label={lt.edit.toToday} variant="primary" onPress={() => router.navigate('/train')} />
      </View>
    );
  }
  if (outcome.kind === 'storage') {
    return (
      <View style={styles.gap}>
        {back}
        <ScreenState kind="empty" title={'⚠ ' + lt.edit.storageTitle} hint={lt.edit.storageBody} />
        <Btn label={lt.edit.retry} variant="primary" onPress={retry} />
      </View>
    );
  }
  return <Editor key={outcome.draft.id} draft={outcome.draft} resumed={outcome.resumed} nameById={nameById} namesRes={names} />;
}

type PendingSwap = { exId: string; info: ExerciseInfo };

function Editor({ draft, resumed, nameById, namesRes }: { draft: StoredWorkout; resumed: boolean; nameById: Map<string, ExerciseName>; namesRes: ReturnType<typeof useCachedResource<ExerciseName[]>> }) {
  const { colors } = useTheme();
  const router = useRouter();
  const ws = useWorkouts();
  const { nameLang } = usePrefs();
  const [session] = useState(() => new WorkoutSession(ws.drafts!, draft));
  useEffect(() => () => session.close(), [session]);
  const view = useSession(session);
  const w = view.intended;
  const stored = view.stored;
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'replace'; exId: string } | null>(null);
  const [bar, setBar] = useState<{ setId: string; field: BarField } | null>(null);
  const [removeSet, setRemoveSet] = useState<{ exId: string; setId: string } | null>(null);
  const [swap, setSwap] = useState<PendingSwap | null>(null);
  const [swapKind, setSwapKind] = useState(false);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<EditProblem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<'saved' | 'unchanged' | null>(null);
  const initial = useMemo(() => timesToText(draft.startedAt, draft.endedAt ?? draft.startedAt), [draft.startedAt, draft.endedAt]);
  const [times, setTimes] = useState(initial);
  const [note, setNote] = useState(draft.note);

  if (!w || !stored) return null;

  const apply = (fn: (x: StoredWorkout) => StoredWorkout) => void session.apply(fn);
  const parsed = timesFromText(times, { startedAt: draft.startedAt, endedAt: draft.endedAt ?? draft.startedAt });
  const changeTimes = (next: typeof times) => {
    setTimes(next);
    const t = timesFromText(next, { startedAt: draft.startedAt, endedAt: draft.endedAt ?? draft.startedAt });
    if (t) apply((x) => setWorkoutTimes(x, t.startedAt, t.endedAt));
  };
  const shown = (e: StoredWorkout['exercises'][number]) => (nameById.has(e.exerciseId) ? displayNames(nameById.get(e.exerciseId)!, nameLang) : undefined);
  const nameOf = (exerciseId: string) => nameById.get(exerciseId)?.name ?? w.exercises.find((e) => e.exerciseId === exerciseId)?.name ?? lt.hist.unknownExercise;
  const loose = unticked(w);
  const tickAt = new Date(w.endedAt ?? w.startedAt);

  if (done) {
    return (
      <Card label={lt.edit.savedTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{done === 'saved' ? lt.edit.savedTitle : lt.edit.unchanged}</Text>
        {done === 'saved' ? <Muted>{lt.edit.savedBody}</Muted> : null}
        <Btn label={lt.edit.toHistory} variant="primary" onPress={() => router.navigate('/train/istorija')} />
        <Btn label={lt.edit.toToday} onPress={() => router.navigate('/train')} />
      </Card>
    );
  }

  if (picker) {
    const extra = [...(w.newExercises ?? []), ...ws.unsent.flatMap((u) => u.newExercises ?? [])];
    const finish = () => setPicker(null);
    return (
      <LivePicker
        res={namesRes}
        alternativesFor={picker.mode === 'replace' ? stored.exercises.find((x) => x.id === picker.exId)?.exerciseId : undefined}
        extra={extra}
        title={picker.mode === 'replace' ? lt.live.changeTitle : lt.workout.pickerAddTitle}
        onBack={finish}
        onPick={(info: ExerciseInfo) => {
          if (picker.mode === 'replace') {
            const r = swapExerciseInEdit(w, picker.exId, info);
            if (!r.ok) setSwapKind(true);
            else if (r.weightsCleared) setSwap({ exId: picker.exId, info });
            else apply((x) => { const s = swapExerciseInEdit(x, picker.exId, info); return s.ok ? s.next : x; });
          } else apply((x) => addExercise(x, exerciseFromInfo(info, 1)));
          finish();
        }}
        onCustom={(def) => {
          if (picker.mode === 'replace') {
            apply((x) => { const s = swapExerciseInEdit(withNewExercise(x, def), picker.exId, { id: def.id, name: def.name, kind: def.kind, loadKind: def.loadKind }); return s.ok ? s.next : x; });
          } else apply((x) => addNewExercise(x, def, 1));
          finish();
        }}
      />
    );
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const current = view.intended!;
    const found = validateEdit(current);
    setProblems(found);
    if (found.length > 0) {
      setBusy(false);
      return;
    }
    if (!(await session.flush())) {
      setMessage(lt.edit.saveFailed);
      setBusy(false);
      return;
    }
    const r = await saveEdit(ws.repo!, ws.drafts!, session.stored);
    setBusy(false);
    if (r.ok) {
      session.close();
      ws.reload();
      setDone(r.unchanged ? 'unchanged' : 'saved');
      if (!r.unchanged) void ws.sendNow();
      return;
    }
    if (r.reason === 'invalid') setProblems(r.problems);
    else setMessage(r.reason === 'sent_meanwhile' ? lt.edit.sentMeanwhile : lt.edit.stale);
  }

  return (
    <View style={styles.gap}>
      {resumed ? <Muted>{lt.edit.resumed}</Muted> : null}
      {view.status === 'failed' || view.status === 'slow' ? <Btn label={lt.live.retrySave} onPress={() => session.retry()} /> : null}

      <Card label={lt.edit.nameLabel}>
        <TextField label={lt.edit.nameLabel} value={w.name} onChange={(t) => apply((x) => setWorkoutName(x, t))} placeholder={lt.live.unnamed} />
        <TextField label={lt.edit.dateLabel} value={times.date} onChange={(t) => changeTimes({ ...times, date: t })} error={parsed ? undefined : lt.edit.timeError} />
        <TextField label={lt.edit.startLabel} value={times.start} onChange={(t) => changeTimes({ ...times, start: t })} />
        <TextField label={lt.edit.endLabel} value={times.end} onChange={(t) => changeTimes({ ...times, end: t })} />
        {parsed ? <Muted>{lt.edit.timeHint(Math.round((Date.parse(parsed.endedAt) - Date.parse(parsed.startedAt)) / 60000), parsed.nextDay)}</Muted> : null}
      </Card>

      {w.exercises.map((e, idx) => (
        <LiveExerciseCard
          key={e.id}
          edit
          exercise={e}
          shownName={shown(e)}
          stored={stored.exercises.find((x) => x.id === e.id) ?? null}
          last={undefined}
          lastState="ready"
          stepKg={DEFAULT_WEIGHT_STEP_KG}
          bar={bar}
          onOpenBar={(setId, field) => setBar({ setId, field })}
          onPatchSet={(setId, patch) => apply((x) => patchSet(x, e.id, setId, patch))}
          onTick={(setId, hint) => apply((x) => tickSet(x, e.id, setId, tickAt, hint))}
          onUntick={(setId) => setRemoveSet({ exId: e.id, setId })}
          onAddSet={() => apply((x) => addSet(x, e.id))}
          onRemoveSet={(setId) => apply((x) => removeSetForce(x, e.id, setId))}
          onNote={(t) => apply((x) => setExerciseNote(x, e.id, t))}
          onPain={(pain) => apply((x) => setPain(x, e.id, pain))}
          onRemove={() => apply((x) => removeExercise(x, e.id))}
          onChange={() => setPicker({ mode: 'replace', exId: e.id })}
          onMove={(dir) => apply((x) => moveExercise(x, e.id, dir))}
          canMoveUp={canMove(w, e.id, 'up')}
          canMoveDown={canMove(w, e.id, 'down')}
          canJoin={idx < w.exercises.length - 1 && !(e.supersetGroup !== null && e.supersetGroup === w.exercises[idx + 1].supersetGroup)}
          onJoin={() => apply((x) => joinSuperset(x, e.id))}
          onSplit={() => apply((x) => splitSuperset(x, e.id))}
        />
      ))}
      <Btn label={lt.live.addExercise} onPress={() => setPicker({ mode: 'add' })} />

      {removeSet ? (
        <Card label={lt.edit.removeSetTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.edit.removeSetTitle}</Text>
          <Muted>{lt.edit.removeSetBody}</Muted>
          <Btn label={lt.edit.removeSetYes} onPress={() => { apply((x) => removeSetForce(x, removeSet.exId, removeSet.setId)); setRemoveSet(null); }} />
          <Btn label={lt.edit.removeSetNo} variant="primary" onPress={() => setRemoveSet(null)} />
        </Card>
      ) : null}
      {swap ? (
        <Card label={lt.edit.swapClearTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.edit.swapClearTitle}</Text>
          <Muted>{lt.edit.swapClearBody}</Muted>
          <Btn label={lt.edit.swapYes} onPress={() => { apply((x) => { const s = swapExerciseInEdit(x, swap.exId, swap.info); return s.ok ? s.next : x; }); setSwap(null); }} />
          <Btn label={lt.edit.swapNo} variant="primary" onPress={() => setSwap(null)} />
        </Card>
      ) : null}
      {swapKind ? (
        <Card label={lt.edit.swapKind}>
          <Text accessibilityRole="alert" style={{ color: colors.text }}>{'⚠ ' + lt.edit.swapKind}</Text>
          <Btn label={lt.edit.swapNo} onPress={() => setSwapKind(false)} />
        </Card>
      ) : null}

      <SectionTitle>{lt.edit.rpeTitle}</SectionTitle>
      <View style={styles.wrap}>
        {RPE.map((v) => (
          <Chip key={v} label={formatDecimal(v)} accessibilityLabel={`${lt.live.rpeValue} ${v}`} selected={w.sessionRpe === v} onPress={() => apply((x) => setSessionRpe(x, v))} />
        ))}
        <Chip label={lt.live.rpeSkip} selected={w.sessionRpe === null} onPress={() => apply((x) => setSessionRpe(x, null))} />
      </View>
      <TextInput
        accessibilityLabel={lt.edit.note}
        aria-label={lt.edit.note}
        value={note}
        onChangeText={(t) => { setNote(t); apply((x) => setSessionNote(x, t)); }}
        placeholder={lt.live.notePlaceholder}
        placeholderTextColor={colors.textMuted}
        multiline
        style={[styles.note, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />

      {loose > 0 ? <Muted>{lt.edit.unticked(loose)}</Muted> : null}
      {problems.map((p, i) => (
        <Text key={i} accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>
          {p.code === 'no_sets' ? '⚠ ' + lt.edit.problemNoSets : p.code === 'end_before_start' ? '⚠ ' + lt.edit.problemEnd : lt.edit.problemSet(nameOf(p.exerciseId))}
        </Text>
      ))}
      {message ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + message}</Text> : null}
      <Btn label={busy ? lt.edit.saving : lt.edit.save} variant="primary" size={56} disabled={busy || !parsed} onPress={() => void save()} />

      {discardAsk ? (
        <Card label={lt.edit.discardTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.edit.discardTitle}</Text>
          <Muted>{lt.edit.discardBody}</Muted>
          <Btn label={lt.edit.discardYes} onPress={() => { session.close(); void discardEdit(ws.drafts!, draft.id).then(() => { ws.reload(); router.navigate('/train/istorija'); }); }} />
          <Btn label={lt.edit.discardNo} variant="primary" onPress={() => setDiscardAsk(false)} />
        </Card>
      ) : (
        <Btn label={lt.edit.discard} variant="plain" onPress={() => setDiscardAsk(true)} />
      )}
      <Muted>{formatVilniusDateTime(w.startedAt)}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 17, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  note: { minHeight: 72, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16, textAlignVertical: 'top' },
});
