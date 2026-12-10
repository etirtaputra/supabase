/**
 * MIRA's API client, against the local mock (lib/dev/miraMock) — never the
 * real API. Contract, retry once, timeout, clear errors, no key in messages.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMiraMock } from './dev/miraMock.ts';
import { askMira, readWithMira, miraConfigFromEnv, MiraError, MIRA_MODEL } from './miraClient.ts';

const KEY = 'test-key-not-real';
const json = (o: unknown) => JSON.stringify(o);
const reply = { doc_type: 'quote', doc_number: 'Q-9', doc_date: '2026-12-01', supplier_name: 'ACME', currency: 'IDR',
  items: [{ description: 'Cable', part_number: 'NYY 4x16', qty: 100, unit: 'm', unit_price: 95000, discount: 0, line_total: 9500000 }],
  subtotal: 9500000, tax: 1045000, total: 10545000 };

test('the request: POST /chat/completions, model hermes-agent, Bearer key, system message first', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: json(reply) }] });
  try {
    const r = await readWithMira({ url: mira.url, key: KEY }, 'QUOTATION Q-9 …', 'quote', { fileName: 'q9.pdf', method: 'pdf_text' });
    assert.ok(r.ok);
    assert.equal(r.tries, 1);
    assert.equal(mira.requests.length, 1);
    const req = mira.requests[0];
    assert.equal(req.auth, `Bearer ${KEY}`);
    assert.equal(req.body.model, MIRA_MODEL);
    assert.equal(req.body.messages?.[0].role, 'system');
    assert.match(String(req.body.messages?.[0].content ?? ''), /Do NOT create, change or delete anything in ICAPROC/);
    assert.match(String(req.body.messages?.[1].content ?? ''), /QUOTATION Q-9/);
  } finally { await mira.close(); }
});

test('a bad answer is retried once with the errors; a good second answer is used', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: 'Sure! Here is the quote: …' }, { reply: json(reply) }] });
  try {
    const r = await readWithMira({ url: mira.url, key: KEY }, 'text', 'quote');
    assert.ok(r.ok);
    assert.equal(r.tries, 2);
    assert.equal(r.replies.length, 2);
    const retry = mira.requests[1].body.messages ?? [];
    assert.equal(retry[2].role, 'assistant');
    assert.match(String(retry[3].content), /cannot be used/);
  } finally { await mira.close(); }
});

test('two bad answers: not ok, both raw replies returned for the screen and the log', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: 'no' }, { reply: '{"items": "x"}' }] });
  try {
    const r = await readWithMira({ url: mira.url, key: KEY }, 'text', 'po');
    assert.equal(r.ok, false);
    assert.deepEqual(r.replies, ['no', '{"items": "x"}']);
    assert.equal(mira.requests.length, 2, 'retried once, not more');
    if (!r.ok) assert.ok(r.errors.length > 0);
  } finally { await mira.close(); }
});

test('no answer within the timeout: a clear "did not answer" error', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: json(reply), delayMs: 500 }] });
  try {
    await assert.rejects(askMira({ url: mira.url, key: KEY, timeoutMs: 100 }, [{ role: 'user', content: 'x' }]),
      (e: unknown) => e instanceof MiraError && e.code === 'timeout' && /did not answer within/.test(e.message));
  } finally { await mira.close(); }
});

test('HTTP errors: a wrong key says so, without printing the key', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: 'x' }] });
  try {
    await assert.rejects(askMira({ url: mira.url, key: 'wrong-secret-123' }, [{ role: 'user', content: 'x' }]),
      (e: unknown) => e instanceof MiraError && e.status === 401 && /MIRA_API_KEY/.test(e.message) && !e.message.includes('wrong-secret-123'));
  } finally { await mira.close(); }
  const down = await startMiraMock({ key: KEY, steps: [{ status: 502 }] });
  try {
    await assert.rejects(askMira({ url: down.url, key: KEY }, [{ role: 'user', content: 'x' }]), (e: unknown) => e instanceof MiraError && e.code === 'http' && e.status === 502);
  } finally { await down.close(); }
});

test('an empty answer and an unreachable server are clear errors', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: '   ' }] });
  try {
    await assert.rejects(askMira({ url: mira.url, key: KEY }, [{ role: 'user', content: 'x' }]), (e: unknown) => e instanceof MiraError && e.code === 'empty');
  } finally { await mira.close(); }
  await assert.rejects(askMira({ url: 'http://127.0.0.1:9/v1', key: KEY }, [{ role: 'user', content: 'x' }]), (e: unknown) => e instanceof MiraError && e.code === 'unreachable');
});

test('config comes from MIRA_API_URL and MIRA_API_KEY; a missing one names the variable, never the key', () => {
  assert.deepEqual(miraConfigFromEnv({ MIRA_API_URL: 'https://mira.example/v1/', MIRA_API_KEY: 'k' }), { url: 'https://mira.example/v1', key: 'k' });
  assert.throws(() => miraConfigFromEnv({ MIRA_API_URL: 'https://mira.example/v1' }), (e: unknown) => e instanceof MiraError && e.code === 'not_configured' && /MIRA_API_KEY/.test(e.message));
  assert.throws(() => miraConfigFromEnv({ MIRA_API_KEY: 'secret-abc' }), (e: unknown) => e instanceof MiraError && /MIRA_API_URL/.test(e.message) && !e.message.includes('secret-abc'));
});
