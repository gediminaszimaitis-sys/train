import type { SupabaseClient } from '@supabase/supabase-js';

import type { LocalStore } from '@/platform/local-store-types';

import type { CardData, CardMuscle, CardText } from '../domain/exercise-info';
import { DataError, readAll } from './hevy-import-client';
import { writeCopy } from './history-cache';

type ExRow = { id: string; name_lt: string; name_en: string | null; equipment: string | null; level: string | null; category: string | null; movement: string | null; info_from: string | null };
const CHUNK = 80;

const chunks = <T,>(xs: T[]): T[][] => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

/** The cards of the given exercises (one read of each table per 80 exercises). An id the server does not have is left out. */
export async function loadCards(sb: SupabaseClient, ids: string[]): Promise<CardData[]> {
  const unique = [...new Set(ids)];
  const exercises: ExRow[] = [];
  for (const part of chunks(unique)) {
    exercises.push(...(await readAll<ExRow>((a, b) => sb.from('train_exercises').select('id,name_lt,name_en,equipment,level,category,movement,info_from').in('id', part).order('id').range(a, b))));
  }
  const lenders = [...new Set(exercises.map((e) => e.info_from).filter((x): x is string => !!x && !unique.includes(x)))];
  const lenderRows: ExRow[] = [];
  for (const part of chunks(lenders)) {
    lenderRows.push(...(await readAll<ExRow>((a, b) => sb.from('train_exercises').select('id,name_lt,name_en,equipment,level,category,movement,info_from').in('id', part).order('id').range(a, b))));
  }
  const byId = new Map([...exercises, ...lenderRows].map((e) => [e.id, e]));
  const muscles: { exercise_id: string; muscle: string; share: number | string; needs_review: boolean }[] = [];
  const texts: { exercise_id: string; lang: 'en' | 'lt'; steps: unknown; review: CardText['review'] }[] = [];
  for (const part of chunks(unique)) {
    muscles.push(...(await readAll<(typeof muscles)[number]>((a, b) =>
      sb.from('train_exercise_muscles').select('exercise_id,muscle,share,needs_review').in('exercise_id', part).is('deleted_at', null).order('id').range(a, b))));
  }
  const textIds = [...new Set([...unique, ...lenders])];
  for (const part of chunks(textIds)) {
    texts.push(...(await readAll<(typeof texts)[number]>((a, b) =>
      sb.from('train_exercise_info').select('exercise_id,lang,steps,review').in('exercise_id', part).order('id').range(a, b))));
  }
  const out: CardData[] = [];
  for (const id of unique) {
    const e = byId.get(id);
    if (!e) continue;
    const own = texts.filter((t) => t.exercise_id === id);
    const from = e.info_from ? byId.get(e.info_from) ?? null : null;
    // Its own text wins; a borrowed description is used only when it has none of its own.
    const source = own.length > 0 || !from ? own : texts.filter((t) => t.exercise_id === from.id);
    out.push({
      id: e.id, nameLt: e.name_lt, nameEn: e.name_en, equipment: e.equipment, level: e.level, category: e.category, movement: e.movement,
      muscles: muscles.filter((m) => m.exercise_id === id).map((m): CardMuscle => ({ muscle: m.muscle, share: Number(m.share), needsReview: m.needs_review }))
        .sort((x, y) => y.share - x.share || x.muscle.localeCompare(y.muscle)),
      texts: source.filter((t) => Array.isArray(t.steps)).map((t) => ({ lang: t.lang, steps: (t.steps as unknown[]).map(String), review: t.review })),
      borrowedFrom: own.length === 0 && from && source.length > 0 ? { id: from.id, nameLt: from.name_lt, nameEn: from.name_en } : null,
    });
  }
  return out;
}

/** Throws (not a connection error) when the server has no such exercise. */
export async function loadCard(sb: SupabaseClient, id: string): Promise<CardData> {
  const [card] = await loadCards(sb, [id]);
  if (!card) throw new DataError('exercise not found', false);
  return card;
}

export const cardName = (id: string): string => `card.${id}`;

/** Best effort: the cards of the exercises the owner has done are kept on the phone, so they open without a connection. */
export async function prefetchCards(sb: SupabaseClient, store: LocalStore, userId: string, ids: string[], savedAt: string, limit = 120): Promise<void> {
  const wanted = [...new Set(ids)].slice(0, limit);
  const cards = await loadCards(sb, wanted);
  for (const c of cards) await writeCopy(store, userId, cardName(c.id), c, savedAt);
}
