import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { useTheme } from '@/theme/use-theme';
import {
  FIELDS, isChanged, parseDraft, resetDraft, settingsDraft, summaryParts, type Field, type SettingsDraft, type SettingsRow,
} from '../domain/exercise-settings';
import { formatDecimal } from '../domain/numbers';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { inConflict, overlaySettings, settingsChain, type Entry } from '../domain/change-queue';
import { DEFAULT_REST_S } from '../domain/rest-timer';
import type { CloseOutcome } from '../domain/save-flow';
import { useChangeQueue } from '../data/change-queue';
import { notifyChanged } from '../data/data-changed';
import { loadSettingsData, type SettingsData } from '../data/routines-client';
import { useCachedResource } from '../data/use-cached-resource';
import { useUnsavedChanges, useUnsavedOptional } from '../data/unsaved';
import { trainLt as lt } from '../i18n/lt';
import { PendingChanges } from './pending-changes';
import { ReadError } from './read-error';
import { ExerciseSearch } from './exercise-search';
import { SavedNotice } from './saved-notice';
import { TextField } from './text-field';
import { Btn, Muted } from './ui';

type Status = 'idle' | 'saving' | 'failed' | 'blocked';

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

function Editor({ ex, row, serverRevision, onClose }: { ex: ExerciseName; row: SettingsRow | null; serverRevision: number | null; onClose: (o: CloseOutcome) => void }) {
  const { colors } = useTheme();
  const guard = useUnsavedOptional();
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsDraft(ex.id, row));
  const [status, setStatus] = useState<Status>('idle');
  const queue = useChangeQueue();
  const { invalid } = parseDraft(draft);
  const dirty = isChanged(draft, row);
  const closing = (): CloseOutcome => 'none';
  useUnsavedChanges(dirty, () => onClose(closing()));
  const busy = status === 'saving';
  const leave = () => (guard ? guard.leave(() => onClose(closing())) : onClose(closing()));

  async function save() {
    setStatus('saving');
    const r = await queue.enqueueSettings(draft, serverRevision);
    if (r === 'storageFailed') return setStatus('failed');
    if (r === 'blocked') return setStatus('blocked');
    setStatus('idle');
    guard?.register(false, () => undefined);
    onClose(r === 'replaced' ? 'replaced' : 'saved');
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
      {status === 'failed' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.queue.noStorage}</Text> : null}
      {status === 'blocked' ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{'⚠ ' + lt.queue.blocked}</Text> : null}
      <Btn label={busy ? lt.exset.saving : lt.exset.save} variant="primary" size={56} disabled={busy || invalid.length > 0 || !dirty} onPress={() => void save()} />
      <Btn label={lt.rout.cancel} variant="plain" disabled={busy} onPress={leave} />
    </View>
  );
}

/** Rest, weight step, rep range and target RPE per exercise. Empty means the default; saved to the database. */
export function ExerciseSettingsView() {
  const res = useCachedResource<SettingsData>('settings', loadSettingsData);
  const queue = useChangeQueue();
  const [open, setOpen] = useState<ExerciseName | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<'saved' | 'replaced' | null>(null);
  const serverRows = res.data?.settings;
  const overlay = useMemo(() => overlaySettings(serverRows ?? [], queue.doc), [serverRows, queue.doc]);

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
          <ScreenState kind="offline" onRetry={res.refresh} />
        )}
      </Screen>
    );
  }
  const data = res.data as SettingsData;
  const byExercise = new Map(overlay.rows.map((s) => [s.exercise_id, s]));
  const serverBy = new Map(data.settings.map((s) => [s.exercise_id, s]));
  const describe = (e: Entry) => {
    const ex = data.names.find((n) => n.id === e.target);
    const name = ex?.name ?? lt.hist.unknownExercise;
    const mineRow = byExercise.get(e.target) ?? null;
    return {
      title: name, conflictTitle: lt.exset.conflictTitle + ': ' + name, conflictBody: lt.exset.conflictBody, mineLabel: lt.exset.mine, theirsLabel: lt.exset.theirs,
      keepMine: lt.exset.keepMine, keepTheirs: lt.exset.keepTheirs,
      mine: ex ? textOf(mineRow, ex) : name, theirs: ex ? textOf(serverBy.get(e.target) ?? null, ex) : null,
    };
  };
  const items = data.names.filter((e) => e.kind !== 'cardio').sort((a, b) => a.name.localeCompare(b.name, 'lt'));
  const when = res.savedAt ? formatVilniusDateTime(res.savedAt) : '';

  if (open) {
    return (
      <Screen title={lt.exset.title}>
        <Editor
          key={open.id}
          ex={open}
          row={byExercise.get(open.id) ?? null}
          serverRevision={serverBy.get(open.id)?.revision ?? null}
          onClose={(outcome) => {
            setOpen(null);
            setMessage(null);
            setSaved(outcome === 'saved' || outcome === 'replaced' ? outcome : null);
            if (outcome === 'reread') notifyChanged('settings');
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
      <PendingChanges scope="settings" describe={describe} />
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      {saved ? <SavedNotice replaced={saved === 'replaced'} mine={(e) => e.kind === 'settings'} /> : null}
      <ExerciseSearch
        items={items}
        label={lt.exset.search}
        noneText={lt.exset.none}
        render={(e, n) => (
          <Btn
            label={`${n.main}\n${textOf(byExercise.get(e.id) ?? null, e)}${overlay.waiting.has(e.id) ? ' · ⏳ ' + lt.queue.waitingBadge : ''}`}
            accessibilityLabel={n.main}
            size={56}
            disabled={inConflict(queue.doc, settingsChain(e.id))}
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
