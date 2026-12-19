/** Exact decimals as whole numbers of 10^-scale units, so sums never drift the way floating point numbers do. */
export type Units = { ok: true; units: bigint } | { ok: false; reason: 'format' | 'precision' };

export function toUnits(text: string, scale: number): Units {
  const t = text.trim();
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, reason: 'format' };
  const [whole, frac = ''] = t.split('.');
  const trimmed = frac.replace(/0+$/, '');
  if (trimmed.length > scale) return { ok: false, reason: 'precision' };
  return { ok: true, units: BigInt(whole) * 10n ** BigInt(scale) + BigInt(trimmed.padEnd(scale, '0') || '0') };
}

export function unitsToText(units: bigint, scale: number): string {
  const s = units.toString().padStart(scale + 1, '0');
  return scale === 0 ? s : `${s.slice(0, -scale)}.${s.slice(-scale)}`;
}

/** Compares a decimal written any way ("1234.5", "1234.500") with a whole number of units. */
export function sameDecimal(text: string | number | null | undefined, units: bigint, scale: number): boolean {
  if (text === null || text === undefined) return false;
  const u = toUnits(String(text), scale);
  return u.ok && u.units === units;
}
