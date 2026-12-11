import test from 'node:test';
import assert from 'node:assert/strict';
import { isDuplicateError, duplicateText, askDupReason } from './dupPrompt.ts';

test('the database refusal is known by its code or its tag, nothing else', () => {
  assert.ok(isDuplicateError({ code: 'PT409', message: 'x' }));
  assert.ok(isDuplicateError({ message: 'DUPLICATE: Already in ICAPROC: quote A' }));
  assert.ok(!isDuplicateError({ code: '23505', message: 'duplicate key value violates unique constraint' }));
  assert.ok(!isDuplicateError(null));
  assert.equal(duplicateText('DUPLICATE: Already in ICAPROC: quote A'), 'Already in ICAPROC: quote A');
});

test('no browser, no question: nothing is saved anyway', () => {
  assert.equal(askDupReason({ message: 'DUPLICATE: x' }, 'Why?'), null);
});
