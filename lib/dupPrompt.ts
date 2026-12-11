/**
 * The database's duplicate refusal (migrations/entry_duplicates.sql) on the
 * screens that write by hand (owner, 2026-12-11). The database says what is
 * already there, when it was entered and by whom; a PERSON can save it anyway
 * by giving a reason, which is kept on the row (dup_reason). MIRA cannot.
 */
export interface DbError { code?: string | null; message?: string | null }

export const isDuplicateError = (e: DbError | null | undefined): boolean =>
  !!e && (e.code === 'PT409' || /^DUPLICATE:/.test(e.message ?? ''));

/** The database's words without the "DUPLICATE:" tag. */
export const duplicateText = (message: string | null | undefined): string => (message ?? '').replace(/^DUPLICATE:\s*/, '');

/** Ask (browser) why it is not a duplicate. Cancel or nothing typed: null — nothing is saved. */
export function askDupReason(e: DbError, question: string): string | null {
  if (typeof window === 'undefined') return null;
  const r = window.prompt(`${duplicateText(e.message)}\n\n${question}`);
  return r && r.trim() ? r.trim().slice(0, 500) : null;
}
