import test from 'node:test';
import assert from 'node:assert/strict';
import { splitParts, partSha, partOf } from './inboxParts.ts';

test('one document: the read as it is', () => {
  const [d, ...rest] = splitParts({ supplier_name: 'PT A', total_value: 5, parts: null });
  assert.equal(rest.length, 0);
  assert.equal(d.supplier_name, 'PT A');
  assert.ok(!('parts' in d));
  assert.equal(splitParts({ supplier_name: 'PT A', parts: [{ supplier_name: 'PT A' }] }).length, 1, 'one part is not a split');
});

test('a comparison sheet: one document per supplier, the shared fields carried over', () => {
  const parts = splitParts({
    document_type: 'quote', currency: 'IDR', quote_date: '2026-12-03', supplier_name: 'PERSADA', total_value: 1,
    parts: [
      { supplier_name: 'PERSADA', total_value: 4430234490, line_items: [{ description: 'NYY 1x240', quantity: 10, unit_price: 1 }] },
      { supplier_name: 'SUPREME', total_value: 3466782770, currency: null, quote_date: '2026-12-04' },
    ],
  });
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map((p) => [p.supplier_name, p.total_value, p.currency, p.quote_date, p.document_type]), [
    ['PERSADA', 4430234490, 'IDR', '2026-12-03', 'quote'],
    ['SUPREME', 3466782770, 'IDR', '2026-12-04', 'quote'],
  ]);
  assert.deepEqual(parts.map((p) => p.part), [{ k: 1, n: 2 }, { k: 2, n: 2 }]);
  assert.equal(parts[1].line_items, undefined, 'a part never borrows another part\'s lines');
});

test('part 1 keeps the file hash; later parts are told apart', () => {
  assert.equal(partSha('abc', 1), 'abc');
  assert.equal(partSha('abc', 3), 'abc#part3');
  assert.equal(partSha(null, 3), null);
  assert.equal(partOf('abc#part3'), 3);
  assert.equal(partOf('abc'), 1);
});
