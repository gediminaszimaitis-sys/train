import { buildSearchIndex, displayNames, isHiddenByDefault, searchNames } from '../domain/exercise-names';
import type { ExerciseName } from '../domain/history';

const ex = (id: string, name: string, nameEn: string | null, category: string | null, aliases: string[] = []): ExerciseName =>
  ({ id, name, nameEn, category, aliases, kind: 'strength', loadKind: 'weight', stepKg: null });

const list = [
  ex('1', 'Prisitraukimai', 'Pull-Up', 'strength', ['Pull Up', 'pullups']),
  ex('2', 'Atsispaudimai', 'Push-Up', 'strength'),
  ex('3', 'Šlaunų tempimas', 'Quad Stretch', 'stretching'),
  ex('4', 'Nežinomas', null, null),
];

describe('exercise names', () => {
  it('shows the English name first by default and the Lithuanian one under it (and the other way round)', () => {
    expect(displayNames(list[0], 'en')).toEqual({ main: 'Pull-Up', sub: 'Prisitraukimai' });
    expect(displayNames(list[0], 'lt')).toEqual({ main: 'Prisitraukimai', sub: 'Pull-Up' });
  });
  it('without an English name only the Lithuanian one is shown, in both settings', () => {
    expect(displayNames(list[3], 'en')).toEqual({ main: 'Nežinomas', sub: null });
    expect(displayNames(list[3], 'lt')).toEqual({ main: 'Nežinomas', sub: null });
    expect(displayNames(ex('5', 'Same', 'Same', null), 'en').sub).toBeNull();
  });
  it('finds by English, Lithuanian (with or without diacritics) and other names, all words needed', () => {
    const idx = buildSearchIndex(list, 'en');
    const ids = (q: string) => searchNames(idx, q, true).found.map((e) => e.item.id);
    expect(ids('pull')).toEqual(['1']);
    expect(ids('PRISITRAUKIMAI')).toEqual(['1']);
    expect(ids('slaunu')).toEqual(['3']);
    expect(ids('pullups')).toEqual(['1']);
    expect(ids('pull up')).toEqual(['1']);
    expect(ids('pull squat')).toEqual([]);
    expect(ids('')).toHaveLength(4);
  });
  it('hides stretching and cardio unless all are asked for, and counts what is hidden', () => {
    expect(isHiddenByDefault(list[2])).toBe(true);
    expect(isHiddenByDefault(list[3])).toBe(false);
    const idx = buildSearchIndex(list, 'en');
    const r = searchNames(idx, 'stretch', false);
    expect(r.found).toHaveLength(0);
    expect(r.hidden).toBe(1);
    expect(searchNames(idx, 'stretch', true).found).toHaveLength(1);
    expect(searchNames(idx, '', false).found.map((e) => e.item.id)).not.toContain('3');
  });
  it('sorts by the main name of the chosen language', () => {
    expect(buildSearchIndex(list, 'en').entries.map((e) => e.main)).toEqual(['Nežinomas', 'Pull-Up', 'Push-Up', 'Quad Stretch']);
    expect(buildSearchIndex(list, 'lt').entries.map((e) => e.main)).toEqual(['Atsispaudimai', 'Nežinomas', 'Prisitraukimai', 'Šlaunų tempimas']);
  });
});
