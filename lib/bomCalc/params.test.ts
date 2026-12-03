/**
 * The parameter list (lib/bomCalc/params) is what Settings › BOM Calculator,
 * a new calculation and the Parameters tab all read. It must name every
 * setting a calculation carries — a setting missing here is one nobody can
 * set a company figure for, and one the Parameters tab silently leaves out.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOM_PARAMS, BUILTIN_BOM_DEFAULTS, applyBomDefaults, coerceBomDefaults, differs, PARAM_GROUPS } from './params.ts';
import { computeBomCalc, newBomCalcDoc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import { DC_DEFAULTS } from './dc.ts';
import { AC_DEFAULTS } from './ac.ts';
import { RACEWAY_DEFAULTS } from './raceway.ts';
import { CIVIL_DEFAULTS, OM_DEFAULTS } from './civil.ts';
import { WORKS_DEFAULTS } from './works.ts';
import { MOUNTING_DEFAULTS } from './mounting.ts';

test('every numeric setting on every tab is a parameter (prices excepted)', () => {
  const keys = new Set(BOM_PARAMS.map((p) => p.key));
  const want = (prefix: string, o: object) => Object.entries(o)
    .filter(([k, v]) => typeof v === 'number' || (v === null && !/Cost/.test(k)))
    .filter(([k]) => !/Cost/.test(k))
    .map(([k]) => `${prefix}.${k}`);
  const missing = [
    'project.defaultMargin', 'project.ppnPct',
    ...want('dc', DC_DEFAULTS), ...want('ac', AC_DEFAULTS), ...want('mounting', MOUNTING_DEFAULTS), ...want('raceway', RACEWAY_DEFAULTS),
    ...want('civil', CIVIL_DEFAULTS), ...want('om', OM_DEFAULTS), ...want('works', WORKS_DEFAULTS),
  ].filter((k) => !keys.has(k));
  assert.deepEqual(missing, [], 'add these to BOM_PARAMS (lib/bomCalc/params.ts)');
});

test('keys are unique, groups exist, and each built-in figure is the calculator\'s own default', () => {
  assert.equal(new Set(BOM_PARAMS.map((p) => p.key)).size, BOM_PARAMS.length);
  const groups = new Set(PARAM_GROUPS.map((g) => g.key));
  const fresh = newBomCalcDoc();
  for (const p of BOM_PARAMS) {
    assert.ok(groups.has(p.group), `${p.key}: unknown group`);
    assert.ok(p.fallback >= p.min && p.fallback <= p.max, `${p.key}: built-in outside its range`);
    assert.equal(p.get(fresh), p.fallback, `${p.key}: a blank calculation starts at ${p.get(fresh)}, the list says ${p.fallback}`);
    assert.ok(p.label && p.labelId, `${p.key}: needs an English and an Indonesian label`);
  }
});

test('every parameter reads back what it sets, and touches nothing else', () => {
  for (const p of BOM_PARAMS) {
    const before = newBomCalcDoc();
    const v = Math.min(p.max, p.fallback + p.step);
    const after = p.set(before, v);
    assert.equal(p.get(after), v, p.key);
    for (const q of BOM_PARAMS) if (q.key !== p.key) assert.equal(q.get(after), q.get(before), `${p.key} also moved ${q.key}`);
  }
});

test('a new calculation starts from the company figures; junk in the settings never reaches it', () => {
  const company = coerceBomDefaults({ 'dc.maxVdPct': 3.5, 'civil.pitsPerInverter': 0, 'civil.pitsExtra': 4, 'om.includedYears': 3, 'raceway.fillLimitPct': 500, 'nonsense.key': 7, 'ac.maxVdPct': 'x' });
  assert.equal(company['raceway.fillLimitPct'], 80, 'clamped to its range');
  assert.equal(company['ac.maxVdPct'], AC_DEFAULTS.maxVdPct, 'not a number → the built-in figure');
  assert.ok(!('nonsense.key' in company));
  const doc = applyBomDefaults(newBomCalcDoc(), company);
  assert.equal(doc.dc.maxVdPct, 3.5);
  assert.equal(doc.civil!.settings.pitsExtra, 4);
  assert.equal(doc.civil!.om.settings.includedYears, 3);
  assert.equal(BOM_PARAMS.filter((p) => differs(p, doc, company)).length, 0, 'a new calculation matches the company exactly');
  assert.deepEqual(coerceBomDefaults(undefined), BUILTIN_BOM_DEFAULTS);
});

test('the Hon Chuan example shows where R2 departs from the built-in figures, and what each drives', () => {
  const doc = honChuanR2Example();
  const res = computeBomCalc(doc);
  const off = BOM_PARAMS.filter((p) => differs(p, doc, BUILTIN_BOM_DEFAULTS)).map((p) => p.key);
  for (const k of ['dc.maxVdPct', 'civil.pitsPerInverter', 'civil.pitsExtra', 'om.includedYears', 'raceway.conduitPerStringM']) assert.ok(off.includes(k), `${k} should differ`);
  const vd = BOM_PARAMS.find((p) => p.key === 'dc.maxVdPct')!.effect!(doc, res)!;
  assert.match(vd.en, /8 roofs — 1 over the limit \(Atap Oil Grinder 3\.89 %\)/);
  const pits = BOM_PARAMS.find((p) => p.key === 'civil.pitsExtra')!.effect!(doc, res)!;
  assert.equal(pits.en, '4 grounding pits');
  // Every effect runs on a blank calculation and on the example without throwing.
  const blank = newBomCalcDoc();
  const blankRes = computeBomCalc(blank);
  for (const p of BOM_PARAMS) { p.effect?.(blank, blankRes); p.effect?.(doc, res); }
});
