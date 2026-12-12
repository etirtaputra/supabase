/** The catalogue picker: ready items first, search by words of the model name (owner, 2026-12-12). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_SPEC_REQUIREMENTS } from '../specSchema.ts';
import { pickerGroups, searchWords, matchesModel, isFullyReady, type PickerItem } from './pickerSearch.ts';

const req = (CATEGORY_SPEC_REQUIREMENTS as Record<string, string[]>).ac_cable ?? [];
const full: Record<string, unknown> = Object.fromEntries([...req, 'ampacity_on_surface_60c_a', 'outer_diameter_mm', 'conductor_resistance_20c_ohm_per_km'].map((k) => [k, k === 'bom_role' ? 'ac_main' : 1]));
const gap: Record<string, unknown> = { ...full, outer_diameter_mm: null };
const item = (id: string, model: string, specs: Record<string, unknown>): PickerItem => ({ component_id: id, supplier_model: model, category: 'ac_cable', specifications: specs });

const items = [
  item('a', 'KMI NYY 4 x 95 mm²', gap),
  item('b', 'KMI NYY 4x95', full),
  item('c', 'Jembo NYM 3 x 2.5', full),
  item('d', 'Supreme NYY 1 x 300', gap),
  item('e', 'KMI NYY 1 x 300', full),
];

test('picker: fully ready items come first, each group in the page order', () => {
  assert.equal(isFullyReady(items[1]), true);
  assert.equal(isFullyReady(items[0]), false);
  const g = pickerGroups(items, '');
  assert.deepEqual(g.ready.map((i) => i.component_id), ['b', 'c', 'e']);
  assert.deepEqual(g.gaps.map((i) => i.component_id), ['a', 'd']);
});

test('picker: every typed word must be in the model; case, spaces and × do not count', () => {
  assert.deepEqual(searchWords('  NYY  4x95 '), ['nyy', '4x95']);
  assert.equal(matchesModel('KMI NYY 4 x 95 mm²', searchWords('nyy 4x95')), true);
  assert.equal(matchesModel('KMI NYY 4 × 95', searchWords('4X95')), true);
  assert.equal(matchesModel('Jembo NYM 3 x 2.5', searchWords('nym 25')), true);
  assert.equal(matchesModel('Jembo NYM 3 x 2.5', searchWords('nyy')), false);
  const g = pickerGroups(items, 'nyy 4x95');
  assert.deepEqual([...g.ready, ...g.gaps].map((i) => i.component_id), ['b', 'a']);
  const h = pickerGroups(items, '300');
  assert.deepEqual(h.ready.map((i) => i.component_id), ['e']);
  assert.deepEqual(h.gaps.map((i) => i.component_id), ['d']);
});

test('picker: a name that starts with the typed text rises within its group', () => {
  const g = pickerGroups(items, 'jembo');
  assert.deepEqual(g.ready.map((i) => i.component_id), ['c']);
  const k = pickerGroups([item('x', 'Huawei SUN2000-100KTL', full), item('y', 'SUN2000-150K', full)], 'sun2000');
  assert.deepEqual(k.ready.map((i) => i.component_id), ['y', 'x']);
});
