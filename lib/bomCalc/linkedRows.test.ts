/**
 * Template rows that now read the calculation: PV grounding NYA 1×6 from the
 * module rows (Hon Chuan workbooks, 'Kabel DC': Total ARRay × 4 + 250) and the
 * MV panel and step-up transformer from the MV choice.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMountingDoc, newMountingSet, calculateMounting, mountingValues, type MountingArray } from './mounting.ts';
import { computeBomCalc, newBomCalcDoc, linkOptions } from './index.ts';
import { explainKey } from './links.ts';
import { rowQty } from './bom.ts';
import type { DcResult, ModuleSpec } from './dc.ts';

const MODULE: ModuleSpec = { model: 'm', wp: 0, vocV: 0, vmpV: 0, iscA: 0, impA: 0, tempCoeffVocPct: null, maxSystemV: null, lengthMm: 2278, widthMm: 1134, frameMm: 30 };

function mounting() {
  const doc = newMountingDoc();
  doc.sets = [
    { ...newMountingSet('a'), railsPerRow: 2, supportSpacingM: 1.1, stockLengthsM: [4.85] },
    { ...newMountingSet('b'), railsPerRow: 3, supportSpacingM: 1.65, stockLengthsM: [4.85] },
  ];
  const arr = (id: string, setId: string, rows: number, n: number): MountingArray => ({ id, label: id, roofId: null, setId, rows, modulesPerRow: n, railPiecesM: null });
  doc.arrays = [arr('x', 'a', 17, 13), arr('y', 'b', 47, 12)];
  return doc;
}

test('mnt.rows counts module rows, not rail lines', () => {
  const doc = mounting();
  const r = calculateMounting(doc, { module: MODULE, dc: { modules: 17 * 13 + 47 * 12, roofs: [] } as unknown as DcResult, roofs: [] });
  assert.equal(r.lines, 17 * 2 + 47 * 3);
  assert.equal(mountingValues(doc, r)['mnt.rows'], 64);
});

test('a new calculation links PV grounding NYA 1×6 to module rows × 4 + 250', () => {
  const doc = { ...newBomCalcDoc(), mounting: mounting() };
  const row = doc.rows.find((x) => x.description.startsWith('Grounding cable (PV) NYA 1×6'))!;
  assert.deepEqual(row.qty, { mode: 'link', key: 'mnt.rows', factor: 4, add: 250, roundUp: false });
  const res = computeBomCalc(doc);
  assert.equal(res.values['mnt.rows'], 64);
  assert.equal(rowQty(row, res.values).qty, 64 * 4 + 250);
  assert.ok(linkOptions(doc, res).some((o) => o.key === 'mnt.rows'));
  assert.equal(explainKey(doc, res.values, res.dc, res.ac, 'mnt.rows', res.raceway, res.civil, res.works, res.mounting)!.parts.length, 2);
});

test('the MV panel and transformer read 1 with an MV segment, 0 when LV only', () => {
  const doc = newBomCalcDoc();
  const rows = doc.rows.filter((x) => /^(Panel MVMDP|Transformer step-up)/.test(x.description));
  assert.equal(rows.length, 2);
  for (const r of rows) assert.deepEqual(r.qty, { mode: 'link', key: 'ac.mv', factor: 1, add: 0, roundUp: false });
  // The default MV segment has no circuits: LV only.
  assert.equal(computeBomCalc(doc).values['ac.mv'], 0);
  const mv = { ...doc, acSegments: doc.acSegments.map((s) => (s.id === 'mv' ? { ...s, circuits: 1 } : s)) };
  const res = computeBomCalc(mv);
  assert.equal(res.values['ac.mv'], 1);
  for (const r of rows) assert.equal(rowQty(r, res.values).qty, 1);
  assert.equal(explainKey(mv, res.values, res.dc, res.ac, 'ac.mv')!.value, 1);
});

test('rows left typed stay typed: NYA 1×35, RS485, AC combiner, breaker panel, termination', () => {
  const doc = newBomCalcDoc();
  for (const d of ['Grounding cable (PV) NYA 1×35', 'RS485 cable', 'AC Combiner Panel', 'Solar Service Breaker panel', 'Termination at interconnection']) {
    const rs = doc.rows.filter((x) => x.description.startsWith(d));
    assert.ok(rs.length > 0, d);
    for (const r of rs) assert.equal(r.qty.mode, 'typed', d);
  }
});
