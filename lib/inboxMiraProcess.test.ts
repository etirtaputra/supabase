/**
 * The whole read, end to end, without a network: a file in a fake store →
 * text → the MIRA mock → the Inbox row and the audit log. Checks what is
 * written where, and that nothing goes into quotes or POs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMiraMock } from './dev/miraMock.ts';
import { makePdf } from './dev/testPdf.ts';
import { processMiraItem, AUDIT_TABLE } from './inboxMiraProcess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

const KEY = 'mock-key';

function fakeDb(file: Uint8Array) {
  const tables: Record<string, Record<string, unknown>[]> = {
    '2.0_suppliers': [{ supplier_id: 's1', supplier_name: 'KSTAR New Energy Co., Ltd.' }],
    '1.0_companies': [{ company_id: 'c1', legal_name: 'PT Example Energi' }],
    '3.0_components': [{ component_id: 'k1', supplier_model: 'BluE-S 10K', internal_description: 'KSTAR hybrid inverter 10 kW', brand: 'KSTAR' }],
  };
  const inserts: { table: string; row: Record<string, unknown> }[] = [];
  const updates: { table: string; patch: Record<string, unknown>; id: unknown }[] = [];
  const from = (table: string) => {
    const q = {
      select: () => q, order: () => q, is: () => q,
      range: async (f: number, to: number) => ({ data: (tables[table] ?? []).slice(f, to + 1), error: null }),
      insert: async (row: Record<string, unknown>) => { inserts.push({ table, row }); return { error: null }; },
      update: (patch: Record<string, unknown>) => ({
        eq: (_k: string, id: unknown) => ({ select: () => ({ single: async () => { updates.push({ table, patch, id }); return { data: { item_id: id, ...patch }, error: null }; } }) }),
      }),
    };
    return q;
  };
  const db = { from, storage: { from: () => ({ download: async () => ({ data: new Blob([file as BlobPart]), error: null }) }) } };
  return { db: db as unknown as SupabaseClient, inserts, updates };
}

const item = { item_id: 'i-1', file_path: 'mira/2026/12/x-q.pdf', file_name: 'q.pdf', mime_type: 'application/pdf', file_sha256: 'abc', doc_type_requested: 'quote' };
const pdf = makePdf(['QUOTATION No. Q-118', 'KSTAR New Energy Co., Ltd.', 'BluE-S 10K hybrid inverter 4 pcs USD 1200 = 4800', 'TOTAL USD 4800']);
const good = JSON.stringify({ doc_type: 'quote', doc_number: 'Q-118', doc_date: '2026-12-01', supplier_name: 'KSTAR New Energy', buyer_name: 'PT Example Energi', currency: 'USD',
  items: [{ description: 'Hybrid inverter', part_number: 'BluE-S 10K', brand: 'KSTAR', qty: 4, unit: 'pcs', unit_price: 1200, discount: 0, line_total: 4800 }],
  subtotal: 4800, tax: 0, freight: 0, total: 4800, uncertain_fields: [] });

test('a good read: draft stored on the row, audit line with the raw reply, no quote or PO written', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: good }] });
  const f = fakeDb(pdf);
  try {
    const row = await processMiraItem(f.db, item, { cfg: { url: mira.url, key: KEY } });
    assert.equal(row.status, 'proposed');
    assert.equal(row.text_method, 'pdf_text');
    assert.match(String(mira.requests[0].body.messages?.[1].content ?? ''), /Q-118/, 'MIRA got the PDF text');
    const ex = row.extracted as { draft: { supplier_id: string; company_id: string; items: { component_id: string }[] }; mira_raw: string[] };
    assert.equal(ex.draft.supplier_id, 's1');
    assert.equal(ex.draft.company_id, 'c1');
    assert.equal(ex.draft.items[0].component_id, 'k1');
    assert.deepEqual(ex.mira_raw, [good]);
    const audit = f.inserts.filter((x) => x.table === AUDIT_TABLE);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].row.event, 'read');
    assert.equal(audit[0].row.raw_reply, good);
    assert.deepEqual(f.inserts.filter((x) => /^(4|5)\./.test(x.table)), [], 'reading never writes a deal');
    assert.deepEqual(f.updates.map((u) => u.table), ['43.0_inbox_items']);
  } finally { await mira.close(); }
});

test('two bad answers: the row fails with her raw replies kept for the screen; the audit says why', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: 'I added it to ICAPROC for you!' }, { reply: 'Done.' }] });
  const f = fakeDb(pdf);
  try {
    const row = await processMiraItem(f.db, item, { cfg: { url: mira.url, key: KEY } });
    assert.equal(row.status, 'failed');
    assert.deepEqual((row.extracted as { mira_raw: string[] }).mira_raw, ['I added it to ICAPROC for you!', 'Done.']);
    const audit = f.inserts.find((x) => x.table === AUDIT_TABLE)?.row;
    assert.equal(audit?.event, 'read_failed');
    assert.match(String(audit?.raw_reply), /Answer 2/);
  } finally { await mira.close(); }
});

test('MIRA not set up on the server: a clear failure, no call made', async () => {
  const f = fakeDb(pdf);
  const saved = { url: process.env.MIRA_API_URL, key: process.env.MIRA_API_KEY };
  delete process.env.MIRA_API_URL; delete process.env.MIRA_API_KEY;
  try {
    const row = await processMiraItem(f.db, item);
    assert.equal(row.status, 'failed');
    assert.match(String(row.error), /MIRA is not set up on the server/);
  } finally {
    if (saved.url !== undefined) process.env.MIRA_API_URL = saved.url;
    if (saved.key !== undefined) process.env.MIRA_API_KEY = saved.key;
  }
});
