/** Duplicate a line (owner, 2026-12-12): the copy sits under the original, new id, same values. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dupAfter, copyBomRow, copyTray, dupLinkedRows } from './duplicate.ts';
import type { BomRow } from './bom.ts';

const row = (id: string, over: Partial<BomRow> = {}): BomRow => ({
  id, category: 'ac_dc_cable', description: 'NYY 4 x 95', unit: 'm', qty: { mode: 'link', key: 'ac.cable.NYY 95', factor: 1.05, add: 0, roundUp: true },
  cost: 120000, margin: 0.11, install: 5000, componentId: 'c1', brand: 'KMI', remarks: 'per drawing', ...over,
});

test('dupAfter: the copy goes right after the original; unknown id leaves the list', () => {
  const l = [{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 3 }];
  const out = dupAfter(l, 'b', (x) => ({ ...x, id: 'b2' }));
  assert.deepEqual(out.map((x) => x.id), ['a', 'b', 'b2', 'c']);
  assert.equal(out[2].v, 2);
  assert.equal(dupAfter(l, 'zz', (x) => x), l);
});

test('copyBomRow: keeps link mode, catalogue, brand, remarks, margin, install; drops the drawing check', () => {
  const r = row('r1', { confirmed: { by: 'Wendy', at: '2026-12-12', value: 10 }, open: true });
  const c = copyBomRow(r, 'r2');
  assert.equal(c.id, 'r2');
  assert.deepEqual(c.qty, r.qty);
  assert.equal(c.componentId, 'c1'); assert.equal(c.brand, 'KMI'); assert.equal(c.remarks, 'per drawing');
  assert.equal(c.margin, 0.11); assert.equal(c.install, 5000); assert.equal(c.open, true);
  assert.equal('confirmed' in c, false);
});

test('copyTray: new ids for the run and each cable; sources copied, not shared', () => {
  let n = 0;
  const t = { id: 't1', label: 'Roof A', lengthM: 40, size: 'auto', cables: [{ id: 'c1', label: 'DC', source: { kind: 'typed' as const, count: 4 }, odMm: 6 }] };
  const c = copyTray(t, (p) => `${p}n${n++}`);
  assert.notEqual(c.id, 't1'); assert.notEqual(c.cables[0].id, 'c1');
  assert.equal(c.lengthM, 40); assert.deepEqual(c.cables[0].source, t.cables[0].source);
  assert.notEqual(c.cables[0].source, t.cables[0].source);
});

test('dupLinkedRows: rows priced from the item are copied under them, keyed to the copy', () => {
  const rows = [row('a'), row('w', { costKey: 'works.w1.cost' }), row('b')];
  const out = dupLinkedRows(rows, 'works.w1.cost', 'works.w2.cost', () => 'new');
  assert.deepEqual(out.map((r) => r.id), ['a', 'w', 'new', 'b']);
  assert.equal(out[2].costKey, 'works.w2.cost');
  assert.equal(out[1].costKey, 'works.w1.cost');
});
