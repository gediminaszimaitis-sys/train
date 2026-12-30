import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime } from '../domain/history';
import { formatDecimal } from '../domain/numbers';
import { DEFAULT_WEIGHT_STEP_KG } from '../domain/weight-step';
import {
  addCardioCard, addExercise, addNewExercise, addSet, canMove, patchCardioCard, removeCardioCard, tickCardioCard, unrecordedCards, untickCardioCard, DEFAULT_NEW_SETS, endsSupersetRound, exerciseFromInfo, joinSuperset, moveExercise, patchSet, removeExercise,
  removeSet, replaceExercise, setExerciseNote, setPain, setSessionNote, setSessionRpe, setsLikeLast, splitSuperset, tickSet, untickSet, withNewExercise,
  type ExerciseInfo,
} from '../domain/workout-edit';
import { CopyWorkoutText } from './copy-text';
import { workoutText } from '../domain/workout-text';
import { textFromRecord } from '../domain/workout-text-adapt';
import { canFinish, countDone, countUndone, suggestedEnd, IDLE_END_MIN, type StoredWorkout } from '../domain/workout-record';
import { useLive } from '../data/live-workout';
import { loadExerciseNames } from '../data/history-client';
import { usePrefs } from '../data/prefs';
import { displayNames } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';
import { overlaySettings, emptyQueue } from '../domain/change-queue';
import { useChangeQueueOptional } from '../data/change-queue';
import { useSuggestions } from '../data/use-suggestions';
import { useStalls } from '../data/use-stalls';
import { StallNotice } from './stall-notice';
import { fillPlan, openRowFor, recordOf, type SuggestionSettings } from '../domain/suggestion-flow';
import { localDateOf } from '../domain/vilnius-time';
import { newId } from '../domain/ids';
import { SuggestionBar, type SuggestionDecision } from './suggestion-bar';
import { SuggestionQueueNotes } from './suggestion-queue-notes';
import { loadSettingsData, type SettingsData } from '../data/routines-client';
import { useRest } from '../data/rest-timer';
import { DEFAULT_REST_S, formatClock } from '../domain/rest-timer';
import { useCachedResource } from '../data/use-cached-resource';
import { useSession } from '../data/use-session-store';
import { useWorkouts } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { LiveExerciseCard } from './live-exercise-card';
import { LiveCardioCard } from './live-cardio-card';
import { LivePicker } from './live-picker';
import type { BarField } from './live-set-row';
import { CancelledList, StartProblem, useSlow, useStarter } from './live-start';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';
import { useNow } from './use-now';

const NAMES_WAIT_MS = 1200;
const SESSION_RPE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const hhmm = (iso: string | Date) => formatVilniusDateTime(typeof iso === 'string' ? iso : iso.toISOString()).slice(11);

/** The real workout screen (signed in): everything is recorded on the phone first, then sent. */
export function LiveWorkoutView() {
  const { colors } = useTheme();
  const router = useRouter();
  const ws = useWorkouts();
  const live = useLive();
  const starter = useStarter();
  const slow = useSlow(!ws.ready, 6000);

  if (!ws.ready) return slow ? <StartProblem outcome="blocked_broken" /> : <ScreenState kind="loading" />;
  if (ws.storageFailed) {
    return (
      <Card label={lt.work.storageFailedTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.work.storageFailedTitle}</Text>
        <Muted>{lt.work.storageFailedBody}</Muted>
        <Btn label={lt.work.retry} variant="primary" onPress={ws.reload} />
      </Card>
    );
  }
  if (live.otherWindow) {
    return (
      <Card label={lt.live.otherWindowTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.live.otherWindowTitle}</Text>
        <Muted>{lt.live.otherWindow}</Muted>
        <Btn label={lt.live.takeOver} variant="primary" onPress={live.takeOver} />
      </Card>
    );
  }
  if (live.lost) {
    return (
      <Card label={lt.live.lostTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.live.lostTitle}</Text>
        <Muted>{lt.live.lost}</Muted>
        <Btn label={lt.live.reopen} variant="primary" onPress={live.reopen} />
      </Card>
    );
  }
  if (live.session) return <Running />;
  if (live.justFinished) {
    return (
      <Card label={lt.live.doneTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{lt.live.doneTitle}</Text>
        <Muted>{lt.live.doneBody}</Muted>
        <DoneText w={live.justFinished} />
        <Btn label={lt.live.doneHistory} variant="primary" onPress={() => { live.dismissDone(); router.navigate('/train/istorija'); }} />
        <Btn label={lt.live.doneToday} onPress={() => { live.dismissDone(); router.navigate('/train'); }} />
      </Card>
    );
  }
  if (ws.active) {
    // the workout is on the phone but this window has not taken it yet (it is being opened)
    return <Muted>{lt.live.loading}</Muted>;
  }
  return (
    <View style={styles.gap}>
      <ScreenState kind="empty" title={lt.live.emptyTitle} hint={lt.live.emptyHint} />
      <Btn label={lt.live.startEmpty} variant="primary" size={56} disabled={starter.busy} onPress={() => void starter.go({ name: '', routineId: null, exercises: [] })} />
      <Btn label={lt.live.toToday} onPress={() => router.navigate('/train')} />
      <StartProblem outcome={starter.outcome} />
      <CancelledList />
    </View>
  );
}

function statusText(status: string): string | null {
  if (status === 'saved') return lt.live.statusSaved;
  if (status === 'saving') return lt.live.statusSaving;
  if (status === 'slow') return lt.live.statusSlow;
  if (status === 'failed') return lt.live.statusFailed;
  if (status === 'taken') return lt.live.statusTaken;
  return null;
}

function Running() {
  const { colors } = useTheme();
  const live = useLive();
  const session = live.session!;
  const view = useSession(session);
  const settings = useCachedResource<SettingsData>('settings', loadSettingsData);
  const nameRes = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const { nameLang } = usePrefs();
  const nameById = useMemo(() => new Map((nameRes.data ?? []).map((n) => [n.id, n])), [nameRes.data]);
  const rest = useRest();
  const ws = useWorkouts();
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'replace'; exId: string } | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [cancelFailed, setCancelFailed] = useState(false);
  const [bar, setBar] = useState<{ setId: string; field: BarField } | null>(null);
  // The exercise cards wait for the names (the phone's copy is there within a moment), so the title and its second line
  // do not change under a finger. A phone with no copy and a slow server waits at most this long.
  const [namesWaitOver, setNamesWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setNamesWaitOver(true), NAMES_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const now = useNow(true, 1000);
  const w = view.intended;
  const stored = view.stored;
  // the owner's changes that wait to be sent count at once (a rest time changed without a connection is the one used)
  const queueDoc = useChangeQueueOptional()?.doc ?? null;
  const settingRows = useMemo(() => overlaySettings(settings.data?.settings ?? [], queueDoc ?? emptyQueue()).rows, [settings.data, queueDoc]);
  const restOf = useMemo(() => new Map(settingRows.map((s) => [s.exercise_id, s.rest_s])), [settingRows]);
  const steps = useMemo(() => new Map(settingRows.map((s) => [s.exercise_id, s.button_step_kg])), [settingRows]);
  // The settings were still being read when a tick started the rest with the default: now it takes the owner's time.
  const provisionalEx = rest.rest?.provisional ? rest.rest.exerciseId : null;
  const settingsReadDone = settings.phase !== 'loading';
  const settleRest = rest.settle;
  const settledS = provisionalEx === null ? null : restOf.get(provisionalEx) ?? DEFAULT_REST_S;
  useEffect(() => {
    if (provisionalEx !== null && settingsReadDone && settledS !== null) settleRest(settledS);
  }, [provisionalEx, settingsReadDone, settledS, settleRest]);
  // suggestions: the settings the rule reads, and what was decided in this window (so a decided one does not come back while the lists catch up)
  const suggestSettings = useMemo(
    () => new Map<string, SuggestionSettings>(settingRows.map((r) => [r.exercise_id, { repMin: r.rep_min, repMax: r.rep_max, targetRpe: r.target_rpe, stepKg: r.step_kg }])),
    [settingRows],
  );
  const defaultSteps = useMemo(() => new Map((nameRes.data ?? []).map((n) => [n.id, n.stepKg])), [nameRes.data]);
  const exKey = (w?.exercises ?? []).map((e) => `${e.id}:${e.exerciseId}:${e.kind}:${e.loadKind}`).join(',');
  const suggestExercises = useMemo(
    () => (w?.exercises ?? []).map((e) => ({ id: e.id, exerciseId: e.exerciseId, kind: e.kind, loadKind: e.loadKind })),
    [exKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const today = w ? localDateOf(w.startedAt) : '';
  const suggest = useSuggestions(suggestExercises, today, suggestSettings, defaultSteps);
  const stalls = useStalls(today);
  const queue = useChangeQueueOptional();
  const [decidedNow, setDecidedNow] = useState<Set<string>>(new Set());
  const [suggestNotes, setSuggestNotes] = useState<Map<string, string>>(new Map());
  if (!w || !stored) return null;

  const decide = async (e: (typeof w.exercises)[number], d: SuggestionDecision) => {
    const offer = suggest.offers.get(e.id);
    if (!offer) return;
    const note = (text: string) => setSuggestNotes((m) => new Map(m).set(e.id, text));
    // 1. on the phone: the numbers go into the sets that are not ticked (nothing is ticked), 2. the decision goes into the queue
    const fills = d.decision === 'reject' ? [] : fillPlan(e, d.weight, d.reps);
    if (fills.length > 0) {
      apply((x) => fills.reduce((acc, f) => patchSet(acc, e.id, f.setId, { ...(f.weight !== undefined ? { weight: f.weight } : {}), ...(f.reps !== undefined ? { reps: f.reps } : {}) }), x));
    }
    const open = openRowFor(suggest.rows, offer.key);
    const record = recordOf(open?.id ?? newId(), e.exerciseId, offer);
    const r = queue
      ? await queue.enqueueSuggestionDecision({
        record, open: open ? { revision: open.revision } : null, decision: d.decision, label: e.name ?? '',
        ...(d.decision === 'edit' ? { finalWeightKg: d.weight, finalReps: d.reps } : {}),
      })
      : 'storageFailed';
    if (r === 'storageFailed' || r === 'blocked') return note(lt.suggestBar.saveFailed);
    setDecidedNow((cur) => new Set(cur).add(offer.key));
    note(d.decision === 'reject' ? lt.suggestBar.doneRejected : d.decision === 'edit' ? lt.suggestBar.doneEdited(fills.length) : lt.suggestBar.doneAccepted(fills.length));
  };

  const lastState = live.lastPhase === 'loading' ? 'loading' : live.lastPhase === 'ready' ? 'ready' : 'missing';
  const apply = (fn: (x: StoredWorkout) => StoredWorkout) => void session.apply(fn);
  const doneCount = countDone(stored);
  const status = statusText(view.status);
  const namesWaiting = nameRes.phase === 'loading' && !namesWaitOver && w.exercises.length > 0;

  if (picker) {
    // own exercises made on the phone and not on the server yet (in this workout or in one waiting to be sent)
    const extra = [...(ws.active?.newExercises ?? []), ...ws.unsent.flatMap((u) => u.newExercises ?? []), ...(w.newExercises ?? [])];
    const setsFor = (id: string) => setsLikeLast(live.last.get(id)?.sets.length);
    const finish = () => setPicker(null);
    return (
      <LivePicker
        res={nameRes}
        withCardio={picker.mode === 'add'}
        alternativesFor={picker.mode === 'replace' ? stored.exercises.find((x) => x.id === picker.exId)?.exerciseId : undefined}
        extra={extra}
        title={picker.mode === 'replace' ? lt.live.changeTitle : lt.workout.pickerAddTitle}
        hint={picker.mode === 'replace' ? lt.live.changeHint : undefined}
        onBack={finish}
        onPick={(info: ExerciseInfo) => {
          const def = extra.find((x) => x.id === info.id);
          const prep = (x: StoredWorkout) => (def ? withNewExercise(x, def) : x);
          if (picker.mode === 'replace') apply((x) => replaceExercise(prep(x), picker.exId, info, setsFor(info.id)));
          else if (info.kind === 'cardio') apply((x) => addCardioCard(x, info.id, info.name));
          else apply((x) => addExercise(prep(x), exerciseFromInfo(info, setsFor(info.id))));
          finish();
        }}
        onCustom={(def) => {
          if (picker.mode === 'replace') apply((x) => replaceExercise(withNewExercise(x, def), picker.exId, { id: def.id, name: def.name, kind: def.kind, loadKind: def.loadKind }, DEFAULT_NEW_SETS));
          else apply((x) => addNewExercise(x, def, DEFAULT_NEW_SETS));
          finish();
        }}
      />
    );
  }
  if (finishing) return <Finish onBack={() => setFinishing(false)} />;
  if (cancelAsk) {
    return (
      <Card label={lt.live.cancelTitle}>
        <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.live.cancelTitle}</Text>
        <Muted>{lt.live.cancelBody(doneCount)}</Muted>
        {cancelFailed ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.live.cancelFailed}</Text> : null}
        <Btn
          label={lt.live.cancelYes}
          onPress={() => void live.cancel().then((r) => {
            if (r.ok) setCancelAsk(false);
            else setCancelFailed(true);
          })}
        />
        <Btn label={lt.live.cancelNo} variant="primary" onPress={() => { setCancelAsk(false); setCancelFailed(false); }} />
      </Card>
    );
  }

  return (
    <View style={styles.gap}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{w.name || lt.live.unnamed}</Text>
        <Muted>{`${lt.live.elapsed} ${formatClock(Math.max(0, Math.floor((now - new Date(w.startedAt).getTime()) / 1000)))}`}</Muted>
        {status ? (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole={view.status === 'failed' || view.status === 'taken' || view.status === 'slow' ? 'alert' : undefined}
            style={{ color: view.status === 'saved' ? colors.textMuted : colors.danger, fontSize: 14, fontWeight: view.status === 'saved' ? '400' : '700' }}
          >
            {status}
          </Text>
        ) : null}
        {view.status === 'failed' || view.status === 'slow' ? <Btn label={lt.live.retrySave} onPress={() => session.retry()} /> : null}
        {rest.awakeFailed ? <Muted>{'⚠ ' + lt.live.awakeFailed}</Muted> : null}
        {live.persist === 'denied' ? <Muted>{'⚠ ' + lt.live.persistDenied}</Muted> : null}
      </View>

      <SuggestionQueueNotes />
      {w.exercises.length === 0 && (w.cardioCards ?? []).length === 0 ? <Muted>{lt.live.routineEmpty}</Muted> : null}
      {namesWaiting ? <Muted>{lt.live.namesLoading}</Muted> : null}
      {namesWaiting ? [] : w.exercises.map((e, idx) => (
        <LiveExerciseCard
          key={e.id}
          exercise={e}
          suggestion={(() => {
            const o = suggest.offers.get(e.id) ?? null;
            const shown = o && !decidedNow.has(o.key) ? o : null;
            const stall = stalls.get(e.exerciseId);
            const shownName = nameById.has(e.exerciseId) ? displayNames(nameById.get(e.exerciseId)!, nameLang).main : e.name ?? lt.hist.unknownExercise;
            return (
              <>
              {stall && e.kind === 'strength' ? <StallNotice stall={stall} name={shownName} /> : null}
              <SuggestionBar
                exercise={e}
                name={nameById.has(e.exerciseId) ? displayNames(nameById.get(e.exerciseId)!, nameLang).main : e.name ?? lt.hist.unknownExercise}
                phase={suggest.phase}
                offer={shown}
                fromPhone={suggest.fromPhone}
                note={suggestNotes.get(e.id) ?? null}
                onDecide={(d) => void decide(e, d)}
              />
              </>
            );
          })()}
          shownName={nameById.has(e.exerciseId) ? displayNames(nameById.get(e.exerciseId)!, nameLang) : undefined}
          stored={stored.exercises.find((x) => x.id === e.id) ?? null}
          last={live.last.get(e.exerciseId)}
          lastState={lastState}
          stepKg={steps.get(e.exerciseId) ?? DEFAULT_WEIGHT_STEP_KG}
          bar={bar}
          onOpenBar={(setId, field) => setBar({ setId, field })}
          onPatchSet={(setId, patch) => apply((x) => patchSet(x, e.id, setId, patch))}
          onTick={(setId, hint) => {
            apply((x) => tickSet(x, e.id, setId, new Date(), hint));
            // only a tick starts it (editing a ticked set does not), and in a superset only the last exercise's set does
            if (endsSupersetRound(w, e.id)) rest.start(w.id, e.exerciseId, setId, restOf.get(e.exerciseId) ?? DEFAULT_REST_S, settings.phase === 'loading');
          }}
          onUntick={(setId) => {
            apply((x) => untickSet(x, e.id, setId));
            rest.stopFor(setId);
          }}
          onAddSet={() => apply((x) => addSet(x, e.id))}
          onRemoveSet={(setId) => apply((x) => removeSet(x, e.id, setId))}
          onNote={(note) => apply((x) => setExerciseNote(x, e.id, note))}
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
      {(w.cardioCards ?? []).map((c) => {
        const shown = nameById.has(c.exerciseId) ? displayNames(nameById.get(c.exerciseId)!, nameLang).main : c.name ?? lt.hist.unknownExercise;
        return (
          <LiveCardioCard
            key={c.id}
            card={c}
            savedDone={(stored.cardioCards ?? []).some((x) => x.id === c.id && x.done)}
            shownName={shown}
            onPatch={(patch) => apply((x) => patchCardioCard(x, c.id, patch))}
            onTick={() => apply((x) => tickCardioCard(x, c.id, new Date()))}
            onUntick={() => apply((x) => untickCardioCard(x, c.id))}
            onRemove={() => apply((x) => removeCardioCard(x, c.id))}
          />
        );
      })}
      <Btn label={lt.live.addExercise} onPress={() => setPicker({ mode: 'add' })} />
      <Btn label={lt.live.finish} variant="primary" onPress={() => setFinishing(true)} />
      <Btn label={lt.live.cancel} variant="plain" onPress={() => setCancelAsk(true)} />
    </View>
  );
}

/** Finishing: unticked sets, the end time when the owner forgot to finish, the overall RPE and a note. */
function Finish({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const live = useLive();
  const session = live.session!;
  const view = useSession(session);
  const stored = view.stored!;
  const typed = view.intended!;
  const [now] = useState(() => new Date());
  const suggestion = suggestedEnd(stored, now);
  const [endAt, setEndAt] = useState<'now' | 'last'>(suggestion ? 'last' : 'now');
  const [rpe, setRpe] = useState<number | null>(typed.sessionRpe);
  const [note, setNote] = useState(typed.note);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const undone = countUndone(stored);
  const ok = canFinish(stored);
  // cardio cards that are not ticked are not recorded: said here, with the numbers that were typed
  const leftCards = unrecordedCards(stored);
  const typedCards = leftCards.filter((c) => c.typed).map((c) => c.name ?? lt.hist.unknownExercise).join(', ');
  const emptyCards = leftCards.filter((c) => !c.typed).map((c) => c.name ?? lt.hist.unknownExercise).join(', ');

  // kept on the phone at once, so going back or closing the app does not lose them
  const pickRpe = (v: number | null) => {
    setRpe(v);
    void session.apply((x) => setSessionRpe(x, v));
  };
  const changeNote = (t: string) => {
    setNote(t);
    void session.apply((x) => setSessionNote(x, t));
  };

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const endedAt = endAt === 'last' && suggestion ? new Date(suggestion) : new Date();
    const r = await live.finish(endedAt);
    setBusy(false);
    if (r.ok) return;
    setError(r.reason === 'unsaved' ? lt.live.finishFailed : r.reason === 'stale' ? lt.live.finishStale : lt.live.finishNothing);
  }

  return (
    <View style={styles.gap}>
      <SectionTitle>{lt.live.finishTitle}</SectionTitle>
      {!ok ? (
        <Card><Text accessibilityRole="alert" style={[styles.warn, { color: colors.text }]}>{'⚠ ' + lt.live.finishNothing}</Text></Card>
      ) : undone > 0 ? (
        <Card><Text accessibilityRole="alert" style={[styles.warn, { color: colors.text }]}>{'⚠ ' + lt.live.finishUndone(undone)}</Text></Card>
      ) : null}
      {typedCards ? <Card><Text accessibilityRole="alert" style={[styles.warn, { color: colors.text }]}>{lt.live.finishCardioTyped(typedCards)}</Text></Card> : null}
      {emptyCards ? <Card><Text style={[styles.warn, { color: colors.text }]}>{'ℹ ' + lt.live.finishCardioEmpty(emptyCards)}</Text></Card> : null}
      {suggestion ? (
        <Card label={lt.live.endTitle}>
          <Text style={[styles.h2, { color: colors.text }]}>{lt.live.endTitle}</Text>
          <Muted>{lt.live.endGap(IDLE_END_MIN)}</Muted>
          <View style={styles.wrap}>
            <Chip label={lt.live.endLast(hhmm(suggestion))} selected={endAt === 'last'} onPress={() => setEndAt('last')} />
            <Chip label={lt.live.endNow(hhmm(now))} selected={endAt === 'now'} onPress={() => setEndAt('now')} />
          </View>
        </Card>
      ) : null}
      <Card label={lt.live.rpeTitle}>
        <Text style={[styles.h2, { color: colors.text }]}>{lt.live.rpeTitle}</Text>
        <Muted>{lt.live.rpeHint}</Muted>
        <View style={styles.wrap}>
          {SESSION_RPE.map((v) => (
            <Chip key={v} label={formatDecimal(v)} accessibilityLabel={`${lt.live.rpeValue} ${v}`} selected={rpe === v} onPress={() => pickRpe(v)} />
          ))}
          <Chip label={lt.live.rpeSkip} selected={rpe === null} onPress={() => pickRpe(null)} />
        </View>
      </Card>
      <TextInput
        accessibilityLabel={lt.live.note}
        aria-label={lt.live.note}
        value={note}
        onChangeText={changeNote}
        placeholder={lt.live.notePlaceholder}
        placeholderTextColor={colors.textMuted}
        multiline
        style={[styles.note, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + error}</Text> : null}
      <Btn label={lt.live.finishConfirm} variant="primary" disabled={!ok || busy} onPress={() => void confirm()} />
      <Btn label={lt.live.finishBack} onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  head: { gap: 4 },
  title: { fontSize: 22, fontWeight: '700' },
  h: { fontSize: 17, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '600' },
  warn: { fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  note: { minHeight: 72, borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16, textAlignVertical: 'top' },
});

/** The text of the workout that was just finished, with the previous time of each exercise where the phone knows it. */
function DoneText({ w }: { w: StoredWorkout }) {
  const live = useLive();
  const nameRes = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const names = useMemo(() => new Map((nameRes.data ?? []).map((n) => [n.id, n])), [nameRes.data]);
  const text = useMemo(() => workoutText(textFromRecord(w, names, live.last)), [w, names, live.last]);
  return <CopyWorkoutText text={text} />;
}
