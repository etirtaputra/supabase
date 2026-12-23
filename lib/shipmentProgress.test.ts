import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseProgress, mergeGoods } from './shipmentProgress.ts';
import { emptyDraft, type Shipment } from './shipments.ts';
import type { BoardItem } from './shipmentBoard.ts';

let seq = 0;
const item = (po: string, supplier: string, over: Partial<Shipment> = {}, receivedOn: string | null = null): BoardItem => ({
  s: {
    ...emptyDraft(`po-${po}`), shipment_id: `s-${++seq}`, created_at: '2026-12-01T00:00:00Z', created_by_email: null,
    updated_at: '2026-12-01T00:00:00Z', updated_by_email: null, ...over,
  },
  poNumber: po, supplierId: supplier, supplierName: supplier, receivedOn,
});
const TODAY = '2026-12-10';

test('delivered or received goods leave the card; the stage strip counts POs, not rows', () => {
  const p = summariseProgress({
    today: TODAY,
    goodsOf: () => [],
    items: [
      item('A', 'Kstar', { doc_number: 'BL1', atd: '2026-12-05', eta: '2026-12-14' }),
      item('B', 'Kstar', { doc_number: 'BL1', atd: '2026-12-05', eta: '2026-12-14' }),
      item('C', 'Deye', { loaded_at: '2026-12-06', etd: '2026-12-13', eta: '2026-12-21' }),
      item('D', 'Deye', { delivered_at: '2026-12-09' }),
      item('E', 'Deye', { atd: '2026-11-01' }, '2026-12-01'),
    ],
  });
  assert.equal(p.rows.length, 2, 'A and B travel on one BL; D and E are done');
  assert.equal(p.pos, 3);
  assert.deepEqual(p.byStage.map((s) => [s.id, s.pos]),
    [['booked', 0], ['loaded', 1], ['departed', 2], ['arrived', 0], ['cleared', 0]]);
});

test('late first, then the soonest arrival, then no ETA', () => {
  const p = summariseProgress({
    today: TODAY,
    goodsOf: () => [],
    items: [
      item('NOETA', 'X', {}),
      item('SOON', 'X', { atd: '2026-12-05', eta: '2026-12-12' }),
      item('LATER', 'Y', { atd: '2026-12-05', eta: '2026-12-20' }),
      item('LATE', 'Z', { atd: '2026-11-20', eta: '2026-12-08' }),
    ],
  });
  assert.deepEqual(p.rows.map((r) => r.c.items[0].poNumber), ['LATE', 'SOON', 'LATER', 'NOETA']);
  assert.equal(p.late, 1);
  assert.equal(p.rows[0].tone, 'bad');
  assert.deepEqual(p.rows[1].main, { text: 'Arrives {date} · in {n} days', vars: { date: '2026-12-12', n: 2 } });
});

test('a row\'s goods merge by name across its POs, biggest first', () => {
  const goods: Record<string, { name: string; qty: number; unit: string | null }[]> = {
    'po-A': [{ name: 'Inverter 10kW', qty: 5, unit: 'pcs' }, { name: 'Battery 5kWh', qty: 2, unit: 'pcs' }],
    'po-B': [{ name: 'Battery 5kWh', qty: 8, unit: 'pcs' }],
  };
  const p = summariseProgress({
    today: TODAY,
    goodsOf: (id) => goods[id] ?? [],
    items: [
      item('A', 'Kstar', { doc_number: 'BL9', updated_at: '2026-12-03T02:00:00Z' }),
      item('B', 'Kstar', { doc_number: 'BL9', updated_at: '2026-12-08T09:00:00Z' }),
    ],
  });
  assert.deepEqual(p.rows[0].goods, [
    { name: 'Battery 5kWh', qty: 10, unit: 'pcs' },
    { name: 'Inverter 10kW', qty: 5, unit: 'pcs' },
  ]);
  assert.equal(p.rows[0].updatedAt, '2026-12-08T09:00:00Z', 'the newest change of any member');
});

test('mergeGoods never adds two units together', () => {
  assert.deepEqual(mergeGoods([[{ name: 'Cable', qty: 100, unit: 'm' }], [{ name: 'Cable', qty: 2, unit: 'roll' }]]).length, 2);
});

test('deliveries of the last 30 days stay on the card, by delivered_at or by the PO receipt, newest first', () => {
  const p = summariseProgress({
    today: '2026-12-23',
    goodsOf: (id) => (id === 'po-P16' ? [{ name: 'SE2100', qty: 250, unit: 'unit' }] : id === 'po-P19' ? [{ name: 'SE2100', qty: 50, unit: 'unit' }] : []),
    items: [
      item('P20', 'Kstar', { doc_number: 'BL9', atd: '2026-12-22', eta: '2026-12-26' }),
      item('P16', 'Kstar', { doc_number: 'BL7', atd: '2026-12-01', delivered_at: '2026-12-21' }),
      item('P19', 'Kstar', { doc_number: 'BL7', atd: '2026-12-01', delivered_at: '2026-12-21' }),
      item('EB', 'Kstar', { atd: '2026-12-01', delivered_at: '2026-12-19' }),
      item('P17', 'Deye', { atd: '2026-12-01' }, '2026-12-22'),          // received, no delivered_at
      item('OLD', 'Deye', { atd: '2026-10-01', delivered_at: '2026-11-01' }), // outside the window
    ],
  });
  assert.equal(p.rows.length, 1);
  assert.equal(p.deliveredPos, 4);
  assert.deepEqual(p.delivered.map((d) => [d.c.items.map((i) => i.poNumber).sort().join('+'), d.on]),
    [['P17', '2026-12-22'], ['P16+P19', '2026-12-21'], ['EB', '2026-12-19']]);
  assert.deepEqual(p.delivered[1].goods, [{ name: 'SE2100', qty: 300, unit: 'unit' }]);
});
