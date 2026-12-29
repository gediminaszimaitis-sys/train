import { Text } from 'react-native';

import { isOnline } from '@/platform/network';
import { useTheme } from '@/theme/use-theme';
import type { Entry } from '../domain/change-queue';
import { savedNotice } from '../domain/save-flow';
import { useChangeQueue } from '../data/change-queue';
import { trainLt as lt } from '../i18n/lt';

/**
 * The line after "Išsaugoti". It is written from the queue as it is now: "saved on the phone, will be sent" only while
 * it really waits without a connection, "being sent" while it waits with one, "sent" when nothing waits any more.
 * `mine` picks the entries of the screen it is shown on.
 */
export function SavedNotice({ replaced, mine }: { replaced: boolean; mine: (e: Entry) => boolean }) {
  const { colors } = useTheme();
  const q = useChangeQueue();
  const own = q.doc.entries.filter(mine);
  const notice = savedNotice({
    waiting: own.filter((e) => e.state === 'unsent' || e.state === 'sent').length,
    needsOwner: own.filter((e) => e.state === 'conflict' || e.state === 'failed').length,
    online: isOnline(),
  });
  if (notice === null) return null;
  const text = notice === 'offline' ? lt.queue.savedOnPhone : notice === 'sending' ? lt.queue.savedSending : lt.queue.savedSent;
  return <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{text + (replaced ? lt.queue.savedReplacedSuffix : '')}</Text>;
}
