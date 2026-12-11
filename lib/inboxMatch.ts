/**
 * What the Inbox PROPOSES for a document the reader has understood
 * (zero-entry ERP, 2026-11-22). Pure: given what was read and what ICAPROC
 * already holds, it says which record to create, what it matched, and what a
 * person should look at before confirming. It never writes — the person
 * confirms in the pre-filled New Deal (app/purchasing?inbox=…), which runs the
 * same matcher (lib/docMatch) and saves through the usual rules.
 * Tested in lib/inboxMatch.test.ts.
 */
import { matchByName, matchComponent, type CatalogueItem } from './docMatch.ts';
import { dealsFrom, findDuplicates, dupLines, type DupHit, type DupInboxItem } from './inboxDuplicates.ts';
import { checkPoTotal, totalDisagrees } from './poTotals.ts';
import { matchShipmentPo, docName, parseContainers, type ShipMode } from './shipments.ts';
import { groupSet } from './lifecycles.ts';
import type { ReadPayment } from './paymentImport.ts';

/** What the reader returns (lib/inboxRead.ts) — the shape New Deal's pre-fill reads. */
export interface ReadDocument {
  document_type?: string | null;   // proforma_invoice | quote | purchase_order | payment_proof | invoice | delivery_note | other
  is_supplier_document?: boolean | null;
  supplier_name?: string | null;
  company_name?: string | null;
  quote_number?: string | null; quote_date?: string | null;
  pi_number?: string | null; pi_date?: string | null;
  po_number?: string | null; po_date?: string | null;
  currency?: string | null;
  total_value?: number | null;
  freight_charges_intl?: number | null;
  line_items?: { model_sku?: string | null; description?: string | null; brand?: string | null; quantity?: number | null; unit?: string | null; unit_price?: number | null }[] | null;
  summary?: string | null;
  // A bill of lading / air waybill (2026-12-05) — lib/shipments draftFromDoc reads these.
  transport_mode?: string | null;
  bl_number?: string | null; bl_date?: string | null; bl_type?: string | null;
  carrier?: string | null; forwarder?: string | null;
  vessel?: string | null; vessel_imo?: string | null; voyage?: string | null;
  containers?: string[] | string | null;
  port_loading?: string | null; port_discharge?: string | null;
  etd?: string | null; eta?: string | null;
  /** Every PI / PO / invoice number printed on it — how a BL finds its PO, and a payment its PO. */
  references?: string[] | null;
  /** A payment proof (2026-12-10) — lib/paymentImport paymentDraftFrom reads this. */
  payment?: ReadPayment | null;
  /** One file, several supplier documents (2026-12-11, lib/inboxParts): each block, same fields. */
  parts?: ReadDocument[] | null;
  /** This row is part k of n of its file (lib/inboxParts). */
  part?: { k: number; n: number } | null;
  payment_terms?: string | null; incoterms?: string | null; lead_time_days?: number | null;
}

export interface InboxLookups<C extends CatalogueItem = CatalogueItem> {
  suppliers: { supplier_id: string; supplier_name: string | null }[];
  companies: { company_id: string; legal_name: string | null }[];
  components: C[];
  quotes: Parameters<typeof dealsFrom>[0];
  pos: (Parameters<typeof dealsFrom>[1][number] & { status?: string | null })[];
  /** Shipments already tracked (5.5_shipments) — the same BL read twice. */
  shipments?: { po_id: string; doc_number: string | null }[];
  /** Other Inbox documents (lib/inboxDuplicates inboxDupView) — the same PI waiting twice. */
  inbox?: DupInboxItem[];
}

export interface ProposedLine { description: string; quantity: number | null; unit_price: number | null; component_id: string | null; component_name: string | null }

export interface InboxProposal {
  /** create_deal: a supplier's PI / quote / PO. track_shipment: a BL / AWB, onto its PO's shipment. record_payment: a payment proof, onto its PO. review: anything else — a person decides. */
  action: 'create_deal' | 'review' | 'track_shipment' | 'record_payment';
  /** A PI or PO goes in as quote + PO; a quote alone as a quote. */
  withPo: boolean;
  docType: string;
  docNumber: string | null;
  docDate: string | null;
  supplier: { name: string | null; id: string | null; matchedName: string | null };
  company: { name: string | null; id: string | null; matchedName: string | null };
  currency: string | null;
  total: number | null;
  itemsSum: number;
  freight: number;
  lines: ProposedLine[];
  matchedLines: number;
  /** Already in ICAPROC under the same supplier document number. */
  /** The strongest deal it repeats (same / revision), for links. */
  duplicate: { quote_id: string | null; po_id: string | null; label: string } | null;
  /** Every duplicate found when it was read (lib/inboxDuplicates). Screens re-check live. */
  duplicates?: DupHit[];
  /** Things a person should look at before confirming, in plain words. */
  /** In English, values filled in — what an agent reads. */
  warnings: string[];
  /** The same warnings as phrase-book entries + their values, for the screen to translate (tf). */
  notes?: { text: string; vars?: Record<string, string | number> }[];
  /** A BL / AWB: the PO it covers and what the card shows. The form pre-fills from `extracted` (lib/shipments draftFromDoc). */
  shipment?: ShipmentProposal;
}

export interface ShipmentProposal {
  mode: ShipMode;
  po_id: string | null;
  po_label: string | null;
  matchedBy: 'number' | 'supplier' | null;
  candidates: { po_id: string; label: string }[];
  vessel: string | null;
  voyage: string | null;
  etd: string | null;
  eta: string | null;
  port_loading: string | null;
  port_discharge: string | null;
  containers: number;
  /** Already tracked on this PO under the same document number. */
  tracked_on: string | null;
}

const DEAL_TYPES = new Set(['proforma_invoice', 'quote', 'purchase_order']);
const num = (v: unknown): number | null => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };

const SHIPPING_TYPES = new Set(['bill_of_lading', 'air_waybill']);
const OPEN_POS = groupSet('purchase_order', 'open');
const VOID_POS = groupSet('purchase_order', 'void');

/** A BL / AWB: which PO it covers, and what a person should check before tracking it. */
function buildShipmentProposal<C extends CatalogueItem>(doc: ReadDocument, db: InboxLookups<C>): InboxProposal {
  const docType = String(doc.document_type);
  const mode: ShipMode = docType === 'air_waybill' || doc.transport_mode === 'air' ? 'air' : doc.transport_mode === 'courier' ? 'courier' : 'sea';
  const sup = matchByName(doc.supplier_name, db.suppliers, (s) => s.supplier_name);
  const com = matchByName(doc.company_name, db.companies, (c) => c.legal_name);
  const pos = db.pos.filter((p) => !VOID_POS.has(String(p.status ?? ''))).map((p) => ({ ...p, po_id: String(p.po_id), supplier_id: p.supplier_id ? String(p.supplier_id) : null }));
  const label = (id: string) => { const p = pos.find((x) => x.po_id === id); return p ? (p.po_number || p.pi_number || '') : ''; };
  const m = matchShipmentPo(doc, pos, sup ? String(sup.supplier_id) : null, OPEN_POS);
  const docNumber = doc.bl_number ?? null;
  const tracked = docNumber
    ? (db.shipments ?? []).find((s) => s.doc_number && s.doc_number.replace(/\s+/g, '').toUpperCase() === docNumber.replace(/\s+/g, '').toUpperCase())
    : undefined;

  const warnings: string[] = [];
  const notes: NonNullable<InboxProposal['notes']> = [];
  const say = (text: string, vars?: Record<string, string | number>) => {
    notes.push(vars ? { text, vars } : { text });
    warnings.push(text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? '')));
  };
  const doc_ = docName(mode);
  if (tracked) say('This {doc} is already tracked on {po}.', { doc: doc_, po: label(tracked.po_id) || '—' });
  if (!docNumber) say('No {doc} number was read — type it in before saving.', { doc: doc_ });
  if (!m.po_id && m.candidates.length && sup) say('Several open POs from {supplier} — pick the one this {doc} covers.', { supplier: sup.supplier_name ?? '', doc: doc_ });
  else if (!m.po_id) say('No PO was matched — pick the PO this shipment belongs to.');
  else if (m.by === 'supplier') say('Matched by the shipper only — check it is the right PO.');
  if (!doc.eta) say('No ETA on the document — add it from the forwarder’s arrival notice.');

  return {
    action: 'track_shipment', withPo: false, docType, docNumber, docDate: doc.bl_date ?? null,
    supplier: { name: doc.supplier_name ?? null, id: sup ? String(sup.supplier_id) : null, matchedName: sup?.supplier_name ?? null },
    company: { name: doc.company_name ?? null, id: com ? String(com.company_id) : null, matchedName: com?.legal_name ?? null },
    currency: null, total: null, itemsSum: 0, freight: 0, lines: [], matchedLines: 0,
    duplicate: null, duplicates: [], warnings, notes,
    shipment: {
      mode, po_id: m.po_id, po_label: m.po_id ? label(m.po_id) : null, matchedBy: m.by,
      candidates: m.candidates.slice(0, 12).map((id) => ({ po_id: id, label: label(id) })),
      vessel: doc.vessel ?? null, voyage: doc.voyage ?? null, etd: doc.etd ?? null, eta: doc.eta ?? null,
      port_loading: doc.port_loading ?? null, port_discharge: doc.port_discharge ?? null,
      containers: parseContainers(doc.containers).length,
      tracked_on: tracked ? label(tracked.po_id) || null : null,
    },
  };
}

/**
 * A payment proof: what the card shows. Which PO it pays, at what rate and as
 * what kind of payment is the payment draft's job (lib/paymentImport) — it
 * needs the payments already recorded, which these lookups do not carry.
 */
function buildPaymentProposal<C extends CatalogueItem>(doc: ReadDocument, db: InboxLookups<C>): InboxProposal {
  const p = doc.payment ?? {};
  const name = p.beneficiary_name ?? doc.supplier_name ?? null;
  const sup = matchByName(name, db.suppliers, (s) => s.supplier_name);
  const com = matchByName(p.payer_name ?? doc.company_name, db.companies, (c) => c.legal_name);
  const notes: NonNullable<InboxProposal['notes']> = [];
  const warnings: string[] = [];
  if (num(p.amount) == null) { notes.push({ text: 'No amount was read — type it in before saving.' }); warnings.push('No amount was read — type it in before saving.'); }
  return {
    action: 'record_payment', withPo: false, docType: 'payment_proof',
    docNumber: p.reference ?? null, docDate: p.payment_date ?? null,
    supplier: { name, id: sup ? String(sup.supplier_id) : null, matchedName: sup?.supplier_name ?? null },
    company: { name: p.payer_name ?? doc.company_name ?? null, id: com ? String(com.company_id) : null, matchedName: com?.legal_name ?? null },
    currency: p.currency ?? doc.currency ?? null,
    total: num(p.amount) ?? num(doc.total_value), itemsSum: 0, freight: 0, lines: [], matchedLines: 0,
    duplicate: null, duplicates: [], warnings, notes,
  };
}

export function buildProposal<C extends CatalogueItem>(doc: ReadDocument, db: InboxLookups<C>): InboxProposal {
  const docType = String(doc.document_type || 'other');
  if (SHIPPING_TYPES.has(docType)) return buildShipmentProposal(doc, db);
  if (docType === 'payment_proof') return buildPaymentProposal(doc, db);
  const isDeal = DEAL_TYPES.has(docType) && doc.is_supplier_document !== false;
  const docNumber = doc.pi_number || doc.quote_number || doc.po_number || null;
  const docDate = doc.pi_date || doc.quote_date || doc.po_date || null;

  const sup = matchByName(doc.supplier_name, db.suppliers, (s) => s.supplier_name);
  const com = matchByName(doc.company_name, db.companies, (c) => c.legal_name);

  const lines: ProposedLine[] = (doc.line_items ?? []).map((li) => {
    const m = matchComponent(li, db.components);
    return {
      description: String(li.description ?? li.model_sku ?? '').trim(),
      quantity: num(li.quantity), unit_price: num(li.unit_price),
      component_id: m ? String(m.component_id) : null,
      component_name: m ? String(m.internal_description || m.supplier_model || '') : null,
    };
  });
  const itemsSum = lines.reduce((s, l) => s + (l.quantity ?? 0) * (l.unit_price ?? 0), 0);
  const freight = num(doc.freight_charges_intl) ?? 0;
  const total = num(doc.total_value);

  // Already in ICAPROC, or waiting twice in the Inbox (lib/inboxDuplicates).
  const duplicates = findDuplicates(
    { supplier_id: sup ? String(sup.supplier_id) : null, numbers: [doc.pi_number ?? null, doc.quote_number ?? null, doc.po_number ?? null],
      total: total ?? (itemsSum || null), currency: doc.currency ?? null, date: docDate },
    dealsFrom(db.quotes, db.pos), db.inbox ?? []);
  const dealHit = duplicates.find((h) => h.where === 'deal' && (h.kind === 'same' || h.kind === 'revision' || h.kind === 'sameday'));
  const duplicate: InboxProposal['duplicate'] = dealHit ? { quote_id: dealHit.quote_id ?? null, po_id: dealHit.po_id ?? null, label: dealHit.label } : null;

  const warnings: string[] = [];
  const notes: NonNullable<InboxProposal['notes']> = [];
  const say = (text: string, vars?: Record<string, string | number>) => {
    notes.push(vars ? { text, vars } : { text });
    warnings.push(text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? '')));
  };
  if (!isDeal) say(doc.is_supplier_document === false ? 'This does not look like a supplier document.' : 'This is not a PI, quote or PO — decide what it should become.');
  for (const h of duplicates) for (const m of dupLines(h)) say(m.text, m.vars);
  if (isDeal && !sup) {
    if (doc.supplier_name) say('Supplier "{name}" is not in ICAPROC yet — add it or pick the right one.', { name: doc.supplier_name });
    else say('No supplier name was found on the document.');
  }
  if (isDeal && !doc.currency) say('No currency was found — set it before saving.');
  if (isDeal && !lines.length) say('No line items were read.');
  const unmatched = lines.filter((l) => !l.component_id).length;
  if (unmatched) say(lines.length === 1 ? '{m} of {n} line not matched to a catalogue item — pick or add it.' : '{m} of {n} lines not matched to a catalogue item — pick or add them.', { m: unmatched, n: lines.length });
  if (total != null && lines.length && totalDisagrees(checkPoTotal({ docTotal: total, itemsSum, freight }))) {
    say(freight
      ? 'The document total ({total}) does not equal its lines + freight ({sum}) — check the quantities and prices read.'
      : 'The document total ({total}) does not equal its lines ({sum}) — check the quantities and prices read.',
      { total: total.toLocaleString('en-US'), sum: (itemsSum + freight).toLocaleString('en-US') });
  }

  return {
    action: isDeal ? 'create_deal' : 'review',
    withPo: isDeal && docType !== 'quote',
    docType, docNumber, docDate,
    supplier: { name: doc.supplier_name ?? null, id: sup ? String(sup.supplier_id) : null, matchedName: sup?.supplier_name ?? null },
    company: { name: doc.company_name ?? null, id: com ? String(com.company_id) : null, matchedName: com?.legal_name ?? null },
    currency: doc.currency ?? null,
    total, itemsSum, freight, lines,
    matchedLines: lines.length - unmatched,
    duplicate, duplicates, warnings, notes,
  };
}
