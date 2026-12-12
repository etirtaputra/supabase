/**
 * Model first (owner, 2026-12-10): the pick fills the calculator, an engineer
 * value is marked and kept beside the catalogue's, cable values come from the
 * catalogue with IEC 60228 only as the fallback, and a per-MPPT strings list
 * ("4/5/5/4/5/5") is read as a list.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateDc, inverterStringCap, spreadStrings, pvR20, pvAmpacity, type InverterSpec, type ModuleSpec, type InverterGroup, type RoofRun } from './dc.ts';
import { calculateAc, segmentR20, ampacitySource, segmentCatalogue, type AcSegment } from './ac.ts';
import { inverterFromSpecs, specCounts, cableFromSpecs, cableSizeFromName, calcReadiness, readinessLine } from './specs.ts';
import { cableTypeFromName, pvResistance, acResistance } from './cables.ts';
import { overrides, catalogueChanges, refreshFromCatalogue, overrideChecks, sameValue, MODULE_FIELDS, INVERTER_FIELDS } from './catalogue.ts';
import { computeBomCalc, newBomCalcDoc } from './index.ts';

const TRINA_725: ModuleSpec = { model: 'TRINA TSM-725NEG21C.20', wp: 725, vocV: 49.6, vmpV: 41.5, iscA: 18.54, impA: 17.47, tempCoeffVocPct: -0.24, maxSystemV: 1500 };

// The Huawei as it stands in the catalogue (2026-12-10): strings_per_mppt "4/5/5/4/5/5", 6 MPPTs.
const HUAWEI_SPECS = { rated_output_power_kw: 300, nominal_ac_voltage_vac: '800', max_output_current_a: 238.2, pv_max_voltage_vdc: 1500,
  pv_mppt_voltage_range_vdc: '500–1500', no_of_mppts: 6, strings_per_mppt: '4/5/5/4/5/5', max_short_circuit_current_per_mppt_a: 120 };

test('specCounts reads a per-MPPT list; a single number is not a list', () => {
  assert.deepEqual(specCounts('4/5/5/4/5/5'), [4, 5, 5, 4, 5, 5]);
  assert.deepEqual(specCounts('2 / 2 / 3'), [2, 2, 3]);
  assert.deepEqual(specCounts([3, 3]), [3, 3]);
  assert.equal(specCounts('5'), null);
  assert.equal(specCounts(5), null);
  assert.equal(specCounts('200-1000'), null, 'a range is not a list');
});

test('Huawei SUN2000-330KTL-H1 takes 28 strings, not 24', () => {
  const inv = inverterFromSpecs('HUAWEI SUN2000-330KTL-H1', HUAWEI_SPECS);
  assert.deepEqual(inv.stringsPerMpptList, [4, 5, 5, 4, 5, 5]);
  assert.equal(inv.mppts, 6);
  assert.equal(inv.stringsPerMppt, 5);
  assert.equal(inverterStringCap(inv), 28);
  const g = (n: number): InverterGroup[] => [{ id: 'g', label: 'INV', inverter: inv, count: 1, stringsEach: n, modulesPerString: 27 }];
  const at28 = calculateDc(TRINA_725, g(28), [], {});
  assert.ok(!at28.checks.some((c) => c.level === 'error' && /strings per inverter/.test(c.message)), '28 fits');
  assert.ok(at28.checks.some((c) => c.level === 'ok' && /28 strings fit 4\/5\/5\/4\/5\/5 per MPPT: 4\/5\/5\/4\/5\/5/.test(c.message)));
  const at29 = calculateDc(TRINA_725, g(29), [], {});
  assert.ok(at29.checks.some((c) => c.level === 'error' && /29 strings per inverter, but .* takes 28 \(4\/5\/5\/4\/5\/5 per MPPT\)/.test(c.message)));
});

test('the per-MPPT current check uses each input count', () => {
  const inv = { ...inverterFromSpecs('HUAWEI SUN2000-330KTL-H1', HUAWEI_SPECS), maxIscPerMpptA: 80 };
  // 5 strings × 18.54 A = 92.7 A on the 5-input MPPTs: above 80 A.
  const res = calculateDc(TRINA_725, [{ id: 'g', label: 'INV', inverter: inv, count: 1, stringsEach: 28, modulesPerString: 27 }], [], {});
  assert.ok(res.checks.some((c) => c.level === 'error' && /^5 strings on one MPPT carry 92\.7 A/.test(c.message)));
  // 24 strings spread 4 each: 74.2 A, within 80 A.
  const ok = calculateDc(TRINA_725, [{ id: 'g', label: 'INV', inverter: inv, count: 1, stringsEach: 24, modulesPerString: 27 }], [], {});
  assert.ok(!ok.checks.some((c) => /on one MPPT carry/.test(c.message)));
});

test('spreadStrings fills the MPPTs evenly within each count', () => {
  assert.deepEqual(spreadStrings(26, [4, 5, 5, 4, 5, 5]), { perMppt: [4, 5, 5, 4, 4, 4], left: 0 });
  assert.deepEqual(spreadStrings(30, [4, 5, 5, 4, 5, 5]).left, 2);
});

test('a list longer or shorter than the MPPT count is warned, the list is used', () => {
  const inv = { ...inverterFromSpecs('X', HUAWEI_SPECS), mppts: 5 };
  const res = calculateDc(TRINA_725, [{ id: 'g', label: 'INV', inverter: inv, count: 1, stringsEach: 28, modulesPerString: 27 }], [], {});
  assert.ok(res.checks.some((c) => c.level === 'warn' && /lists strings for 6 MPPTs/.test(c.message)));
});

test('an inverter without a list keeps MPPT × strings per MPPT', () => {
  const inv = inverterFromSpecs('SNV', { no_of_mppts: '4', strings_per_mppt: '3' });
  assert.equal(inv.stringsPerMpptList, null);
  assert.equal(inverterStringCap(inv), 12);
});

// ── Cables ──
const JEMBO_6 = cableFromSpecs('c6', 'JEMBO H1Z2Z2-K 1x6mm', {
  ampacity_free_air_60c_a: 70, ampacity_on_surface_60c_a: 67, outer_diameter_mm: 6.3,
  conductor_resistance_20c_ohm_per_km: 3.39, weight_kg_per_km: 76, cable_cross_section_mm2: 6,
});

test('cable values come from the catalogue keys', () => {
  assert.deepEqual(
    { s: JEMBO_6.sizeMm2, a: JEMBO_6.ampacityAirA, f: JEMBO_6.ampacitySurfaceA, od: JEMBO_6.odMm, r: JEMBO_6.r20OhmKm, w: JEMBO_6.weightKgKm },
    { s: 6, a: 70, f: 67, od: 6.3, r: 3.39, w: 76 });
  assert.deepEqual(cableSizeFromName('JEMBO Kabel NYY 3 x 4 mm²'), { cores: 3, sizeMm2: 4 });
  assert.deepEqual(cableSizeFromName('JEMBO Kabel NYA 95 mm² (Kuning Hijau)'), { cores: null, sizeMm2: 95 });
  assert.deepEqual(cableSizeFromName('SLOCABLE Kabel H1Z2Z2-K 1 x 6mm'), { cores: 1, sizeMm2: 6 });
  assert.equal(cableTypeFromName('KMI Kabel NA2XY 1 x 240 mm²'), 'NA2XY');
  assert.equal(cableFromSpecs('x', 'JEMBO Kabel N2XY 1 x 300 mm²', {}).sizeMm2, 300);
  assert.equal(cableTypeFromName('JEMBO Kabel N2XY 1 x 300 mm²'), 'N2XY');
  assert.equal(cableTypeFromName('JEMBO Kabel NYY 3 x 4 mm²'), 'NYY');
});

test('PV cable: catalogue first, IEC 60228 only when the key is missing, engineer over both', () => {
  assert.deepEqual(pvR20(6, { pvCables: { 6: JEMBO_6 } }), { r: 3.39, source: 'catalogue' });
  assert.deepEqual(pvR20(6, {}), { r: pvResistance(6), source: 'iec' });
  assert.deepEqual(pvR20(6, { pvCables: { 6: { ...JEMBO_6, r20OhmKm: null } } }), { r: pvResistance(6), source: 'iec' });
  assert.deepEqual(pvR20(6, { pvCables: { 6: JEMBO_6 }, pvCableOverrides: { 6: { r20OhmKm: 3.3 } } }), { r: 3.3, source: 'engineer' });
  assert.deepEqual(pvAmpacity(6, { pvCables: { 6: JEMBO_6 } }), { a: 67, source: 'catalogue' });
  assert.deepEqual(pvAmpacity(6, { pvCables: { 6: JEMBO_6 }, pvLaying: 'air' }), { a: 70, source: 'catalogue' });
  assert.deepEqual(pvAmpacity(6, {}), { a: null, source: 'missing' });
});

test('the string cable rating is checked against 1.25 × Isc', () => {
  const inv = inverterFromSpecs('H', HUAWEI_SPECS);
  const roofs: RoofRun[] = [{ id: 'r', label: 'R1', strings: 2, modulesPerString: 27, distanceM: 20, runM: 40, size: 6 }];
  const groups: InverterGroup[] = [{ id: 'g', label: 'INV', inverter: inv, count: 1, stringsEach: 2, modulesPerString: 27 }];
  const weak = { ...JEMBO_6, ampacitySurfaceA: 20 };
  const res = calculateDc(TRINA_725, groups, roofs, { pvCables: { 6: weak } });
  assert.ok(res.checks.some((c) => c.level === 'error' && /rated 20 A \(catalogue, on a surface\) — below the 23\.17 A/.test(c.message)));
  const ok = calculateDc(TRINA_725, groups, roofs, { pvCables: { 6: JEMBO_6 } });
  assert.ok(!ok.checks.some((c) => /below the .* A a string needs/.test(c.message)));
});

const seg = (p: Partial<AcSegment> = {}): AcSegment => ({
  id: 's', label: 'Inverter → panel', circuits: 1, lengthM: 50, tailM: 0, currentA: 100, voltageV: 400, powerFactor: 1,
  cableType: 'N2XY', sizeMm2: 300, runs: 1, neutrals: 0, ampacityA: null, k1: 1, k2: 1, k3: 1, pe: null, reactanceOhmKm: 0.08, ...p,
});

test('AC segment: resistance from the catalogue, else IEC 60228; the source is reported', () => {
  const cat = cableFromSpecs('n300', 'JEMBO Kabel N2XY 1 x 300 mm²', { conductor_resistance_20c_ohm_per_km: 0.0601, ampacity_on_surface_60c_a: 560 });
  assert.deepEqual(segmentR20(seg({ cat })), { r: 0.0601, source: 'catalogue' });
  assert.equal(segmentR20(seg()).source, 'iec');
  assert.equal(segmentR20(seg()).r, acResistance('cu', 300, 20));
  assert.deepEqual(segmentR20(seg({ cat, r20OhmKm: 0.06 })), { r: 0.06, source: 'engineer' });
  // A catalogue cable of another size is not used.
  assert.equal(segmentCatalogue(cat, 'N2XY', 240), null);
  const res = calculateAc([seg({ cat, sizeMm2: 240 })], {});
  assert.ok(res.checks.some((c) => /is not N2XY 240|values are not used/.test(c.message)));
});

test('AC segment rating: catalogue when it equals the catalogue, else engineer', () => {
  const cat = cableFromSpecs('n300', 'JEMBO Kabel N2XY 1 x 300 mm²', { ampacity_on_surface_60c_a: 560, ampacity_free_air_60c_a: 600 });
  assert.equal(ampacitySource(seg({ cat, ampacityA: 560 })), 'catalogue');
  assert.equal(ampacitySource(seg({ cat, ampacityA: 600, laying: 'air' })), 'catalogue');
  assert.equal(ampacitySource(seg({ cat, ampacityA: 500 })), 'engineer');
  assert.equal(ampacitySource(seg({ ampacityA: null })), 'missing');
});

test('AC cable: the 30 °C in-air rating stands in when no 60 °C rating is there (owner, 2026-12-12)', () => {
  // KMI NYY 1 x 240: 625 A in air, 525 A in ground, 30 °C ambient.
  const kmi = cableFromSpecs('k240', 'KMI Kabel NYY 1 x 240 mm²', { ampacity_in_air_a: 625, ampacity_in_ground_a: 525, ampacity_reference_ambient_c: 30 });
  assert.equal(kmi.ampacitySurfaceA, 625);
  assert.equal(kmi.ampacityAirA, 625);
  assert.equal(ampacitySource(seg({ cat: kmi, cableType: 'NYY', sizeMm2: 240, ampacityA: 625 })), 'catalogue');
  // The k-factors derate it: 2 runs × 625 × 0.8 = 1000 A.
  const res = calculateAc([seg({ cat: kmi, cableType: 'NYY', sizeMm2: 240, runs: 2, ampacityA: 625, k1: 0.8, currentA: 700 })], {});
  assert.equal(res.segments[0].capacityA, 1000);
  // A 60 °C rating, when the catalogue has one, still comes first.
  const both = cableFromSpecs('n', 'X N2XY 1 x 300 mm²', { ampacity_on_surface_60c_a: 560, ampacity_in_air_a: 700 });
  assert.equal(both.ampacitySurfaceA, 560);
  assert.equal(both.ampacityAirA, 700);
  // Readiness no longer asks for a 60 °C rating when the in-air rating is there.
  assert.ok(!calcReadiness('ac_cable', { ampacity_in_air_a: 625 }).weak.some((w) => w.key === 'ampacity_on_surface_60c_a'));
  // The in-ground rating and an unnamed rating are not read as a laying.
  assert.equal(cableFromSpecs('g', 'X NYY 1 x 240 mm²', { ampacity_in_ground_a: 525, ampacity_a: 500 }).ampacitySurfaceA, null);
});

test('the old IEC path gives the same voltage drop as before', () => {
  // r20 × (1 + α·(90 − 20)) for XLPE copper is what acResistance(cu, size, 90) gives.
  const r90 = acResistance('cu', 300, 90) as number;
  const r20 = acResistance('cu', 300, 20) as number;
  assert.ok(Math.abs(r20 * (1 + 0.00393 * 70) - r90) < 1e-9);
});

// ── Catalogue snapshot and overrides ──
test('overrides list the fields typed over the catalogue, with both values', () => {
  const snap = { ...TRINA_725 };
  assert.deepEqual(overrides(TRINA_725, snap, MODULE_FIELDS), []);
  const o = overrides({ ...TRINA_725, vocV: 50 }, snap, MODULE_FIELDS);
  assert.deepEqual(o.map((x) => [x.key, x.value, x.catalogue]), [['vocV', 50, 49.6]]);
  assert.deepEqual(overrides(TRINA_725, null, MODULE_FIELDS), [], 'no pick, no overrides');
  const msg = overrideChecks('TRINA', o)[0];
  assert.equal(msg.level, 'ok');
  assert.match(msg.message, /Engineer value for Voc: 50 V \(catalogue 49\.6 V\)/);
});

test('a list override is compared element by element', () => {
  const inv = inverterFromSpecs('H', HUAWEI_SPECS);
  assert.deepEqual(overrides(inv, { ...inv }, INVERTER_FIELDS), []);
  const o = overrides<InverterSpec>({ ...inv, stringsPerMpptList: [5, 5, 5, 5, 5, 5] }, inv, INVERTER_FIELDS);
  assert.deepEqual(o.map((x) => x.key), ['stringsPerMpptList']);
  assert.ok(sameValue(null, undefined));
  assert.ok(!sameValue([4, 5], [4, 6]));
});

test('a catalogue correction refreshes the untouched fields and keeps the overrides', () => {
  const snap = { ...TRINA_725 };
  const current = { ...TRINA_725, vocV: 50 };              // engineer override
  const fresh = { ...TRINA_725, vocV: 49.7, iscA: 18.6 };   // catalogue corrected
  assert.deepEqual(catalogueChanges(snap, fresh, MODULE_FIELDS).map((c) => c.key), ['vocV', 'iscA']);
  const r = refreshFromCatalogue(current, snap, fresh, MODULE_FIELDS);
  assert.equal(r.values.iscA, 18.6);
  assert.ok(!('vocV' in r.values), 'the override stays');
  assert.equal(r.snapshot, fresh);
});

test('computeBomCalc lists engineer overrides among the checks', () => {
  const doc = newBomCalcDoc();
  doc.module = { ...TRINA_725, componentId: 'm', catalogue: { ...TRINA_725, wp: 720 } };
  const res = computeBomCalc(doc);
  assert.ok(res.checks.some((c) => c.level === 'ok' && /Engineer value for Wp: 725 \(catalogue 720\)/.test(c.message)));
});

// ── Readiness ──
test('readiness names the missing keys', () => {
  const r = calcReadiness('on_grid_inverter', { pv_max_voltage_vdc: 1100, nominal_ac_voltage_vac: 400 });
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ['rated_output_power_kw']);
  assert.equal(readinessLine(r), 'not ready: rated_output_power_kw missing');
  const ok = calcReadiness('on_grid_inverter', HUAWEI_SPECS);
  assert.equal(ok.ready, true);
  assert.ok(!calcReadiness('on_grid_inverter', { ...HUAWEI_SPECS, max_short_circuit_current_per_mppt_a: null, max_input_current_per_mppt_a: 65 }).weak.some((w) => w.key === 'max_short_circuit_current_per_mppt_a'), 'the current per MPPT is enough');
  const cable = calcReadiness('pv_cable', { ampacity_free_air_60c_a: 70 });
  assert.ok(cable.weak.some((w) => w.key === 'outer_diameter_mm'));
  assert.ok(!cable.weak.some((w) => w.key === 'ampacity_on_surface_60c_a'));
});
