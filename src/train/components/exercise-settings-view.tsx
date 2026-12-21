import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ScreenState } from '@/components/screen-state';
import { lt as sharedLt } from '@/i18n/lt';
import { useTheme } from '@/theme/use-theme';
import { describeError } from '../domain/db-error';
import {
  FIELDS, isChanged, parseDraft, resetDraft, sameContent, settingsDraft, summaryParts, toPayload, type Field, type SettingsDraft, type SettingsRow,
} from '../domain/exercise-settings';
import { formatDecimal } from '../domain/numbers';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { newId } from '../domain/ids';
import { DEFAULT_REST_S } from '../domain/rest-timer';
import { runSave, type CloseOutcome } from '../domain/save-flow';
import { notifyChanged } from '../data/data-changed';
import { DataError } from '../data/hevy-import-client';
import { loadSettingsData, saveSettings, type SettingsData } from '../data/routines-client';
import { withSaveLimit } from '../data/save-limit';
import { getSupabase } from '../data/supabase';
import { useCachedResource } from '../data/use-cached-resource';
import { useUnsavedChanges, useUnsavedOptional } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { ReadError } from './read-error';
import { ExerciseSearch } from './exercise-search';
import { TextField } from './text-field';
import { Btn, Card, Muted } from './ui';

type Status = 'idle' | 'saving' | 'unsure' | 'failed' | 'conflict';

const LABEL: Record<Field, string> = {
  restS: lt.exset.restLabel, repMin: lt.exset.repMinLabel, repMax: lt.exset.repMaxLabel,
  targetRpe: lt.exset.rpeLabel, buttonStep: lt.exset.buttonStepLabel, stepKg: lt.exset.equipStepLabel,
};

const textOf = (row: SettingsRow | null, ex: ExerciseName): string => {
  const p = summaryParts(row);
  return [
    lt.exset.summaryRest(p.rest, p.restDefault),
    lt.exset.summaryStep(formatDecimal(p.step), p.stepDefault),
    p.reps ? lt.exset.summaryReps(p.reps) : null,
    p.rpe === null ? null : lt.exset.summaryRpe(formatDecimal(p.rpe)),
  ].filter(Boolean).join(' · ') || ex.name;
};

function Editor({ ex, row, onClose }: { ex: ExerciseName; row: SettingsRow | null; onClose: (o: CloseOutcome) => void }) {
  const { colors } = useTheme();
  const guard = useUnsavedOptional();
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsDraft(ex.id, row));
  const [status, setStatus] = useState<Status>('idle');
  const [code, setCode] = useState<string | null>(null);
  const [server, setServer] = useState<SettingsRow | null>(null);
  const { invalid } = parseDraft(draft);
  const dirty = isChanged(draft, row) || draft.pending !== null;
  // leaving while it is unknown whether the server wrote it: the list must be read again
  const closing = (): CloseOutcome => (draft.pending !== null ? 'reread' : 'none');
  useUnsavedChanges(dirty, () => onClose(closing()));
  const busy = status === 'saving';
  const leave = () => (guard ? guard.leave(() => onClose(closing())) : onClose(closing()));

  async function save(from: SettingsDraft = draft) {
    const sb = getSupabase();
    if (!sb) return;
    setStatus('saving');
    const out = await runSave(from, (p) => withSaveLimit(saveSettings(sb, p)), toPayload, sameContent, newId, (e) => !(e instanceof DataError) || e.network);
    setDraft(out.draft);
    if (out.kind === 'saved') {
      guard?.register(false, () => undefined);
      onClose('saved');
    } else if (out.kind === 'conflict') {
      try {
        setServer((await loadSettingsData(sb)).settings.find((s) => s.exercise_id === ex.id) ?? null);
        setStatus('conflict');
      } catch {
        setStatus('failed');
      }
    } else if (out.kind === 'unsure') setStatus('unsure');
    else {
      setCode(out.kind === 'failed' ? describeError(out.error).code : null);
      setStatus('failed');
    }
  }

  if (status === 'conflict') {
    const mine = textOf(toRow(draft), ex);
    return (
      <View style={styles.gap}>
        <Card label={lt.exset.conflictTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.exset.conflictTitle}</Text>
          <Muted>{lt.exset.conflictBody}</Muted>
        </Card>
        <Card label={lt.exset.mine}>
          <Text style={[styles.h, { color: colors.text }]}>{lt.exset.mine}</Text>
          <Text style={{ color: colors.text }}>{mine}</Text>
          <Btn label={lt.exset.keepMine} variant="primary" disabled={busy} onPress={() => void save({ ...draft, baseRevision: server?.revision ?? null, changeId: newId(), pending: null })} />
        </Card>
        <Card label={lt.exset.theirs}>
          <Text style={[styles.h, { color: colors.text }]}>{lt.exset.theirs}</Text>
          <Text style={{ color: colors.text }}>{textOf(server, ex)}</Text>
          <Btn label={lt.exset.keepTheirs} disabled={busy} onPress={() => { guard?.register(false, () => undefined); onClose('reread'); }} />
        </Card>
      </View>
    );
  }

  const hints: Record<Field, string | undefined> = {
    restS: lt.exset.defaultRest(DEFAULT_REST_S), buttonStep: lt.exset.defaultButtonStep, repMin: lt.exset.defaultWord, repMax: lt.exset.defaultWord,
    targetRpe: lt.exset.defaultWord, stepKg: lt.exset.defaultEquip(ex.stepKg),
  };
  return (
    <View style={styles.gap}>
      <Btn label={lt.exset.back} icon="chevron-back" disabled={busy} onPress={leave} style={styles.back} />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{ex.name}</Text>
      {FIELDS.map((f) => (
        <TextField
          key={f}
          label={LABEL[f]}
          numeric
          value={draft.text[f]}
          placeholder={hints[f]}
          hint={hints[f]}
          error={invalid.includes(f) ? lt.exset.invalid[f] : undefined}
          disabled={busy}
          onChange={(v) => setDraft({ ...draft, text: { ...draft.text, [f]: v } })}
        />
      ))}
      <Btn label={lt.exset.reset} disabled={busy} onPress={() => setDraft(resetDraft(draft))} />
      {status === 'unsure' ? (
        <Card label={lt.exset.unsureTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.exset.unsureTitle}</Text>
          <Muted>{lt.exset.unsureBody}</Muted>
          <Btn label={lt.exset.unsureRetry} variant="primary" disabled={busy} onPress={() => void save()} />
        </Card>
      ) : null}
      {status === 'failed' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.exset.failed + (code ? ` ${sharedLt.states.errorCode(code)}` : '')}</Text> : null}
      {status !== 'unsure' ? (
        <Btn label={busy ? lt.exset.saving : lt.exset.save} variant="primary" size={56} disabled={busy || invalid.length > 0 || !dirty} onPress={() => void save()} />
      ) : null}
      <Btn label={lt.rout.cancel} variant="plain" disabled={busy} onPress={leave} />
    </View>
  );
}

/** A draft shown as if it were saved (for the "mine" side of a conflict). */
function toRow(d: SettingsDraft): SettingsRow {
  const v = toPayload(d).settings;
  return { exercise_id: d.exerciseId, rep_min: v.rep_min, rep_max: v.rep_max, target_rpe: v.target_rpe, rest_s: v.rest_s, button_step_kg: v.button_step_kg ?? 1.25, step_kg: v.step_kg, revision: d.baseRevision ?? 0, last_change_id: null };
}

/** Rest, weight step, rep range and target RPE per exercise. Empty means the default; saved to the database. */
export function ExerciseSettingsView() {
  const { colors } = useTheme();
  const res = useCachedResource<SettingsData>('settings', loadSettingsData);
  const [open, setOpen] = useState<ExerciseName | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (res.phase === 'loading') {
    return (
      <Screen title={lt.exset.title}>
        <ScreenState kind="loading" />
      </Screen>
    );
  }
  if (res.phase === 'noConnection' || res.phase === 'error') {
    return (
      <Screen title={lt.exset.title}>
        {res.phase === 'error' ? (
          <ReadError onRetry={res.refresh} info={res.errorInfo ?? undefined} />
        ) : (
          <>
            <ScreenState kind="empty" title={'⚠ ' + lt.hist.noConnTitle} hint={lt.hist.noConnHint} />
            <Btn label={lt.hist.retry} onPress={res.refresh} />
          </>
        )}
      </Screen>
    );
  }
  const data = res.data as SettingsData;
  const byExercise = new Map(data.settings.map((s) => [s.exercise_id, s]));
  const items = data.names.filter((e) => e.kind !== 'cardio').sort((a, b) => a.name.localeCompare(b.name, 'lt'));
  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';

  if (open) {
    return (
      <Screen title={lt.exset.title}>
        <Editor
          key={open.id}
          ex={open}
          row={byExercise.get(open.id) ?? null}
          onClose={(outcome) => {
            setOpen(null);
            if (outcome === 'saved') setMessage(lt.exset.saved);
            if (outcome !== 'none') notifyChanged('settings');
          }}
        />
      </Screen>
    );
  }
  return (
    <Screen title={lt.exset.title}>
      <Muted>{lt.exset.intro}</Muted>
      <Muted>{res.fromPhone || res.refreshFailed ? '⚠ ' + lt.hist.fromPhone(when) : lt.hist.fresh(when)}</Muted>
      {res.saveFailed ? <Muted>{'⚠ ' + lt.hist.saveFailed}</Muted> : null}
      {!res.canChange ? (
        <Card label={lt.exset.offlineTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.exset.offlineTitle}</Text>
          <Muted>{lt.exset.offlineBody}</Muted>
          <Btn label={lt.hist.retry} onPress={res.refresh} />
        </Card>
      ) : null}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <ExerciseSearch
        items={items}
        label={lt.exset.search}
        noneText={lt.exset.none}
        render={(e, n) => (
          <Btn
            label={`${n.main}\n${textOf(byExercise.get(e.id) ?? null, e)}`}
            accessibilityLabel={n.main}
            size={56}
            disabled={!res.canChange}
            onPress={() => setOpen(e)}
          />
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  back: { alignSelf: 'flex-start' },
  h: { fontSize: 16, fontWeight: '700' },
  title: { fontSize: 20, fontWeight: '700' },
});
