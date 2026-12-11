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
import { splitParts, partSha, partOf } from './inboxParts.ts';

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
/**
 * One file can hold several supplier documents (a comparison sheet, one block
 * per supplier — lib/inboxParts). Part 1 stays on this row; the first read
 * adds a row for each further part, sharing the stored file. Reading a part
 * again reads only that part: no new rows.
 */
export async function processInboxItem(db: SupabaseClient, item: { item_id: string; file_path: string; mime_type: string; file_name?: string | null; file_sha256?: string | null }) {
  let patch: Record<string, unknown>;
  try {
    const { data: blob, error } = await db.storage.from(INBOX_BUCKET).download(item.file_path);
    if (error || !blob) throw new ReadFailure(`The stored file could not be opened${error ? `: ${error.message}` : ''}.`);
    const { doc: whole } = await readDocument(new Uint8Array(await blob.arrayBuffer()), item.mime_type as ReadableType, item.file_name ?? null);
    const docs = splitParts(whole);
    const db0 = await lookups(db);
    const propose = async (doc: ReadDocument, itemId: string) => {
      // Never a duplicate of itself (read again).
      const proposal = buildProposal(doc, { ...db0, inbox: (db0.inbox ?? []).filter((i) => i.item_id !== itemId) });
      const drafts = await firstDraft(db, doc, proposal, db0);
      return { status: 'proposed', kind: doc.document_type ?? 'other', extracted: { ...doc, ...drafts }, proposal, error: null, read_at: new Date().toISOString() };
    };
    const { data: siblings } = await db.from(INBOX_TABLE).select('item_id').eq('file_path', item.file_path).neq('item_id', item.item_id);
    const mine = partOf(item.file_sha256 ?? null);
    if (docs.length > 1 && !(siblings ?? []).length) {
      // First read of a file with several documents: a row for each further part.
      const { data: full } = await db.from(INBOX_TABLE).select('*').eq('item_id', item.item_id).single();
      for (const d of docs.slice(1)) {
        const k = d.part?.k ?? 0;
        const { data: added, error: addErr } = await db.from(INBOX_TABLE).insert({
          received_by_email: full?.received_by_email ?? null, source: full?.source ?? 'upload', note: full?.note ?? null,
          file_path: item.file_path, file_name: full?.file_name ?? item.file_name ?? 'document', mime_type: item.mime_type,
          file_bytes: full?.file_bytes ?? null, file_sha256: partSha(full?.file_sha256 ?? null, k), file_md5: full?.file_md5 ?? null,
          reader: full?.reader ?? 'claude', doc_type_requested: full?.doc_type_requested ?? null,
        }).select('item_id').single();
        if (addErr || !added) { console.error('[inbox parts]', addErr?.message); continue; }
        await db.from(INBOX_TABLE).update(await propose(d, String(added.item_id))).eq('item_id', added.item_id);
      }
      patch = await propose(docs[0], item.item_id);
    } else {
      // One document, or a part read again: only its own block.
      patch = await propose(docs.find((d) => (d.part?.k ?? 1) === mine) ?? docs[0], item.item_id);
    }
  } catch (e) {
    if (!(e instanceof ReadFailure)) console.error('[inbox read]', e);
    patch = { status: 'failed', error: e instanceof ReadFailure ? e.message : 'The document could not be read — try again.', read_at: new Date().toISOString() };
  }
  const { data, error } = await db.from(INBOX_TABLE).update(patch).eq('item_id', item.item_id).select('*').single();
  if (error) throw new Error(`The result could not be saved: ${error.message}`);
  return data;
}
