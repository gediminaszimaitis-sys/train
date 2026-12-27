import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { isSuggestionKind } from '../domain/change-queue';
import { useChangeQueueOptional } from '../data/change-queue';
import { trainLt as lt } from '../i18n/lt';
import { Btn, Card, Muted } from './ui';

/**
 * What waits on the phone for the suggestion decisions: a line while they wait, and what needs the owner when the server did not take one
 * (already decided on another phone, or refused). Nothing is lost silently: the owner sees it and closes it.
 */
export function SuggestionQueueNotes() {
  const { colors } = useTheme();
  const q = useChangeQueueOptional();
  if (!q) return null;
  const mine = q.doc.entries.filter((e) => isSuggestionKind(e.kind));
  const waiting = mine.filter((e) => e.state === 'unsent' || e.state === 'sent');
  const conflicts = mine.filter((e) => e.state === 'conflict');
  const failed = mine.filter((e) => e.state === 'failed');
  if (mine.length === 0) return null;
  return (
    <View style={styles.gap}>
      {waiting.length > 0 ? <Muted>{lt.suggestBar.queueWaiting}</Muted> : null}
      {conflicts.slice(0, 1).map((e) => (
        <Card key={e.id} label={lt.suggestBar.queueConflictTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.text }]}>{'⚠ ' + lt.suggestBar.queueConflictTitle}</Text>
          <Muted>{lt.suggestBar.queueConflictBody}</Muted>
          <Btn label={lt.suggestBar.queueOk} variant="primary" onPress={() => void q.keepTheirs(e.id)} />
        </Card>
      ))}
      {failed.slice(0, 1).map((e) => (
        <Card key={e.id} label={lt.suggestBar.queueFailedTitle}>
          <Text accessibilityRole="alert" style={[styles.h, { color: colors.danger }]}>{'⚠ ' + lt.suggestBar.queueFailedTitle}</Text>
          <Muted>{e.reason === 'gone' ? lt.queue.failedGone : lt.queue.failedError + (e.errorCode ? ` (${e.errorCode})` : '')}</Muted>
          {e.reason === 'error' ? <Btn label={lt.queue.retry} onPress={() => void q.retry(e.id)} /> : null}
          <Btn label={lt.queue.discard} variant="plain" onPress={() => void q.keepTheirs(e.id)} />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  h: { fontSize: 16, fontWeight: '700' },
});
