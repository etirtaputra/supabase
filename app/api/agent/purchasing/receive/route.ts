import { NextRequest, NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { inGroup } from '@/lib/lifecycles';
import {
  landedFactor, receiptLines, isFullyReceived, poolCover, MIN_POOL_COVER,
  type ReceiptPoLine, type ReceiptCost,
} from '@/lib/goodsReceipt';

/**
 * POST /api/agent/purchasing/receive — a PO's goods have ARRIVED.
 *
 * The agent's door to Stock › Receive against PO. It writes what that screen
 * writes — a GRN (30.2), one `in` movement per item (30.0) and the PO's
 * status — and it prices the movements with the screen's own rule
 * (lib/goodsReceipt.ts). The caller never states a cost.
 *
 * WHY (2026-11-30): MIRA was asked to record PO-067-ISL-10-2026. No pack gave
 * the stock cost rule, so she worked one out from an earlier receipt and then,
 * rightly, stopped and asked. A rule an agent has to infer is a rule that will
 * be inferred wrong on the next PO (an import, a part-paid order).
 *
 * Body:
 *   { po_number            — or po_id
 *     location              a warehouse code (30.3_warehouses): "G25"
 *     received_date         "YYYY-MM-DD" — the day the goods arrived, not today
 *     lines?                [{ component_id, quantity }] for a PART receipt;
 *                           omitted = everything still outstanding
 *     notes?
 *     dry_run?              true → the plan, and NOTHING written
 *     allow_incomplete_cost? post although the cost pool covers under 90% of
 *                           the PO's value (see refusal 4) }
 *
 * The arrival is a fact about the warehouse that only a person can state, so
 * three things are never defaulted: WHERE, WHEN and — implicitly, by leaving
 * `lines` out — that it ALL came.
 *
 * Refusals (each one is a finding to report, not an obstacle to route around):
 *  1. Not an order: a Draft, Replaced or Cancelled PO receives nothing.
 *  2. Nothing outstanding: the PO is already fully in the ledger. This is also
 *     what makes a repeated call harmless.
 *  3. More than is outstanding, or an item the PO does not hold.
 *  4. A cost pool that covers under 90% of the PO's value at its own rate. The
 *     pool includes the principal's payments, so a part-paid PO would land its
 *     stock cheap. A person at the screen sees the figure and corrects it; an
 *     agent would post it. Record the payment first, or pass
 *     `allow_incomplete_cost` after a person has said the low cost is known.
 *
 * Posts as the CALLER, never with a service role: the movement is stamped with
 * who booked it in. Not one transaction (neither is the screen): if the
 * movements fail, the response says exactly what was and was not written — an
 * empty GRN header may remain, because most roles cannot delete one.
 */
export const dynamic = 'force-dynamic';

const POS = '5.0_purchases';
const PO_LINES = '5.1_purchase_line_items';
const COSTS = '6.0_po_costs';
const MOVES = '30.0_stock_movements';
const GRNS = '30.2_goods_receipts';

interface InLine { component_id?: string; quantity?: number | string }
interface InBody {
  po_number?: string;
  po_id?: string | number;
  location?: string;
  received_date?: string;
  lines?: InLine[];
  notes?: string;
  dry_run?: boolean;
  allow_incomplete_cost?: boolean;
}

/** Today in Jakarta — the warehouse's calendar, not the server's. */
const todayJakarta = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export async function POST(request: NextRequest) {
  try {
    const { client, email, role } = await callerFromRequest(request);
    const perms = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
    if (!perms?.canManageStock) {
      return NextResponse.json({ error: 'Your role may not book stock in.', actor: { email, role } }, { status: 403 });
    }

    const b = (await request.json().catch(() => ({}))) as InBody;
    const dryRun = b.dry_run === true;

    // ── The three facts only a person can give ───────────────────────────────
    const location = String(b.location ?? '').trim();
    const date = String(b.received_date ?? '').trim();
    if (!location) return NextResponse.json({ error: 'location is required: the warehouse the goods arrived at. It is never assumed.' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      return NextResponse.json({ error: 'received_date is required, as YYYY-MM-DD: the day the goods arrived. It is never assumed to be today.' }, { status: 400 });
    }
    if (date > todayJakarta()) return NextResponse.json({ error: `received_date ${date} is in the future.` }, { status: 400 });

    const { data: whs, error: wErr } = await client.from('30.3_warehouses').select('code, name, is_active');
    if (wErr) return NextResponse.json({ error: wErr.message }, { status: 500 });
    const warehouses = ((whs ?? []) as { code: string; name: string; is_active: boolean | null }[]).filter((w) => w.is_active !== false);
    if (!warehouses.some((w) => w.code === location)) {
      return NextResponse.json({ error: `No warehouse "${location}". Known: ${warehouses.map((w) => `${w.code} (${w.name})`).join(', ')}.` }, { status: 400 });
    }

    // ── The PO ───────────────────────────────────────────────────────────────
    let q = client.from(POS).select('po_id, po_number, status, currency, exchange_rate, actual_received_date');
    if (b.po_id != null && String(b.po_id).trim()) q = q.eq('po_id', b.po_id);
    else {
      const num = String(b.po_number ?? '').trim();
      if (!num) return NextResponse.json({ error: 'po_number (or po_id) is required.' }, { status: 400 });
      q = q.eq('po_number', num);
    }
    const { data: pos, error: pErr } = await q.limit(2);
    if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
    if (!pos?.length) return NextResponse.json({ error: 'No such PO in ICAPROC. Check the number, character for character.' }, { status: 404 });
    if (pos.length > 1) return NextResponse.json({ error: 'That number matches more than one PO — pass po_id.' }, { status: 409 });
    const po = pos[0] as { po_id: string | number; po_number: string | null; status: string | null; currency: string | null; exchange_rate: number | null; actual_received_date: string | null };
    const poKey = String(po.po_id);

    if (inGroup('purchase_order', 'notAnOrder', po.status)) {
      return NextResponse.json({ error: `PO ${po.po_number} is "${po.status}" — not an order, so nothing can arrive against it.` }, { status: 409 });
    }

    const [{ data: lineRows, error: lErr }, { data: costRows, error: cErr }, { data: moveRows, error: mErr }] = await Promise.all([
      client.from(PO_LINES).select('component_id, quantity, unit_cost, reason').eq('po_id', po.po_id),
      client.from(COSTS).select('cost_category, amount, currency, exchange_rate').eq('po_id', po.po_id),
      client.from(MOVES).select('component_id, quantity, grn_id, moved_at').eq('source_type', 'receipt').eq('direction', 'in').eq('source_id', poKey),
    ]);
    if (lErr || cErr || mErr) return NextResponse.json({ error: (lErr ?? cErr ?? mErr)!.message }, { status: 500 });
    const poLines = (lineRows ?? []) as (ReceiptPoLine & { reason?: string | null })[];
    // Goods bought "for a project" usually go to site, not to a warehouse.
    const forProject = new Set(poLines.filter((l) => l.reason === 'project' && l.component_id).map((l) => String(l.component_id)));
    const costs = (costRows ?? []) as ReceiptCost[];

    const received = new Map<string, number>();
    for (const m of (moveRows ?? []) as { component_id: string; quantity: number }[]) {
      received.set(m.component_id, (received.get(m.component_id) ?? 0) + (Number(m.quantity) || 0));
    }
    const plan = receiptLines(po, poLines, costs, received);
    if (plan.length === 0) {
      return NextResponse.json({ error: `PO ${po.po_number} has no catalogue item on its lines — there is nothing to book into stock.` }, { status: 409 });
    }

    // ── How much arrives now ─────────────────────────────────────────────────
    const now = new Map<string, number>();
    if (Array.isArray(b.lines) && b.lines.length) {
      for (const l of b.lines) {
        const cid = String(l.component_id ?? '').trim();
        const qty = Number(l.quantity);
        const line = plan.find((p) => p.componentId === cid);
        if (!line) return NextResponse.json({ error: `Item ${cid || '(empty component_id)'} is not on PO ${po.po_number}.`, po_items: plan.map((p) => p.componentId) }, { status: 409 });
        if (!Number.isFinite(qty) || qty <= 0) return NextResponse.json({ error: `quantity for ${cid} must be a number above 0. Leave an item out to receive none of it.` }, { status: 400 });
        const total = (now.get(cid) ?? 0) + qty;
        if (total > line.outstanding + 1e-9) {
          return NextResponse.json({
            error: `${total} of ${cid} is more than the ${line.outstanding} still outstanding (ordered ${line.ordered}, already received ${line.received}).`,
            note: 'More arrived than was ordered? That is a finding for a person — the PO is amended first.',
          }, { status: 409 });
        }
        now.set(cid, total);
      }
    } else {
      for (const p of plan) if (p.outstanding > 0) now.set(p.componentId, p.outstanding);
    }
    const active = plan.filter((p) => (now.get(p.componentId) ?? 0) > 0);
    if (active.length === 0) {
      return NextResponse.json({
        error: `Nothing is outstanding on PO ${po.po_number}: every item is already in the stock ledger.`,
        status: po.status, received_date: po.actual_received_date,
        already_received: plan.map((p) => ({ component_id: p.componentId, ordered: p.ordered, received: p.received })),
      }, { status: 409 });
    }

    // ── The cost — computed, never stated ────────────────────────────────────
    const factor = landedFactor(po, poLines, costs);
    const cover = poolCover(factor, po);
    const warnings: string[] = [];
    if (factor.factor == null) {
      warnings.push('No cost row is recorded on this PO, so the stock comes in at the PO price (at the PO\'s exchange rate). The true-up refines it once payments and fees are recorded.');
    }
    if (cover != null && cover < MIN_POOL_COVER && !b.allow_incomplete_cost) {
      return NextResponse.json({
        error: `The recorded payments and fees cover only ${(cover * 100).toFixed(0)}% of PO ${po.po_number}'s value, so the landed cost would be too low.`,
        cost_pool_idr: Math.round(factor.poolIdr),
        po_value: factor.lineValue, currency: po.currency, exchange_rate: po.exchange_rate,
        would_book_at: active.map((p) => ({ component_id: p.componentId, unit_cost_idr: p.unitCostIdr })),
        note: 'Record the missing payment first (purchasing runbook §5), then call again. Only after a person says the low cost is known: allow_incomplete_cost: true.',
      }, { status: 409 });
    }
    if (cover != null && cover < MIN_POOL_COVER) {
      warnings.push(`Posted with allow_incomplete_cost: the cost pool covers ${(cover * 100).toFixed(0)}% of the PO's value. The stock cost is low until the true-up.`);
    }

    const cids = active.map((p) => p.componentId);
    const { data: comps } = await client.from('3.0_components').select('component_id, supplier_model, internal_description').in('component_id', cids);
    const nameOf = new Map(((comps ?? []) as { component_id: string; supplier_model: string | null; internal_description: string | null }[])
      .map((c) => [c.component_id, c.supplier_model || c.internal_description || c.component_id]));

    const fully = isFullyReceived(plan, now);
    const statusAfter = fully ? 'Fully Received' : 'Partially Received';
    const outLines = active.map((p) => ({
      component_id: p.componentId, item: nameOf.get(p.componentId) ?? p.componentId,
      ordered: p.ordered, already_received: p.received, receiving: now.get(p.componentId)!,
      unit_cost_idr: p.unitCostIdr, cost_basis: p.costBasis,
      ...(forProject.has(p.componentId) ? { bought_for: 'project' } : {}),
    }));
    if (active.some((p) => forProject.has(p.componentId))) {
      warnings.push('At least one item was bought for a PROJECT. Project goods usually go to site, not to a warehouse — book them into stock only if a person said they arrived at this warehouse.');
    }
    const summary = {
      po: po.po_number, po_id: po.po_id, location, received_date: date,
      lines: outLines,
      value_idr: outLines.reduce((s, l) => s + l.receiving * l.unit_cost_idr, 0),
      status_before: po.status, status_after: statusAfter,
      cost_rule: 'PO unit cost × (IDR cost pool ÷ PO line value) — lib/goodsReceipt.ts, the Receive screen\'s rule',
      ...(warnings.length ? { warnings } : {}),
    };

    if (dryRun) return NextResponse.json({ dry_run: true, ...summary, note: 'Dry run — nothing written.' });

    // ── Write: GRN, movements, PO ────────────────────────────────────────────
    const at = `${date}T12:00:00`;
    const { data: grn, error: gErr } = await client.from(GRNS)
      .insert({ po_id: po.po_id, location, received_at: at, notes: String(b.notes ?? '').trim() })
      .select('grn_id, grn_number').single();
    if (gErr || !grn) return NextResponse.json({ error: `GRN failed, nothing written: ${gErr?.message ?? 'unknown error'}` }, { status: 500 });

    const { error: insErr } = await client.from(MOVES).insert(active.map((p) => ({
      component_id: p.componentId, location, direction: 'in',
      quantity: now.get(p.componentId)!, unit_cost_idr: p.unitCostIdr,
      source_type: 'receipt', source_id: poKey, grn_id: grn.grn_id,
      moved_at: at,
      notes: `${grn.grn_number} · PO ${po.po_number || poKey}`,
    })));
    if (insErr) {
      // No DELETE policy exists on 30.2 for most roles, and row-level security
      // answers a refused delete with "0 rows", not an error — so count them.
      const { data: undone } = await client.from(GRNS).delete().eq('grn_id', grn.grn_id).select('grn_id');
      const removed = (undone ?? []).length > 0;
      return NextResponse.json({
        error: `Movements failed: ${insErr.message}`,
        written: removed
          ? 'nothing — the GRN header was removed again.'
          : `GRN ${grn.grn_number} exists with NO movements, and no stock was booked. Tell a person; do not call again.`,
      }, { status: 500 });
    }

    const patch: Record<string, unknown> = { status: statusAfter };
    if (fully && !po.actual_received_date) patch.actual_received_date = date;
    const { error: uErr } = await client.from(POS).update(patch).eq('po_id', po.po_id);

    // ── Read back ────────────────────────────────────────────────────────────
    const [{ data: bal }, { data: poAfter }] = await Promise.all([
      client.from('30.1_stock_balances').select('component_id, location, qty_on_hand, avg_cost_idr').eq('location', location).in('component_id', cids),
      client.from(POS).select('status, actual_received_date').eq('po_id', po.po_id).maybeSingle(),
    ]);

    return NextResponse.json({
      done: true, grn_number: grn.grn_number, grn_id: grn.grn_id, ...summary,
      read_back: {
        po_status: poAfter?.status ?? null, po_received_date: poAfter?.actual_received_date ?? null,
        stock_at_location: bal ?? [],
      },
      ...(uErr ? { po_update_failed: `Stock is in (${grn.grn_number}) but the PO status was not updated: ${uErr.message}. Tell a person; do not call again.` } : {}),
      actor: { email, role },
    });
  } catch (e) {
    if (e instanceof AgentAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unexpected error' }, { status: 500 });
  }
}
