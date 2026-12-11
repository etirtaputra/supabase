/**
 * Is this supplier document already in ICAPROC? — the ONE duplicate check
 * (owner, 2026-11-22: "how will the Inbox and MIRA check for duplicates? This
 * is important"). Used when a document is read (lib/inboxMatch, the snapshot
 * an agent gets back), on the Inbox screen every time it opens (live — a deal
 * typed by hand in the meantime still shows), and by MIRA's
 * GET /api/agent/inbox?doc=… before she creates a deal herself. Pure, no I/O.
 *
 * Four answers, strongest first:
 *   same      — same supplier + same document number (PI, quote or PO number,
 *               case/space/dash/slash aside) as a deal, totals agree or unknown.
 *   revision  — same number, but the totals differ: a REVISED PI. Change that
 *               deal (Deal Lookup), do not create a second one.
 *   inbox     — same number as another document still waiting in the Inbox
 *               (a PDF and a photo of one PI, a re-scan, two people).
 *   sameday   — a number was read but matches no deal: same supplier, same
 *               currency, same date and total within 0.5 % — the same
 *               document entered under another number (a WhatsApp label, a
 *               file name). The database refuses this one too.
 *   lookalike — NO number was read: same supplier, same currency, total
 *               within 0.5 %, within 120 days — "possibly" the same.
 * Each deal hit says when it was entered, and by whom (owner, 2026-12-11:
 * "it should say this is already entered when").
 * The database has the same check (migrations/entry_duplicates.sql), so
 * MIRA's direct writes and every screen meet it too.
 * The same FILE twice never gets this far: POST /api/inbox refuses it by its
 * sha256 (unique in the table).
 */
import { docNumberKey } from './docMatch.ts';

/** What the duplicate check (lib/inboxDuplicates) reads — the same columns on the server and the screen. */
export const DEAL_QUOTE_COLS = 'quote_id, pi_number, supplier_id, total_value, currency, quote_date, status, entered_at, entered_by, received_by';
export const DEAL_PO_COLS = 'po_id, po_number, pi_number, quote_id, supplier_id, total_value, currency, pi_date, po_date, status, entered_at, entered_by, received_by';
export const INBOX_DUP_COLS = 'item_id, file_name, received_at, received_by_email, status, proposal, extracted';

export interface DupDeal {
  quote_id: string | null; po_id: string | null;
  label: string; supplier_id: string | null;
  numbers: (string | null)[];
  total: number | null; currency: string | null; date: string | null;
  /** When it was entered in ICAPROC, and by whom (sign-in email, else who received it). */
  entered?: string | null; by?: string | null;
}
export interface DupInboxItem {
  item_id: string; file_name: string; received_at: string; status: string;
  received_by?: string | null;
  supplier_id: string | null; numbers: (string | null)[];
  total: number | null; currency: string | null; date: string | null;
}
export interface DupDoc {
  item_id?: string | null;
  supplier_id: string | null; numbers: (string | null)[];
  total: number | null; currency: string | null; date: string | null;
}
export type DupKind = 'same' | 'revision' | 'sameday' | 'inbox' | 'lookalike';
export interface DupHit {
  kind: DupKind; where: 'deal' | 'inbox'; label: string;
  quote_id?: string | null; po_id?: string | null; item_id?: string | null;
  ours?: number | null; theirs?: number | null; date?: string | null;
  entered?: string | null; by?: string | null;
}

/** A deal per PO, plus every quote that has no PO — how Deal Lookup counts them. */
export function dealsFrom(
  quotes: (Entered & { quote_id: string; pi_number: string | null; supplier_id: string | null; total_value?: number | string | null; currency?: string | null; quote_date?: string | null; status?: string | null })[],
  pos: (Entered & { po_id: string; po_number: string | null; pi_number: string | null; quote_id?: string | null; supplier_id: string | null; total_value?: number | string | null; currency?: string | null; pi_date?: string | null; po_date?: string | null; status?: string | null })[],
): DupDeal[] {
  const withPo = new Set(pos.map((p) => p.quote_id).filter(Boolean).map(String));
  const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return [
    ...pos.map((p) => ({
      quote_id: p.quote_id ? String(p.quote_id) : null, po_id: String(p.po_id),
      label: p.po_number || p.pi_number || '', supplier_id: p.supplier_id ? String(p.supplier_id) : null,
      numbers: [p.pi_number, p.po_number], total: num(p.total_value), currency: p.currency ?? null,
      date: p.pi_date || p.po_date || null,
      entered: p.entered_at ?? null, by: whoEntered(p),
    })),
    // A Replaced quote is history, not a deal (the database check skips it too).
    ...quotes.filter((q) => !withPo.has(String(q.quote_id)) && q.status !== 'Replaced').map((q) => ({
      quote_id: String(q.quote_id), po_id: null,
      label: q.pi_number || '', supplier_id: q.supplier_id ? String(q.supplier_id) : null,
      numbers: [q.pi_number], total: num(q.total_value), currency: q.currency ?? null, date: q.quote_date ?? null,
      entered: q.entered_at ?? null, by: whoEntered(q),
    })),
  ];
}

interface Entered { entered_at?: string | null; entered_by?: string | null; received_by?: string | null }
/** Who entered it: the sign-in (its name part), else who received the document. */
function whoEntered(r: Entered): string | null {
  const e = (r.entered_by ?? '').trim();
  if (e) return e.split('@')[0];
  return (r.received_by ?? '').trim() || null;
}

const keysOf = (ns: (string | null)[]) => [...new Set(ns.map(docNumberKey).filter(Boolean))];
const sameMoney = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.005);
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function findDuplicates(doc: DupDoc, deals: DupDeal[], inbox: DupInboxItem[] = []): DupHit[] {
  const keys = keysOf(doc.numbers);
  // Unknown supplier on either side: the number alone decides.
  const sameSup = (s: string | null) => !doc.supplier_id || !s || s === doc.supplier_id;
  const shares = (ns: (string | null)[]) => keysOf(ns).some((k) => keys.includes(k));
  const hits: DupHit[] = [];

  if (keys.length) {
    for (const d of deals) {
      if (!sameSup(d.supplier_id) || !shares(d.numbers)) continue;
      const comparable = doc.total != null && d.total != null && (!doc.currency || !d.currency || doc.currency === d.currency);
      const differs = comparable && !sameMoney(doc.total as number, d.total as number);
      hits.push({ kind: differs ? 'revision' : 'same', where: 'deal', label: d.label, quote_id: d.quote_id, po_id: d.po_id, ours: doc.total, theirs: d.total, date: d.date, entered: d.entered, by: d.by });
    }
    // Another number, but the same supplier, currency, date and total: entered before under another name.
    if (doc.supplier_id && doc.currency && doc.date && doc.total != null) {
      for (const d of deals) {
        if (hits.some((h) => h.where === 'deal' && h.quote_id === d.quote_id && h.po_id === d.po_id)) continue;
        if (d.supplier_id !== doc.supplier_id || d.currency !== doc.currency || d.total == null || !d.date) continue;
        if (d.date.slice(0, 10) !== doc.date.slice(0, 10) || !sameMoney(doc.total, d.total)) continue;
        hits.push({ kind: 'sameday', where: 'deal', label: d.label, quote_id: d.quote_id, po_id: d.po_id, ours: doc.total, theirs: d.total, date: d.date, entered: d.entered, by: d.by });
      }
    }
    for (const i of inbox) {
      if (i.item_id === doc.item_id || i.status === 'dismissed' || i.status === 'done') continue;
      if (!sameSup(i.supplier_id) || !shares(i.numbers)) continue;
      hits.push({ kind: 'inbox', where: 'inbox', label: i.file_name, item_id: i.item_id, date: i.received_at, entered: i.received_at, by: i.received_by ?? null });
    }
    return hits;
  }

  // No number read: the weaker check, supplier + currency + total (+ date when both have one).
  if (doc.total == null || !doc.supplier_id) return hits;
  const near = (x: { supplier_id: string | null; total: number | null; currency: string | null; date: string | null }) =>
    x.supplier_id === doc.supplier_id && x.total != null && sameMoney(doc.total as number, x.total)
    && (!doc.currency || !x.currency || doc.currency === x.currency)
    && (!doc.date || !x.date || days(doc.date, x.date) <= 120);
  for (const d of deals) if (near(d)) hits.push({ kind: 'lookalike', where: 'deal', label: d.label, quote_id: d.quote_id, po_id: d.po_id, ours: doc.total, theirs: d.total, date: d.date, entered: d.entered, by: d.by });
  for (const i of inbox) {
    if (i.item_id === doc.item_id || i.status === 'dismissed' || i.status === 'done') continue;
    if (near(i)) hits.push({ kind: 'lookalike', where: 'inbox', label: i.file_name, item_id: i.item_id, date: i.received_at, entered: i.received_at, by: i.received_by ?? null });
  }
  return hits;
}

/** The phrase (phrase book, tf) and its values for one hit. */
export function dupMessage(h: DupHit): { text: string; vars: Record<string, string | number> } {
  const money = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));
  if (h.kind === 'same') return { text: 'Already in ICAPROC: {label}. Check before creating it again.', vars: { label: h.label } };
  if (h.kind === 'revision') return { text: 'Same number as {label}, but the total differs ({ours} vs {theirs}): a revised PI? Change that deal in Deal Lookup instead of creating a new one.', vars: { label: h.label, ours: money(h.ours), theirs: money(h.theirs) } };
  if (h.kind === 'sameday') return { text: 'Already in ICAPROC under another number: {label}. Same supplier, date and total. Check before creating it again.', vars: { label: h.label } };
  if (h.kind === 'inbox') return { text: 'The same document is also in the Inbox: {label}. Keep one, dismiss the other.', vars: { label: h.label } };
  return h.where === 'deal'
    ? { text: 'Possibly already in ICAPROC: {label}. Same supplier, currency and total; no document number was read.', vars: { label: h.label } }
    : { text: 'Possibly the same document as {label} in the Inbox. Same supplier, currency and total.', vars: { label: h.label } };
}

/** "3 Dec 2026" — the day it was entered, in Jakarta time. */
export function enteredDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10)
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

/** When (and by whom) the hit was entered: the second sentence of its warning, or null when unknown. */
export function dupEntered(h: DupHit): { text: string; vars: Record<string, string | number> } | null {
  if (!h.entered) return null;
  const when = enteredDay(h.entered);
  return h.by ? { text: 'It was entered on {when} by {who}.', vars: { when, who: h.by } } : { text: 'It was entered on {when}.', vars: { when } };
}

/** The whole warning for one hit: what it is, then when it was entered. */
export function dupLines(h: DupHit): { text: string; vars: Record<string, string | number> }[] {
  const e = dupEntered(h);
  return e ? [dupMessage(h), e] : [dupMessage(h)];
}

/** One hit as plain English (MIRA's API answer, a stored warning). */
export function dupPlain(h: DupHit): string {
  return dupLines(h).map((m) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => String(m.vars[k] ?? ''))).join(' ');
}

/** The duplicate phrases — a screen showing the LIVE check drops these from a stored proposal's notes. */
export const DUP_TEXTS: readonly string[] = (['same', 'revision', 'sameday', 'inbox'] as DupKind[])
  .map((kind) => dupMessage({ kind, where: kind === 'inbox' ? 'inbox' : 'deal', label: '' }).text)
  .concat([dupMessage({ kind: 'lookalike', where: 'deal', label: '' }).text, dupMessage({ kind: 'lookalike', where: 'inbox', label: '' }).text])
  .concat(['It was entered on {when} by {who}.', 'It was entered on {when}.']);

/** An Inbox row as the duplicate check sees it (from its stored proposal). */
export function inboxDupView(row: {
  item_id: string; file_name: string; received_at: string; status: string; received_by_email?: string | null;
  proposal: { supplier: { id: string | null }; docNumber: string | null; total: number | null; itemsSum: number; currency: string | null; docDate: string | null } | null;
  extracted?: { pi_number?: string | null; quote_number?: string | null; po_number?: string | null } | null;
}): DupInboxItem {
  const p = row.proposal;
  const e = row.extracted ?? {};
  return {
    item_id: row.item_id, file_name: row.file_name, received_at: row.received_at, status: row.status,
    received_by: row.received_by_email ? row.received_by_email.split('@')[0] : null,
    supplier_id: p?.supplier.id ?? null,
    numbers: [p?.docNumber ?? null, e.pi_number ?? null, e.quote_number ?? null, e.po_number ?? null],
    total: p ? (p.total ?? (p.itemsSum || null)) : null, currency: p?.currency ?? null, date: p?.docDate ?? null,
  };
}
