/**
 * The six-step layout (lib/bomCalc/steps.ts) on the Hon Chuan R2 worked
 * example: every open check lands in the step that causes it, and the Review
 * list reads the calculation without blocking it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import { placeChecks, stepStates, readiness, isConfirmed, typedRows, STEPS, SECTION_STEP } from './steps.ts';

const doc = honChuanR2Example();
const res = computeBomCalc(doc);
const issues = placeChecks(doc, res);

test('every section belongs to exactly one step', () => {
  const all = STEPS.flatMap((s) => s.sections);
  assert.equal(new Set(all).size, all.length);
  for (const s of all) assert.ok(SECTION_STEP[s]);
});

test('every check that is not ok is placed, none twice', () => {
  const open = res.checks.filter((c) => c.level !== 'ok');
  assert.equal(issues.length, open.length);
});

test('problems land beside the work that causes them', () => {
  const at = (where: string) => issues.find((i) => i.where === where);
  assert.equal(at('Atap Oil Grinder')?.section, 'dc');
  assert.equal(at('Atap Oil Grinder')?.step, 'array');
  assert.equal(at('AC combiner → interconnection')?.section, 'ac');
  assert.equal(at('AC combiner → interconnection')?.step, 'cables');
  assert.equal(at('PVsyst')?.step, 'project');
  const row = doc.rows.find((r) => r.description === 'Temporary warehouse')!;
  assert.equal(at('Temporary warehouse')?.rowId, row.id);
  assert.equal(at('Temporary warehouse')?.step, 'bom');
});

test('errors come first, in step order', () => {
  const firstWarn = issues.findIndex((i) => i.level !== 'error');
  assert.ok(issues.slice(firstWarn).every((i) => i.level !== 'error'));
  const order = STEPS.map((s) => s.id);
  const errs = issues.filter((i) => i.level === 'error').map((i) => order.indexOf(i.step));
  assert.deepEqual(errs, [...errs].sort((a, b) => a - b));
});

test('step states count the R2 problems', () => {
  const s = stepStates(issues);
  assert.equal(s.array.errors, 1);     // Oil Grinder voltage drop
  assert.equal(s.cables.errors, 2);    // feeder and SSB → transformer, 4 runs too few
  assert.equal(s.bom.errors, 0);
  assert.ok(s.bom.unpriced > 0);
});

test('an unused result names its key and tab', () => {
  const d = honChuanR2Example();
  d.roofs = d.roofs.map((r) => (r.id === 'og' ? { ...r, size: 10 as const } : r));
  const r = computeBomCalc(d);
  const u = placeChecks(d, r).filter((i) => i.unusedKey);
  assert.ok(u.some((i) => i.unusedKey === 'dc.cable.10' && i.section === 'dc'));
});

test('a typed quantity is confirmed only at the value that was checked', () => {
  const row = typedRows(doc)[0];
  assert.ok(row);
  assert.equal(isConfirmed(row), false);
  const ok = { ...row, confirmed: { by: 'a@b', at: '2026-12-11', value: row.qty.mode === 'typed' ? row.qty.value : null } };
  assert.equal(isConfirmed(ok), true);
  const changed = { ...ok, qty: { mode: 'typed' as const, value: 999_999 } };
  assert.equal(isConfirmed(changed), false);
});

test('readiness warns and never blocks; a sign-off goes stale when the total moves', () => {
  const items = readiness(doc, res, issues);
  assert.equal(items.find((i) => i.id === 'errors')?.done, false);
  assert.equal(items.find((i) => i.id === 'signoff')?.done, false);
  const signed = { ...doc, review: { by: 'checker@ica', at: '2026-12-11', note: 'Feeder accepted for now', openAtSignOff: { errors: 3, warns: 0 }, total: res.totals.total } };
  assert.equal(readiness(signed, res, issues).find((i) => i.id === 'signoff')?.done, true);
  const moved = { ...res, totals: { ...res.totals, total: res.totals.total + 1_000_000 } };
  assert.equal(readiness(signed, moved, issues).find((i) => i.id === 'signoff')?.done, false);
});
