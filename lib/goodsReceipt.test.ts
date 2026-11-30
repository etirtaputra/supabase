/**
 * The landed cost of a goods receipt — pinned on the two receipts that exist.
 *
 * The numbers below are not invented: they are what the Receive screen booked
 * (30.0_stock_movements.unit_cost_idr, read from the database on 2026-11-30)
 * for PO-038-ISL-06-2026 and PO-067-ISL-10-2026. The screen and the agent door
 * (/api/agent/purchasing/receive) both run lib/goodsReceipt.ts; if this file
 * goes red, one of them is about to book stock at a different cost than the
 * other. Never change a number here to make the build pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { landedFactor, receiptLines, isFullyReceived, poolCover, MIN_POOL_COVER } from './goodsReceipt.ts';

const PANEL_720 = 'e814539a';
const PANEL_OTHER = '3ddfcdb1';

const po038 = {
  po: { currency: 'IDR', exchange_rate: null },
  lines: [
    { component_id: PANEL_OTHER, quantity: 720, unit_cost: 1372680 },
    { component_id: PANEL_720, quantity: 594, unit_cost: 1594080 },
  ],
  costs: [
    { cost_category: 'balance_payment', amount: 1935213120, currency: 'IDR', exchange_rate: null },
    { cost_category: 'inter_bank_transfer_fee', amount: 15000, currency: 'IDR', exchange_rate: null },
  ],
};
const po067 = {
  po: { currency: 'IDR', exchange_rate: null },
  lines: [{ component_id: PANEL_720, quantity: 198, unit_cost: 1529280 }],
  costs: [
    { cost_category: 'balance_payment', amount: 302797440, currency: 'IDR', exchange_rate: null },
    { cost_category: 'inter_bank_transfer_fee', amount: 2900, currency: 'IDR', exchange_rate: null },
  ],
};

test('PO-038: booked at 1,372,691 and 1,594,092 (GRN-20260811-0001)', () => {
  const lines = receiptLines(po038.po, po038.lines, po038.costs);
  assert.deepEqual(lines.map((l) => [l.componentId, l.ordered, l.unitCostIdr, l.costBasis]), [
    [PANEL_OTHER, 720, 1372691, 'landed'],
    [PANEL_720, 594, 1594092, 'landed'],
  ]);
});

test('PO-067: booked at 1,529,295 (GRN-20261130-0018)', () => {
  const [l] = receiptLines(po067.po, po067.lines, po067.costs);
  assert.equal(l.unitCostIdr, 1529295);
  assert.equal(l.outstanding, 198);
});

test('the pool is every non-tax cost row — the principal included, local taxes not', () => {
  const f = landedFactor(po067.po, po067.lines, [
    ...po067.costs,
    { cost_category: 'local_vat', amount: 33307718, currency: 'IDR', exchange_rate: null },
  ]);
  assert.equal(f.poolIdr, 302800340);
  assert.equal(f.lineValue, 302797440);
});

test('an import: a foreign cost row converts at its own bank rate, else the PO rate', () => {
  const po = { currency: 'USD', exchange_rate: 16500 };
  const lines = [{ component_id: 'x', quantity: 10, unit_cost: 100 }];
  const f = landedFactor(po, lines, [
    { cost_category: 'balance_payment', amount: 1000, currency: 'USD', exchange_rate: 16600 },
    { cost_category: 'sea_freight', amount: 50, currency: 'USD', exchange_rate: null },
    { cost_category: 'local_delivery', amount: 500000, currency: 'IDR', exchange_rate: null },
  ]);
  assert.equal(f.poolIdr, 1000 * 16600 + 50 * 16500 + 500000);
  const [l] = receiptLines(po, lines, [{ cost_category: 'balance_payment', amount: 1000, currency: 'USD', exchange_rate: 16600 }]);
  assert.equal(l.unitCostIdr, 1660000);
});

test('no cost row at all: the principal at the PO rate, marked "fx"', () => {
  const [usd] = receiptLines({ currency: 'USD', exchange_rate: 16500 }, [{ component_id: 'x', quantity: 4, unit_cost: 25 }], []);
  assert.deepEqual([usd.unitCostIdr, usd.costBasis], [412500, 'fx']);
  const [idr] = receiptLines({ currency: 'IDR', exchange_rate: 16500 }, [{ component_id: 'x', quantity: 4, unit_cost: 25000 }], []);
  assert.deepEqual([idr.unitCostIdr, idr.costBasis], [25000, 'fx']);
});

test('a component on two PO lines is one receipt line, at its quantity-weighted price', () => {
  const [l] = receiptLines({ currency: 'IDR' }, [
    { component_id: 'x', quantity: 10, unit_cost: 100 },
    { component_id: 'x', quantity: 30, unit_cost: 200 },
    { component_id: null, quantity: 1, unit_cost: 999 },
  ], []);
  assert.deepEqual([l.ordered, l.unitCostIdr], [40, 175]);
});

test('outstanding = ordered − already received; fully received only when every line is in', () => {
  const lines = receiptLines(po038.po, po038.lines, po038.costs, { [PANEL_OTHER]: 720, [PANEL_720]: 500 });
  assert.deepEqual(lines.map((l) => l.outstanding), [0, 94]);
  assert.equal(isFullyReceived(lines, new Map([[PANEL_720, 94]])), true);
  assert.equal(isFullyReceived(lines, new Map([[PANEL_720, 93]])), false);
});

test('a part-paid PO would land cheap — poolCover says so, and the agent door refuses below the floor', () => {
  // 30% down payment recorded, nothing else: the screen's factor is 0.3.
  const costs = [{ cost_category: 'down_payment', amount: 90839232, currency: 'IDR', exchange_rate: null }];
  const f = landedFactor(po067.po, po067.lines, costs);
  const cover = poolCover(f, po067.po)!;
  assert.ok(Math.abs(cover - 0.3) < 1e-9);
  assert.ok(cover < MIN_POOL_COVER);
  assert.equal(receiptLines(po067.po, po067.lines, costs)[0].unitCostIdr, 458784);
  // a paid PO is above it; a PO with no cost rows cannot be judged
  assert.ok(poolCover(landedFactor(po067.po, po067.lines, po067.costs), po067.po)! > 1);
  assert.equal(poolCover(landedFactor(po067.po, po067.lines, []), po067.po), null);
});

test('the Receive screen and the agent door both price with this file, and neither restates the rule', () => {
  const screen = readFileSync(join(process.cwd(), 'app/stock/receive/page.tsx'), 'utf8');
  const route = readFileSync(join(process.cwd(), 'app/api/agent/purchasing/receive/route.ts'), 'utf8');
  assert.match(screen, /receiptLines\(/, 'the Receive screen must build its lines with receiptLines()');
  assert.match(route, /receiptLines\(/, 'the agent door must build its lines with receiptLines()');
  for (const [name, src] of [['Receive screen', screen], ['agent door', route]] as const) {
    assert.doesNotMatch(src, /TAX_CATS/, `${name}: the cost pool is lib/goodsReceipt.ts — do not rebuild it here`);
  }
  // The agent never states a cost: the body has no cost field.
  assert.doesNotMatch(route, /b\.(unit_cost|cost)\b/, 'the agent door must not read a cost from the request');
  assert.match(route, /dry_run === true/);
});
