import test from 'node:test';
import assert from 'node:assert/strict';
import { lineHistory } from './lineHistory.ts';

const quotes = [
  { quote_id: 'q1', supplier_id: 's1', currency: 'IDR', pi_number: 'Harga Kabel - PERSADA', quote_date: '2026-12-03' },
  { quote_id: 'q0', supplier_id: 's1', currency: 'IDR', pi_number: 'old list', quote_date: '2026-05-08' },
  { quote_id: 'q9', supplier_id: 's2', currency: 'IDR', pi_number: 'other supplier', quote_date: '2026-12-10' },
];
const past = [
  { quote_id: 'q1', component_id: 'c1', supplier_description: 'NYY 1x240mm', unit_price: 1000, currency: 'IDR' },
  { quote_id: 'q0', component_id: 'c1', supplier_description: 'NYY 1x240mm', unit_price: 900, currency: 'IDR' },
  { quote_id: 'q1', component_id: null, supplier_description: 'H1Z2Z2-K 1x6 mm', unit_price: 12000, currency: 'IDR' },
  { quote_id: 'q9', component_id: 'c2', supplier_description: 'NYAF 4mm', unit_price: 50, currency: 'IDR' },
];
const ctx = { supplier_id: 's1', currency: 'IDR' };

test('the newest quote of this supplier decides: same price, or the price it was', () => {
  const [a, b] = lineHistory([
    { component_id: 'c1', description: 'anything', unit_price: 1003 },
    { component_id: 'c1', description: 'anything', unit_price: 1100 },
  ], ctx, quotes, past);
  assert.equal(a?.kind, 'same'); assert.equal(a?.date, '2026-12-03'); assert.equal(a?.label, 'Harga Kabel - PERSADA');
  assert.equal(b?.kind, 'changed'); assert.equal(b?.price, 1000);
});

test('no catalogue item: the description matches, spaces and dashes aside', () => {
  assert.equal(lineHistory([{ component_id: null, description: 'h1z2z2k 1x6mm', unit_price: 12000 }], ctx, quotes, past)[0]?.kind, 'same');
});

test('another supplier, another currency or no supplier is not history', () => {
  assert.equal(lineHistory([{ component_id: 'c2', description: 'NYAF 4mm', unit_price: 50 }], ctx, quotes, past)[0]?.kind, 'new');
  assert.equal(lineHistory([{ component_id: 'c1', description: '', unit_price: 1000 }], { supplier_id: 's1', currency: 'USD' }, quotes, past)[0]?.kind, 'new');
  assert.equal(lineHistory([{ component_id: 'c1', description: '', unit_price: 1000 }], { supplier_id: null, currency: 'IDR' }, quotes, past)[0], null);
});
