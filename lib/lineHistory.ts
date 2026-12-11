/**
 * Has this supplier quoted this item before? — one badge per line on the Inbox
 * review page (owner, 2026-12-11: "if an item is already entered before it
 * should say this is already entered when"). Pure, no I/O.
 *
 * A draft line matches a past quote line of the SAME supplier and currency by
 * its catalogue item, else by its description (case, spaces and - _ . /
 * aside). The newest past line wins. Three answers:
 *   same    — the same price (within 0.5 %) was quoted on {date}
 *   changed — another price was quoted on {date}: {price} then
 *   new     — never quoted by this supplier before
 */
import { docNumberKey } from './docMatch.ts';

export interface PastLine {
  quote_id: string; component_id: string | null; supplier_description: string | null;
  unit_price: number | string | null; currency: string | null;
}
export interface PastQuote {
  quote_id: string; supplier_id: string | null; currency: string | null;
  pi_number: string | null; quote_date: string | null; entered_at?: string | null;
}
export interface LineHistory {
  kind: 'same' | 'changed' | 'new';
  price?: number | null; date?: string | null; label?: string | null; quote_id?: string;
}

const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const sameMoney = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.005);

export function lineHistory(
  lines: { component_id: string | null; description: string; unit_price: number | null }[],
  ctx: { supplier_id: string | null; currency: string | null },
  quotes: PastQuote[],
  past: PastLine[],
): (LineHistory | null)[] {
  if (!ctx.supplier_id) return lines.map(() => null);
  const mine = new Map(quotes.filter((q) => q.supplier_id === ctx.supplier_id).map((q) => [String(q.quote_id), q]));
  const when = (q: PastQuote) => q.quote_date || q.entered_at || '';
  const rows = past
    .map((l) => ({ l, q: mine.get(String(l.quote_id)) }))
    .filter((x): x is { l: PastLine; q: PastQuote } => !!x.q)
    .filter(({ l, q }) => !ctx.currency || (l.currency || q.currency) === ctx.currency)
    .sort((a, b) => when(b.q).localeCompare(when(a.q)));
  return lines.map((line) => {
    const key = docNumberKey(line.description);
    const hit = rows.find(({ l }) => (line.component_id && l.component_id && String(l.component_id) === String(line.component_id))
      || (!!key && docNumberKey(l.supplier_description ?? '') === key));
    if (!hit) return { kind: 'new' };
    const was = num(hit.l.unit_price);
    const base = { price: was, date: hit.q.quote_date || hit.q.entered_at?.slice(0, 10) || null, label: hit.q.pi_number, quote_id: String(hit.q.quote_id) };
    if (line.unit_price == null || was == null) return { kind: 'changed', ...base };
    return { kind: sameMoney(line.unit_price, was) ? 'same' : 'changed', ...base };
  });
}
