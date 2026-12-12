/**
 * One-click fixes for inverter groups and PVsyst (owner, 2026-12-12: "you should
 * provide suggestions here"). Each fix is a number the calculation found, and
 * the problem it answers is gone after the click.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc, type BomCalcDoc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import { placeChecks } from './steps.ts';
import { suggestFixes, type CatalogueInverter } from './fixes.ts';

const errs = (d: BomCalcDoc) => placeChecks(d, computeBomCalc(d)).filter((i) => i.level === 'error');
const withGroup = (p: Partial<BomCalcDoc['inverterGroups'][number]>, inv: Record<string, unknown> = {}) => {
  const d = honChuanR2Example();
  d.inverterGroups = d.inverterGroups.map((g) => ({ ...g, ...p, inverter: { ...g.inverter, ...inv } }));
  return d;
};
const fixesOf = (d: BomCalcDoc, opts = {}) => suggestFixes(d, computeBomCalc(d), opts).filter((f) => f.section === 'strings' || f.section === 'pvsyst');

test('string too long when cold: the longest string that passes, and one that keeps the plant size', () => {
  const d = withGroup({ modulesPerString: 31 });
  const fx = fixesOf(d);
  const short = fx.find((f) => f.id === 'inv:g1:mps:29')!;
  assert.ok(short, fx.map((f) => f.id).join(', '));
  assert.equal(short.chip, '29 modules/string');
  assert.ok(!errs(short.apply(structuredClone(d))).some((i) => /modules in series reach/.test(i.message)));
  const keep = fx.find((f) => f.id === 'inv:g1:mps:29:each')!;
  assert.equal(keep.chip, '29 modules/string · 21 strings each');
  const after = keep.apply(structuredClone(d));
  const res = computeBomCalc(after);
  assert.equal(after.roofs.reduce((a, r) => a + r.strings, 0), res.dc.strings, 'the roofs follow the new string count');
  assert.ok(!errs(after).some((i) => i.where === 'Roofs vs inverters'));
});

test('more strings than the inputs take: fill each inverter and add inverters, or a catalogue inverter', () => {
  const d = withGroup({ stringsEach: 35 });
  const big: CatalogueInverter = { componentId: 'big', model: 'BIG-350', spec: { ...d.inverterGroups[0].inverter, model: 'BIG-350', acKw: 350, mppts: 12, stringsPerMppt: 3 } };
  const fx = fixesOf(d, { inverters: [big] });
  const fill = fx.find((f) => f.id === 'inv:g1:each:30:count:11')!;
  assert.equal(fill.chip, '11 inverters × 30 strings');
  assert.ok(!errs(fill.apply(structuredClone(d))).some((i) => /strings per inverter, but/.test(i.message)));
  const swap = fx.find((f) => f.id === 'inv:g1:model:big')!;
  assert.ok(swap, 'a catalogue inverter with 36 inputs is offered');
  assert.equal(swap.apply(structuredClone(d)).inverterGroups[0].componentId, 'big');
});

test('too much current on one MPPT: fewer strings per inverter, more inverters', () => {
  const d = withGroup({}, { maxIscPerMpptA: 40 });
  const f = fixesOf(d).find((x) => x.match?.test('4 strings on one MPPT carry 74.2 A'))!;
  assert.equal(f.chip, '15 inverters × 12 strings');
  assert.ok(!errs(f.apply(structuredClone(d))).some((i) => /on one MPPT carry/.test(i.message)));
});

test('one string already above the MPPT limit: only a catalogue inverter can fix it', () => {
  const d = withGroup({}, { maxIscPerMpptA: 13 });
  assert.equal(fixesOf(d).filter((f) => f.match?.source.includes('MPPT')).length, 0, 'no string count works, so none is offered');
  const fit: CatalogueInverter = { componentId: 'fit', model: 'FIT-330', spec: { ...d.inverterGroups[0].inverter, model: 'FIT-330', maxIscPerMpptA: 120 } };
  const f = fixesOf(d, { inverters: [fit] }).find((x) => x.id === 'inv:g1:model:fit')!;
  assert.ok(f);
  assert.ok(!errs(f.apply(structuredClone(d))).some((i) => /on one MPPT carry/.test(i.message)));
});

test('PVsyst differs: Match PVsyst sets the inverters and strings it simulates', () => {
  const d = withGroup({ count: 8 });
  assert.ok(errs(d).some((i) => i.where === 'PVsyst'));
  const f = fixesOf(d).find((x) => x.id === 'pvsyst:match')!;
  assert.equal(f.chip, 'Match PVsyst');
  const after = f.apply(structuredClone(d));
  assert.equal(after.inverterGroups[0].count, 9);
  assert.equal(errs(after).filter((i) => i.where === 'PVsyst').length, 0);
});

test('a fix for one problem shows only under that problem', () => {
  const d = withGroup({ modulesPerString: 31 });
  const f = fixesOf(d).find((x) => x.id === 'inv:g1:mps:29')!;
  assert.ok(f.match!.test('31 modules in series reach 1563 V at 18 °C'));
  assert.ok(!f.match!.test('4 strings on one MPPT carry 74.2 A'));
});
