/**
 * The Hon Chuan R2 example (lib/bomCalc/examples.ts) against the workbook it
 * was translated from — "Bill of Material - Hon Chuan R2", 2026-12-02. Each
 * quantity either equals the R2 cell named beside it, or differs for the
 * reason given (an R2 error the calculator does not repeat). Never change a
 * number here to make a build pass: change the example, or say out loud that
 * the workbook changed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import { stringVdPct } from './dc.ts';

const doc = honChuanR2Example();
const res = computeBomCalc(doc);
const v = res.values;
const row = (re: RegExp) => {
  const r = doc.rows.find((x) => re.test(x.description));
  assert.ok(r, `no row matches ${re}`);
  return res.rows.find((p) => p.id === r.id)!;
};

test('Hon Chuan R2: the plant — 4,860 × 725 Wp on 9 × 330 kW, 180 strings of 27', () => {
  assert.equal(v['pv.modules'], 4860);          // BOM R2 D6
  assert.equal(res.plantWp, 3_523_500);         // BOM R2 C2
  assert.equal(v['pv.strings'], 180);           // 'Kabel DC'!B23
  assert.equal(v['inv.count'], 9);
});

test('Hon Chuan R2: DC cable — R2 except its double-counted roof and connectors', () => {
  assert.equal(v['dc.cable.4'], 20_064, "= 'Kabel DC'!I18");
  assert.equal(v['dc.cable.6'], 53_692, "'Kabel DC'!N18 is 57,652: row 16 cables Factory Timur 2's 18 strings on 6 mm² as well as on 4 mm²");
  assert.equal(v['dc.connectors.6'], 294, "= 'Kabel DC'!B29");
  assert.equal(v['dc.connectors.4'], 246, "'Kabel DC'!B25 is 540: it counts all 180 strings as 4 mm², not the 82 that are");
});

test("Hon Chuan R2: the 3.5 % rule passes Oil Grinder only on R2's module figures", () => {
  // 'Kabel DC'!L3:M3 — Impp 18.34 A, Vmpp 52.72 V (967 W a module). The Trina 725 is 41.5 V × 17.47 A.
  const r2Module = { ...doc.module, vmpV: 52.72, impA: 18.34 };
  const loop = (340 + 28) * 2;   // the calculator's loop: distance + half the run, out and back
  assert.ok((stringVdPct(r2Module, 27, 6, loop) as number) <= 3.5);
  assert.ok((stringVdPct(doc.module, 27, 6, loop) as number) > 3.5);
  assert.ok(res.checks.some((c) => c.level === 'error' && c.where === 'Atap Oil Grinder' && /above 3\.5 %/.test(c.message)));
});

test('Hon Chuan R2: AC cable equals R2, and the 4-run feeder is caught', () => {
  assert.equal(row(/inverter 330KTL to AC combiner: NYY/).qty, 336);       // 'Kabel AC'!E13
  assert.equal(row(/combiner to interconnection: NYY 1C×300/).qty, 1923);  // 'Kabel AC'!C13
  assert.equal(row(/MV transformer to cubicle/).qty, 85);                   // 'Kabel AC'!B13
  assert.equal(row(/inverter 330KTL to AC combiner: NYA/).qty, 112);       // 'Kabel AC'!K13
  assert.equal(row(/combiner to grounding rod: NYA 1×300/).qty, 325, "'Kabel AC'!G13 is 309: it measures the earth on 151 m, the phases on 159 m");
  // 4 × 587 A × 0.91 against 1.25 × 9 × 238.2 A — R2's own block still says 5 runs.
  assert.ok(res.checks.some((c) => c.level === 'error' && c.where === 'AC combiner → interconnection' && /2136\.68 A/.test(c.message) && /2679\.75 A/.test(c.message)));
});

test('Hon Chuan R2: raceway equals R2 — tray metres by size, conduit, glands', () => {
  assert.equal(v['rw.tray.50x50.m'], 747);     // 'Tray DCAC'!F50
  assert.equal(v['rw.tray.100x50.m'], 186);    // 'Tray DCAC'!F51
  const ac = doc.raceway!.trays.filter((t) => t.id.startsWith('a')).reduce((a, t) => a + t.lengthM, 0);
  assert.equal(v['rw.tray.m'] - ac, 1168);     // 'Tray DCAC'!F46, the DC trays
  assert.equal(ac, 202);                        // 'Tray DCAC'!F96, the AC trays
  assert.equal(row(/Flexible metal conduit/).qty, 934);   // 'Tray DCAC'!B121
  assert.equal(row(/Cable gland/).qty, 286);              // 'Tray DCAC'!B126
});

test('Hon Chuan R2: civil equals R2 metres; water cleaning costs its pipes once', () => {
  assert.equal(v['civil.walkway.m'], 730.23);  // 'Plumb walkw lifeline'!J67
  assert.equal(v['civil.lifeline.m'], 730.23); // J74
  assert.equal(v['civil.pipe.m'], 740.33);     // J70
  assert.equal(v['civil.pits'], 4);            // BOM R2 D71
  assert.equal(v['civil.stations'], 9);        // BOM R2 D50
  // R2 row 106 costs 740.33 m × Rp 34,829 = Rp 25.8 m: E51/C44 divided by the metres again.
  const water = row(/Water cleaning pipe/).costTotal + row(/Water pump/).costTotal;
  assert.ok(Math.abs(water - (25_336_435 + 7_525_000 + 18_225_000)) < 1, `water ${water}`);
});

test('Hon Chuan R2: the rows R2 left out of its total are in, and the permit is priced from its cost', () => {
  const others = res.rows.filter((r) => r.id !== row(/Worker insurance/).id).reduce((a, r) => a + r.total, 0);
  const ins = row(/Worker insurance/);
  assert.ok(Math.abs(ins.costTotal - 0.0013 * (others - row(/Construction All Risk/).total)) < 1, 'worker insurance = 0.13 % of every other row');
  assert.ok(ins.total > 0);
  assert.equal(row(/NIDI, SLO/).total, 28_089_887.64, 'R2 row 131 types Rp 250 m selling against a Rp 25 m cost');
  assert.equal(Math.round(res.totals.total), Math.round(res.rows.reduce((a, r) => a + r.total, 0)), 'the total is every row');
});

test('Hon Chuan R2: what the engineers still have to decide shows as checks, nothing else does', () => {
  // The PVsyst cross-check has its own test (pvsyst.test.ts).
  const warn = res.checks.filter((c) => c.level === 'warn' && c.where !== 'PVsyst').map((c) => c.where).sort();
  assert.deepEqual(warn, [
    'Access ladder',                                                          // priced, quantity blank (R2 row 108)
    'Construction All Risk (CAR) insurance incl. third-party liability',      // R2 row 124: no price
    'MV transformer → cubicle → interconnection',                             // no catalogue rating for N2XSY 50
    'Other communication and control cable, conduit and accessories',         // R2 row 93: no price
    'Temporary warehouse',                                                    // R2 row 116: no price
  ]);
  assert.equal(res.checks.filter((c) => c.level === 'error').length, 2, 'the feeder and Oil Grinder');
});
