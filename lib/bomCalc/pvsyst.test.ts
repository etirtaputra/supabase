/**
 * PVsyst against the calculation (lib/bomCalc/pvsyst), on the real pair the
 * owner's engineers produced: the Hon Chuan R2 BOM and the PVsyst R1 report
 * simulated the same day (2026-12-02). The quantities agree; what PVsyst
 * assumes about the cables does not.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example, HON_CHUAN_PVSYST_R1 } from './examples.ts';
import { coercePvsyst, crossCheckPvsyst, designLosses, sameModel } from './pvsyst.ts';

const pvChecks = (over: Partial<typeof HON_CHUAN_PVSYST_R1> = {}) => {
  const doc = honChuanR2Example();
  doc.pvsyst = { ...doc.pvsyst!, report: { ...HON_CHUAN_PVSYST_R1, ...over } };
  return computeBomCalc(doc).checks.filter((c) => c.where === 'PVsyst');
};

test('Hon Chuan: the plant agrees — modules, module, inverters, strings, transformer', () => {
  const ok = pvChecks().filter((c) => c.level === 'ok').map((c) => c.message);
  for (const m of ['4,860 modules in both.', 'Module TSM-NEG-21C-20-725 in both.', '9 inverters in both.', '180 strings in both.', 'Transformer: PVsyst 3.47 MVA, BOM 3,500 kVA.']) assert.ok(ok.includes(m), m);
  assert.equal(pvChecks().filter((c) => c.level === 'error').length, 0);
});

test('Hon Chuan: what PVsyst assumes about the cables is not what the BOM buys', () => {
  const warn = pvChecks().filter((c) => c.level === 'warn').map((c) => c.message);
  assert.equal(warn.length, 4, warn.join('\n'));
  assert.ok(warn.some((m) => /1\.5 % DC wiring loss at STC; the cables designed here drop 2\.1 %/.test(m)));
  assert.ok(warn.some((m) => /AC wiring loss is 0\.03 % at STC; .*2\.11 % at full output\. PVsyst models 3 m .* about 191 m/.test(m)));
  assert.ok(warn.some((m) => /inverter cable is 150 mm²; the BOM buys NYY 185 mm²/.test(m)));
  assert.ok(warn.some((m) => /MV cable: 25 mm² in PVsyst, 50 mm² in the BOM; 20 m in PVsyst, 26 m in the BOM/.test(m)));
  const doc = honChuanR2Example();
  const r = computeBomCalc(doc);
  const d = designLosses(doc, r.dc, r.ac);
  assert.ok(Math.abs((d.dcPct as number) - 2.1) < 0.01, `string-weighted DC drop ${d.dcPct}`);
  // Submitted R2 adds 20 m SSB → transformer to the feeder route (was 170.75 m, 2.41 %).
  assert.equal(d.acLvRouteM, 190.75, 'worst inverter branch 11.75 m + the 159 m feeder + 20 m SSB → transformer');
});

test('a quantity that differs from PVsyst is an error', () => {
  const msg = (o: Partial<typeof HON_CHUAN_PVSYST_R1>) => pvChecks(o).filter((c) => c.level === 'error').map((c) => c.message).join(' | ');
  assert.match(msg({ modulesTotal: 4840 }), /PVsyst simulates 4,840 modules; this calculation has 4,860/);
  assert.match(msg({ invertersTotal: 10 }), /PVsyst has 10 inverters; this calculation has 9/);
  assert.match(msg({ arrays: HON_CHUAN_PVSYST_R1.arrays.map((a, i) => (i === 0 ? { ...a, strings: 19 } : a)) }), /PVsyst strings 179; this calculation's inverters take 180/);
  assert.match(msg({ arrays: HON_CHUAN_PVSYST_R1.arrays.map((a) => ({ ...a, modulesPerString: 26 })) }), /PVsyst strings of 26 modules; this calculation's are 27/);
  assert.match(msg({ module: { ...HON_CHUAN_PVSYST_R1.module, wp: 720 } }), /720 Wp; this calculation's is 725 Wp/);
});

test('model names match however they are written', () => {
  assert.equal(sameModel('TSM-NEG-21C-20-725', 'TRINA TSM-725NEG21C.20'), true);
  assert.equal(sameModel('SUN2000-330KTL-H1', 'SUN2000-330KTL-H1'), true);
  assert.equal(sameModel('TSM-NEG-21C-20-720', 'TRINA TSM-725NEG21C.20'), false);
  assert.equal(sameModel(null, 'x'), null);
});

test("the reader's JSON is taken defensively: decimal commas read, gaps stay empty", () => {
  const r = coercePvsyst({ modules_total: '4860', dc_wiring_loss_pct: '1,50', arrays: [{ strings: 20, modules_per_string: 27 }, { strings: 0 }], ac_line: { length_m: 'n/a' } });
  assert.equal(r.modulesTotal, 4860);
  assert.equal(r.dcWiringLossPct, 1.5);
  assert.equal(r.arrays.length, 1, 'an array with no strings is dropped');
  assert.equal(r.acLine?.lengthM, null);
  assert.equal(r.transformerMva, null);
  assert.deepEqual(coercePvsyst(null).arrays, []);
  // No report on a calculation: no PVsyst checks at all.
  const doc = honChuanR2Example(); doc.pvsyst = null;
  assert.equal(computeBomCalc(doc).checks.filter((c) => c.where === 'PVsyst').length, 0);
  assert.equal(crossCheckPvsyst(doc, computeBomCalc(doc).dc, computeBomCalc(doc).ac, coercePvsyst({})).length, 0, 'an empty report says nothing');
});
