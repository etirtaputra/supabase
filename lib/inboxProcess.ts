/**
 * Read one Inbox document and store what the system proposes — shared by
 * POST /api/inbox (a new document) and POST /api/inbox/:id/read (read again).
 * Runs AS THE CALLER (their Supabase client): RLS decides what they may read
 * and update, exactly as on the screens. Server-only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows, fetchAllComponents, type PageResult } from './fetchAllRows.ts';
import { buildProposal, type InboxLookups, type InboxProposal, type ReadDocument } from './inboxMatch.ts';
import { inboxDupView, DEAL_QUOTE_COLS, DEAL_PO_COLS, INBOX_DUP_COLS } from './inboxDuplicates.ts';
import { readDocument, ReadFailure, type ReadableType } from './inboxRead.ts';
import { SHIPMENTS_TABLE } from './shipments.ts';
import { draftFromImport } from './importChecks.ts';
import { importDocFromRead } from './importSchema.ts';
import { paymentDraftFrom, type PaymentLookups } from './paymentImport.ts';
import { PRINCIPAL_CATS } from '../constants/costCategories.ts';

export const INBOX_TABLE = '43.0_inbox_items';
export const INBOX_BUCKET = 'inbox';

export async function lookups(db: SupabaseClient): Promise<InboxLookups> {
  const all = <T>(table: string, cols: string) => fetchAllRows<T>((f, t) =>
    db.from(table).select(cols).range(f, t) as unknown as PromiseLike<PageResult<T>>).then((r) => r.rows);
  const [suppliers, companies, components, quotes, pos, inbox, shipments] = await Promise.all([
    all<InboxLookups['suppliers'][number]>('2.0_suppliers', 'supplier_id, supplier_name'),
    all<InboxLookups['companies'][number]>('1.0_companies', 'company_id, legal_name'),
    fetchAllComponents<InboxLookups['components'][number]>(db, 'component_id, supplier_model, internal_description, brand'),
    all<InboxLookups['quotes'][number]>('4.0_price_quotes', DEAL_QUOTE_COLS),
    all<InboxLookups['pos'][number]>('5.0_purchases', DEAL_PO_COLS),
    all<Parameters<typeof inboxDupView>[0]>(INBOX_TABLE, INBOX_DUP_COLS),
    all<NonNullable<InboxLookups['shipments']>[number]>(SHIPMENTS_TABLE, 'po_id, doc_number'),
  ]);
  return { suppliers, companies, components, quotes, pos, inbox: inbox.map(inboxDupView), shipments };
}

/** What a payment draft is matched against: POs with their rate and company, the principal already paid, the bank accounts. */
export async function paymentLookups(db: SupabaseClient, suppliers?: PaymentLookups['suppliers']): Promise<PaymentLookups> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all = <T>(table: string, cols: string, f?: (q: any) => any) => fetchAllRows<T>((from, to) => {
    const q = db.from(table).select(cols);
    return (f ? f(q) : q).range(from, to) as unknown as PromiseLike<PageResult<T>>;
  }).then((r) => r.rows);
  const [pos, costs, sups, accounts] = await Promise.all([
    all<PaymentLookups['pos'][number]>('5.0_purchases', 'po_id, po_number, pi_number, supplier_id, company_id, currency, total_value, exchange_rate, status'),
    all<PaymentLookups['costs'][number]>('6.0_po_costs', 'cost_id, po_id, cost_category, amount, currency, exchange_rate, payment_date, notes', (q) => q.in('cost_category', [...PRINCIPAL_CATS])),
    suppliers ? Promise.resolve(suppliers) : all<PaymentLookups['suppliers'][number]>('2.0_suppliers', 'supplier_id, supplier_name'),
    db.from('41.0_bank_accounts').select('bank_account_id, company_id, is_default_payment, is_active').then((r) => (r.data ?? []) as NonNullable<PaymentLookups['accounts']>),
  ]);
  return { pos, costs, suppliers: sups, accounts };
}

/**
 * The first draft for the review page (owner, 2026-12-10: one review page for
 * every type): a PI, quote or PO → an import draft (lib/importChecks); a
 * payment proof → a payment draft (lib/paymentImport). Kept on the row, so
 * the audit can say what the person changed.
 */
export async function firstDraft(db: SupabaseClient, doc: ReadDocument, proposal: InboxProposal, db0: InboxLookups): Promise<Record<string, unknown>> {
  if (proposal.action === 'create_deal') {
    const draft = draftFromImport(importDocFromRead(doc, proposal.withPo), db0);
    return { draft: proposal.withPo ? { ...draft, po_number: (doc.po_number ?? '').trim() } : draft };
  }
  if (proposal.action === 'record_payment') {
    return { payment_draft: paymentDraftFrom(doc, await paymentLookups(db, db0.suppliers)) };
  }
  return {};
}

/** Read the stored file, propose, and save the outcome on the row. Returns the updated row. */
export async function processInboxItem(db: SupabaseClient, item: { item_id: string; file_path: string; mime_type: string; file_name?: string | null }) {
  let patch: Record<string, unknown>;
  try {
    const { data: blob, error } = await db.storage.from(INBOX_BUCKET).download(item.file_path);
    if (error || !blob) throw new ReadFailure(`The stored file could not be opened${error ? `: ${error.message}` : ''}.`);
    const { doc } = await readDocument(new Uint8Array(await blob.arrayBuffer()), item.mime_type as ReadableType, item.file_name ?? null);
    const db0 = await lookups(db);
    // Never a duplicate of itself (read again).
    const proposal = buildProposal(doc, { ...db0, inbox: (db0.inbox ?? []).filter((i) => i.item_id !== item.item_id) });
    const drafts = await firstDraft(db, doc, proposal, db0);
    patch = { status: 'proposed', kind: doc.document_type ?? 'other', extracted: { ...doc, ...drafts }, proposal, error: null, read_at: new Date().toISOString() };
  } catch (e) {
    if (!(e instanceof ReadFailure)) console.error('[inbox read]', e);
    patch = { status: 'failed', error: e instanceof ReadFailure ? e.message : 'The document could not be read — try again.', read_at: new Date().toISOString() };
  }
  const { data, error } = await db.from(INBOX_TABLE).update(patch).eq('item_id', item.item_id).select('*').single();
  if (error) throw new Error(`The result could not be saved: ${error.message}`);
  return data;
}
