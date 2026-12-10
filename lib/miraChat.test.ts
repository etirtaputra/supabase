/**
 * Ask MIRA: her answer → words and drafts; the person's files → what she gets;
 * a server that refuses pictures → the same turn once more as text. Against
 * the local mock only (lib/dev/miraMock), never the real API.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMiraMock } from './dev/miraMock.ts';
import { chatWithMira } from './miraClient.ts';
import {
  parseChatReply, parsePaymentBlock, userTurn, historyMessages, draftFile, draftLabel, chatSystemPrompt, DRAFT_FENCE,
} from './miraChat.ts';
import { checkFileRefs, ChatInputError } from './miraChatProcess.ts';

const KEY = 'test-key-not-real';
const block = (o: unknown) => '```' + DRAFT_FENCE + '\n' + JSON.stringify(o, null, 1) + '\n```';

test('the system prompt: no writes from the chat, entries as draft blocks', () => {
  const p = chatSystemPrompt({ today: '2026-12-10', userName: 'Eric' });
  assert.match(p, /Do NOT create, change or delete/);
  assert.match(p, new RegExp('```' + DRAFT_FENCE));
  assert.match(p, /Never put account numbers or card numbers/);
  assert.match(p, /2026-12-10/);
});

test('a reply with a quote and a payment → two drafts, the words without the blocks', () => {
  const reply = [
    'I found the quote in the Basecamp channel. Here it is:',
    block({ type: 'quote', file: null, doc_number: 'Q-77', doc_date: '2026-12-01', supplier_name: 'ACME', currency: 'usd',
      items: [{ description: 'Inverter 50 kW', part_number: 'SUN-50K', qty: 2, unit: 'pcs', unit_price: 4100, discount: null, line_total: 8200 }],
      total: 8200 }),
    'And the payment slip:',
    block({ type: 'payment', file: 'slip.jpg', payment_date: '2026-12-09', amount: '4100', currency: 'usd', bank_rate: 16250,
      beneficiary_name: 'ACME', reference: 'TT-123', po_numbers: ['PI-2026-55'] }),
    'Check them in the Inbox.',
  ].join('\n\n');
  const r = parseChatReply(reply);
  assert.deepEqual(r.errors, []);
  assert.equal(r.drafts.length, 2);
  assert.ok(!r.text.includes(DRAFT_FENCE));
  assert.match(r.text, /Basecamp channel/);
  assert.match(r.text, /Check them in the Inbox/);

  const [q, p] = r.drafts;
  assert.equal(q.kind, 'deal');
  if (q.kind === 'deal') {
    assert.equal(q.docType, 'quote');
    assert.equal(q.doc.currency, 'USD');
    assert.equal(q.doc.items[0].qty, 2);
    assert.equal(q.read.quote_number, 'Q-77');
  }
  assert.equal(p.kind, 'payment');
  assert.equal(p.file, 'slip.jpg');
  assert.equal(p.read.document_type, 'payment_proof');
  assert.equal(p.read.payment?.amount, 4100);
  assert.equal(p.read.payment?.currency, 'USD');
  assert.deepEqual(p.read.references, ['PI-2026-55']);
  assert.equal(draftLabel(p), 'Payment USD 4100 to ACME');
  assert.equal(draftLabel(q), 'Quote Q-77 · ACME');
});

test('a bad block is reported and never half-used; the good one still counts', () => {
  const reply = [
    block({ type: 'po', doc_number: 'PO-1', items: [{ qty: 'two' }] }),
    '```' + DRAFT_FENCE + '\n{ not json\n```',
    block({ type: 'invoice' }),
    block({ type: 'payment', amount: -5 }),
    block({ type: 'po', doc_number: 'PO-2', items: [] }),
  ].join('\n');
  const r = parseChatReply(reply);
  assert.equal(r.drafts.length, 1);
  assert.equal(r.drafts[0].kind === 'deal' && r.drafts[0].doc.doc_number, 'PO-2');
  assert.equal(r.errors.length, 4);
  assert.match(r.errors[0], /^Entry 1: .*qty/);
  assert.match(r.errors[1], /^Entry 2: the JSON does not parse/);
  assert.match(r.errors[2], /type must be quote, po or payment/);
  assert.match(r.errors[3], /amount must be above 0/);
});

test('a payment block: dates and numbers are checked', () => {
  assert.equal(parsePaymentBlock({ payment_date: '9 Dec 2026' }).ok, false);
  assert.equal(parsePaymentBlock({ amount: '1,000' }).ok, false);
  assert.equal(parsePaymentBlock({ po_numbers: 'PO-1' }).ok, false);
  const ok = parsePaymentBlock({ amount: 10, currency: 'idr' });
  assert.ok(ok.ok && ok.read.payment?.currency === 'IDR');
});

test('the person\'s turn: pictures as pictures, other files as text with a link; text only on request', () => {
  const files = [
    { name: 'slip.jpg', mime: 'image/jpeg', size: 2048, imageUrl: 'data:image/jpeg;base64,AAAA', text: 'TRANSFER 4,100 USD', link: 'https://x/slip' },
    { name: 'pi.xlsx', mime: 'application/vnd.ms-excel', size: 4096, text: 'Item | Qty', link: 'https://x/pi' },
  ];
  const withPics = userTurn('Enter these', files);
  assert.ok(Array.isArray(withPics.content));
  const parts = withPics.content as { type: string; text?: string }[];
  assert.ok(parts.some((p) => p.type === 'image_url'));
  assert.ok(parts.some((p) => p.type === 'text' && /pi\.xlsx[\s\S]*Item \| Qty/.test(p.text ?? '')));

  const text = userTurn('Enter these', files, true);
  assert.equal(typeof text.content, 'string');
  assert.match(String(text.content), /slip\.jpg[\s\S]*TRANSFER 4,100 USD/);
  assert.match(String(text.content), /valid 1 hour: https:\/\/x\/slip/);
  assert.ok(!String(text.content).includes('base64'));

  assert.equal(userTurn('hi', []).content, 'hi');
});

test('history names old files, never sends them again', () => {
  const h = historyMessages([{ role: 'user', content: 'see this', files: [{ name: 'a.pdf' }] }, { role: 'assistant', content: 'ok' }]);
  assert.equal(h[0].content, 'see this\n[Attached then: a.pdf]');
  assert.equal(h[1].content, 'ok');
});

test('which file a draft came from: the one it names, else the only one', () => {
  const files = [{ name: 'Slip Dec.jpg' }, { name: 'PI-55.pdf' }];
  const d = parseChatReply(block({ type: 'payment', file: 'pi-55.pdf', amount: 1 })).drafts[0];
  assert.equal(draftFile(d, files)?.name, 'PI-55.pdf');
  const none = parseChatReply(block({ type: 'payment', amount: 1 })).drafts[0];
  assert.equal(draftFile(none, files), null);
  assert.equal(draftFile(none, [files[0]])?.name, 'Slip Dec.jpg');
});

test('chat files must be the caller\'s own, ≤ 20 MB, ≤ 10', () => {
  const me = '11111111-1111-1111-1111-111111111111';
  assert.deepEqual(checkFileRefs(me, [{ path: `${me}/c/a.png`, name: 'a.png', mime: 'IMAGE/PNG', size: 10 }]),
    [{ path: `${me}/c/a.png`, name: 'a.png', mime: 'image/png', size: 10 }]);
  assert.throws(() => checkFileRefs(me, [{ path: 'someone-else/a.png', size: 1 }]), (e: unknown) => e instanceof ChatInputError && e.status === 403);
  assert.throws(() => checkFileRefs(me, [{ path: `${me}/../x/a.png`, size: 1 }]), ChatInputError);
  assert.throws(() => checkFileRefs(me, [{ path: `${me}/a`, size: 21 * 1024 * 1024 }]), (e: unknown) => e instanceof ChatInputError && e.status === 413);
  assert.throws(() => checkFileRefs(me, Array.from({ length: 11 }, () => ({ path: `${me}/a`, size: 1 }))), ChatInputError);
  assert.deepEqual(checkFileRefs(me, undefined), []);
});

test('a server that refuses pictures: the same turn goes once more as text', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ rejectImages: true, reply: 'Got it as text.' }] });
  try {
    const files = [{ name: 'slip.jpg', mime: 'image/jpeg', size: 10, imageUrl: 'data:image/jpeg;base64,AAAA', link: 'https://x/slip' }];
    let fallbackCalled = 0;
    const r = await chatWithMira({ url: mira.url, key: KEY }, [userTurn('read this', files)], async () => {
      fallbackCalled++;
      return [userTurn('read this', [{ ...files[0], imageUrl: null, text: 'OCR TEXT' }], true)];
    });
    assert.equal(r.reply, 'Got it as text.');
    assert.equal(r.imagesSent, false);
    assert.equal(fallbackCalled, 1);
    assert.equal(mira.requests.length, 2);
    assert.match(String(mira.requests[1].body.messages?.[0].content), /OCR TEXT/);
  } finally { await mira.close(); }
});

test('a server that takes pictures: one call, pictures sent', async () => {
  const mira = await startMiraMock({ key: KEY, steps: [{ reply: 'Seen.' }] });
  try {
    const files = [{ name: 'slip.jpg', mime: 'image/jpeg', size: 10, imageUrl: 'data:image/jpeg;base64,AAAA' }];
    const r = await chatWithMira({ url: mira.url, key: KEY }, [userTurn('read this', files)], async () => { throw new Error('not called'); });
    assert.equal(r.imagesSent, true);
    assert.equal(mira.requests.length, 1);
  } finally { await mira.close(); }
});
