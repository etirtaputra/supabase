/**
 * EPC proposal numbers — one rule for the proposals list (New, Duplicate) and
 * the BOM Calculator (Create proposal, Update into a revision).
 */

/** A new proposal number: Q-YYYYMMDD-XXXX. */
export const newQuoteNumber = (isoDate: string) =>
  `Q-${isoDate.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

/**
 * The next revision of a quote number: `-REV`, then `-REV2`, `-REV3`…
 *
 * Duplicating a duplicate used to give `Q-…-REV-REV`, which reads as a mistake
 * and sorts badly. A revision belongs to the SAME commercial conversation as
 * its parent, which is exactly when the number should stay recognisable.
 */
export function nextRevisionNumber(base: string): string {
  const src = (base || 'Q').trim();
  const m = src.match(/^(.*)-REV(\d*)$/i);
  if (!m) return `${src}-REV`;
  return `${m[1]}-REV${(m[2] ? parseInt(m[2], 10) : 1) + 1}`;
}
