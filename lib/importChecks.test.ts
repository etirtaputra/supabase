/** The review step: totals that add up (or not), what blocks Save, the audit diff, and the rows Save writes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTotals, computedLineTotal, reviewFlags, blocking, diffDraft, planImportWrite, draftFromImport, tolerance, type ImportDraft } from './importChecks.ts';
import type { ImportDoc } from './importSchema.ts';

const draft = (over: Partial<ImportDraft> = {}): ImportDraft => ({
  doc_type: 'quote', doc_number: 'Q-1', doc_date: '2026-12-01', supplier_name: 'KSTAR', supplier_id: 's1', company_id: 'c1',
  currency: 'USD', exchange_rate: null,
  items: [
    { description: 'Inverter', part_number: 'BluE-S 10K', brand: 'KSTAR', qty: 4, unit: 'pcs', unit_price: 1200, discount: 0, line_total: 4800, component_id: 'k1' },
    { description: 'Battery', part_number: 'BluE-PACK5.1', brand: 'KSTAR', qty: 10, unit: 'pcs', unit_price: 850.5, discount: 5, line_total: 8500, component_id: 'k2' },
  ],
  subtotal: 13300, tax: 0, freight: 200, total: 13500,
  payment_terms: '', delivery_terms: 'FOB', validity: '', notes: '',
  ...over,
});

test('line total = qty × unit price − discount', () => {
  assert.equal(computedLineTotal({ qty: 10, unit_price: 850.5, discount: 5 }), 8500);
  assert.equal(computedLineTotal({ qty: null, unit_price: 1, discount: 0 }), null);
});

test('everything adds up: every check is ok', () => {
  const c = checkTotals(draft());
  assert.equal(c.filter((x) => x.kind === 'line').length, 2);
  assert.ok(c.every((x) => x.ok), JSON.stringify(c));
});

test('a wrong line, a wrong subtotal and a wrong total are each flagged', () => {
  const d = draft({ subtotal: 13400, total: 14000 });
  d.items[0] = { ...d.items[0], line_total: 4700 };
  const bad = checkTotals(d).filter((x) => !x.ok).map((x) => x.kind);
  assert.deepEqual(bad.sort(), ['line', 'subtotal', 'total']);
  const flags = reviewFlags(d);
  assert.ok(flags.some((f) => f.field === 'items[0].line_total' && f.level === 'warn'));
  assert.ok(flags.some((f) => f.field === 'subtotal'));
  assert.ok(flags.some((f) => f.field === 'total'));
  assert.equal(blocking(flags).length, 0, 'a mismatch is shown, not a block: the document may simply be wrong');
});

test('rounding: one rupiah in IDR, one cent otherwise; tax and freight are added', () => {
  assert.equal(tolerance('IDR'), 1);
  assert.equal(tolerance('USD'), 0.01);
  const idr = draft({ currency: 'IDR', items: [{ ...draft().items[0], qty: 3, unit_price: 333333.33, discount: 0, line_total: 1000000 }], subtotal: 1000000, tax: 110000, freight: 0, total: 1110000 });
  assert.ok(checkTotals(idr).every((x) => x.ok), JSON.stringify(checkTotals(idr)));
});

test('missing supplier, company, date, currency or quantity blocks Save', () => {
  const d = draft({ supplier_id: null, company_id: null, doc_date: '', currency: '' });
  d.items[1] = { ...d.items[1], qty: null };
  const fields = blocking(reviewFlags(d)).map((f) => f.field);
  for (const f of ['supplier_id', 'company_id', 'doc_date', 'currency', 'items[1].qty']) assert.ok(fields.includes(f), f);
});

test('a decimal quantity and a currency ICAPROC does not store block Save', () => {
  const d = draft({ currency: 'EUR' });
  d.items[0] = { ...d.items[0], qty: 2.5 };
  const fields = blocking(reviewFlags(d)).map((f) => f.field);
  assert.ok(fields.includes('currency'));
  assert.ok(fields.includes('items[0].qty'));
});

test('an unmatched item: a warning on a quote, a block on a PO; a USD PO needs a rate', () => {
  const q = draft();
  q.items[0] = { ...q.items[0], component_id: null };
  assert.equal(blocking(reviewFlags(q)).length, 0);
  assert.ok(reviewFlags(q).some((f) => f.field === 'items[0].component_id' && f.level === 'warn'));
  const po = { ...q, doc_type: 'po' as const };
  const fields = blocking(reviewFlags(po)).map((f) => f.field);
  assert.ok(fields.includes('items[0].component_id'));
  assert.ok(fields.includes('exchange_rate'));
});

test('fields MIRA was unsure of are marked', () => {
  const f = reviewFlags(draft(), ['doc_date', 'items[1].unit_price']);
  assert.ok(f.some((x) => x.field === 'doc_date' && x.level === 'warn'));
  assert.ok(f.some((x) => x.field === 'items[1].unit_price'));
});

test('the audit diff lists exactly what the person changed', () => {
  const before = draft();
  const after = draft({ doc_number: 'Q-1A', supplier_id: 's2' });
  after.items[1] = { ...after.items[1], qty: 12 };
  after.items.push({ ...after.items[0], description: 'Cable' });
  const ch = diffDraft(before, after);
  assert.deepEqual(ch.map((c) => c.field), ['doc_number', 'supplier_id', 'items[1].qty', 'items[2]']);
  assert.deepEqual(diffDraft(before, draft()), []);
});

test('Save refuses while anything blocks', () => {
  const r = planImportWrite(draft({ supplier_id: null }), { itemId: 'i1', email: 'a@b' });
  assert.ok(r.errors.length > 0);
  assert.ok(!('write' in r));
});

test('a quote is saved Open, with the discount folded into the net price', () => {
  const r = planImportWrite(draft(), { itemId: 'i1', email: 'buyer@example.com' });
  assert.ok('write' in r);
  const w = r.write;
  assert.equal(w.quote.status, 'Open');
  assert.equal(w.quote.pi_number, 'Q-1');
  assert.equal(w.quote.received_by, 'buyer@example.com');
  assert.equal(w.po, null);
  assert.equal(w.quoteLines.length, 2);
  assert.equal(w.quoteLines[1].unit_price, 850);
  assert.equal(w.quoteLines[1].quantity, 10);
});

test('a PO is saved Draft under an Accepted quote; the total is stamped after the lines', () => {
  const r = planImportWrite(draft({ doc_type: 'po', doc_number: 'PO-77', exchange_rate: 16200 }), { itemId: 'i1', email: null });
  assert.ok('write' in r);
  const w = r.write;
  assert.equal(w.quote.status, 'Accepted');
  assert.equal(w.po?.status, 'Draft');
  assert.equal(w.po?.po_number, 'PO-77');
  assert.equal(w.po?.exchange_rate, 16200);
  assert.equal(w.po?.total_value, null, 'written last, after the lines (recalculate_po_total trigger)');
  assert.equal(w.poTotal, 13500);
  assert.equal(w.poLines[0].unit_cost, 1200);
});

test('the first draft matches supplier, buyer and items by name', () => {
  const doc: ImportDoc = {
    doc_type: 'quote', doc_number: 'Q', doc_date: '2026-12-01', supplier_name: 'Kstar New Energy', buyer_name: null, currency: 'usd',
    items: [{ description: 'Hybrid inverter', part_number: 'BluE-S 10K', brand: 'KSTAR', qty: 1, unit: 'pcs', unit_price: 1, discount: 0, line_total: 1 }],
    subtotal: 1, tax: null, freight: null, total: 1, payment_terms: null, delivery_terms: null, validity: null, notes: null, uncertain_fields: [],
  };
  const d = draftFromImport(doc, {
    suppliers: [{ supplier_id: 's1', supplier_name: 'KSTAR New Energy Co., Ltd.' }, { supplier_id: 's2', supplier_name: 'Growatt' }],
    companies: [{ company_id: 'c1', legal_name: 'PT Only Company' }],
    components: [{ component_id: 'k1', supplier_model: 'BluE-S 10K', internal_description: 'KSTAR hybrid 10 kW', brand: 'KSTAR' }],
  });
  assert.equal(d.supplier_id, 's1');
  assert.equal(d.company_id, 'c1', 'one company: it is the one');
  assert.equal(d.currency, 'USD');
  assert.equal(d.items[0].component_id, 'k1');
});
