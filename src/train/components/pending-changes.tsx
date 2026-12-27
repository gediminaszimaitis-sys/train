import { StyleSheet, Text, View } from 'react-native';

import { isOnline } from '@/platform/network';
import { useTheme } from '@/theme/use-theme';
import type { Entry } from '../domain/change-queue';
import { useChangeQueue } from '../data/change-queue';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted } from './ui';

export type Describe = (e: Entry) => { title: string; mine: string; theirs: string | null; conflictTitle: string; conflictBody: string; mineLabel: string; theirsLabel: string; keepMine: string; keepTheirs: string };

/**
 * What waits on the phone for the server, and what needs the owner: changes still to be sent (with "send now"), a
 * conflict (the owner chooses, neither version is lost), a change the server refused.
 */
export function PendingChanges({ scope, describe }: { scope: 'routines' | 'settings' | 'history' | 'cardio'; describe: Describe }) {
  const { colors } = useTheme();
  const q = useChangeQueue();
  const isDel = (e: Entry) => e.kind === 'wdelete' || e.kind === 'cdelete';
  const mine = q.doc.entries.filter((e) => (scope === 'settings' ? e.kind === 'settings' : scope === 'history' ? isDel(e) : scope === 'cardio' ? e.kind === 'cardio' : e.kind !== 'settings' && !isDel(e) && e.kind !== 'cardio' && e.kind !== 'suggest' && e.kind !== 'decide'));
  const conflicts = mine.filter((e) => e.state === 'conflict');
  const failed = mine.filter((e) => e.state === 'failed');
  const waiting = mine.filter((e) => e.state === 'unsent' || e.state === 'sent');
  const online = isOnline();
  return (
    <View style={styles.gap}>
      {waiting.length > 0 ? (
        <Card label={lt.queue.waitingLabel}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{lt.queue.waitingTitle(waiting.length)}</Text>
          <Muted>{online ? lt.queue.waitingOnline : lt.queue.waitingOffline}</Muted>
          {!q.durable ? <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.queue.notDurable}</Text> : null}
          <Btn label={q.sending ? lt.queue.sending : lt.queue.sendNow} disabled={q.sending || !online} onPress={() => void q.flush()} />
        </Card>
      ) : null}
      {conflicts.map((e) => {
        const d = describe(e);
        return (
          <View key={e.id} style={styles.gap}>
            <Card label={d.conflictTitle}>
              <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + d.conflictTitle}</Text>
              <Muted>{d.conflictBody}</Muted>
            </Card>
            <Card label={d.mineLabel}>
              <Text style={[styles.h, { color: colors.text }]}>{d.mineLabel}</Text>
              <Text style={{ color: colors.text }}>{d.mine}</Text>
              <Btn label={d.keepMine} variant="primary" disabled={e.serverRevision === null || e.serverRevision === undefined || q.sending} onPress={() => void q.keepMine(e.id)} />
            </Card>
            <Card label={d.theirsLabel}>
              <Text style={[styles.h, { color: colors.text }]}>{d.theirsLabel}</Text>
              <Text style={{ color: colors.text }}>{d.theirs ?? lt.rout.gone}</Text>
              <Btn label={d.keepTheirs} onPress={() => void q.keepTheirs(e.id)} />
            </Card>
          </View>
        );
      })}
      {failed.map((e) => (
        <Card key={e.id} label={describe(e).title}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + describe(e).title}</Text>
          <Muted>{e.reason === 'archived' ? lt.queue.failedArchived : e.reason === 'gone' ? lt.queue.failedGone : lt.queue.failedError + (e.errorCode ? ` (${e.errorCode})` : '')}</Muted>
          {e.reason === 'error' ? <Btn label={lt.queue.retry} onPress={() => void q.retry(e.id)} /> : null}
          <Btn label={lt.queue.discard} variant="plain" onPress={() => void q.keepTheirs(e.id)} />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  h: { fontSize: 16, fontWeight: '700' },
});
