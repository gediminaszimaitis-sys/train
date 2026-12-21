/** The exercise card: what is shown about one exercise, and how the steps are chosen. No React, no server. */

export type CardMuscle = { muscle: string; share: number; needsReview: boolean };
export type CardText = { lang: 'en' | 'lt'; steps: string[]; review: 'source' | 'machine' | 'reviewed' };
export type CardData = {
  id: string;
  nameLt: string;
  nameEn: string | null;
  equipment: string | null;
  level: string | null;
  category: string | null;
  movement: string | null;
  muscles: CardMuscle[];
  /** The steps of this exercise, or of the one it borrows a description from (`borrowedFrom`). */
  texts: CardText[];
  /** Set when the description is borrowed: the similar exercise it is taken from. */
  borrowedFrom: { id: string; nameLt: string; nameEn: string | null } | null;
};

export type StepsView =
  | { kind: 'none' }
  | {
      kind: 'steps';
      steps: string[];
      lang: 'en' | 'lt';
      /** The other language, when it exists (the button shows it). */
      other: 'en' | 'lt' | null;
      /** Lithuanian was wanted but only English exists. */
      onlyEnglish: boolean;
      /** Lithuanian text not yet read by the owner. */
      machine: boolean;
    };

/** Lithuanian first; English when asked for, or when there is no Lithuanian text. Nothing is made up when there is neither. */
export function chooseSteps(card: Pick<CardData, 'texts'>, wantEnglish: boolean): StepsView {
  const en = card.texts.find((t) => t.lang === 'en' && t.steps.length > 0);
  const lt = card.texts.find((t) => t.lang === 'lt' && t.steps.length > 0);
  if (!en && !lt) return { kind: 'none' };
  const use = wantEnglish ? en ?? lt! : lt ?? en!;
  const other = use.lang === 'en' ? (lt ? 'lt' : null) : en ? 'en' : null;
  return { kind: 'steps', steps: use.steps, lang: use.lang, other, onlyEnglish: !wantEnglish && !lt, machine: use.lang === 'lt' && use.review === 'machine' };
}

/** A YouTube search in a new window (no video is embedded): the English name first, as it finds the most. */
export function youtubeUrl(card: Pick<CardData, 'nameEn' | 'nameLt'>): string {
  const q = `${(card.nameEn ?? card.nameLt).trim()} exercise`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

/** Main muscles first (share 1), then the helping ones. */
export function splitMuscles(muscles: CardMuscle[]): { main: CardMuscle[]; helping: CardMuscle[] } {
  return { main: muscles.filter((m) => m.share >= 1), helping: muscles.filter((m) => m.share < 1) };
}
