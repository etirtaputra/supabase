import { test } from 'node:test';
import assert from 'node:assert/strict';
import { READABLE_TYPES } from './inboxRead.ts';
import { UPLOAD_ACCEPT } from './uploadAccept.ts';

test('the upload box accepts every type the reader takes', () => {
  const accepted = UPLOAD_ACCEPT.split(',');
  for (const t of READABLE_TYPES) assert.ok(accepted.includes(t), `${t} is missing from the upload box`);
});
