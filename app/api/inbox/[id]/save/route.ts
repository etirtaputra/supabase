/**
 * POST /api/inbox/:id/save — Save on the Inbox review page (owner,
 * 2026-12-10: "Nothing is saved until the user presses Save. Then create the
 * quote or PO as a draft, with the source file attached." — and later the
 * same day: one review page for every document, payments included).
 *
 * Body: { draft: ImportDraft } — a quote or PO the person checked and edited,
 *    or { payment: PaymentDraft } — a payment proof (lib/paymentImport):
 *   6.0_po_costs per PO (+ the bank fee), and a payment_batches row when one
 *   transfer pays several POs. The row keeps the cost ids (cost_ids).
 *   Optional: use_quote_id — a PO raised on a quote ALREADY in ICAPROC (no
 *   second quote is made); dup_reason — the person saves a likely duplicate
 *   anyway, and says why (kept on the row).
 * Duplicates (owner, 2026-12-11): the database refuses a likely duplicate
 * (migrations/entry_duplicates.sql). That answer comes back as 409 with
 * duplicate: true, the database's own words (what is there, entered when, by
 * whom) and, for a quote, existing_quote_id — nothing of this call is kept.
 * Read by Claude or by MIRA, the same page and the same rules.
 * Owner and buy_admin only. Writes AS THE CALLER (RLS as on every screen):
 *   quote → 4.0 (Open) + 4.1
 *   PO    → 4.0 (Accepted) + 4.1, then 5.0 (Draft) + 5.1, total stamped last
 * The Inbox row becomes Done and links the quote / PO — that link is how the
 * source file stays attached (and how MIRA files it to Drive later). If any
 * write fails, what this call created is removed again. The audit log gets
 * what the person changed from MIRA's draft.
 */
import { NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { canImport } from '@/lib/importAccess';
import { INBOX_TABLE } from '@/lib/inboxProcess';
import { writeAudit } from '@/lib/inboxMiraProcess';
import { planImportWrite, diffDraft, draftNote, type ImportDraft } from '@/lib/importChecks';
import { planPaymentWrite, diffPayment, type PaymentDraft } from '@/lib/paymentImport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return fail(400, 'Not an inbox item');
  let caller;
  try { caller = await callerFromRequest(request); }
  catch (e) { return e instanceof AgentAuthError ? fail(e.status, e.message) : fail(500, 'Sign-in check failed'); }
  if (!canImport(caller.role)) return fail(403, 'Only the owner and buy admins can save from the review page.');
  const db = caller.client;

  const body = await request.json().catch(() => null) as { draft?: ImportDraft; payment?: PaymentDraft; dup_reason?: unknown; use_quote_id?: unknown } | null;
  const draft = body?.draft;
  const payment = body?.payment;
  const dupReason = typeof body?.dup_reason === 'string' ? body.dup_reason.trim().slice(0, 500) : '';
  const useQuoteId = typeof body?.use_quote_id === 'string' && UUID.test(body.use_quote_id) ? body.use_quote_id : null;
  const why = dupReason ? { dup_reason: dupReason } : {};
  if (!(draft && Array.isArray(draft.items)) && !(payment && Array.isArray(payment.allocations))) return fail(400, 'Send the reviewed draft.');

  const { data: row } = await db.from(INBOX_TABLE).select('item_id, status, reader, file_name, file_sha256, extracted').eq('item_id', id).maybeSingle();
  if (!row) return fail(404, 'No such inbox item (or not visible to your role).');
  if (row.status === 'done') return fail(409, 'This document is already saved.');
  if (row.status !== 'proposed') return fail(409, 'There is no draft for this document yet. Read it again first.');

  if (payment) return savePayment(db, id, row, payment, caller.email || null, dupReason);
  if (!draft) return fail(400, 'Send the reviewed draft.');

  const plan = planImportWrite(draft, { itemId: id, email: caller.email || null });
  if (!('write' in plan)) return fail(422, 'Fix the marked fields first.', { flags: plan.errors });
  const w = plan.write;

  const created: { table: string; key: string; id: string }[] = [];
  let restoreQuote: { id: string; status: string | null } | null = null;
  const undo = async () => {
    for (const c of created.reverse()) await db.from(c.table).delete().eq(c.key, c.id);
    if (restoreQuote) await db.from('4.0_price_quotes').update({ status: restoreQuote.status }).eq('quote_id', restoreQuote.id);
  };
  const stop = async (msg: string, code?: string, details?: string | null) => {
    await undo();
    const dup = duplicateAnswer(msg, code, details);
    if (dup) return dup;
    const dupNumber = code === '23505' && /po_number/.test(msg);
    return fail(dupNumber ? 409 : 500, dupNumber ? 'A PO with this number is already in ICAPROC.' : `Nothing was saved: ${msg}`);
  };

  // A PO on a quote already in ICAPROC: that quote is accepted, no second one is made.
  let quoteId: string;
  if (useQuoteId) {
    if (draft.doc_type !== 'po') return fail(400, 'Only a PO can be raised on an existing quote.');
    const { data: eq } = await db.from('4.0_price_quotes').select('quote_id, supplier_id, status').eq('quote_id', useQuoteId).maybeSingle();
    if (!eq) return fail(404, 'That quote is not in ICAPROC (or not visible to your role).');
    if (draft.supplier_id && eq.supplier_id && String(eq.supplier_id) !== String(draft.supplier_id)) return fail(422, 'That quote is from another supplier.');
    if (eq.status === 'Replaced') return fail(422, 'That quote was replaced by a newer one.');
    quoteId = String(eq.quote_id);
    if (eq.status !== 'Accepted') {
      const a = await db.from('4.0_price_quotes').update({ status: 'Accepted' }).eq('quote_id', quoteId);
      if (a.error) return stop(a.error.message, a.error.code);
      restoreQuote = { id: quoteId, status: eq.status ?? null };
    }
  } else {
    const q = await db.from('4.0_price_quotes').insert({ ...w.quote, ...why }).select('quote_id').single();
    if (q.error || !q.data) return stop(q.error?.message ?? 'the quote was not created', q.error?.code, q.error?.details);
    quoteId = String(q.data.quote_id);
    created.push({ table: '4.0_price_quotes', key: 'quote_id', id: quoteId });
  }
  if (!useQuoteId && w.quoteLines.length) {
    const ql = await db.from('4.1_price_quote_line_items').insert(w.quoteLines.map((l) => ({ ...l, quote_id: quoteId }))).select('quote_line_id');
    if (ql.error) return stop(ql.error.message, ql.error.code);
    for (const r of ql.data ?? []) created.push({ table: '4.1_price_quote_line_items', key: 'quote_line_id', id: String(r.quote_line_id) });
  }
  let poId: string | null = null;
  if (w.po) {
    const p = await db.from('5.0_purchases').insert({ ...w.po, quote_id: quoteId, ...why }).select('po_id').single();
    if (p.error || !p.data) return stop(p.error?.message ?? 'the PO was not created', p.error?.code, p.error?.details);
    poId = String(p.data.po_id);
    created.push({ table: '5.0_purchases', key: 'po_id', id: poId });
    if (w.poLines.length) {
      const pl = await db.from('5.1_purchase_line_items').insert(w.poLines.map((l) => ({ ...l, po_id: poId }))).select('po_line_item_id');
      if (pl.error) return stop(pl.error.message, pl.error.code);
      for (const r of pl.data ?? []) created.push({ table: '5.1_purchase_line_items', key: 'po_line_item_id', id: String(r.po_line_item_id) });
    }
    // The stated total goes on last, once the lines exist (recalculate_po_total — see app/purchasing submitDeal).
    if (w.poTotal != null) {
      const t = await db.from('5.0_purchases').update({ total_value: w.poTotal }).eq('po_id', poId);
      if (t.error) return stop(t.error.message, t.error.code);
    }
  }

  const done = await db.from(INBOX_TABLE).update({
    status: 'done', quote_id: quoteId, po_id: poId, done_at: new Date().toISOString(), done_by_email: caller.email || null,
    note: draftNote(draft) || null,
  }).eq('item_id', id).select('*').single();
  if (done.error) return stop(done.error.message, done.error.code);

  const original = (row.extracted as { draft?: ImportDraft } | null)?.draft;
  const auditError = await writeAudit(db, {
    item_id: id, event: 'saved', file_name: row.file_name, file_sha256: row.file_sha256, doc_type: draft.doc_type,
    changes: original ? diffDraft(original, draft) : null, quote_id: quoteId, po_id: poId,
  });
  return NextResponse.json({ item: done.data, quote_id: quoteId, po_id: poId, ...(auditError ? { warning: `Saved, but the audit line was not written: ${auditError}` } : {}) });
}

type Db = Awaited<ReturnType<typeof callerFromRequest>>['client'];

/**
 * The database's duplicate refusal (SQLSTATE PT409, message "DUPLICATE: …")
 * as a 409 the review page can show, with "Save anyway" next to it.
 */
function duplicateAnswer(msg: string, code?: string, details?: string | null) {
  if (code !== 'PT409' && !/^DUPLICATE:/.test(msg)) return null;
  const quote = /existing quote_id ([0-9a-f-]{36})/i.exec(details ?? '')?.[1] ?? null;
  return fail(409, msg.replace(/^DUPLICATE:\s*/, ''), { duplicate: true, existing_quote_id: quote });
}

/** A payment proof → 6.0_po_costs (+ payment_batches), as the caller. Anything this call wrote is removed again on a failure. */
async function savePayment(db: Db, id: string, row: { file_name: string; file_sha256: string | null; extracted: unknown }, payment: PaymentDraft, email: string | null, dupReason: string) {
  const plan = planPaymentWrite(payment);
  if (!('write' in plan)) return fail(422, 'Fix the marked fields first.', { flags: plan.errors });
  const w = plan.write;
  const poIds = [...new Set(payment.allocations.map((a) => String(a.po_id)))];
  const { data: seen } = await db.from('5.0_purchases').select('po_id').in('po_id', poIds);
  if ((seen ?? []).length !== poIds.length) return fail(422, 'A PO picked for this payment is not in ICAPROC (or not visible to your role).');

  let batchId: string | null = null;
  let costIds: string[] = [];
  const undo = async () => {
    if (costIds.length) await db.from('6.0_po_costs').delete().in('cost_id', costIds);
    if (batchId) await db.from('payment_batches').delete().eq('batch_id', batchId);
  };
  const stop = async (msg: string, code?: string) => {
    await undo();
    return duplicateAnswer(msg, code) ?? fail(/row-level security/i.test(msg) ? 403 : 500, `Nothing was saved: ${msg}`);
  };

  if (w.batch) {
    const b = await db.from('payment_batches').insert(w.batch).select('batch_id').single();
    if (b.error || !b.data) return stop(b.error?.message ?? 'the payment batch was not created');
    batchId = String(b.data.batch_id);
  }
  const c = await db.from('6.0_po_costs').insert(w.costs.map((r) => ({ ...r, ...(batchId ? { batch_id: batchId } : {}), ...(dupReason ? { dup_reason: dupReason } : {}) }))).select('cost_id');
  if (c.error) return stop(c.error.message, c.error.code);
  costIds = (c.data ?? []).map((r) => String(r.cost_id));

  const done = await db.from(INBOX_TABLE).update({
    status: 'done', po_id: payment.allocations[0]?.po_id ?? null, cost_ids: costIds,
    done_at: new Date().toISOString(), done_by_email: email,
  }).eq('item_id', id).select('*').single();
  if (done.error) return stop(done.error.message);

  const original = (row.extracted as { payment_draft?: PaymentDraft } | null)?.payment_draft;
  const auditError = await writeAudit(db, {
    item_id: id, event: 'saved', file_name: row.file_name, file_sha256: row.file_sha256, doc_type: 'payment',
    changes: original ? diffPayment(original, payment) : null, po_id: payment.allocations[0]?.po_id ?? null,
  });
  return NextResponse.json({ item: done.data, cost_ids: costIds, batch_id: batchId, ...(auditError ? { warning: `Saved, but the audit line was not written: ${auditError}` } : {}) });
}
