/** What the owner may be shown about a failed read or save: a short code, never a message (it can carry keys or personal data). */
export type ErrorInfo = { code: string | null; dbMissing: boolean };

/** A table, view or function that the database does not have yet: the newest migration was not applied. */
export const DB_MISSING_CODES: readonly string[] = ['PGRST205', 'PGRST202', '42P01', '42883'];

export function describeError(e: unknown): ErrorInfo {
  const raw = typeof e === 'object' && e !== null && 'code' in e ? (e as { code?: unknown }).code : undefined;
  const code = typeof raw === 'string' && /^[A-Za-z0-9_]{2,12}$/.test(raw) ? raw : null;
  return { code, dbMissing: code !== null && DB_MISSING_CODES.includes(code) };
}
