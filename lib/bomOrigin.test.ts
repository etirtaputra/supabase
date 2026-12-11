/**
 * The BOM tag on the proposals list (lib/bomOrigin.ts): which proposals a
 * calculation made or linked, and the "From BOM" filter.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourcesByQuote, matchesBomFilter } from './bomOrigin.ts';

const rows = [
  { calc_id: 'c1', title: 'Hon Chuan R2', project_quote_id: 'q1' },
  { calc_id: 'c2', title: '  ', project_quote_id: 'q1' },
  { calc_id: 'c3', title: 'Not linked', project_quote_id: null },
  { calc_id: 'c4', title: 'Other', project_quote_id: 'q2' },
];

test('a proposal is BOM-based when a calculation links to it; unlinked calculations tag nothing', () => {
  const m = sourcesByQuote(rows);
  assert.deepEqual([...m.keys()].sort(), ['q1', 'q2']);
  assert.deepEqual(m.get('q1'), [{ calcId: 'c1', title: 'Hon Chuan R2' }, { calcId: 'c2', title: 'Untitled calculation' }]);
});

test('the filter: everything, only BOM-based, or only the others', () => {
  const m = sourcesByQuote(rows);
  assert.equal(matchesBomFilter('', 'q9', m), true);
  assert.equal(matchesBomFilter('bom', 'q1', m), true);
  assert.equal(matchesBomFilter('bom', 'q9', m), false);
  assert.equal(matchesBomFilter('manual', 'q1', m), false);
  assert.equal(matchesBomFilter('manual', 'q9', m), true);
});
