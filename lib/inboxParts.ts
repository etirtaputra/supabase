/**
 * One file, several supplier documents (owner, 2026-12-11: a price comparison
 * sheet, "Harga Kabel PV dan AC", one block per supplier). The reader returns
 * each block in `parts`; each becomes its own Inbox row, so each is matched,
 * checked for duplicates and saved on its own. Pure, no I/O.
 *
 * A part keeps what the whole file says once for all (the type, the buyer,
 * the currency, the date) unless the part says otherwise.
 */
import type { ReadDocument } from './inboxMatch.ts';

/** Fields the file states once for every part. */
const SHARED = ['document_type', 'is_supplier_document', 'company_name', 'currency', 'quote_date', 'pi_date', 'po_date', 'payment_terms', 'incoterms'] as const;

export interface PartInfo { k: number; n: number }

/** The documents in one read: the parts when there are two or more, else the read itself. */
export function splitParts(doc: ReadDocument): ReadDocument[] {
  const { parts, part: _part, ...whole } = doc;
  void _part;
  const list = Array.isArray(parts) ? parts.filter((p) => p && typeof p === 'object') : [];
  if (list.length < 2) return [whole];
  const shared: Record<string, unknown> = {};
  for (const k of SHARED) if ((whole as Record<string, unknown>)[k] != null) shared[k] = (whole as Record<string, unknown>)[k];
  return list.map((p, i) => {
    const own = Object.fromEntries(Object.entries(p).filter(([, v]) => v != null));
    const { parts: _p, part: _k, ...ownDoc } = own as ReadDocument;
    void _p; void _k;
    return { ...shared, ...ownDoc, part: { k: i + 1, n: list.length } } as ReadDocument;
  });
}

/** The unique key of part k (k ≥ 2) of a file: its hash and the part. Part 1 keeps the file's own hash. */
export const partSha = (sha: string | null, k: number): string | null => (sha && k > 1 ? `${sha}#part${k}` : sha);

/** Which part of its file a row is, from its key: 1 unless it ends in #partK. */
export const partOf = (sha: string | null): number => Number(/#part(\d+)$/.exec(sha ?? '')?.[1] ?? 1);
