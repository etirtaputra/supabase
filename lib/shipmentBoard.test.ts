import test from 'node:test';
import assert from 'node:assert/strict';
import { consolidate, sortBoard, type BoardItem } from './shipmentBoard.ts';
import { emptyDraft, type Shipment } from './shipments.ts';

let seq = 0;
const item = (po: string, supplier: string, over: Partial<Shipment> = {}): BoardItem => ({
  s: {
    ...emptyDraft(`po-${po}`), shipment_id: `s-${++seq}`, created_at: '2026-12-01T00:00:00Z', created_by_email: null,
    updated_at: '2026-12-01T00:00:00Z', updated_by_email: null, ...over,
  },
  poNumber: po, supplierId: supplier, supplierName: supplier,
});

test('one BL is one row, whatever else differs', () => {
  const rows = consolidate([
    item('PIO-2026021', 'Kstar', { doc_number: 'SITGSHJK123', etd: '2026-12-10' }),
    item('PIO-2026020', 'Kstar', { doc_number: 'sitg shjk 123', etd: '2026-12-11' }),
    item('PIO-2026009', 'Kstar', { doc_number: 'OTHER' }),
  ]);
  assert.equal(rows.length, 2);
  const two = rows.find((r) => r.items.length === 2)!;
  assert.deepEqual(two.items.map((i) => i.poNumber), ['PIO-2026020', 'PIO-2026021']);
  assert.equal(two.why, 'bl');
  assert.deepEqual(two.etd, { date: '2026-12-10', actual: false, mixed: true });
});

test('links chain: a BL to one PO, a container to the next', () => {
  const rows = consolidate([
    item('A', 'Kstar', { doc_number: 'BL1' }),
    item('B', 'Kstar', { doc_number: 'BL1', containers: ['TGHU 1234567'] }),
    item('C', 'Kstar', { containers: ['tghu1234567'] }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].why, 'bl');
  assert.deepEqual(rows[0].containers, ['TGHU 1234567']);
});

test('a vessel joins POs of one supplier only; two suppliers on a ship stay two rows', () => {
  const rows = consolidate([
    item('A', 'Kstar', { vessel: 'WAN HAI 316', voyage: 'S123' }),
    item('B', 'Kstar', { vessel: 'Wan Hai 316', voyage: 's123' }),
    item('C', 'Growatt', { vessel: 'WAN HAI 316', voyage: 'S123' }),
    item('D', 'Kstar', { vessel: 'WAN HAI 316', voyage: 'S999' }),
  ]);
  assert.deepEqual(rows.map((r) => r.items.map((i) => i.poNumber).join('+')), ['C', 'A+B', 'D']);
  assert.equal(rows[1].why, 'vessel');
});

test('nothing to identify yet: same supplier, mode and day loaded is "loaded together"', () => {
  const rows = consolidate([
    item('PIO-2026021', 'Kstar', { loaded_at: '2026-12-05' }),
    item('PIO-2026020', 'Kstar', { loaded_at: '2026-12-05' }),
    item('PIO-2026016', 'Kstar', { loaded_at: '2026-12-06' }),
    item('X', 'Growatt', { loaded_at: '2026-12-05' }),
    item('Y', 'Kstar', { loaded_at: '2026-12-05', mode: 'air' }),
    // One with a vessel is not guessed into a group by the date alone.
    item('Z', 'Kstar', { loaded_at: '2026-12-05', vessel: 'MSC ANNA' }),
  ]);
  const together = rows.find((r) => r.items.length === 2)!;
  assert.deepEqual(together.items.map((i) => i.poNumber), ['PIO-2026020', 'PIO-2026021']);
  assert.equal(together.why, 'loaded');
  assert.equal(rows.length, 5);
});

test('a lone shipment, and one with no date, stay alone', () => {
  const rows = consolidate([item('A', 'Kstar'), item('B', 'Kstar')]);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.why === 'single'));
});

test('dates: actual only when every member\'s happened; ETD from the BL date by sea', () => {
  const [r] = consolidate([
    item('A', 'K', { doc_number: 'BL9', doc_date: '2026-12-09', eta: '2026-12-20', loaded_at: '2026-12-05' }),
    item('B', 'K', { doc_number: 'BL9', atd: '2026-12-09', ata: '2026-12-19', loaded_at: '2026-12-05' }),
  ]);
  assert.deepEqual(r.loaded, { date: '2026-12-05', actual: true, mixed: false });
  assert.deepEqual(r.etd, { date: '2026-12-09', actual: true, mixed: false });
  assert.deepEqual(r.eta, { date: '2026-12-19', actual: false, mixed: true });
});

test('the group is as far as its slowest PO', () => {
  const [r] = consolidate([
    item('A', 'K', { doc_number: 'BL9', doc_date: '2026-12-09' }),
    item('B', 'K', { doc_number: 'BL9', loaded_at: '2026-12-05' }),
  ]);
  assert.equal(r.stage, 'loaded');
});

test('order: supplier, then loaded, ETD, ETA — empty dates last; a date column leads when asked', () => {
  const rows = consolidate([
    item('K2', 'Kstar', { loaded_at: '2026-12-06', vessel: 'V2' }),
    item('K1', 'Kstar', { loaded_at: '2026-12-05', vessel: 'V1' }),
    item('K0', 'Kstar', { vessel: 'V0', eta: '2026-12-01' }),
    item('G1', 'Growatt', { vessel: 'G', eta: '2026-12-30' }),
  ]);
  assert.deepEqual(rows.map((r) => r.items[0].poNumber), ['G1', 'K1', 'K2', 'K0']);
  assert.deepEqual(sortBoard(rows, 'eta').map((r) => r.items[0].poNumber), ['K0', 'G1', 'K1', 'K2']);
  assert.deepEqual(sortBoard(rows, 'loaded').map((r) => r.items[0].poNumber), ['K1', 'K2', 'G1', 'K0']);
});
