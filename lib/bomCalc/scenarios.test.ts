/**
 * Price scenarios (lib/bomCalc/scenarios.ts) on the Hon Chuan R2 worked
 * example: margin lines like R2's margin column, scenarios priced by the
 * calculator itself, and "Use for proposal" writing the margins in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import {
  marginLines, currentMargins, priceScenario, applyScenario, inUse, nextScenario, lowest, lifetimeKwh, emptyScenarioSet,
  type MarginScenario,
} from './scenarios.ts';

const doc = honChuanR2Example();
const res = computeBomCalc(doc);
const lines = marginLines(doc, res);
const set = emptyScenarioSet();
const all = (name: string, m: number): MarginScenario => ({ id: name, name, margins: Object.fromEntries(lines.map((l) => [l.key, m])), kwhYear: 4_426_536, basis: 'p50' });

test('margin lines follow R2: a line a category at 9 %, and the rows with their own margin', () => {
  const cats = lines.filter((l) => l.kind === 'cat');
  assert.ok(cats.every((l) => l.margin === 0.09));
  assert.ok(cats.some((l) => l.category === 'modules'));
  const own = lines.filter((l) => l.kind === 'row').map((l) => [l.label.slice(0, 16), l.margin]);
  assert.deepEqual(own, [
    ['DC Combiner Pane', 0.15], ['AC Combiner Pane', 0.15], ['Solar Service Br', 0.15], ['Panel MV Cubicle', 0.15], ['Transformer step', 0.12],
  ]);
  // Every bit of material cost sits on exactly one line.
  const cost = lines.reduce((a, l) => a + l.cost, 0);
  assert.ok(Math.abs(cost - res.totals.cost) < 1, `${cost} vs ${res.totals.cost}`);
});

test('a scenario at the margins in use now prices the same as the calculation', () => {
  const now: MarginScenario = { id: 'now', name: 'Now', margins: currentMargins(lines), kwhYear: null, basis: 'p50' };
  const r = priceScenario(doc, res, now, set);
  assert.ok(Math.abs(r.total - res.totals.total) < 1);
  assert.equal(r.deltaVsNow, 0);
  assert.equal(r.rpPerKwhYear1, null, 'no energy, no Rp/kWh');
  assert.ok(inUse(lines, now));
});

test('A 10 %, B 9 %, C 8 %: each lower margin quotes less, and C is the floor', () => {
  const rs = [all('A', 0.10), all('B', 0.09), all('C', 0.08)].map((s) => priceScenario(doc, res, s, set));
  assert.ok(rs[0].total > rs[1].total && rs[1].total > rs[2].total);
  assert.equal(lowest(rs)!.id, 'C');
  // Material sell = cost ÷ (1 − margin); installation stays at cost.
  const expectB = Math.round(res.totals.cost / 0.91 + res.totals.install);
  // Within Rp 10,000: the calculator rounds each unit price to 2 decimals (mounting is priced per Wp × 3.5 m Wp).
  assert.ok(Math.abs(rs[1].total - expectB) < 10_000, `${rs[1].total} vs ${expectB}`);
  // B is below now: the panels and the transformer drop to 9 %.
  assert.ok(rs[1].deltaVsNow < 0);
  assert.ok(Math.abs((rs[1].rpPerKwhYear1 as number) - rs[1].total / 4_426_536) < 0.01);
});

test('lifetime energy drops by the yearly figure', () => {
  assert.equal(lifetimeKwh(1000, 2, 0), 2000);
  assert.ok(Math.abs(lifetimeKwh(1000, 2, 10) - 1900) < 1e-9);
  const r = priceScenario(doc, res, all('A', 0.1), { years: 25, degradationPct: 0.4 });
  assert.ok((r.rpPerKwhLife as number) < (r.rpPerKwhYear1 as number) / 20);
});

test('Use for proposal writes the margins in, and the BOM prices at them', () => {
  const sc = all('B', 0.09);
  sc.margins['cat:monitoring'] = 0.2;
  const applied = applyScenario(doc, sc);
  assert.equal(applied.project.defaultMargin, 0.09, 'the margin most lines share becomes the default');
  assert.deepEqual(applied.project.categoryMargins, { monitoring: 0.2 }, 'only the category that differs keeps its own');
  assert.ok(applied.rows.filter((r) => r.margin != null).every((r) => r.margin === 0.09), 'own-margin rows take the scenario');
  const r = computeBomCalc(applied);
  assert.ok(Math.abs(r.totals.total - priceScenario(doc, res, sc, set).total) < 1);
  assert.ok(inUse(marginLines(applied, r), sc));
  const mon = r.rows.filter((p) => p.category === 'monitoring' && p.costTotal > 0);
  assert.ok(mon.length > 0 && mon.every((p) => p.margin === 0.2));
});

test('a row with its own margin keeps it over its category', () => {
  const d = structuredClone(doc);
  d.project.categoryMargins = { switchgear: 0.05 };
  const r = computeBomCalc(d);
  const own = d.rows.find((x) => /Transformer step-up/.test(x.description))!;
  const typed = d.rows.find((x) => /Zero export/.test(x.description))!;
  assert.equal(r.rows.find((p) => p.id === own.id)!.margin, 0.12);
  assert.equal(r.rows.find((p) => p.id === typed.id)!.margin, 0.05);
});

test('the next scenario copies the last, one point lower; the first takes the margins now', () => {
  const a = nextScenario(null, lines, doc);
  assert.equal(a.name, 'A');
  assert.deepEqual(a.margins, currentMargins(lines));
  assert.equal(a.kwhYear, 4_426_536, 'PVsyst P50 from the report');
  const b = nextScenario({ ...set, list: [a] }, lines, doc);
  assert.equal(b.name, 'B');
  assert.equal(b.margins['cat:modules'], 0.08);
  assert.equal(b.margins[lines.find((l) => l.kind === 'row' && l.margin === 0.12)!.key], 0.11);
});
