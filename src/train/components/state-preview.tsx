import type { ReactNode } from 'react';

import { ScreenState } from '@/components/screen-state';
import { getQueryParam } from '@/platform/query-param';
import { trainLt as lt } from '../i18n/lt';

type Key = 'today' | 'workout' | 'history' | 'progress' | 'settings';

const MAP: Record<string, 'loading' | 'error' | 'empty' | 'offline'> = {
  krovimas: 'loading',
  klaida: 'error',
  tuscia: 'empty',
  'be-rysio': 'offline',
};

/**
 * Sketch aid: open any screen with ?bukle=krovimas, klaida, tuscia or be-rysio to see that state.
 * The shared ScreenState has no offline state yet (TR-1.5), so it is drawn with the empty one.
 */
export function previewState(key: Key): ReactNode | null {
  const state = MAP[getQueryParam('bukle') ?? ''];
  if (!state) return null;
  if (state === 'loading') return <ScreenState kind="loading" />;
  if (state === 'error') return <ScreenState kind="error" onRetry={() => undefined} />;
  if (state === 'offline') return <ScreenState kind="empty" title={'⚠ ' + lt.sketch.stateOffline} hint={lt.sketch.stateOfflineHint} />;
  return <ScreenState kind="empty" title={lt.screens[key].emptyTitle} hint={lt.screens[key].emptyHint} />;
}
