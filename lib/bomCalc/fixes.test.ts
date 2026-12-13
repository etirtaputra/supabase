/**
 * One-click fixes and resize ideas (lib/bomCalc/fixes.ts) on the Hon Chuan R2
 * worked example as submitted on 2026-12-10, with its 4-run feeder
 * (honChuanFixtures.ts). A suggestion is offered only when the calculation
 * says it works, and its preview tells the whole story before the click.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Submitted } from './honChuanFixtures.ts';
import { placeChecks } from './steps.ts';
import { suggestFixes, previewFix, rowForKey, categoryForKey, fixTarget, fixChipText } from './fixes.ts';
import type { CableCatalogue } from './specs.ts';

const doc = honChuanR2Submitted();
const res = computeBomCalc(doc);
const nyy = (size: number, surface: number): CableCatalogue => ({
  componentId: `nyy${size}`, model: `NYY 1 x ${size} mm2`, sizeMm2: size, cores: 1,
  ampacityAirA: surface + 40, ampacitySurfaceA: surface, odMm: 40, r20OhmKm: null, weightKgKm: null,
});
const fixes = suggestFixes(doc, res, { acCables: [nyy(400, 680), nyy(500, 780)] });
const byWhere = (where: string, kind = 'fix') => fixes.filter((f) => f.where === where && f.kind === kind);

test('every error on a cable gets a fix that clears it', () => {
  for (const where of ['Atap Oil Grinder', 'AC combiner → interconnection', 'SSB → transformer']) {
    const f = byWhere(where)[0];
    assert.ok(f, where);
    const after = computeBomCalc(f.apply(structuredClone(doc)));
    const left = placeChecks(f.apply(structuredClone(doc)), after).filter((i) => i.where === where && i.level === 'error');
    assert.equal(left.length, 0, where);
  }
});

test('the feeder needs 6 runs; the preview shows the trays it overfills', () => {
  const f = byWhere('AC combiner → interconnection').find((x) => x.id.includes(':runs:'))!;
  assert.match(f.title, /6 runs a phase \(now 4\)/);
  const p = previewFix(doc, res, f);
  assert.ok(p.cleared.some((c) => c.where === 'AC combiner → interconnection'));
  assert.ok(p.added.some((a) => a.level === 'error' && /fill/.test(a.message)), 'tray fill problems are shown before the click');
  assert.ok(p.totalAfter > p.totalBefore);
});

test('a larger AC size is offered only with a catalogue rating, and only if it passes', () => {
  // 4 × NYY 400 at 680 A × 0.91 = 2,475 A < 2,680 A — not enough; 500 at 780 A is.
  const sizes = byWhere('AC combiner → interconnection').filter((f) => f.id.includes(':size:'));
  assert.deepEqual(sizes.map((f) => f.id), ['ac:feeder:size:500']);
  const none = suggestFixes(doc, res).filter((f) => f.id.includes(':size:') && f.section === 'ac');
  assert.equal(none.length, 0, 'no catalogue → no size change, never an invented rating');
});

test('a new cable size never drops out of the price: an open, unpriced row is added', () => {
  const f = byWhere('Atap Oil Grinder')[0];
  assert.equal(f.id, 'dc:og:size:10');
  assert.equal(f.incomplete, true);
  const p = previewFix(doc, res, f);
  assert.deepEqual(p.newRows, ['Solar cable 10 mm²', 'PV connector and accessories 10 mm']);
  assert.ok(p.added.every((a) => a.unpriced));
  const after = f.apply(structuredClone(doc));
  const row = after.rows.find((r) => r.description === 'Solar cable 10 mm²')!;
  assert.equal(row.cost, null);
  assert.equal(row.open, true);
  assert.equal(row.qty.mode === 'link' && row.qty.key, 'dc.cable.10');
});

test('downsizing ideas save money and add no problem', () => {
  const ideas = fixes.filter((f) => f.kind === 'optimise');
  assert.ok(ideas.length > 0);
  for (const f of ideas) {
    const p = previewFix(doc, res, f);
    if (f.delta < 0) {
      assert.ok(p.totalAfter < p.totalBefore, f.title);
      assert.equal(p.added.length, 0, f.title);
      assert.equal(p.newRows.length, 0, f.title);
    }
  }
  assert.ok(ideas.some((f) => f.where === 'Atap Packaging - Timur' && /4 mm²/.test(f.title)));
  // Sorted: the largest saving first.
  const d = ideas.map((f) => f.delta);
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
});

test('fixes come before ideas', () => {
  const firstIdea = fixes.findIndex((f) => f.kind === 'optimise');
  assert.ok(fixes.slice(firstIdea).every((f) => f.kind === 'optimise'));
});

test('a row for an unused result copies its sibling, unpriced', () => {
  const r = rowForKey(doc, 'dc.cable.10')!;
  assert.equal(r.description, 'Solar cable 10 mm²');
  assert.equal(r.cost, null);
  assert.equal(categoryForKey('ac.seg.feeder.pe'), 'grounding');
  assert.equal(categoryForKey('rw.glands'), 'raceway');
});

test('every cable and tray suggestion finds its own row, with chip words that match the change', () => {
  const onParts = fixes.filter((f) => f.section !== 'bom');
  assert.ok(onParts.length > 0);
  for (const f of onParts) {
    const tg = fixTarget(f);
    assert.ok(tg, f.id);
    const found = tg!.kind === 'roof' ? doc.roofs.some((r) => r.id === tg!.id)
      : tg!.kind === 'seg' ? doc.acSegments.some((s) => s.id === tg!.id)
      : (doc.raceway?.trays ?? []).some((t) => t.id === tg!.id);
    assert.ok(found, `${f.id} points at a part that exists`);
    const chip = fixChipText(doc, res, f);
    assert.ok(chip && chip.to.length > 0, f.id);
  }
  // A BOM-row fix stays in the To fix list; it has no part to sit on.
  for (const f of fixes.filter((x) => x.section === 'bom')) assert.equal(fixTarget(f), null);
});

test('chip direction: a cheaper size reads down, the Oil Grinder fix reads up', () => {
  const og = fixes.find((f) => f.id === 'dc:og:size:10')!;
  assert.deepEqual(fixChipText(doc, res, og), { to: '10 mm²', dir: 'up' });
  const runs = fixes.find((f) => f.id === 'ac:feeder:runs:6')!;
  assert.deepEqual(fixChipText(doc, res, runs), { to: '6 runs', dir: 'up' });
  for (const f of fixes.filter((x) => x.kind === 'optimise' && x.delta < 0 && x.section !== 'bom')) {
    const c = fixChipText(doc, res, f)!;
    assert.notEqual(c.dir, 'up', `${f.id}: a saving is never a larger part`);
  }
});
