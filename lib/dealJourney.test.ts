/**
 * The deal's journey strip (lib/dealJourney.ts): one PO, read off the answers
 * the Progress board, the deal card and the shipment tracker already give.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { journeyOf, quoteJourney, progressOf, laggard, nextStepId, type JourneyPo } from './dealJourney.ts';
import type { Shipment } from './shipments.ts';
import type { POCost } from '../types/database.ts';

const TODAY = '2026-12-08';
const po = (over: Partial<JourneyPo> = {}): JourneyPo => ({
  po_id: 7 as unknown as JourneyPo['po_id'], po_number: 'PIO-2026028', pi_number: 'RP2026120305', po_date: '2026-12-03',
  status: 'Sent', currency: 'USD', total_value: 100_000, exchange_rate: 16_000, ...over,
} as JourneyPo);
const pay = (cat: string, amount: number, date = '2026-12-04'): POCost => ({
  cost_id: `${cat}-${amount}`, po_id: 7, cost_category: cat, amount, currency: 'USD', payment_date: date,
} as unknown as POCost);
const ship = (over: Partial<Shipment> = {}): Shipment => ({
  shipment_id: 's1', po_id: '7', mode: 'sea', carrier: null, forwarder: null, doc_number: null, doc_date: null, bl_type: null,
  bl_in_hand_at: null, vessel: 'ERASMUS LEO', vessel_imo: null, voyage: null, containers: [], port_loading: 'SHEKOU',
  port_discharge: 'JAKARTA', etd: '2026-12-07', atd: null, eta: '2026-12-14', ata: null, do_at: null, pib_at: null, lane: null,
  sppb_at: null, free_time_until: null, delivered_at: null, note: null, inbox_item_id: null,
  created_at: '2026-12-07T05:36:00Z', created_by_email: null, updated_at: '2026-12-07T05:36:00Z', updated_by_email: null, ...over,
});
const ids = (j: ReturnType<typeof journeyOf>) => j.steps.map((s) => s.id);
const st = (j: ReturnType<typeof journeyOf>, id: string) => j.steps.find((s) => s.id === id)!;

test('an import runs the whole strip; a rupiah supply skips papers, voyage and customs', () => {
  assert.deepEqual(ids(journeyOf(po(), [], [], TODAY)),
    ['pi', 'po', 'dp', 'loaded', 'balance', 'docs', 'hard_copy', 'departed', 'arrived', 'pib', 'received']);
  assert.deepEqual(ids(journeyOf(po({ currency: 'IDR', total_value: 2_000_000 }), [], [], TODAY)),
    ['pi', 'po', 'dp', 'balance', 'received']);
  // A domestic delivery that IS tracked as a shipment shows its voyage.
  assert.deepEqual(ids(journeyOf(po({ currency: 'IDR' }), [], [ship({ mode: 'land' })], TODAY)),
    ['pi', 'po', 'dp', 'balance', 'departed', 'arrived', 'received'], 'overland: no Loaded step');
});

test('the money: a DP, part of the balance, and a PO paid in one go (no DP → skipped, not stuck)', () => {
  const part = journeyOf(po(), [pay('down_payment', 30_000)], [], TODAY);
  assert.equal(st(part, 'dp').state, 'done');
  assert.equal(st(part, 'balance').state, 'partial');
  assert.equal(st(part, 'balance').fill, 0.3);
  assert.equal(part.steps[part.current].id, 'loaded', 'DP paid → loading is next');

  const oneGo = journeyOf(po(), [pay('balance_payment', 100_000)], [], TODAY);
  assert.equal(st(oneGo, 'dp').state, 'skipped');
  assert.equal(st(oneGo, 'balance').state, 'done');
  assert.equal(oneGo.steps[oneGo.current].id, 'docs', 'paid in full → documents next');
});

test('documents: CI and PL are ticked here, the BL comes from the shipment, "checked" closes the step', () => {
  const some = journeyOf(po({ ci_received_at: '2026-12-05T02:00:00Z' }), [], [ship({ doc_number: '281848266' })], TODAY);
  const d = st(some, 'docs');
  assert.equal(d.state, 'partial');
  assert.deepEqual(d.docs!.map((c) => [c.label, c.on, c.tickable]), [['CI', true, true], ['PL', false, true], ['BL', true, false]]);
  assert.equal(d.docs![2].at, '281848266');
  assert.equal(st(journeyOf(po({ docs_checked_at: '2026-12-06T00:00:00Z' }), [], [], TODAY), 'docs').state, 'done');
  // By air it is an AWB, not a BL.
  assert.equal(st(journeyOf(po(), [], [ship({ mode: 'air' })], TODAY), 'docs').docs![2].label, 'AWB');
});

test('loaded: the PIO-2026016 case — in the container 5 Dec, ETD 10 Dec, no BL yet', () => {
  const j = journeyOf(po(), [pay('down_payment', 30_000)], [ship({ loaded_at: '2026-12-05', etd: '2026-12-10' })], TODAY);
  assert.equal(st(j, 'loaded').state, 'done');
  assert.deepEqual(st(j, 'loaded').sub, { text: '{date}', vars: { date: '2026-12-05' } });
  assert.equal(st(j, 'departed').state, 'todo');
  assert.equal(st(j, 'docs').docs![2].on, false, 'no BL yet');
  // Sailing implies loading, typed or not.
  assert.equal(st(journeyOf(po(), [], [ship({ atd: '2026-12-07' })], TODAY), 'loaded').state, 'done');
});

test('the voyage reads the shipment tracker: booked → at sea (partial, ETA) → arrived', () => {
  const booked = journeyOf(po(), [], [ship()], TODAY);
  assert.equal(st(booked, 'departed').state, 'todo');
  assert.equal(st(booked, 'departed').sub?.text, 'ETD {date}');
  const atSea = journeyOf(po(), [], [ship({ atd: '2026-12-07' })], TODAY);
  assert.equal(st(atSea, 'departed').state, 'done');
  assert.equal(st(atSea, 'arrived').state, 'partial');
  assert.deepEqual(st(atSea, 'arrived').sub, { text: 'ETA {date}', vars: { date: '2026-12-14' } });
  assert.equal(st(journeyOf(po(), [], [ship({ atd: '2026-12-07', ata: '2026-12-14' })], TODAY), 'arrived').state, 'done');
  // A split order: one of two shipments sailed → the step is under way, not done.
  assert.equal(st(journeyOf(po(), [], [ship({ atd: '2026-12-07' }), ship({ shipment_id: 's2' })], TODAY), 'departed').state, 'partial');
});

test('received settles the papers — never the customs money (the Progress board\'s rule)', () => {
  const p = po({ status: 'Fully Received', actual_received_date: '2026-12-20' });
  const j = journeyOf(p, [pay('balance_payment', 100_000)], [], TODAY);
  assert.equal(st(j, 'docs').state, 'implied');
  assert.equal(st(j, 'hard_copy').state, 'implied');
  assert.equal(st(j, 'pib').state, 'alert', 'goods in, supplier paid, no PIB recorded');
  assert.equal(st(j, 'received').state, 'done');
  const paidPib = journeyOf(p, [pay('balance_payment', 100_000), pay('local_import_duty', 5_000)], [], TODAY);
  assert.equal(st(paidPib, 'pib').state, 'done');
  assert.equal(paidPib.current, -1, 'nothing left to do');
  // A finished journey waits for nothing — and must not be read as steps[-1].
  assert.equal(nextStepId(paidPib), null);
  assert.equal(nextStepId(j), 'pib');
  assert.equal(nextStepId(null), null);
});

test('the next step is the one past the furthest reached — a missing PI number does not hold a paid order back', () => {
  const j = journeyOf(po({ currency: 'IDR', total_value: 2_000_000, pi_number: undefined }),
    [{ ...pay('balance_payment', 2_000_000), currency: 'IDR' } as POCost], [], TODAY);
  assert.equal(st(j, 'pi').state, 'todo');
  assert.equal(j.steps[j.current].id, 'received');
  assert.equal(j.furthest?.id, 'balance');
});

test('a quote-only deal: the PI is behind us, the PO is next', () => {
  const q = quoteJourney('RP2026120305');
  assert.equal(q.kind, 'quote');
  assert.equal(q.current, 1);
  assert.equal(q.doneCount, 1);
});

test('a deal card speaks for its slowest PO', () => {
  const ahead = journeyOf(po(), [pay('balance_payment', 100_000)], [], TODAY);
  const behind = journeyOf(po({ status: 'Draft' }), [], [], TODAY);
  assert.ok(progressOf(ahead) > progressOf(behind));
  assert.equal(laggard([{ j: ahead, item: 'a' }, { j: behind, item: 'b' }])!.item, 'b');
});

test('Deal Lookup shows the strip on the card AND in the opened deal', () => {
  const src = readFileSync(join(process.cwd(), 'components/ui/DealLookupTab.tsx'), 'utf8');
  assert.match(src, /<JourneyBar\b/);
  assert.match(src, /<JourneyStepper\b/);
});
