import { useState } from 'react';
import { Text, View } from 'react-native';

import { copyText } from '@/platform/clipboard';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime, type ExerciseName } from '../domain/history';
import { draftFromDetail, finalizeEdit } from '../domain/workout-edit-flow';
import { loadExerciseNames } from '../data/history-client';
import { useCachedResource } from '../data/use-cached-resource';
import { countDone, recordText, type StoredWorkout } from '../domain/workout-record';
import { useRejectedVersions } from '../data/rejected-versions';
import { expiresOn, restoredCopy, type RejectedVersion } from '../domain/workout-conflict';
import { useWorkoutsOptional } from '../data/workouts';
import { WorkoutConflict } from './workout-conflict';
import { useRouter } from 'expo-router';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

function Row({ w }: { w: StoredWorkout }) {
  const { colors } = useTheme();
  const ws = useWorkoutsOptional()!;
  const [copied, setCopied] = useState<'none' | 'ok' | 'failed'>('none');
  const router = useRouter();
  const rejected = w.send?.status === 'rejected';
  const isEdit = w.send?.baseRevision !== undefined && w.send.baseRevision !== null;
  const canEdit = !(rejected && w.send?.code === 'conflict');
  const trouble = ws.needsSignIn ? 'auth' : ws.trouble[w.id];
  const text = recordText(w);
  async function copy() {
    setCopied((await copyText(text)) ? 'ok' : 'failed');
  }
  return (
    <Card label={w.name || 'Treniruotė'}>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{`${w.name || 'Treniruotė'} · ${formatVilniusDateTime(w.endedAt ?? w.startedAt)}`}</Text>
      <Muted>{lt.work.rowSub(countDone(w), w.exercises.filter((e) => e.sets.some((s) => s.done)).length)}</Muted>
      {isEdit ? <Muted>{lt.edit.pendingTag}</Muted> : null}
      {canEdit ? <Btn label={lt.edit.openUnsent} icon="create-outline" onPress={() => router.navigate({ pathname: '/train/taisyti', params: { id: w.id } })} /> : null}
      {rejected && w.send?.code === 'conflict' ? (
        <WorkoutConflict w={w} />
      ) : rejected ? (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>{'⚠ ' + lt.work.rejectedTitle}</Text>
          <Text style={{ color: colors.text }}>{lt.work.code(w.send?.code ?? 'ERR')}</Text>
          <Muted>{lt.work.rejectedBody}</Muted>
          <Btn label={lt.work.copy} onPress={() => void copy()} />
          <Btn label={lt.work.retry} variant="primary" disabled={ws.sending} onPress={() => void ws.retry(w.id)} />
          {copied === 'ok' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{lt.work.copied}</Text> : null}
          {copied === 'failed' ? (
            <View style={{ gap: 6 }}>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{'⚠ ' + lt.work.copyFailed}</Text>
              <Text selectable style={{ color: colors.text, fontSize: 12 }}>{text}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text }}>{'✓ ' + lt.work.savedOnPhone + ' · ' + (ws.sending ? lt.work.sending : lt.work.waiting)}</Text>
          {ws.needsSignIn ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '700' }}>{'⚠ ' + lt.work.needsSignIn}</Text> : null}
          {trouble ? <Muted>{trouble === 'auth' ? lt.work.whyAuth : trouble === 'schema' ? lt.work.whySchema : lt.work.whyNetwork}</Muted> : null}
        </View>
      )}
    </Card>
  );
}

/** The versions the owner did not keep after a conflict: 30 days on the phone. */
function RejectedList({ userId }: { userId: string | null }) {
  const { colors } = useTheme();
  const list = useRejectedVersions(userId);
  const [copied, setCopied] = useState<string | null>(null);
  const ws = useWorkoutsOptional();
  const names = useCachedResource<ExerciseName[]>('exercises', loadExerciseNames);
  const [ask, setAsk] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; text: string } | null>(null);
  if (list.length === 0) return null;
  const restore = async (v: RejectedVersion) => {
    if (!ws?.repo || !ws.userId) return;
    const marks = { nameSuffix: lt.conflict.copyNameSuffix, notePrefix: lt.conflict.copyNote };
    let base: StoredWorkout | null = null;
    if (v.record) base = v.record.send ? v.record : finalizeEdit({ ...v.record, phase: 'editing' }, null);
    else if (v.detail) {
      const byId = new Map((names.data ?? []).map((n) => [n.id, n]));
      const built = draftFromDetail(v.detail, ws.userId, (id) => { const n = byId.get(id); return n ? { name: n.name, kind: n.kind, loadKind: n.loadKind } : undefined; });
      if (!built.ok) return setMsg({ key: v.key, text: lt.conflict.restoreBlocked });
      base = finalizeEdit(built.draft, null);
    }
    if (!base) return;
    const made = await ws.repo.create(restoredCopy(base, marks));
    setAsk(null);
    if (!made.ok) return setMsg({ key: v.key, text: lt.conflict.restoreFailed });
    setMsg({ key: v.key, text: lt.conflict.restored });
    ws.reload();
    void ws.sendNow();
  };
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{lt.conflict.rejectedTitle}</SectionTitle>
      <Muted>{lt.conflict.rejectedHint}</Muted>
      {list.map((v) => (
        <Card key={v.key} label={lt.conflict.line(v.summary.name, v.summary.localDate)}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{v.side === 'mine' ? lt.conflict.sideMine : lt.conflict.sideServer}</Text>
          <Text style={{ color: colors.text }}>{lt.conflict.line(v.summary.name, formatVilniusDateTime(v.summary.startedAt))}</Text>
          <Muted>{lt.work.rowSub(v.summary.sets, v.summary.exercises)}</Muted>
          <Muted>{lt.conflict.until(expiresOn(v))}</Muted>
          {v.record || v.detail ? (
            ask === v.key ? (
              <View style={{ gap: 6 }}>
                <Text accessibilityRole="alert" style={{ color: colors.text, fontWeight: '700' }}>{'⚠ ' + lt.conflict.restoreAsk}</Text>
                <Btn label={lt.conflict.restoreYes} variant="primary" onPress={() => void restore(v)} />
                <Btn label={lt.conflict.restoreNo} onPress={() => setAsk(null)} />
              </View>
            ) : (
              <Btn label={lt.conflict.restore} onPress={() => { setMsg(null); setAsk(v.key); }} />
            )
          ) : null}
          {msg && msg.key === v.key ? <Text accessibilityRole="alert" style={{ color: colors.text }}>{msg.text}</Text> : null}
          <Btn label={lt.work.copy} onPress={() => void copyText(v.text).then((ok) => setCopied(ok ? v.key : null))} />
          {copied === v.key ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{lt.work.copied}</Text> : <Text selectable style={{ color: colors.textMuted, fontSize: 12 }}>{v.text}</Text>}
        </Card>
      ))}
    </View>
  );
}

/** Edits that were begun and not saved: kept on the phone until they are saved or dropped. */
function EditDrafts() {
  const ws = useWorkoutsOptional()!;
  const router = useRouter();
  const { colors } = useTheme();
  if (ws.edits.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{lt.edit.draftTitle}</SectionTitle>
      {ws.edits.map((d) => (
        <Card key={d.id} label={lt.edit.draftOf(d.name, formatVilniusDateTime(d.startedAt))}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{lt.edit.draftOf(d.name, formatVilniusDateTime(d.startedAt))}</Text>
          <Btn label={lt.edit.draftContinue} variant="primary" onPress={() => router.navigate({ pathname: '/train/taisyti', params: { id: d.id } })} />
          <Btn label={lt.edit.draftDiscard} variant="plain" onPress={() => void (async () => { const cur = await ws.drafts?.get(d.id); if (cur) await ws.drafts?.remove(d.id, cur.version); ws.reload(); })()} />
        </Card>
      ))}
    </View>
  );
}

/** What is on the phone and not on the server: every finished workout that waits, and any the server refused. Shows nothing when there is none. */
export function UnsentWorkouts() {
  const ws = useWorkoutsOptional();
  const { colors } = useTheme();
  if (!ws || !ws.ready) return null;
  const waiting = ws.unsent.some((u) => u.send?.status === 'waiting') && !ws.needsSignIn;
  return (
    <View style={{ gap: 8 }}>
      <RejectedList userId={ws.userId} />
      <EditDrafts />
      {ws.storageFailed ? (
        <Card label={lt.work.storageFailedTitle}>
          <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 16, fontWeight: '700' }}>{'⚠ ' + lt.work.storageFailedTitle}</Text>
          <Muted>{lt.work.storageFailedBody}</Muted>
          <Btn label={lt.work.retry} variant="primary" onPress={ws.reload} />
        </Card>
      ) : null}
      {ws.unsent.length > 0 ? (
        <>
          <SectionTitle>{lt.work.unsentTitle}</SectionTitle>
          <Muted>{lt.work.unsentHint}</Muted>
          {ws.unsent.map((w) => <Row key={w.id} w={w} />)}
          {waiting ? <Btn label={ws.sending ? lt.work.sending : lt.work.sendNow} disabled={ws.sending} onPress={() => void ws.sendNow()} /> : null}
        </>
      ) : null}
      {ws.unreadable > 0 ? <Text accessibilityRole="alert" style={{ fontSize: 14 }}>{'⚠ ' + lt.work.unreadable(ws.unreadable)}</Text> : null}
      {!ws.durable ? <Muted>{'⚠ ' + lt.work.notDurable}</Muted> : null}
    </View>
  );
}
