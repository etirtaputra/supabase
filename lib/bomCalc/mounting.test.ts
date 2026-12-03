/**
 * The C&I mounting (lib/bomCalc/mounting.ts) against the engineers' own
 * 'Mounting' sheet — the block "Bedasarkan gambar R2" (rows 71–91) of the
 * Hon Chuan R2 workbook. That sheet was copied in from another job (roofs FCW
 * and WRM, a 1,134 mm-wide module, a stock count of 6 April); its method is
 * the company's, so its numbers pin the rules here. Never change a number to
 * make a build pass.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestRailPieces, calculateMounting, newMountingDoc, newMountingSet, mountingValues, type MountingArray, type MountingDoc } from './mounting.ts';
import { computeBomCalc, newBomCalcDoc } from './index.ts';
import { linkedRow } from './template.ts';
import { honChuanR2Example } from './examples.ts';
import { moduleSize } from './specs.ts';
import type { DcResult, ModuleSpec } from './dc.ts';

// Row 74: the rail lengths on the shelf, F74:M74.
const SHELF = [4.85, 2.2, 3.6, 1.1, 2.4, 3.8, 0.6, 0.5];
// The sheet only uses the module's width (D: 1134 × C); 2278 × 1134 is that module family.
const MODULE: ModuleSpec = { model: 'sheet module', wp: 0, vocV: 0, vmpV: 0, iscA: 0, impA: 0, tempCoeffVocPct: null, maxSystemV: null, lengthMm: 2278, widthMm: 1134, frameMm: 30 };
const dcWith = (modules: number, roofs: DcResult['roofs'] = []) => ({ modules, roofs } as unknown as DcResult);

function sheetR2(typed: boolean): MountingDoc {
  const doc = newMountingDoc();
  // FCW: 2 rails a row, purlins 1.1 m (W75 = N75/1.1). WRM: 3 rails a row (E83 = 47 × 3), purlins 1.65 m (W83 = N83/1.65).
  doc.sets = [
    { ...newMountingSet('fcw'), label: 'FCW', supportName: 'L-feet kit', railName: 'Y-38', railsPerRow: 2, supportSpacingM: 1.1, stockLengthsM: SHELF, clampFrameMm: 30 },
    { ...newMountingSet('wrm'), label: 'WRM', supportName: 'L-feet kit', railName: 'Y-38', railsPerRow: 3, supportSpacingM: 1.65, stockLengthsM: SHELF, clampFrameMm: 30 },
  ];
  const arr = (id: string, label: string, setId: string, rows: number, n: number, pieces: number[]): MountingArray =>
    ({ id, label, roofId: null, setId, rows, modulesPerRow: n, railPiecesM: typed ? pieces : null });
  doc.arrays = [
    arr('a75', 'Atap FCW Barat', 'fcw', 17, 13, [4.85, 4.85, 4.85, 1.1]),   // row 75
    arr('a76', 'Atap FCW Barat', 'fcw', 1, 12, [4.85, 4.85, 4.85]),         // row 76
    arr('a78', 'Atap FCW Timur', 'fcw', 18, 13, [4.85, 4.85, 4.85, 1.1]),   // row 78
    arr('a79', 'Atap FCW Timur', 'fcw', 18, 13, [4.85, 4.85, 4.85, 1.1]),   // row 79
    arr('a83', 'Atap WRM barat', 'wrm', 47, 12, [4.85, 4.85, 4.85, 0.6]),   // row 83
    arr('a86', 'Atap WRM Timur', 'wrm', 47, 8, [4.85, 4.85, 0.6]),          // row 86
  ];
  doc.settings = { railSparePct: 0, partsSparePct: 0 };
  return doc;
}

test("the sheet's own rail pieces give the sheet's totals, part by part (row 89)", () => {
  const r = calculateMounting(sheetR2(true), { module: MODULE, dc: dcWith(1641), roofs: [] });
  assert.equal(r.modules, 1641);                                   // Σ X75:X86
  assert.equal(r.lines, 390);
  assert.equal(r.needed.railPieces['mnt.rail.4850'], 1029);        // AC89
  assert.equal(r.needed.railPieces['mnt.rail.1100'], 106);         // AF89
  assert.equal(r.needed.railPieces['mnt.rail.600'], 282);          // AI89
  assert.equal(r.needed.endClamps, 780);                           // AK89 EC30
  assert.equal(r.needed.midClamps, 3832);                          // AL89 MC30
  assert.equal(r.needed.splices, 1027);                            // AM89
  assert.equal(r.needed.supports, 4015);                           // AN89 L-feet
  assert.equal(r.needed.groundClips, 3832);                        // AO89
  assert.equal(r.needed.groundLugs, 390);                          // AP89
  assert.equal(r.needed.cableClips, 2233);                         // AQ89
  // D75: (1134 × 13 + 18 × 12 + 30 × 2 + 100) / 1000
  assert.equal(r.arrays[0].needM, 15.118);
  assert.equal(r.checks.filter((c) => c.level !== 'ok').length, 0, r.checks.map((c) => c.message).join(' | '));
});

test('best fit: the fewest pieces, then the shortest line', () => {
  assert.deepEqual(bestRailPieces(13.966, SHELF), [4.85, 4.85, 4.85]);          // the sheet's choice for 12 modules
  assert.deepEqual(bestRailPieces(15.118, SHELF), [4.85, 4.85, 4.85, 0.6]);     // 15.15 m; the sheet laid 15.65 (+1.1)
  assert.deepEqual(bestRailPieces(9.358, SHELF), [4.85, 4.85]);                 // 8 modules: 9.70 m; the sheet laid 10.30 (+0.6)
  assert.deepEqual(bestRailPieces(10.51, SHELF), [4.85, 3.6, 2.2]);             // 9 modules: 10.65 m
  assert.deepEqual(bestRailPieces(4.0, [4.85]), [4.85]);
  assert.deepEqual(bestRailPieces(5, []), []);

  const r = calculateMounting(sheetR2(false), { module: MODULE, dc: dcWith(1641), roofs: [] });
  // On best fit: FCW's 106 tails are 0.6 m, not 1.1 m; WRM's 282 lines drop their 0.6 m tail and its splice.
  assert.equal(r.needed.railPieces['mnt.rail.1100'] ?? 0, 0);
  assert.equal(r.needed.railPieces['mnt.rail.600'], 106);
  assert.equal(r.needed.railPieces['mnt.rail.4850'], 1029);
  assert.equal(r.needed.splices, 1027 - 282);
});

test('a typed rail too short is an error; one far longer than the best fit is a warning', () => {
  const doc = sheetR2(true);
  // The R0 block of the same sheet, row 15: 9 modules on 4.85 + 4.85 + 2.2 + 0.6 = 12.5 m, best fit 10.65 m.
  doc.arrays = [{ id: 'r0', label: 'Atap WRM Timur (R0)', roofId: null, setId: 'wrm', rows: 47, modulesPerRow: 9, railPiecesM: [4.85, 4.85, 2.2, 0.6] }];
  let r = calculateMounting(doc, { module: MODULE, dc: dcWith(423), roofs: [] });
  assert.ok(r.checks.some((c) => c.level === 'warn' && /1\.85 m more rail a line than the best fit/.test(c.message) && /141 lines/.test(c.message)), r.checks.map((c) => c.message).join(' | '));
  doc.arrays[0].railPiecesM = [4.85, 4.85];
  r = calculateMounting(doc, { module: MODULE, dc: dcWith(423), roofs: [] });
  assert.ok(r.checks.some((c) => c.level === 'error' && /9\.7 m a line; 9 modules need 10\.51 m/.test(c.message)));
});

test('the mounting must carry the strings: in total and roof by roof', () => {
  const doc = sheetR2(true);
  doc.arrays[0].roofId = 'fcwb';
  doc.arrays[1].roofId = 'fcwb';
  const roofs = [{ id: 'fcwb', label: 'Atap FCW Barat', size: 4, modules: 240, cableM: 0, vdPct: null, connectorPairs: 0 }] as DcResult['roofs'];
  const r = calculateMounting(doc, { module: MODULE, dc: dcWith(1640, roofs), roofs: [] });
  assert.ok(r.checks.some((c) => c.level === 'error' && c.where === 'Mounting vs strings' && /1641 modules; the strings are made of 1640/.test(c.message)));
  assert.ok(r.checks.some((c) => c.level === 'error' && c.where === 'Atap FCW Barat' && /233 modules mounted on this roof; its strings on the DC tab hold 240/.test(c.message)));
});

test('what cannot be guessed is asked for: module size, purlin spacing, the clamp that fits', () => {
  const doc = sheetR2(false);
  doc.sets[0].supportSpacingM = 0;
  const r = calculateMounting(doc, { module: { ...MODULE, lengthMm: null, widthMm: null, frameMm: 33 }, dc: dcWith(1641), roofs: [] });
  assert.ok(r.checks.some((c) => c.level === 'error' && /has no size/.test(c.message)));
  assert.ok(r.checks.some((c) => c.level === 'error' && c.where === 'FCW' && /purlin or rib spacing/.test(c.message)));
  assert.ok(r.checks.some((c) => c.level === 'error' && /Clamps for a 30 mm frame; .* 33 mm frame/.test(c.message)));
});

test('spares go on the totals, rounded up; the values a BOM row reads are what is bought', () => {
  const doc = sheetR2(true);
  doc.settings = { railSparePct: 1, partsSparePct: 3 };
  const r = calculateMounting(doc, { module: MODULE, dc: dcWith(1641), roofs: [] });
  assert.equal(r.bought.railPieces['mnt.rail.4850'], 1029 + 11);   // ROUNDUP(10.29)
  assert.equal(r.bought.supports, 4015 + 121);                     // ROUNDUP(120.45)
  assert.equal(r.bought.endClamps, 780 + 24);
  const v = mountingValues(doc, r);
  assert.equal(v['mnt.supports'], r.bought.supports);
  assert.equal(v['mnt.set.fcw.supports'] + v['mnt.set.wrm.supports'] >= r.bought.supports, true);
  assert.equal(v['mnt.rail.m'], Math.round((1040 * 4.85 + 108 * 1.1 + 285 * 0.6) * 1000) / 1000);
});

test('in a calculation: keys, explanations, the missing-row check and the kit priced twice', () => {
  const doc = newBomCalcDoc();
  doc.module = { ...doc.module, model: 'M', wp: 600, lengthMm: 2278, widthMm: 1134, frameMm: 30 };
  doc.inverterGroups = [{ id: 'g', label: 'G', componentId: null, count: 1, stringsEach: 2, modulesPerString: 13,
    inverter: { model: 'I', acKw: 15, acVoltageV: 400, acCurrentA: null, maxDcV: 1100, mpptMinV: null, mpptMaxV: null, mppts: null, stringsPerMppt: null, maxIscPerMpptA: null } }];
  doc.mounting = { ...sheetR2(false), arrays: [{ id: 'x', label: 'Roof A', roofId: null, setId: 'fcw', rows: 2, modulesPerRow: 13, railPiecesM: null }] };
  let res = computeBomCalc(doc);
  assert.equal(res.values['mnt.modules'], 26);
  assert.equal(res.values['mnt.rail.4850'], 12);                   // 4 lines × 3
  assert.equal(res.values['mnt.rail.600'], 4);
  // The standard template sells the mounting as a kit per Wp, so the parts are not "missing rows".
  assert.ok(!res.checks.some((c) => /no BOM row takes it/.test(c.message) && /rail|clamp|L-feet/i.test(c.where)));
  // Price the kit AND a part: priced twice.
  doc.rows = doc.rows.map((r) => (r.category === 'mounting' ? { ...r, cost: 300 } : r));
  doc.rows.push({ ...linkedRow('mounting', 'Mid clamp 30 mm', 'pcs', 'mnt.midClamps'), cost: 15_000 });
  res = computeBomCalc(doc);
  assert.ok(res.checks.some((c) => c.where === 'Mounting' && /Priced twice/.test(c.message)));
  // Without the kit row, the unpriced parts are flagged as missing rows.
  doc.rows = doc.rows.filter((r) => !(r.category === 'mounting' && r.qty.mode === 'link' && r.qty.key === 'pv.wp'));
  res = computeBomCalc(doc);
  assert.ok(res.checks.some((c) => c.where === 'End clamps' && /no BOM row takes it/.test(c.message)));
});

test('module size from the catalogue text; the Hon Chuan example carries the Trina 725 size', () => {
  assert.deepEqual(moduleSize('2384 x 1303 x 33'), { lengthMm: 2384, widthMm: 1303, frameMm: 33 });
  assert.deepEqual(moduleSize('1134×2278'), { lengthMm: 2278, widthMm: 1134, frameMm: null });
  assert.deepEqual(moduleSize(undefined), { lengthMm: null, widthMm: null, frameMm: null });
  const hc = honChuanR2Example();
  assert.equal(hc.module.widthMm, 1303);
  assert.equal(hc.module.frameMm, 33);
});
