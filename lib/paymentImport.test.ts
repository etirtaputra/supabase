import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentDraftFrom, paymentFlags, paymentBlocks, planPaymentWrite, bankRate, posByNumber, guessCategory, diffPayment, type PaymentLookups, type PaymentDraft } from './paymentImport.ts';

const db: PaymentLookups = {
  suppliers: [{ supplier_id: 's1', supplier_name: 'Ningbo Solar Co., Ltd' }, { supplier_id: 's2', supplier_name: 'Jiangsu Cable' }],
  pos: [
    { po_id: 'p1', po_number: 'PIO-2026017', pi_number: 'PI-NB-88', supplier_id: 's1', company_id: 'c1', currency: 'USD', total_value: 10000, exchange_rate: 16000, status: 'Sent' },
    { po_id: 'p2', po_number: 'PIO-2026018', pi_number: null, supplier_id: 's1', company_id: 'c1', currency: 'USD', total_value: 4000, exchange_rate: 16000, status: 'Confirmed' },
    { po_id: 'p3', po_number: 'PIO-2026019', pi_number: null, supplier_id: 's2', company_id: 'c2', currency: 'CNY', total_value: 50000, exchange_rate: 2200, status: 'Cancelled' },
    { po_id: 'p4', po_number: 'PIO-2026020', pi_number: null, supplier_id: 's2', company_id: 'c2', currency: 'IDR', total_value: 30000000, exchange_rate: null, status: 'Draft' },
  ],
  costs: [
    { cost_id: 'k1', po_id: 'p1', cost_category: 'down_payment', amount: 3000, currency: 'USD', exchange_rate: 15900, payment_date: '2026-11-01', notes: 'TT REF 7781' },
  ],
  accounts: [
    { bank_account_id: 'a1', company_id: 'c1', is_default_payment: false, is_active: true },
    { bank_account_id: 'a2', company_id: 'c1', is_default_payment: true, is_active: true },
    { bank_account_id: 'a3', company_id: 'c2', is_default_payment: true, is_active: true },
  ],
};

test('the bank rate: printed first, else what left the account ÷ what arrived', () => {
  assert.equal(bankRate({ bank_rate: 16210, amount: 7000, currency: 'USD', debit_amount: 1, debit_currency: 'IDR' }), 16210);
  assert.equal(bankRate({ amount: 7000, currency: 'USD', debit_amount: 113_470_000, debit_currency: 'IDR' }), 16210);
  assert.equal(bankRate({ amount: 7000, currency: 'IDR', debit_amount: 7000, debit_currency: 'IDR' }), null);
});

test('a PO is found by its number anywhere in the slip, spaces and dashes aside', () => {
  assert.deepEqual(posByNumber(['Payment for PIO 2026018 balance'], db.pos).map((p) => p.po_id), ['p2']);
  assert.deepEqual(posByNumber(['inv pi-nb-88'], db.pos).map((p) => p.po_id), ['p1']);
  assert.deepEqual(posByNumber([null, ''], db.pos), []);
});

test('balance by number: the rest of p1 in USD at the bank rate, from the company’s default account', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 7000, currency: 'USD', debit_amount: 113_470_000, debit_currency: 'IDR', fee: 150000, fee_currency: 'IDR', beneficiary_name: 'NINGBO SOLAR CO LTD', reference: 'FT2612090001', remark: 'BAL PIO-2026017' } }, db);
  assert.equal(d.matched_by, 'number');
  assert.deepEqual(d.allocations, [{ po_id: 'p1', category: 'balance_payment', amount: 7000 }]);
  assert.equal(d.bank_rate, 16210);
  assert.equal(d.bank_account_id, 'a2');
  assert.equal(d.supplier_id, 's1');
  assert.equal(d.fee, 150000);
  assert.deepEqual(paymentBlocks(d), []);
});

test('no number: the supplier and an amount that fits what is still owed', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 4000, currency: 'USD', bank_rate: 16200, beneficiary_name: 'Ningbo Solar' } }, db);
  assert.equal(d.matched_by, 'amount');
  assert.equal(d.allocations[0].po_id, 'p2');
  // Nothing paid on p2 yet, and 4000 settles it → balance, not a down payment.
  assert.equal(d.allocations[0].category, 'balance_payment');
  assert.ok(paymentFlags(d, db).some((f) => f.text.startsWith('Matched by the supplier and the amount')));
});

test('a first payment smaller than the order is a down payment; after a balance it is an additional balance', () => {
  assert.equal(guessCategory(db.pos[1], db.costs, 1200), 'down_payment');
  assert.equal(guessCategory(db.pos[0], [...db.costs, { po_id: 'p1', cost_category: 'balance_payment', amount: 7000, currency: 'USD' }], 10), 'additional_balance_payment');
});

test('nothing matched: the person picks the PO, and Save is blocked until then', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 99, currency: 'USD', bank_rate: 16000, beneficiary_name: 'Somebody Else' } }, db);
  assert.equal(d.matched_by, null);
  assert.equal(d.allocations[0].po_id, null);
  assert.ok(paymentBlocks(d).some((f) => f.field === 'allocations[0].po_id'));
});

test('one transfer for two POs: split by what is still owed when that adds up', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 11000, currency: 'USD', bank_rate: 16100, remark: 'PIO-2026017 PIO-2026018' } }, db);
  assert.deepEqual(d.allocations.map((a) => [a.po_id, a.amount]), [['p1', 7000], ['p2', 4000]]);
  const plan = planPaymentWrite(d);
  assert.ok('write' in plan);
  if ('write' in plan) {
    assert.equal(plan.write.batch?.total_amount, 11000);
    assert.equal(plan.write.costs.length, 2);
  }
});

test('Save is blocked without the bank rate on a foreign payment, or when the lines do not add up', () => {
  const base: PaymentDraft = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 7000, currency: 'USD', bank_rate: 16200, remark: 'PIO-2026017' } }, db);
  assert.ok(paymentBlocks({ ...base, bank_rate: null }).some((f) => f.field === 'bank_rate'));
  assert.ok(paymentBlocks({ ...base, currency: 'EUR' }).some((f) => f.field === 'currency'));
  assert.ok(paymentBlocks({ ...base, payment_date: '09/12/2026' }).some((f) => f.field === 'payment_date'));
  const two = { ...base, allocations: [{ po_id: 'p1', category: 'balance_payment', amount: 5000 }, { po_id: 'p2', category: 'down_payment', amount: 1000 }] };
  assert.ok(paymentBlocks(two).some((f) => f.text.startsWith('The PO lines add up')));
  const twice = { ...base, allocations: [{ po_id: 'p1', category: 'balance_payment', amount: 3500 }, { po_id: 'p1', category: 'balance_payment', amount: 3500 }] };
  assert.ok(paymentBlocks(twice).some((f) => f.text.startsWith('The same PO')));
});

test('warnings: overpaying, an unpayable PO, the same payment twice', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-11-05', amount: 3000, currency: 'USD', bank_rate: 15900, reference: 'TT REF 7781', remark: 'PIO-2026017' } }, db);
  const flags = paymentFlags(d, db);
  assert.ok(flags.some((f) => f.text.startsWith('A payment like this is already recorded')));
  const over = paymentFlags({ ...d, reference: '', amount: 9000, allocations: [{ po_id: 'p1', category: 'balance_payment', amount: 9000 }] }, db);
  assert.ok(over.some((f) => f.text.startsWith('This is more than is still owed')));
  const draftPo = paymentFlags({ ...d, currency: 'IDR', bank_rate: null, allocations: [{ po_id: 'p4', category: 'down_payment', amount: 1000 }] }, db);
  assert.ok(draftPo.some((f) => f.text.includes('check that it should be paid')));
  // Every flag is a phrase with values, never a block on warnings alone.
  assert.equal(over.filter((f) => f.level === 'block').length, 0);
});

test('Save writes principal at the bank rate, and the fee on the same PO in rupiah', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 7000, currency: 'USD', bank_rate: 16210, fee: 150000, fee_currency: 'IDR', reference: 'FT1', remark: 'BAL PIO-2026017' } }, db);
  const plan = planPaymentWrite(d);
  assert.ok('write' in plan);
  if (!('write' in plan)) return;
  assert.equal(plan.write.batch, null);
  assert.deepEqual(plan.write.costs, [
    { po_id: 'p1', cost_category: 'balance_payment', amount: 7000, currency: 'USD', exchange_rate: 16210, payment_date: '2026-12-09', notes: 'FT1 · BAL PIO-2026017', bank_account_id: 'a2' },
    { po_id: 'p1', cost_category: 'admin_bank_fee', amount: 150000, currency: 'IDR', exchange_rate: null, payment_date: '2026-12-09', notes: 'FT1 · BAL PIO-2026017', bank_account_id: 'a2' },
  ]);
});

test('a fee over two POs is split by their share, and the rupiah add up exactly', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 11000, currency: 'USD', bank_rate: 16100, fee: 100001, fee_currency: 'IDR', remark: 'PIO-2026017 PIO-2026018' } }, db);
  const plan = planPaymentWrite(d);
  assert.ok('write' in plan);
  if (!('write' in plan)) return;
  const fees = plan.write.costs.filter((c) => c.cost_category === 'admin_bank_fee').map((c) => c.amount as number);
  assert.equal(fees.reduce((a, x) => a + x, 0), 100001);
  assert.equal(fees.length, 2);
});

test('the audit diff names what the person changed', () => {
  const d = paymentDraftFrom({ payment: { payment_date: '2026-12-09', amount: 7000, currency: 'USD', bank_rate: 16210, remark: 'PIO-2026017' } }, db);
  const after = { ...d, bank_rate: 16250, allocations: [{ ...d.allocations[0], category: 'additional_balance_payment' }] };
  assert.deepEqual(diffPayment(d, after).map((c) => c.field), ['bank_rate', 'allocations']);
});
