/**
 * BOM Calculator suggestions (lib/bomCalc/suggest.ts): what earlier
 * calculations, the CRM, past proposals and the description library offer
 * under each free-text field.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { honChuanR2Example } from './examples.ts';
import { valuesOf, harvestCalcs, addSource, rankSuggestions } from './suggest.ts';

const r2 = honChuanR2Example();

test('every free-text field of the worked example is read', () => {
  const seen = new Set(valuesOf(r2).map((v) => v.field));
  for (const f of ['customer', 'location', 'moduleModel', 'inverterModel', 'groupLabel', 'roofLabel', 'segmentLabel',
    'worksItem', 'bomDescription', 'bomUnit'] as const) {
    assert.ok(seen.has(f), `${f} read from the example`);
  }
});

test('old, partial and broken documents give what they hold and never throw', () => {
  assert.deepEqual(valuesOf(null), []);
  assert.deepEqual(valuesOf('text'), []);
  assert.deepEqual(valuesOf({ project: { customer: '  PT Lama  ' } }), [{ field: 'customer', value: 'PT Lama' }]);
  assert.deepEqual(valuesOf({ rows: [null, 5, { description: 42, unit: 'm', remarks: '' }] }), [{ field: 'bomUnit', value: 'm' }]);
});

test('one wording per field, counted once per calculation, newest spelling kept', () => {
  const a = { project: { customer: 'pt hon chuan', location: 'Cikarang' }, rows: [{ description: 'Kabel NYY 4x300', unit: 'm' }, { description: 'kabel nyy 4x300', unit: 'm' }] };
  const b = { project: { customer: 'PT Hon Chuan', location: 'Karawang' }, rows: [{ description: 'Kabel NYY 4x300', unit: 'm', componentId: '77' }] };
  const book = harvestCalcs([
    { calcId: 'a', doc: a, updatedAt: '2026-11-01T00:00:00Z' },
    { calcId: 'b', doc: b, updatedAt: '2026-12-01T00:00:00Z' },
  ]);
  assert.equal(book.customer?.length, 1);
  assert.equal(book.customer?.[0].value, 'PT Hon Chuan', 'the newest spelling');
  assert.equal(book.customer?.[0].uses, 2);
  assert.equal(book.location?.length, 2);
  const desc = book.bomDescription ?? [];
  assert.equal(desc.length, 1);
  assert.equal(desc[0].uses, 2, 'twice in one calculation counts once');
  assert.equal(desc[0].componentId, '77', 'the newest row it came from');
  assert.equal(desc[0].unit, 'm');
});

test('the calculation on screen is read live, not from its saved copy', () => {
  const saved = { project: { customer: 'Old name' } };
  const live = { project: { customer: 'New name' } };
  const book = harvestCalcs([{ calcId: 'me', doc: saved, updatedAt: '2026-12-01' }], { doc: live, at: '2026-12-11' }, 'me');
  assert.deepEqual(book.customer?.map((s) => s.value), ['New name']);
});

test('CRM spelling wins, uses add up, new wordings join', () => {
  let book = harvestCalcs([{ calcId: 'a', doc: { project: { customer: 'pt  indo  baja' } }, updatedAt: '2026-10-01' }]);
  book = addSource(book, 'customer', [
    { value: 'PT Indo Baja', source: 'crm', uses: 0 },
    { value: 'PT Sinar Terang', source: 'crm', uses: 0 },
  ]);
  book = addSource(book, 'customer', [{ value: 'pt indo baja', source: 'proposal', last: '2026-12-01' }]);
  const list = book.customer ?? [];
  assert.equal(list.length, 2);
  const baja = list.find((s) => s.value === 'PT Indo Baja');
  assert.ok(baja, 'CRM spelling kept');
  assert.equal(baja.uses, 2);
  assert.equal(baja.last, '2026-12-01');
  assert.equal(baja.source, 'crm');
});

test('ranking: start of the wording › phrase › any word order; most used next; the typed value is not offered back', () => {
  const list = [
    { value: 'Kabel NYY 4x300 mm2', uses: 1, last: '', source: 'bom' as const },
    { value: 'NYY Kabel 4x240', uses: 5, last: '', source: 'bom' as const },
    { value: 'Kabel NYA 6 mm2', uses: 9, last: '', source: 'bom' as const },
    { value: 'Grounding kabel BC 50', uses: 2, last: '', source: 'bom' as const },
  ];
  assert.deepEqual(rankSuggestions(list, 'kabel').map((s) => s.value),
    ['Kabel NYA 6 mm2', 'Kabel NYY 4x300 mm2', 'NYY Kabel 4x240', 'Grounding kabel BC 50']);
  assert.deepEqual(rankSuggestions(list, 'nyy kabel').map((s) => s.value), ['NYY Kabel 4x240', 'Kabel NYY 4x300 mm2']);
  assert.deepEqual(rankSuggestions(list, '').map((s) => s.value)[0], 'Kabel NYA 6 mm2', 'empty: most used first');
  assert.deepEqual(rankSuggestions(list, 'kabel nya 6 mm2'), [], 'already typed');
  assert.equal(rankSuggestions(list, '', 2).length, 2);
  assert.deepEqual(rankSuggestions(undefined, 'x'), []);
});

test('no supplier source: the suggestions never read a supplier table', () => {
  for (const f of ['lib/bomCalc/suggest.ts', 'hooks/useBomSuggestions.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/from\(['"]2\.\d|suppliers|supplier_name/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), `${f} reads no supplier data`);
  }
});

test('the hook loads nothing for a role that cannot open the calculator (sales)', () => {
  const src = readFileSync('hooks/useBomSuggestions.ts', 'utf8');
  assert.ok(src.includes("canOpenPath(ROLE_PERMISSIONS[role], '/proposals/bom')"));
});

test('BOM descriptions carry brand and catalogue link from past proposal lines (owner, 2026-12-15)', () => {
  const calc = { rows: [{ description: 'MC4 connector', unit: 'pairs', brand: '', componentId: '' }] };
  let book = harvestCalcs([{ calcId: 'a', doc: calc, updatedAt: '2026-12-01' }]);
  book = addSource(book, 'bomDescription', [
    { value: 'MC4 Connector', source: 'proposal', uses: 3, unit: 'pairs', brand: 'Stäubli', componentId: '42' },
    { value: 'Cable ties UV 300 mm', source: 'proposal', uses: 2, brand: 'Hellerman' },
  ]);
  const mc4 = book.bomDescription!.find((s) => s.value.toLowerCase() === 'mc4 connector')!;
  assert.equal(mc4.brand, 'Stäubli');
  assert.equal(mc4.componentId, '42');
  assert.equal(mc4.uses, 4);
  const ties = rankSuggestions(book.bomDescription, 'ties 300', 5);
  assert.deepEqual(ties.map((s) => [s.value, s.source, s.brand]), [['Cable ties UV 300 mm', 'proposal', 'Hellerman']]);
});

test('a BOM description says where it was used: calculations and EPC proposals, newest first, three at most (owner, 2026-12-15)', () => {
  const row = (d: string) => ({ rows: [{ description: d, unit: 'pcs' }] });
  let book = harvestCalcs([
    { calcId: 'a', doc: row('PV module 620 Wp'), updatedAt: '2026-12-01', title: 'Hon Chuan R2' },
    { calcId: 'b', doc: { project: { customer: 'PT Oil Grinder' }, ...row('PV module 620 Wp') }, updatedAt: '2026-12-10', title: '' },
  ]);
  let pv = book.bomDescription![0];
  assert.deepEqual(pv.usedIn, ['BoM PT Oil Grinder', 'BoM Hon Chuan R2']);
  book = addSource(book, 'bomDescription', [
    { value: 'PV Module 620 Wp', source: 'proposal', uses: 2, usedIn: ['EPC Q-031 PT Maju', 'EPC Q-029 PT Jaya'] },
  ]);
  pv = book.bomDescription![0];
  assert.deepEqual(pv.usedIn, ['BoM PT Oil Grinder', 'BoM Hon Chuan R2', 'EPC Q-031 PT Maju']);
  assert.equal(pv.uses, 4);
});
