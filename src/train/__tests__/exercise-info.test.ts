import { chooseSteps, splitMuscles, youtubeUrl, type CardData } from '../domain/exercise-info';
import { buildSearchIndex, orderEntries, searchNames, type ExerciseOrder } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';

const text = (lang: 'en' | 'lt', review: 'source' | 'machine' | 'reviewed' = 'machine') => ({ lang, steps: [`${lang} 1`, `${lang} 2`], review });

describe('which steps the card shows', () => {
  it('Lithuanian first, English on request, and the other language as the button', () => {
    const texts = [text('en', 'source'), text('lt')];
    const lt = chooseSteps({ texts }, false);
    expect(lt).toMatchObject({ kind: 'steps', lang: 'lt', other: 'en', onlyEnglish: false, machine: true });
    const en = chooseSteps({ texts }, true);
    expect(en).toMatchObject({ kind: 'steps', lang: 'en', other: 'lt', machine: false });
  });
  it('only English: it is shown and says that the Lithuanian is missing; no button', () => {
    expect(chooseSteps({ texts: [text('en', 'source')] }, false)).toMatchObject({ lang: 'en', other: null, onlyEnglish: true });
  });
  it('no text at all: it says so, nothing is made up', () => {
    expect(chooseSteps({ texts: [] }, false)).toEqual({ kind: 'none' });
    expect(chooseSteps({ texts: [{ lang: 'lt', steps: [], review: 'machine' }] }, true)).toEqual({ kind: 'none' });
  });
  it('a reviewed Lithuanian text carries no "machine" note', () => {
    expect(chooseSteps({ texts: [text('lt', 'reviewed')] }, false)).toMatchObject({ machine: false });
  });
});

describe('the card helpers', () => {
  it('the YouTube search uses the English name, else the Lithuanian one, safely written', () => {
    const c = { nameEn: 'Bench Press (Barbell)', nameLt: 'Štangos spaudimas' } as Pick<CardData, 'nameEn' | 'nameLt'>;
    expect(youtubeUrl(c)).toBe('https://www.youtube.com/results?search_query=Bench%20Press%20(Barbell)%20exercise'.replace('(', '(').replace(')', ')'));
    expect(youtubeUrl({ nameEn: null, nameLt: 'Šuoliai & kita' })).toBe(`https://www.youtube.com/results?search_query=${encodeURIComponent('Šuoliai & kita exercise')}`);
  });
  it('main muscles are separated from the helping ones', () => {
    const r = splitMuscles([{ muscle: 'chest', share: 1, needsReview: false }, { muscle: 'triceps', share: 0.5, needsReview: false }]);
    expect(r.main.map((m) => m.muscle)).toEqual(['chest']);
    expect(r.helping.map((m) => m.muscle)).toEqual(['triceps']);
  });
});

const ex = (id: string, name: string): ExerciseName => ({ id, name, nameEn: name, category: 'strength', aliases: [], kind: 'strength', loadKind: 'weight', stepKg: null });
describe('the order of the lists', () => {
  const idx = buildSearchIndex([ex('a', 'Arm'), ex('b', 'Bench'), ex('c', 'Curl'), ex('d', 'Dip'), ex('e', 'Row')], 'en');
  const order: ExerciseOrder = { lastDone: new Map([['d', '2026-01-01T00:00:00Z'], ['b', '2026-03-01T00:00:00Z']]), inRoutine: new Set(['e', 'b']) };
  const names = (q: string, o: ExerciseOrder | null) => searchNames(idx, q, true, o).found.map((e) => e.item.name);
  it('done exercises first (the latest first), then the routines\' ones, then the rest by name; the same for an empty search', () => {
    expect(names('', order)).toEqual(['Bench', 'Dip', 'Row', 'Arm', 'Curl']);
  });
  it('a search keeps the same rule among the matches', () => {
    expect(names('r', order)).toEqual(['Row', 'Arm', 'Curl']);
  });
  it('without any history or routines the order is by name', () => {
    expect(names('', null)).toEqual(['Arm', 'Bench', 'Curl', 'Dip', 'Row']);
    expect(orderEntries(idx.entries, { lastDone: new Map(), inRoutine: new Set() })).toBe(idx.entries);
  });
});
