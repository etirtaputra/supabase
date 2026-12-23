/**
 * The dashboard's "Shipment progress" card — where the goods are, at a glance
 * (owner, 2026-12-10: "help create shipment progress module for dashboard. so
 * user can glance and quickly get updates on where the goods are. this is
 * often asked by PPIC and Sales team").
 *
 * Not a second tracker. Every row is a consolidation from lib/shipmentBoard
 * (one row per BL / container / vessel, the POs travelling together), its
 * stage from lib/shipments stageOf, its sentence from boardHeadline — the same
 * three functions the On the way board in Deal Lookup runs, so the card and
 * the board can never disagree. This file adds only what a glance needs:
 *
 *   - how many POs sit at each stage (the strip across the top);
 *   - the goods in each row, merged by name across its POs, biggest first;
 *   - the order: late first, then soonest arrival, then no ETA;
 *   - when the row last changed;
 *   - what was delivered in the last 30 days (owner, 2026-12-23: delivered
 *     goods left the card and "Arrived" read 0, so the card now keeps a
 *     Delivered count and lists those deliveries under the moving rows). A
 *     delivery counts whether it ended by delivered_at or by the PO's
 *     receipt — the same stageOf rule the board uses.
 *
 * Buy-side only for now: 5.5_shipments is closed by can_read_buy_side(). The
 * sell side needs an open view first, and that is the owner's call
 * (constants/openViews.ts: "a conversation, not a widening").
 */
// Relative imports keep this runnable under `node --test` (no @/ alias there)
import type { SupabaseClient } from '@supabase/supabase-js';
import { V_PO_LINE_QTY } from '../constants/openViews.ts';
import { groupSet } from './lifecycles.ts';
import { SHIPMENTS_TABLE, stageOf, poReceivedOn, type Shipment, type StageId } from './shipments.ts';
import { consolidate, boardHeadline, type BoardItem, type Consolidation, type Tone } from './shipmentBoard.ts';
import type { Say } from './shipments.ts';

/** Still moving — booked to released (lifecycle `shipment`, group `moving`). */
const MOVING = groupSet('shipment', 'moving');

export interface ProgressGood { name: string; qty: number; unit: string | null }

export interface ProgressRow {
  c: Consolidation;
  goods: ProgressGood[];
  main: Say;
  sub: Say | null;
  tone: Tone;
  /** The newest change on any of its shipments (ISO). */
  updatedAt: string | null;
}

/** A shipment delivered recently, newest first. */
export interface DeliveredRow {
  c: Consolidation;
  goods: ProgressGood[];
  /** The latest delivery date among its POs (delivered_at, else the PO's receipt). */
  on: string;
}

/** How far back the card lists deliveries. */
export const DELIVERED_DAYS = 30;

export interface ShipmentProgress {
  rows: ProgressRow[];
  /** Delivered in the last DELIVERED_DAYS days, newest first. */
  delivered: DeliveredRow[];
  /** POs in `delivered`. */
  deliveredPos: number;
  /** POs per stage, moving stages only, in lifecycle order. */
  byStage: Array<{ id: StageId; pos: number }>;
  pos: number;
  late: number;
}

export interface ProgressInput {
  items: BoardItem[];
  /** One PO's goods, as ordered. */
  goodsOf: (poId: string) => ProgressGood[];
  today: string;
}

const RANK: Record<Tone, number> = { bad: 0, warn: 1, ok: 2 };

/** The first day still inside the delivered window (ISO date). */
export function deliveredSince(today: string, days = DELIVERED_DAYS): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** When this PO's goods were delivered: the shipment's own date, else the PO's receipt. */
const deliveredOn = (it: BoardItem): string | null => (it.s.delivered_at ?? it.receivedOn ?? null)?.slice(0, 10) ?? null;

/** Merge a row's goods by name across its POs; biggest quantity first. */
export function mergeGoods(lists: ProgressGood[][]): ProgressGood[] {
  const m = new Map<string, ProgressGood>();
  for (const list of lists) for (const g of list) {
    const k = `${g.name}|${g.unit ?? ''}`;
    const had = m.get(k);
    if (had) had.qty += g.qty; else m.set(k, { ...g });
  }
  return [...m.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}

export function summariseProgress({ items, goodsOf, today }: ProgressInput): ShipmentProgress {
  const moving = items.filter((it) => MOVING.has(stageOf(it.s, it.receivedOn ?? null)));
  const rows: ProgressRow[] = consolidate(moving).map((c) => {
    const head = boardHeadline(c, today);
    const updatedAt = c.items.map((it) => it.s.updated_at).filter(Boolean).sort().pop() ?? null;
    return { c, goods: mergeGoods(c.items.map((it) => goodsOf(it.s.po_id))), main: head.main, sub: head.sub, tone: head.tone, updatedAt };
  });
  // Late first; then the soonest arrival; a row with no ETA last.
  rows.sort((a, b) => RANK[a.tone] - RANK[b.tone]
    || (a.c.eta?.date ?? '9999-12-31').localeCompare(b.c.eta?.date ?? '9999-12-31')
    || (a.c.items[0]?.poNumber ?? '').localeCompare(b.c.items[0]?.poNumber ?? '', undefined, { numeric: true }));

  const count = new Map<StageId, number>();
  for (const it of moving) {
    const st = stageOf(it.s, it.receivedOn ?? null);
    count.set(st, (count.get(st) ?? 0) + 1);
  }
  const byStage = [...MOVING].map((id) => ({ id: id as StageId, pos: count.get(id as StageId) ?? 0 }));

  const since = deliveredSince(today);
  const done = items.filter((it) => {
    if (stageOf(it.s, it.receivedOn ?? null) !== 'delivered') return false;
    const on = deliveredOn(it);
    return !!on && on >= since && on <= today;
  });
  const delivered: DeliveredRow[] = consolidate(done).map((c) => ({
    c,
    goods: mergeGoods(c.items.map((it) => goodsOf(it.s.po_id))),
    on: c.items.map(deliveredOn).filter((d): d is string => !!d).sort().pop()!,
  }));
  delivered.sort((a, b) => b.on.localeCompare(a.on)
    || (a.c.items[0]?.poNumber ?? '').localeCompare(b.c.items[0]?.poNumber ?? '', undefined, { numeric: true }));

  return { rows, delivered, deliveredPos: done.length, byStage, pos: moving.length, late: rows.filter((r) => r.tone === 'bad').length };
}

/**
 * Buy-side read. Shipments not yet delivered or delivered inside the window,
 * their POs and suppliers, and the goods through the open line view
 * (quantities only, no cost). A shipment with no delivered_at whose PO is
 * received is read too; summariseProgress files it by the receipt's date.
 */
export async function fetchShipmentProgress(supabase: SupabaseClient, today: string): Promise<ShipmentProgress> {
  const shipRes = await supabase.from(SHIPMENTS_TABLE).select('*')
    .or(`delivered_at.is.null,delivered_at.gte.${deliveredSince(today)}`);
  if (shipRes.error) throw shipRes.error;
  const ships = (shipRes.data ?? []) as Shipment[];
  const poIds = [...new Set(ships.map((s) => s.po_id))];
  if (!poIds.length) return summariseProgress({ items: [], goodsOf: () => [], today });

  const [poRes, lineRes] = await Promise.all([
    supabase.from('5.0_purchases').select('po_id, po_number, supplier_id, status, actual_received_date').in('po_id', poIds),
    supabase.from(V_PO_LINE_QTY).select('po_id, component_id, quantity').in('po_id', poIds),
  ]);
  const pos = (poRes.data ?? []) as { po_id: string; po_number: string | null; supplier_id: string | number | null; status: string | null; actual_received_date: string | null }[];
  const lines = (lineRes.data ?? []) as { po_id: string; component_id: string | null; quantity: number | null }[];
  const supIds = [...new Set(pos.map((p) => p.supplier_id).filter((v) => v != null).map(String))];
  const compIds = [...new Set(lines.map((l) => l.component_id).filter((v): v is string => !!v))];
  const [supRes, compRes] = await Promise.all([
    supIds.length ? supabase.from('2.0_suppliers').select('supplier_id, supplier_name').in('supplier_id', supIds) : Promise.resolve({ data: [] }),
    compIds.length ? supabase.from('3.0_components').select('component_id, internal_description, supplier_model, unit').in('component_id', compIds) : Promise.resolve({ data: [] }),
  ]);
  const supName = new Map(((supRes.data ?? []) as { supplier_id: string | number; supplier_name: string }[]).map((s) => [String(s.supplier_id), s.supplier_name]));
  const comp = new Map(((compRes.data ?? []) as { component_id: string; internal_description: string | null; supplier_model: string | null; unit: string | null }[])
    .map((c) => [String(c.component_id), c]));
  const poById = new Map(pos.map((p) => [String(p.po_id), p]));
  const goodsByPo = new Map<string, ProgressGood[]>();
  for (const l of lines) {
    const c = l.component_id ? comp.get(String(l.component_id)) : undefined;
    const g = { name: (c?.internal_description || c?.supplier_model || '').trim() || '—', qty: Number(l.quantity) || 0, unit: c?.unit ?? null };
    const k = String(l.po_id);
    const list = goodsByPo.get(k);
    if (list) list.push(g); else goodsByPo.set(k, [g]);
  }

  const items: BoardItem[] = ships.map((s) => {
    const po = poById.get(String(s.po_id));
    const supplierId = po?.supplier_id != null ? String(po.supplier_id) : null;
    return {
      s, poNumber: po?.po_number ?? '—', supplierId,
      supplierName: (supplierId && supName.get(supplierId)) || '',
      receivedOn: poReceivedOn(s, po),
    };
  });
  return summariseProgress({ items, goodsOf: (id) => goodsByPo.get(String(id)) ?? [], today });
}
