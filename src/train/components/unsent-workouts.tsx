import { useState } from 'react';
import { Text, View } from 'react-native';

import { copyText } from '@/platform/clipboard';
import { useTheme } from '@/theme/use-theme';
import { formatVilniusDateTime } from '../domain/history';
import { countDone, recordText, type StoredWorkout } from '../domain/workout-record';
import { useWorkoutsOptional } from '../data/workouts';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted, SectionTitle } from './ui';

function Row({ w }: { w: StoredWorkout }) {
  const { colors } = useTheme();
  const ws = useWorkoutsOptional()!;
  const [copied, setCopied] = useState<'none' | 'ok' | 'failed'>('none');
  const rejected = w.send?.status === 'rejected';
  const trouble = ws.needsSignIn ? 'auth' : ws.trouble[w.id];
  const text = recordText(w);
  async function copy() {
    setCopied((await copyText(text)) ? 'ok' : 'failed');
  }
  return (
    <Card label={w.name || 'Treniruotė'}>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{`${w.name || 'Treniruotė'} · ${formatVilniusDateTime(w.endedAt ?? w.startedAt)}`}</Text>
      <Muted>{lt.work.rowSub(countDone(w), w.exercises.filter((e) => e.sets.some((s) => s.done)).length)}</Muted>
      {rejected ? (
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

/** What is on the phone and not on the server: every finished workout that waits, and any the server refused. Shows nothing when there is none. */
export function UnsentWorkouts() {
  const ws = useWorkoutsOptional();
  const { colors } = useTheme();
  if (!ws || !ws.ready) return null;
  const waiting = ws.unsent.some((u) => u.send?.status === 'waiting') && !ws.needsSignIn;
  if (ws.unsent.length === 0 && ws.unreadable === 0 && !ws.storageFailed && ws.durable) return null;
  return (
    <View style={{ gap: 8 }}>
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
