/**
 * A goods receipt against a PO — the plan, decided once.
 *
 * Receiving writes three things: a GRN header (30.2), one `in` movement per
 * item at its LANDED unit cost (30.0 — the trigger then moves the average in
 * 30.1), and the PO's status. The only part with a rule in it is the cost:
 *
 *     landed unit cost = PO unit cost × ( IDR cost pool ÷ PO line value )
 *
 * where the pool is every `6.0_po_costs` row of the PO except local taxes, in
 * rupiah (a foreign-currency row at its own bank rate, else the PO's rate).
 * The pool INCLUDES the payments of the principal — which is why the factor is
 * about 1.00001 on a paid rupiah PO (the price plus its share of the transfer
 * fee) and about the paid rate times 1.0x on an import. With no cost rows at
 * all there is no pool, and the cost falls back to the principal at the PO's
 * exchange rate.
 *
 * WHY THIS FILE EXISTS (2026-11-30): the rule lived inside the Receive screen
 * (`app/stock/receive/page.tsx`). MIRA was asked to record PO-067's arrival,
 * found no pack that states the rule, read one earlier receipt and inferred
 * "PO price + a share of the transfer fee" — the right number for that PO and
 * the wrong rule for an import or a part-paid order. She stopped and asked,
 * correctly. The screen and `/api/agent/purchasing/receive` now run THIS code,
 * so an agent never works a stock cost out.
 *
 * Pure: no fetch, no React.
 */
import { TAX_CATS } from '../constants/costCategories.ts';

export interface ReceiptPo {
  currency?: string | null;
  exchange_rate?: number | string | null;
}
export interface ReceiptPoLine {
  component_id?: string | null;
  quantity: number | string;
  unit_cost: number | string;
}
export interface ReceiptCost {
  cost_category: string;
  amount: number | string;
  currency?: string | null;
  exchange_rate?: number | string | null;
}

export type CostBasis = 'landed' | 'fx';

export interface LandedFactor {
  /** IDR per unit of PO currency, costs included; null when no cost is recorded. */
  factor: number | null;
  /** The PO's own exchange rate (1 when it has none). */
  fx: number;
  /** Rupiah in the pool (0 when no cost is recorded). */
  poolIdr: number;
  /** Σ unit_cost × quantity, in the PO's currency. */
  lineValue: number;
}

const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** The landed-cost factor of a PO: IDR cost pool ÷ PO line value. */
export function landedFactor(po: ReceiptPo, lines: ReceiptPoLine[], costs: ReceiptCost[]): LandedFactor {
  const fx = n(po.exchange_rate) || 1;
  const lineValue = lines.reduce((s, l) => s + n(l.unit_cost) * n(l.quantity), 0);
  let poolIdr = 0;
  for (const c of costs) {
    if (TAX_CATS.has(c.cost_category)) continue;
    poolIdr += c.currency === 'IDR' ? n(c.amount) : n(c.amount) * (n(c.exchange_rate) || fx);
  }
  const factor = poolIdr > 0 && lineValue > 0 ? poolIdr / lineValue : null;
  return { factor, fx, poolIdr, lineValue };
}

export interface ReceiptLine {
  componentId: string;
  ordered: number;
  /** Already received against this PO (the stock ledger's `receipt` movements). */
  received: number;
  outstanding: number;
  /** Landed unit cost in rupiah, rounded — what the movement is booked at. */
  unitCostIdr: number;
  costBasis: CostBasis;
}

/**
 * One line per component of the PO (a component on several PO lines is one
 * receipt line at its quantity-weighted PO price), with what is still to come
 * and the landed cost it comes in at.
 */
export function receiptLines(
  po: ReceiptPo, lines: ReceiptPoLine[], costs: ReceiptCost[],
  receivedByComponent: Map<string, number> | Record<string, number> = {},
): ReceiptLine[] {
  const { factor, fx } = landedFactor(po, lines, costs);
  const got = (cid: string) => (receivedByComponent instanceof Map ? receivedByComponent.get(cid) : receivedByComponent[cid]) ?? 0;
  const byComp = new Map<string, { ordered: number; value: number }>();
  for (const l of lines) {
    if (!l.component_id || n(l.quantity) <= 0) continue;
    const a = byComp.get(l.component_id) ?? { ordered: 0, value: 0 };
    a.ordered += n(l.quantity);
    a.value += n(l.unit_cost) * n(l.quantity);
    byComp.set(l.component_id, a);
  }
  const out: ReceiptLine[] = [];
  for (const [componentId, { ordered, value }] of byComp) {
    const unit = ordered > 0 ? value / ordered : 0;
    const landed = factor != null ? unit * factor : unit * (po.currency === 'IDR' ? 1 : fx);
    const received = n(got(componentId));
    out.push({
      componentId, ordered, received,
      outstanding: Math.max(0, ordered - received),
      unitCostIdr: Math.round(landed),
      costBasis: factor != null ? 'landed' : 'fx',
    });
  }
  return out;
}

/** Fully received once every line has its ordered quantity (the screen's own test). */
export const isFullyReceived = (lines: Pick<ReceiptLine, 'componentId' | 'ordered' | 'received'>[], nowByComponent: Map<string, number>): boolean =>
  lines.every((l) => l.received + (nowByComponent.get(l.componentId) ?? 0) >= l.ordered - 1e-9);

/**
 * How much of the PO's value the cost pool covers, at the PO's own rate — the
 * check an AGENT needs and a person at the screen does by eye.
 *
 * The pool holds the principal's payments, so on a part-paid PO the factor is
 * below the truth and the stock would come in cheap until a true-up. A person
 * sees "Rp 458,784" against a Rp 1,529,280 panel and corrects it; an agent
 * would post it. Below `MIN_POOL_COVER` the agent door refuses unless told the
 * low cost is known and accepted.
 *
 * null = cannot say (no cost rows: the cost is then the principal at the PO's
 * rate, which is a fair estimate, not a part-payment).
 */
export function poolCover(f: LandedFactor, po: ReceiptPo): number | null {
  if (f.factor == null || f.lineValue <= 0) return null;
  const valueIdr = f.lineValue * (po.currency === 'IDR' ? 1 : f.fx);
  return valueIdr > 0 ? f.poolIdr / valueIdr : null;
}
/** A paid import lands within a few percent of its PO rate; a 30% down payment does not. */
export const MIN_POOL_COVER = 0.9;
