/**
 * The review step of a MIRA import (Inbox → "Send to MIRA", 2026-12-10):
 * the editable draft a person checks next to the source file, the checks it
 * must pass (line totals, subtotal, grand total, unmatched records, fields
 * MIRA was unsure of), what the person changed before Save (the audit log),
 * and the rows Save writes — a quote as Open, or a PO as Draft under an
 * Accepted quote. Pure, no I/O: the Save route (app/api/inbox/[id]/save)
 * runs `planImportWrite` and writes what it returns.
 * Tested in lib/importChecks.test.ts.
 */
import { matchByName, matchComponent, type CatalogueItem } from './docMatch.ts';
import { netUnitPrice, type ImportDoc, type ImportDocType } from './importSchema.ts';

/** The currencies ICAPROC stores (enum `currency` in the database). */
export const STORED_CURRENCIES = ['IDR', 'USD', 'CNY'] as const;

export interface DraftLine {
  description: string;
  part_number: string;
  brand: string;
  qty: number | null;
  unit: string;
  unit_price: number | null;
  discount: number | null;
  line_total: number | null;
  component_id: string | null;
}

export interface ImportDraft {
  doc_type: ImportDocType;
  /** The supplier's document number: the quote or PI number (the PO number on a PO MIRA read). */
  doc_number: string;
  /** Our PO number, when it differs from the document number (a PI saved as quote + PO). Empty: the document number is used. */
  po_number?: string;
  doc_date: string;
  /** The name as MIRA read it (shown when no supplier is matched). */
  supplier_name: string;
  supplier_id: string | null;
  company_id: string | null;
  currency: string;
  /** Needed on a PO in a currency other than IDR (the database refuses one without it). */
  exchange_rate: number | null;
  items: DraftLine[];
  subtotal: number | null;
  tax: number | null;
  freight: number | null;
  total: number | null;
  payment_terms: string;
  delivery_terms: string;
  validity: string;
  notes: string;
}

export interface ImportLookups<C extends CatalogueItem = CatalogueItem> {
  suppliers: { supplier_id: string; supplier_name: string | null }[];
  companies: { company_id: string; legal_name: string | null }[];
  components: C[];
}

const s = (v: string | null | undefined) => (v ?? '').trim();

/** MIRA's answer as the first draft, with supplier, buyer and items matched to ICAPROC. */
export function draftFromImport<C extends CatalogueItem>(doc: ImportDoc, db: ImportLookups<C>): ImportDraft {
  const sup = matchByName(doc.supplier_name, db.suppliers, (r) => r.supplier_name);
  const com = matchByName(doc.buyer_name, db.companies, (r) => r.legal_name)
    ?? (db.companies.length === 1 ? db.companies[0] : null);
  return {
    doc_type: doc.doc_type,
    doc_number: s(doc.doc_number),
    doc_date: s(doc.doc_date),
    supplier_name: s(doc.supplier_name),
    supplier_id: sup ? String(sup.supplier_id) : null,
    company_id: com ? String(com.company_id) : null,
    currency: s(doc.currency).toUpperCase(),
    exchange_rate: null,
    items: doc.items.map((l) => {
      const m = matchComponent({ model_sku: l.part_number, description: l.description, brand: l.brand }, db.components);
      return {
        description: s(l.description), part_number: s(l.part_number), brand: s(l.brand),
        qty: l.qty, unit: s(l.unit), unit_price: l.unit_price, discount: l.discount, line_total: l.line_total,
        component_id: m ? String(m.component_id) : null,
      };
    }),
    subtotal: doc.subtotal, tax: doc.tax, freight: doc.freight, total: doc.total,
    payment_terms: s(doc.payment_terms), delivery_terms: s(doc.delivery_terms),
    validity: s(doc.validity), notes: s(doc.notes),
  };
}

// ── Total checks ────────────────────────────────────────────────────────────

/** Rounding a document may carry: one rupiah, or one cent. */
export function tolerance(currency: string | null | undefined): number {
  return s(currency).toUpperCase() === 'IDR' || !s(currency) ? 1 : 0.01;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** qty × unit price − discount; null when qty or price is missing. */
export function computedLineTotal(l: Pick<DraftLine, 'qty' | 'unit_price' | 'discount'>): number | null {
  if (l.qty == null || l.unit_price == null) return null;
  return round2(l.qty * l.unit_price - (Number(l.discount) || 0));
}

export interface TotalCheck {
  /** 'line' (one row), 'subtotal' (rows vs subtotal), 'total' (subtotal + tax + freight vs total). */
  kind: 'line' | 'subtotal' | 'total';
  index?: number;
  expected: number;
  stated: number;
  ok: boolean;
}

/**
 * Do the numbers add up? Every check with both sides present is returned, ok
 * or not, so the screen can show a green tick as well as a red mark.
 */
export function checkTotals(d: Pick<ImportDraft, 'items' | 'subtotal' | 'tax' | 'freight' | 'total' | 'currency'>): TotalCheck[] {
  const tol = tolerance(d.currency);
  const out: TotalCheck[] = [];
  d.items.forEach((l, i) => {
    const exp = computedLineTotal(l);
    if (exp != null && l.line_total != null) out.push({ kind: 'line', index: i, expected: exp, stated: l.line_total, ok: Math.abs(exp - l.line_total) <= tol });
  });
  // The rows' sum: each row's stated total where it has one, else qty × price − discount.
  const rowAmounts = d.items.map((l) => l.line_total ?? computedLineTotal(l));
  const allKnown = d.items.length > 0 && rowAmounts.every((v) => v != null);
  const rowsSum = allKnown ? round2(rowAmounts.reduce<number>((a, v) => a + (v as number), 0)) : null;
  const slack = tol * Math.max(1, d.items.length);
  if (rowsSum != null && d.subtotal != null) out.push({ kind: 'subtotal', expected: rowsSum, stated: d.subtotal, ok: Math.abs(rowsSum - d.subtotal) <= slack });
  const base = d.subtotal ?? rowsSum;
  if (base != null && d.total != null) {
    const exp = round2(base + (Number(d.tax) || 0) + (Number(d.freight) || 0));
    out.push({ kind: 'total', expected: exp, stated: d.total, ok: Math.abs(exp - d.total) <= slack });
  }
  return out;
}

// ── Flags for the review screen ─────────────────────────────────────────────

export interface ImportFlag {
  /** The field it marks: "supplier_id", "doc_date", "items[2].qty", "total" … */
  field: string;
  /** block: Save refuses until it is fixed. warn: look before saving. */
  level: 'block' | 'warn';
  /** A phrase-book entry (lib/i18n) with {placeholders}. */
  text: string;
  vars?: Record<string, string | number>;
}

/** Everything a person should look at before Save, and what stops Save. */
export function reviewFlags(d: ImportDraft, uncertain: string[] = []): ImportFlag[] {
  const f: ImportFlag[] = [];
  const add = (field: string, level: ImportFlag['level'], text: string, vars?: ImportFlag['vars']) => f.push(vars ? { field, level, text, vars } : { field, level, text });

  if (!d.supplier_id) add('supplier_id', 'block', d.supplier_name ? 'Supplier "{name}" is not in ICAPROC — pick the right one or add it first.' : 'No supplier — pick one.', d.supplier_name ? { name: d.supplier_name } : undefined);
  if (!d.company_id) add('company_id', 'block', 'Pick which of our companies this is for.');
  if (!d.doc_number && !(d.doc_type === 'po' && s(d.po_number))) add('doc_number', d.doc_type === 'po' ? 'block' : 'warn', d.doc_type === 'po' ? 'A PO needs its number.' : 'No document number was read.');
  if (!d.doc_date) add('doc_date', 'block', 'No date — type it in.');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(d.doc_date)) add('doc_date', 'block', 'Write the date as YYYY-MM-DD.');
  if (!d.currency) add('currency', 'block', 'No currency — set it.');
  else if (!(STORED_CURRENCIES as readonly string[]).includes(d.currency)) add('currency', 'block', 'ICAPROC stores IDR, USD and CNY only — convert or pick one of them.');
  if (d.doc_type === 'po' && d.currency && d.currency !== 'IDR' && !(Number(d.exchange_rate) > 0)) add('exchange_rate', 'block', 'A PO in {currency} needs an exchange rate to IDR.', { currency: d.currency });
  if (!d.items.length) add('items', 'block', 'No line items.');

  d.items.forEach((l, i) => {
    const p = `items[${i}]`;
    const row = i + 1;
    if (!l.description && !l.part_number) add(`${p}.description`, 'block', 'Line {row} has no description.', { row });
    if (l.qty == null) add(`${p}.qty`, 'block', 'Line {row} has no quantity.', { row });
    else if (!Number.isInteger(l.qty) || l.qty <= 0) add(`${p}.qty`, 'block', 'Line {row}: quantity must be a whole number above 0.', { row });
    if (l.unit_price == null) add(`${p}.unit_price`, 'block', 'Line {row} has no unit price.', { row });
    if (!l.component_id) add(`${p}.component_id`, d.doc_type === 'po' ? 'block' : 'warn', d.doc_type === 'po' ? 'Line {row} is not matched to a catalogue item — a PO line needs one.' : 'Line {row} is not matched to a catalogue item.', { row });
  });

  for (const c of checkTotals(d)) {
    if (c.ok) continue;
    const vars = { stated: c.stated, expected: c.expected };
    if (c.kind === 'line') add(`items[${c.index}].line_total`, 'warn', 'Line {row}: qty × price − discount is {expected}, the document says {stated}.', { ...vars, row: (c.index ?? 0) + 1 });
    else if (c.kind === 'subtotal') add('subtotal', 'warn', 'The lines add up to {expected}, the subtotal says {stated}.', vars);
    else add('total', 'warn', 'Subtotal + tax + freight is {expected}, the total says {stated}.', vars);
  }

  for (const path of uncertain) {
    if (!f.some((x) => x.field === path)) add(path, 'warn', 'MIRA was not sure of this field — check it on the document.');
  }
  return f;
}

export const blocking = (flags: ImportFlag[]) => flags.filter((x) => x.level === 'block');

// ── What the person changed (audit log) ─────────────────────────────────────

export interface DraftChange { field: string; from: unknown; to: unknown }

const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '') || (a != null && b != null && typeof a === 'number' && typeof b === 'number' && a === b);

/** Field-by-field difference between MIRA's first draft and what was saved. */
export function diffDraft(before: ImportDraft, after: ImportDraft): DraftChange[] {
  const out: DraftChange[] = [];
  const head: (keyof ImportDraft)[] = ['doc_type', 'doc_number', 'po_number', 'doc_date', 'supplier_id', 'company_id', 'currency', 'exchange_rate', 'subtotal', 'tax', 'freight', 'total', 'payment_terms', 'delivery_terms', 'validity', 'notes'];
  for (const k of head) if (!same(before[k], after[k])) out.push({ field: k, from: before[k] ?? null, to: after[k] ?? null });
  const lineKeys: (keyof DraftLine)[] = ['description', 'part_number', 'brand', 'qty', 'unit', 'unit_price', 'discount', 'line_total', 'component_id'];
  const n = Math.max(before.items.length, after.items.length);
  for (let i = 0; i < n; i++) {
    const a = before.items[i]; const b = after.items[i];
    if (!a) { out.push({ field: `items[${i}]`, from: null, to: b }); continue; }
    if (!b) { out.push({ field: `items[${i}]`, from: a, to: null }); continue; }
    for (const k of lineKeys) if (!same(a[k], b[k])) out.push({ field: `items[${i}].${k}`, from: a[k] ?? null, to: b[k] ?? null });
  }
  return out;
}

// ── What Save writes ────────────────────────────────────────────────────────

export interface ImportWrite {
  quote: Record<string, unknown>;
  quoteLines: Record<string, unknown>[];
  po: Record<string, unknown> | null;
  poLines: Record<string, unknown>[];
  /** Written onto the PO after its lines exist (the recalculate_po_total trigger — see app/purchasing submitDeal). */
  poTotal: number | null;
}

export interface WriteContext { itemId: string; email: string | null }

const textOrNull = (v: string) => s(v) || null;

/** What Save writes: a quote (Open), or a PO (Draft) under an Accepted quote. Refuses while any flag blocks. */
export function planImportWrite(d: ImportDraft, ctx: WriteContext): { errors: ImportFlag[] } | { errors: []; write: ImportWrite } {
  const errors = blocking(reviewFlags(d));
  if (errors.length) return { errors };
  const isPo = d.doc_type === 'po';
  const items = d.items.map((l) => ({
    component_id: l.component_id,
    supplier_description: [l.part_number, l.description].filter(Boolean).join(' — ') || null,
    quantity: l.qty as number,
    price: netUnitPrice({ qty: l.qty, unit_price: l.unit_price, discount: l.discount }) ?? 0,
  }));
  const goods = items.reduce((a, r) => a + r.quantity * r.price, 0);
  const total = d.total ?? round2(goods + (Number(d.tax) || 0) + (Number(d.freight) || 0));
  const source = { source_channel: 'other', received_by: ctx.email };

  const quote: Record<string, unknown> = {
    quote_date: d.doc_date,
    status: isPo ? 'Accepted' : 'Open',
    total_value: total,
    currency: d.currency,
    pi_number: textOrNull(d.doc_number) ?? `Inbox import ${ctx.itemId.slice(0, 8)}`,
    supplier_id: d.supplier_id,
    company_id: d.company_id,
    freight_charges_intl: d.freight ?? null,
    estimated_lead_time_days: null,
    ...source,
  };
  const quoteLines = items.map((r, i) => ({
    component_id: r.component_id, supplier_description: r.supplier_description,
    quantity: r.quantity, unit_price: r.price, currency: d.currency, sort_order: i + 1,
  }));
  if (!isPo) return { errors: [], write: { quote, quoteLines, po: null, poLines: [], poTotal: null } };

  const po: Record<string, unknown> = {
    supplier_id: d.supplier_id, company_id: d.company_id,
    pi_number: quote.pi_number, pi_date: d.doc_date,
    po_number: s(d.po_number) || s(d.doc_number), po_date: d.doc_date,
    currency: d.currency, exchange_rate: d.currency === 'IDR' ? null : d.exchange_rate,
    total_value: null, status: 'Draft',
    incoterms: textOrNull(d.delivery_terms),
    freight_charges_intl: d.freight ?? null,
    payment_terms: textOrNull(d.payment_terms),
    track_progress: false,
    ...source,
  };
  const poLines = items.map((r, i) => ({
    component_id: r.component_id, supplier_description: r.supplier_description,
    quantity: r.quantity, unit_cost: r.price, currency: d.currency, sort_order: i + 1,
  }));
  return { errors: [], write: { quote, quoteLines, po, poLines, poTotal: total } };
}

/** The note kept with the import (audit): terms MIRA read that have no column on a quote. */
export function draftNote(d: ImportDraft): string {
  return [
    d.payment_terms ? `Payment: ${d.payment_terms}` : '',
    d.delivery_terms ? `Delivery: ${d.delivery_terms}` : '',
    d.validity ? `Valid: ${d.validity}` : '',
    d.notes,
  ].filter(Boolean).join(' · ');
}
