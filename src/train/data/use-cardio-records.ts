import { useMemo } from 'react';

import { overlayCardioRecords, type CardioRecord } from '../domain/cardio-stats';
import { useChangeQueueOptional } from './change-queue';
import { loadCardioRecords } from './cardio-records-client';
import { useCachedResource, type Resource } from './use-cached-resource';

/** The cardio records (the server's, kept on the phone as a copy) with the ones that wait to be sent added and the deletes that wait applied. */
export function useCardioRecords(): Omit<Resource<CardioRecord[]>, 'data'> & { records: CardioRecord[] | null } {
  const { data, ...rest } = useCachedResource<CardioRecord[]>('cardio-records', loadCardioRecords);
  const doc = useChangeQueueOptional()?.doc ?? null;
  const records = useMemo(() => (data ? overlayCardioRecords(data, doc) : null), [data, doc]);
  return { ...rest, records };
}
