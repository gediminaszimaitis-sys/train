/** Number fields accept both a comma and a dot as the decimal separator. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Lithuanian display: comma as the decimal separator, no trailing zeros. */
export function formatDecimal(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

export function roundTo(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Removes diacritics and lower-cases, so "krutines" finds "Krūtinės". */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
