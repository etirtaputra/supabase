/**
 * The six-step layout (lib/bomCalc/steps.ts) on the Hon Chuan R2 worked
 * example: every open check lands in the step that causes it, and the Review
 * list reads the calculation without blocking it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import { honChuanR2Submitted } from './honChuanFixtures.ts';
import { placeChecks, stepStates, readiness, isConfirmed, typedRows, STEPS, SECTION_STEP, STEP_LINKS, issueKey, issueSpot } from './steps.ts';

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
  // The 4-run feeder of R2 as submitted lands in the AC cable tab.
  const sub = honChuanR2Submitted();
  const feeder = placeChecks(sub, computeBomCalc(sub)).find((i) => i.where === 'AC combiner → interconnection' && i.level === 'error');
  assert.equal(feeder?.section, 'ac');
  assert.equal(feeder?.step, 'cables');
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
  assert.equal(s.cables.errors, 0);    // the feeder is 6 × NYY 240 since 2026-12-10
  const sub = honChuanR2Submitted();
  assert.equal(stepStates(placeChecks(sub, computeBomCalc(sub))).cables.errors, 2, 'R2 as submitted: feeder and SSB → transformer, 4 runs too few');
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

test('every step menu link goes to a section of its own step, or names the step it lives in', () => {
  for (const st of STEPS) {
    assert.ok(STEP_LINKS[st.id].length > 0, st.id);
    for (const l of STEP_LINKS[st.id]) {
      const home = l.step ?? st.id;
      assert.equal(SECTION_STEP[l.section], home, `${st.id}: ${l.label}`);
      if (l.step) assert.ok(STEP_LINKS[l.step].some((x) => x.anchor === l.anchor), `${l.label} is also listed in ${l.step}`);
    }
    const anchors = STEP_LINKS[st.id].map((l) => l.anchor);
    assert.equal(new Set(anchors).size, anchors.length, `${st.id} lists a place twice`);
  }
});

test('the cables step menu reaches the DC cable, the AC cable and the trays', () => {
  const labels = STEP_LINKS.cables.map((l) => l.label);
  for (const l of ['DC cables', 'AC cables', 'Cable trays']) assert.ok(labels.includes(l), l);
});

test('a check points at its own line: the roof, the BOM row, or the named part', () => {
  const at = (where: string) => issues.find((i) => i.where === where)!;
  const roof = doc.roofs.find((r) => r.label === 'Atap Oil Grinder')!;
  assert.equal(issueSpot(doc, at('Atap Oil Grinder')).anchor, `roof-${roof.id}`);
  const row = doc.rows.find((r) => r.description === 'Temporary warehouse')!;
  assert.deepEqual(issueSpot(doc, at('Temporary warehouse')), { section: 'bom', anchor: `row-${row.id}`, rowId: row.id });
  for (const i of issues.filter((x) => x.partId)) {
    const s = issueSpot(doc, i);
    assert.ok(s.anchor && !s.anchor.startsWith('sec-'), `${i.where} names a part, so it goes to that part`);
  }
});

test('no two open checks share a name', () => {
  const keys = issues.map(issueKey);
  assert.equal(new Set(keys).size, keys.length);
});

test('a check keeps its name while the engineer edits something else', () => {
  const before = issues.map(issueKey);
  const doc2 = { ...doc, project: { ...doc.project, customer: 'Another customer' } };
  const after = placeChecks(doc2, computeBomCalc(doc2)).map(issueKey);
  assert.deepEqual(after, before);
});
