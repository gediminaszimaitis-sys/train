import type { SupabaseClient } from '@supabase/supabase-js';
import { notifyChanged } from '../data/data-changed';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ScreenState } from '@/components/screen-state';
import { acquireWakeLock, onVisibility } from '@/platform/capabilities';
import { onOnline } from '@/platform/network';
import { pickTextFile } from '@/platform/file-io';
import { useTheme } from '@/theme/use-theme';
import {
  countSaved, createExercise, currentUserId, DataError, hevySummary, linkAlias, listImports, loadCatalogue, loadExercise, loadExisting, loadTrainSpans, pickUnfinished,
  sendWorkouts, setImportCounts, startImport, undoImport, type Catalogue, type ExerciseOption, type ImportRow,
} from '../data/hevy-import-client';
import { clearImportMarker, getImportMarker, setImportMarker } from '../data/import-marker';
import { getSupabase } from '../data/supabase';
import {
  compareTotals, exerciseIdFor, planImport, type CatalogueEntry, type CheckLine, type ExerciseChoice, type ExistingState, type ImportPlan, type Issue, type Kind,
} from '../domain/hevy-import';
import { expectedAfterImport, fileHash, summarizePlan } from '../domain/import-flow';
import { findOverlaps, mergeSpans, phoneSpans, skipKeysFor, type Overlap, type TrainSpan } from '../domain/hevy-overlap';
import { formatVilniusDateTime } from '../domain/history';
import { useWorkoutsOptional } from '../data/workouts';
import { localDateOf } from '../domain/vilnius-time';
import { normalizeSearch } from '../domain/numbers';
import { lt as lt0 } from '@/i18n/lt';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Chip, Muted, SectionTitle } from './ui';

const PREVIEW_ID = '00000000-0000-4000-8000-000000000000';
const MAX_LINES = 20;

type Mapping = { type: 'existing'; option: ExerciseOption } | { type: 'new'; kind: Kind } | { type: 'skip' };
type Phase = 'checking' | 'idle' | 'reading' | 'preview' | 'sending' | 'interrupted' | 'incomplete' | 'done' | 'error' | 'offline';
type Mode = { kind: 'new' } | { kind: 'same'; row: ImportRow } | { kind: 'continue'; row: ImportRow };
type Loaded = { text: string; hash: string; catalogue: Catalogue; existing: Record<string, ExistingState>; unmatched: ImportPlan['unmatched']; serverSpans: TrainSpan[] };
type Unfinished = { row: ImportRow; saved: number | null };
type Verify = { state: 'checking' } | { state: 'error' } | { state: 'ready'; lines: CheckLine[] };

const dateOf = (iso: string) => localDateOf(iso.replace(/\.\d+/, '').replace('+00:00', 'Z'));

function planChoices(m: Record<string, Mapping>): Record<string, ExerciseChoice> {
  const out: Record<string, ExerciseChoice> = {};
  for (const [name, v] of Object.entries(m)) {
    if (v.type === 'skip') out[name] = { type: 'skip' };
    else if (v.type === 'existing') out[name] = { type: 'exercise', exerciseId: v.option.id, kind: v.option.kind, loadKind: v.option.loadKind };
    else out[name] = { type: 'exercise', exerciseId: 'pending-new', kind: v.kind, loadKind: v.kind === 'cardio' ? 'none' : v.kind === 'time' ? 'bodyweight' : 'external' };
  }
  return out;
}

export function ImportScreen() {
  const { colors } = useTheme();
  const sb = getSupabase();
  const [phase, setPhase] = useState<Phase>('checking');
  const [imports, setImports] = useState<ImportRow[]>([]);
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'new' });
  const [mapping, setMapping] = useState<Record<string, Mapping>>({});
  const [markWarm, setMarkWarm] = useState(false);
  const [include, setInclude] = useState<Record<string, boolean>>({});
  const [frozenSkip, setFrozenSkip] = useState<string[] | null>(null);
  const ws = useWorkoutsOptional();
  const phone = ws?.unsent;
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [saved, setSaved] = useState(0);
  const [failed, setFailed] = useState<{ key: string; reason: string }[]>([]);
  const [verify, setVerify] = useState<Verify | null>(null);
  const [wakeLost, setWakeLost] = useState(false);
  const [offlineNote, setOfflineNote] = useState(false);
  const [undoTarget, setUndoTarget] = useState<string | null>(null);
  const [undoNote, setUndoNote] = useState<{ text: string; id: string; kept: number } | null>(null);
  const [finalChoices, setFinalChoices] = useState<Record<string, ExerciseChoice> | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const stopRef = useRef(false);

  // ------------------------------------------------------------------ what is on the server
  const refresh = useCallback(async () => {
    if (!sb) return;
    try {
      const rows = await listImports(sb);
      const open = pickUnfinished(rows);
      setImports(rows);
      if (!open) {
        clearImportMarker();
        setUnfinished(null);
      } else {
        const marker = getImportMarker();
        if (!marker || marker.id !== open.id) setImportMarker({ id: open.id, planned: open.counts?.planned ?? 0 });
        setUnfinished({ row: open, saved: await countSaved(sb, open.id) });
      }
      setOfflineNote(false);
      setPhase((p) => (p === 'checking' || p === 'error' || p === 'offline' ? 'idle' : p));
    } catch (e) {
      const marker = getImportMarker();
      if (e instanceof DataError && e.network) {
        if (marker) {
          // No connection: the note on the phone is enough to show that an import is unfinished.
          setUnfinished({ row: { id: marker.id, file_hash: '', counts: { status: 'running', planned: marker.planned }, undone_at: null, continues_import_id: null, created_at: new Date().toISOString() }, saved: null });
          setOfflineNote(true);
          setPhase((p) => (p === 'checking' || p === 'error' || p === 'offline' ? 'idle' : p));
        } else setPhase((p) => (p === 'checking' ? 'offline' : p));
      } else setPhase((p) => (p === 'checking' ? 'error' : p));
    }
  }, [sb]);

  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0);
    const off = onOnline(() => void refresh());
    return () => {
      clearTimeout(t);
      off();
    };
  }, [refresh]);

  // ------------------------------------------------------------------ the plan
  const importId = mode.kind === 'same' ? mode.row.id : PREVIEW_ID;
  // Names not mapped yet are planned provisionally (as if mapped to a new exercise of the guessed kind), so the summary
  // shows what the file holds instead of "problems"; the Import button stays off until every name is mapped.
  const plans = useMemo(() => {
    if (!loaded) return null;
    const mine = planChoices(mapping);
    const input = { csv: loaded.text, importId, catalogue: loaded.catalogue.entries, markWarmups: markWarm };
    const open = loaded.unmatched.filter((u) => !mapping[u.name]);
    const choices = { ...mine };
    for (const u of open) choices[u.name] = planChoices({ [u.name]: { type: 'new', kind: u.guess } })[u.name];
    // Hevy workouts that overlap in time with TRAIN ones (on the server or finished on this phone) are left out unless chosen.
    const first = planImport({ ...input, choices, existing: loaded.existing });
    const overlaps = findOverlaps(first.workouts, mergeSpans(loaded.serverSpans, phoneSpans(phone ?? [])));
    const skipKeys = skipKeysFor(overlaps, include);
    const plan = skipKeys.length > 0 ? planImport({ ...input, choices, existing: loaded.existing, skipKeys }) : first;
    const whole = planImport({ ...input, choices, existing: {} });
    return { plan, whole, unmatched: loaded.unmatched, overlaps, skipKeys };
  }, [loaded, importId, mapping, markWarm, include, phone]);
  const plan: ImportPlan | null = plans?.plan ?? null;
  const whole: ImportPlan | null = plans?.whole ?? null;

  // ------------------------------------------------------------------ choosing a file
  async function pick(intent: 'any' | 'same') {
    if (!sb) return;
    setNotice(null);
    const r = await pickTextFile('.csv,text/csv,text/plain'); // called straight from the tap
    if (r.status === 'cancelled') return;
    if (r.status === 'unsupported') return setNotice(lt.hevy.pickUnsupported);
    if (r.status === 'error') return setNotice(lt.hevy.pickError);
    setPhase('reading');
    try {
      const hash = fileHash(r.file.text);
      const rows = await listImports(sb);
      setImports(rows);
      const open = pickUnfinished(rows);
      if (intent === 'same' && open && open.file_hash !== hash) {
        setPhase('idle');
        return setNotice(lt.hevy.notSameFile);
      }
      const [catalogue, existing, serverSpans] = await Promise.all([loadCatalogue(sb), loadExisting(sb), loadTrainSpans(sb)]);
      setMode(open ? (open.file_hash === hash ? { kind: 'same', row: open } : { kind: 'continue', row: open }) : { kind: 'new' });
      setMapping({});
      setMarkWarm(false);
      setInclude({});
      setFrozenSkip(null);
      const names = planImport({ csv: r.file.text, importId: PREVIEW_ID, catalogue: catalogue.entries, choices: {}, existing }).unmatched;
      setLoaded({ text: r.file.text, hash, catalogue, existing, unmatched: names, serverSpans });
      setPhase('preview');
    } catch (e) {
      setPhase(e instanceof DataError && e.network ? 'offline' : 'error');
    }
  }

  // ------------------------------------------------------------------ sending
  async function run() {
    if (!sb || !loaded || !plan) return;
    stopRef.current = false;
    setPhase('sending');
    setWakeLost(false);
    setFailed([]);
    setVerify(null);
    const lock: { current: { release: () => void } | null } = { current: null };
    const takeLock = async () => {
      lock.current?.release();
      lock.current = await acquireWakeLock(() => setWakeLost(true));
    };
    const offVisible = onVisibility((hidden) => {
      if (!hidden && !stopRef.current) void takeLock();
    });
    try {
      await takeLock();
      const uid = await currentUserId(sb);
      // 1. The import row first (or the unfinished one this continues): its id fixes the ids of new exercises.
      let id: string;
      const before = plan.counts.ready;
      const prevId = mode.kind === 'continue' ? mode.row.id : mode.kind === 'same' ? mode.row.continues_import_id : null;
      if (mode.kind === 'same') id = mode.row.id;
      else {
        try {
          id = await startImport(sb, uid, { fileHash: loaded.hash, continuesId: prevId, planned: before, rows: plan.counts.rows });
        } catch (e) {
          if (e instanceof DataError && e.code === '23505') {
            setPhase('preview');
            return setNotice(lt.hevy.sameFileDone);
          }
          throw e;
        }
      }
      setActiveId(id);
      const planned = mode.kind === 'same' ? mode.row.counts?.planned ?? before : before;
      setImportMarker({ id, planned });
      // From here on this screen continues THIS import (a second press of "Tęsti" must not start another one).
      setMode({ kind: 'same', row: { id, file_hash: loaded.hash, counts: { status: 'running', planned }, undone_at: null, continues_import_id: prevId, created_at: new Date().toISOString() } });

      // 2. The mapping is saved (as the owner's own Hevy names) before any workout. A new exercise gets its id here on the
      //    phone, so trying again finds the same one; an alias that already exists wins. Each name becomes "existing" at once.
      const choices = planChoices(mapping);
      const resolved: Record<string, Mapping> = { ...mapping };
      for (const u of plans!.unmatched) {
        const m = mapping[u.name];
        if (!m || m.type === 'skip') continue;
        let opt = m.type === 'existing' ? m.option : await createExercise(sb, uid, exerciseIdFor(id, u.name), u.name, m.kind);
        const linked = await linkAlias(sb, uid, u.name, opt.id);
        if (linked !== opt.id) opt = await loadExercise(sb, linked);
        choices[u.name] = { type: 'exercise', exerciseId: opt.id, kind: opt.kind, loadKind: opt.loadKind };
        resolved[u.name] = { type: 'existing', option: opt };
      }
      setMapping(resolved);
      setFinalChoices(choices);

      // 3. What is already saved (read fresh: a retry must not send it again), then send the rest.
      const existing = await loadExisting(sb);
      // The left-out overlapping workouts are fixed now and stay the same for the check after the import.
      const skipKeys = plans!.skipKeys;
      setFrozenSkip(skipKeys);
      const real = planImport({ csv: loaded.text, importId: id, catalogue: loaded.catalogue.entries, choices, existing, markWarmups: markWarm, skipKeys });
      const items = real.workouts.filter((w) => w.status === 'ready' && w.payload).map((w) => ({ key: w.key, payload: w.payload! }));
      setProgress({ done: 0, total: items.length });
      const out = await sendWorkouts(sb, items, { onProgress: (done, total) => setProgress({ done, total }), shouldStop: () => stopRef.current });
      if (out.sent > 0) notifyChanged('history'); // the history screen stays mounted: it must read again
      setFailed(out.failed);
      const nowSaved = await countSaved(sb, id).catch(() => out.sent);
      setSaved(nowSaved);
      setUnfinished({ row: { id, file_hash: loaded.hash, counts: { status: 'running', planned }, undone_at: null, continues_import_id: prevId, created_at: new Date().toISOString() }, saved: nowSaved });
      if (out.interrupted) return setPhase('interrupted');
      // Not done while something was refused ...
      if (out.failed.length > 0) return setPhase('incomplete');
      // ... or while the check table has a difference. The check needs the connection too: without it the import stays open.
      setVerify({ state: 'checking' });
      const lines = await verifyNow(sb, loaded.text, id, loaded.catalogue.entries, choices, existing, markWarm, skipKeys);
      setVerify({ state: 'ready', lines });
      if (lines.some((l) => !l.ok)) return setPhase('incomplete');
      await setImportCounts(sb, id, { status: 'done', planned, rows: plan.counts.rows, saved: nowSaved, finished_at: new Date().toISOString() });
      if (prevId) {
        const prev = imports.find((x) => x.id === prevId)?.counts ?? { planned: 0 };
        await setImportCounts(sb, prevId, { ...prev, status: 'continued' });
      }
      clearImportMarker();
      setUnfinished(null);
      setPhase('done');
      void refresh();
    } catch (e) {
      // A lost connection (or a closed screen) leaves the import unfinished; the note on the phone brings the owner back.
      setPhase(e instanceof DataError && e.network ? 'interrupted' : 'error');
    } finally {
      offVisible();
      lock.current?.release();
    }
  }

  // ------------------------------------------------------------------ the check after the import
  const check = useCallback(async () => {
    if (!sb || !loaded || !finalChoices) return;
    setVerify({ state: 'checking' });
    try {
      const existing = await loadExisting(sb);
      setVerify({ state: 'ready', lines: await verifyNow(sb, loaded.text, activeId ?? PREVIEW_ID, loaded.catalogue.entries, finalChoices, existing, markWarm, frozenSkip ?? plans?.skipKeys ?? []) });
    } catch {
      setVerify({ state: 'error' });
    }
  }, [sb, loaded, finalChoices, activeId, markWarm, frozenSkip, plans]);

  // ------------------------------------------------------------------ undo
  async function undo(id: string, includeEdited: boolean) {
    if (!sb) return;
    try {
      const r = await undoImport(sb, id, includeEdited);
      notifyChanged('history');
      setUndoTarget(null);
      setUndoNote(r.result === 'undone' ? { text: lt.hevy.undone(r.workouts ?? 0, r.kept_edited ?? 0), id, kept: r.kept_edited ?? 0 } : { text: lt.hevy.alreadyUndone, id, kept: 0 });
      clearImportMarker();
      setLoaded(null);
      setVerify(null);
      setPhase('idle');
      await refresh();
    } catch (e) {
      setUndoTarget(null);
      setPhase(e instanceof DataError && e.network ? 'offline' : 'error');
    }
  }

  // ------------------------------------------------------------------ screens
  if (!sb) return <ScreenState kind="empty" title={lt.hevy.notConfiguredTitle} hint={lt.hevy.notConfiguredHint} />;
  if (phase === 'checking') return <ScreenState kind="loading" />;
  if (phase === 'reading') return <ScreenState kind="empty" title={lt.hevy.reading} hint="" />;
  if (phase === 'offline') return <><ScreenState kind="empty" title={'⚠ ' + lt.hevy.offlineTitle} hint={lt.hevy.offlineHint} /><Btn label={lt0.states.retry} onPress={() => { setPhase('checking'); void refresh(); }} /></>;
  if (phase === 'error') return <ScreenState kind="error" onRetry={() => { setPhase('checking'); void refresh(); }} />;

  if (phase === 'sending') {
    return (
      <Card label={lt.hevy.sendingTitle}>
        <SectionTitle>{lt.hevy.sendingTitle}</SectionTitle>
        <Text accessibilityLiveRegion="polite" style={[styles.big, { color: colors.text }]}>{lt.hevy.sendingProgress(progress.done, progress.total)}</Text>
        <Bar done={progress.done} total={progress.total} />
        <Muted>{lt.hevy.sendingKeepOpen}</Muted>
        {wakeLost ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + lt.hevy.wakeLost}</Text> : null}
      </Card>
    );
  }

  if (phase === 'interrupted') {
    return (
      <View style={{ gap: 12 }}>
        <Card label={lt.hevy.interruptedTitle}>
          <Text accessibilityRole="alert" style={[styles.big, { color: colors.danger }]}>{'⚠ ' + lt.hevy.interruptedTitle}</Text>
          <Muted>{lt.hevy.interruptedBody(saved, unfinished?.row.counts?.planned ?? progress.total)}</Muted>
          <Btn variant="primary" label={lt.hevy.continueNow} onPress={() => void run()} />
          {activeId ? <Btn label={lt.hevy.cancelImport} onPress={() => setUndoTarget(activeId)} /> : null}
        </Card>
        {undoTarget ? <UndoConfirm onYes={() => void undo(undoTarget, false)} onNo={() => setUndoTarget(null)} /> : null}
      </View>
    );
  }

  if (phase === 'incomplete') {
    return (
      <View style={{ gap: 12 }}>
        <Card label={lt.hevy.incompleteTitle}>
          <Text accessibilityRole="alert" style={[styles.big, { color: colors.danger }]}>{'⚠ ' + lt.hevy.incompleteTitle}</Text>
          <Muted>{lt.hevy.incompleteBody}</Muted>
          <Muted>{lt.hevy.interruptedBody(saved, unfinished?.row.counts?.planned ?? progress.total)}</Muted>
        </Card>
        {failed.length > 0 ? (
          <Card label={lt.hevy.failedTitle(failed.length)}>
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.hevy.failedTitle(failed.length)}</Text>
            {failed.slice(0, MAX_LINES).map((f) => <Muted key={f.key}>{`${f.key}: ${f.reason}`}</Muted>)}
            {failed.length > MAX_LINES ? <Muted>{lt.hevy.moreLines(failed.length - MAX_LINES)}</Muted> : null}
          </Card>
        ) : null}
        <VerifyTable verify={verify} onRetry={() => void check()} />
        <Btn variant="primary" label={lt.hevy.retryFailed} onPress={() => void run()} />
        {activeId ? <Btn label={lt.hevy.cancelImport} onPress={() => setUndoTarget(activeId)} /> : null}
        {undoTarget ? <UndoConfirm onYes={() => void undo(undoTarget, false)} onNo={() => setUndoTarget(null)} /> : null}
      </View>
    );
  }

  if (phase === 'done') {
    return (
      <View style={{ gap: 12 }}>
        <Card label={lt.hevy.doneTitle}>
          <Text accessibilityRole="header" style={[styles.big, { color: colors.text }]}>{'✓ ' + lt.hevy.doneTitle}</Text>
          <Text style={{ color: colors.text }}>{lt.hevy.doneBody(saved)}</Text>
          <Muted>{lt.hevy.historyNote}</Muted>
          {frozenSkip && frozenSkip.length > 0 ? <Muted>{lt.hevy.skippedNote(frozenSkip.length)}</Muted> : null}
        </Card>
        {failed.length > 0 ? (
          <Card label={lt.hevy.failedTitle(failed.length)}>
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.hevy.failedTitle(failed.length)}</Text>
            {failed.slice(0, MAX_LINES).map((f) => <Muted key={f.key}>{`${f.key}: ${f.reason}`}</Muted>)}
          </Card>
        ) : null}
        <VerifyTable verify={verify} onRetry={() => void check()} />
        {activeId ? <Btn label={lt.hevy.cancelImport} onPress={() => setUndoTarget(activeId)} /> : null}
        {undoTarget ? <UndoConfirm onYes={() => void undo(undoTarget, false)} onNo={() => setUndoTarget(null)} /> : null}
        <Btn label={lt.hevy.againButton} onPress={() => { setLoaded(null); setVerify(null); setPhase('idle'); }} />
      </View>
    );
  }

  if (phase === 'preview' && loaded && plan && whole) {
    return (
      <Preview
        plan={plan}
        whole={whole}
        unmatched={plans!.unmatched}
        mode={mode}
        mapping={mapping}
        setMapping={setMapping}
        options={loaded.catalogue.options}
        markWarm={markWarm}
        setMarkWarm={setMarkWarm}
        overlaps={plans!.overlaps}
        include={include}
        setInclude={setInclude}
        notice={notice}
        onImport={() => void run()}
        onBack={() => { setLoaded(null); setPhase('idle'); }}
      />
    );
  }

  // ------------------------------------------------------------------ idle
  return (
    <View style={{ gap: 12 }}>
      {undoNote ? (
        <Card label={undoNote.text}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{'✓ ' + undoNote.text}</Text>
          {undoNote.kept > 0 ? <Btn label={lt.hevy.undoEdited} onPress={() => void undo(undoNote.id, true)} /> : null}
        </Card>
      ) : null}
      {unfinished ? (
        <Card label={lt.hevy.unfinishedTitle}>
          <Text accessibilityRole="alert" style={[styles.big, { color: colors.danger }]}>{'⚠ ' + lt.hevy.unfinishedTitle}</Text>
          <Text style={{ color: colors.text }}>
            {unfinished.saved === null
              ? lt.hevy.unfinishedBodyNoCount(dateOf(unfinished.row.created_at), unfinished.row.counts?.planned ?? 0)
              : lt.hevy.unfinishedBody(dateOf(unfinished.row.created_at), unfinished.saved, unfinished.row.counts?.planned ?? 0)}
          </Text>
          {offlineNote ? <Muted>{lt.hevy.offlineHint}</Muted> : null}
          <Btn variant="primary" label={lt.hevy.continueSame} onPress={() => void pick('same')} />
          <Btn label={lt.hevy.continueOther} onPress={() => void pick('any')} />
          <Btn label={lt.hevy.cancelImport} onPress={() => setUndoTarget(unfinished.row.id)} />
        </Card>
      ) : (
        <Card label={lt.hevy.idleTitle}>
          <SectionTitle>{lt.hevy.idleTitle}</SectionTitle>
          <Muted>{lt.hevy.idleHint}</Muted>
          <Btn variant="primary" label={lt.hevy.pickFile} onPress={() => void pick('any')} />
        </Card>
      )}
      {notice ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + notice}</Text> : null}
      {undoTarget ? <UndoConfirm onYes={() => void undo(undoTarget, false)} onNo={() => setUndoTarget(null)} /> : null}
      {imports.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>{lt.hevy.importsTitle}</SectionTitle>
          {imports.slice(0, 10).map((i) => (
            <Card key={i.id} label={`${dateOf(i.created_at)} ${i.id}`}>
              <Text style={{ color: colors.text }}>{lt.hevy.importLine(dateOf(i.created_at), i.counts?.saved ?? null, statusText(i))}</Text>
              {i.undone_at === null && i.counts?.status !== 'running' ? <Btn label={lt.hevy.cancelImport} onPress={() => setUndoTarget(i.id)} /> : null}
            </Card>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const trim = (v: string) => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);

/** The file against the server: what the file promises for its workouts against `train_hevy_summary`. */
async function verifyNow(sb: SupabaseClient, csv: string, importId: string, catalogue: CatalogueEntry[], choices: Record<string, ExerciseChoice>, existing: Record<string, ExistingState>, markWarmups: boolean, skipKeys: string[]): Promise<CheckLine[]> {
  // Workouts left out because they overlap TRAIN ones are not expected on the server: that is not a difference.
  const exp = expectedAfterImport({ csv, importId, catalogue, choices, markWarmups, skipKeys }, existing);
  return compareTotals(exp.totals, await hevySummary(sb, exp.keys));
}

function statusText(i: ImportRow): string {
  if (i.undone_at) return lt.hevy.statusUndone;
  if (i.counts?.status === 'running') return lt.hevy.statusRunning;
  if (i.counts?.status === 'continued') return lt.hevy.statusContinued;
  return lt.hevy.statusDone;
}

function Bar({ done, total }: { done: number; total: number }) {
  const { colors } = useTheme();
  const pct = total <= 0 ? 0 : Math.min(100, Math.round((done / total) * 100));
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }} style={[styles.bar, { borderColor: colors.border }]}>
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.primary }} />
    </View>
  );
}

function UndoConfirm({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const { colors } = useTheme();
  return (
    <Card label={lt.hevy.undoTitle}>
      <Text accessibilityRole="header" style={[styles.big, { color: colors.text }]}>{lt.hevy.undoTitle}</Text>
      <Muted>{lt.hevy.undoBody}</Muted>
      <Btn variant="primary" label={lt.hevy.undoYes} onPress={onYes} />
      <Btn label={lt.hevy.undoNo} onPress={onNo} />
    </Card>
  );
}

function VerifyTable({ verify, onRetry }: { verify: Verify | null; onRetry: () => void }) {
  const { colors } = useTheme();
  if (!verify) return null;
  if (verify.state === 'checking') return <Muted>{lt.hevy.verifyChecking}</Muted>;
  if (verify.state === 'error') {
    return (
      <Card label={lt.hevy.verifyTitle}>
        <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + lt.hevy.verifyError}</Text>
        <Btn label={lt.hevy.verifyRetry} onPress={onRetry} />
      </Card>
    );
  }
  const ok = verify.lines.every((l) => l.ok);
  return (
    <Card label={lt.hevy.verifyTitle}>
      <SectionTitle>{lt.hevy.verifyTitle}</SectionTitle>
      <View style={styles.row}>{lt.hevy.verifyColumns.map((c, i) => <Text key={c} style={[styles.cell, i === 0 ? styles.cellWide : null, styles.head, { color: colors.textMuted }]}>{c}</Text>)}</View>
      {verify.lines.map((l) => (
        <View key={l.field} style={styles.row} accessible accessibilityLabel={`${lt.hevy.field[l.field]}: ${trim(l.expected)} / ${trim(l.server)} ${l.ok ? '✓' : '✗'}`}>
          <Text style={[styles.cell, styles.cellWide, { color: colors.text }]}>{(l.ok ? '✓ ' : '✗ ') + lt.hevy.field[l.field]}</Text>
          <Text style={[styles.cell, { color: colors.text }]}>{trim(l.expected)}</Text>
          <Text style={[styles.cell, { color: l.ok ? colors.text : colors.danger, fontWeight: l.ok ? '400' : '700' }]}>{trim(l.server)}</Text>
        </View>
      ))}
      <Text accessibilityLiveRegion="polite" style={{ color: ok ? colors.text : colors.danger, fontWeight: '700' }}>{ok ? lt.hevy.verifyOk : lt.hevy.verifyBad}</Text>
    </Card>
  );
}

// ---------------------------------------------------------------------- preview
function Preview(props: {
  plan: ImportPlan; whole: ImportPlan; unmatched: ImportPlan['unmatched']; mode: Mode; mapping: Record<string, Mapping>; setMapping: (m: Record<string, Mapping>) => void; options: ExerciseOption[];
  markWarm: boolean; setMarkWarm: (v: boolean) => void; overlaps: Overlap[]; include: Record<string, boolean>; setInclude: (v: Record<string, boolean>) => void; notice: string | null; onImport: () => void; onBack: () => void;
}) {
  const { colors } = useTheme();
  const { plan, mapping } = props;
  const [showWarnings, setShowWarnings] = useState(false);
  if (!plan.header.ok) {
    const h = plan.header;
    return (
      <View style={{ gap: 12 }}>
        <Card label={lt.hevy.previewTitle}>
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700', fontSize: 16 }}>{'⚠ ' + lt.hevy.fileProblem[h.code]}</Text>
          {'columns' in h ? <Muted>{h.columns.join(', ')}</Muted> : null}
        </Card>
        <Btn label={lt.hevy.againButton} onPress={props.onBack} />
      </View>
    );
  }
  const sum = summarizePlan(plan, props.whole);
  const open = props.unmatched.filter((u) => !mapping[u.name]);
  const problems = plan.workouts.flatMap((w) => w.problems);
  const blocked = problems.length > 0;
  const nothingNew = sum.newCount === 0;
  const reason = open.length > 0 ? lt.hevy.needMapping(open.length) : blocked ? lt.hevy.needFix : nothingNew ? lt.hevy.nothingNew : null;
  const warnings = plan.warnings.concat(plan.workouts.flatMap((w) => w.warnings));
  return (
    <View style={{ gap: 12 }}>
      <Card label={lt.hevy.previewTitle}>
        <SectionTitle>{lt.hevy.previewTitle}</SectionTitle>
        <Text style={[styles.big, { color: colors.text }]}>{[lt.hevy.summaryWorkouts(sum.workouts), lt.hevy.summarySets(sum.sets), lt.hevy.summaryCardio(sum.cardio)].join(' · ')}</Text>
        {sum.period ? <Text style={{ color: colors.text }}>{lt.hevy.summaryPeriod(sum.period.from, sum.period.to)}</Text> : null}
        <Text style={{ color: colors.text, fontWeight: '700' }}>{lt.hevy.summaryNew(sum.newCount, sum.workouts)}</Text>
        {sum.presentCount > 0 ? <Muted>{lt.hevy.summaryPresent(sum.presentCount)}</Muted> : null}
        {sum.ownerDeletedCount > 0 ? <Muted>{lt.hevy.summaryOwnerDeleted(sum.ownerDeletedCount)}</Muted> : null}
        {sum.blockedCount > 0 ? <Muted>{lt.hevy.summaryBlocked(sum.blockedCount)}</Muted> : null}
        {sum.skippedCount > 0 ? <Muted>{lt.hevy.summarySkipped(sum.skippedCount)}</Muted> : null}
        {props.mode.kind === 'continue' ? <Muted>{lt.hevy.continuesNote(sum.presentCount)}</Muted> : null}
        <Btn variant="primary" label={lt.hevy.importButton} disabled={reason !== null} onPress={props.onImport} />
        {reason ? <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted }}>{reason}</Text> : null}
        {props.notice ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{'⚠ ' + props.notice}</Text> : null}
      </Card>

      {props.overlaps.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>{lt.hevy.overlapTitle(props.overlaps.length)}</SectionTitle>
          <Muted>{lt.hevy.overlapHint}</Muted>
          {props.overlaps.map((o) => {
            const on = !!props.include[o.key];
            const when = (a: string, b: string | null) => formatVilniusDateTime(a) + (b ? ' – ' + formatVilniusDateTime(b).slice(11) : '');
            return (
              <Card key={o.key} label={o.title || 'Treniruotė'}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{lt.hevy.overlapHevy(o.title, when(o.startedAt, o.endedAt))}</Text>
                {o.train.map((t) => <Muted key={t.id}>{lt.hevy.overlapTrain(t.name, when(t.startedAt, t.endedAt), t.where === 'phone')}</Muted>)}
                <Text style={{ color: colors.text }}>{on ? lt.hevy.overlapWillImport : lt.hevy.overlapWillSkip}</Text>
                <Btn label={on ? lt.hevy.overlapSkip : lt.hevy.overlapImport} onPress={() => props.setInclude({ ...props.include, [o.key]: !on })} />
              </Card>
            );
          })}
        </View>
      ) : null}

      {props.unmatched.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>{lt.hevy.mappingTitle}</SectionTitle>
          {props.unmatched.map((u) => (
            <MappingCard key={u.name} name={u.name} rows={u.rows} workouts={u.workouts} guess={u.guess} value={mapping[u.name]} options={props.options}
              onChange={(v) => props.setMapping({ ...mapping, [u.name]: v })} />
          ))}
        </View>
      ) : null}

      {blocked ? (
        <Card label={lt.hevy.problemsTitle(problems.length)}>
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.hevy.problemsTitle(problems.length)}</Text>
          <Muted>{lt.hevy.problemsHint}</Muted>
          <IssueList issues={problems} labels={lt.hevy.problem} />
        </Card>
      ) : null}

      {plan.warmupSuggestions.length > 0 ? (
        <Card label={lt.hevy.warmupToggle(plan.warmupSuggestions.length)}>
          <Chip label={lt.hevy.warmupToggle(plan.warmupSuggestions.length)} selected={props.markWarm} onPress={() => props.setMarkWarm(!props.markWarm)} />
          <Muted>{lt.hevy.warmupHint}</Muted>
        </Card>
      ) : null}

      {warnings.length > 0 ? (
        <Card label={lt.hevy.warningsTitle(warnings.length)}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{lt.hevy.warningsTitle(warnings.length)}</Text>
          <Btn label={showWarnings ? lt.hevy.hide : lt.hevy.show} onPress={() => setShowWarnings(!showWarnings)} />
          {showWarnings ? <IssueList issues={warnings} labels={lt.hevy.warning} /> : null}
        </Card>
      ) : null}
      <Btn label={lt.hevy.againButton} onPress={props.onBack} />
    </View>
  );
}

function IssueList({ issues, labels }: { issues: Issue<string>[]; labels: Record<string, string> }) {
  return (
    <View style={{ gap: 2 }}>
      {issues.slice(0, MAX_LINES).map((i, n) => (
        <Muted key={n}>{`${lt.hevy.line(i.line)}: ${labels[i.code] ?? i.code}${i.value ? ` (${i.value})` : ''}${i.exercise ? ` · ${i.exercise}` : ''}`}</Muted>
      ))}
      {issues.length > MAX_LINES ? <Muted>{lt.hevy.moreLines(issues.length - MAX_LINES)}</Muted> : null}
    </View>
  );
}

function MappingCard(props: { name: string; rows: number; workouts: number; guess: Kind; value: Mapping | undefined; options: ExerciseOption[]; onChange: (m: Mapping) => void }) {
  const { colors } = useTheme();
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const n = normalizeSearch(q);
    return props.options.filter((o) => n === '' || normalizeSearch(o.nameLt).includes(n)).slice(0, 6);
  }, [q, props.options]);
  const v = props.value;
  return (
    <Card label={props.name}>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{props.name}</Text>
      <Muted>{lt.hevy.mappingRows(props.rows, props.workouts)}</Muted>
      {v?.type === 'existing' ? <Text style={{ color: colors.text }}>{'✓ ' + lt.hevy.mapChosen(v.option.nameLt)}</Text> : null}
      {v?.type === 'new' ? <Text style={{ color: colors.text }}>{'✓ ' + lt.hevy.mapWillCreate(lt.hevy.mapKind[v.kind])}</Text> : null}
      {v?.type === 'skip' ? <Text style={{ color: colors.text }}>{'✓ ' + lt.hevy.mapSkipped}</Text> : null}
      <View style={styles.wrap}>
        <Chip label={lt.hevy.mapExisting} selected={v?.type === 'existing' || searching} onPress={() => setSearching(!searching)} />
        <Chip label={lt.hevy.mapNew} selected={v?.type === 'new'} onPress={() => { setSearching(false); props.onChange({ type: 'new', kind: props.guess }); }} />
        <Chip label={lt.hevy.mapSkip} selected={v?.type === 'skip'} onPress={() => { setSearching(false); props.onChange({ type: 'skip' }); }} />
      </View>
      {v?.type === 'new' ? (
        <View style={styles.wrap}>
          {(['strength', 'time', 'cardio'] as Kind[]).map((k) => (
            <Chip key={k} label={lt.hevy.mapKind[k]} selected={v.kind === k} onPress={() => props.onChange({ type: 'new', kind: k })} />
          ))}
        </View>
      ) : null}
      {searching ? (
        <View style={{ gap: 6 }}>
          <TextInput
            accessibilityLabel={lt.hevy.mapSearch}
            placeholder={lt.hevy.mapSearch}
            placeholderTextColor={colors.textMuted}
            value={q}
            onChangeText={setQ}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
          />
          {hits.length === 0 ? <Muted>{lt.hevy.mapNoResults}</Muted> : null}
          {hits.map((o) => (
            <Btn key={o.id} label={o.nameLt} onPress={() => { setSearching(false); props.onChange({ type: 'existing', option: o }); }} />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 17, fontWeight: '700' },
  bar: { height: 14, borderWidth: 1, borderRadius: 7, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingVertical: 2 },
  cell: { flex: 1, fontSize: 14, textAlign: 'right' },
  cellWide: { flex: 2.2, textAlign: 'left' },
  head: { fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
});
