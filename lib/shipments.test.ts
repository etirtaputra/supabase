import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STAGE_ORDER, SHIPMENT_FIELDS, stageOf, stepsFor, departed, transitFraction, headline, alerts, nextStep,
  vesselFinderUrl, history, draftFromDoc, parseContainers, changedFields, emptyDraft, matchShipmentPo, planShipmentWrite, poReceivedOn, shipmentView, sayEn,
  type Shipment, type ShipmentEvent,
} from './shipments.ts';
import { stateIds, groupSet } from './lifecycles.ts';
import { buildProposal } from './inboxMatch.ts';

const ship = (over: Partial<Shipment> = {}): Shipment => ({
  ...emptyDraft('po-1'),
  shipment_id: 's-1', created_at: '2026-12-01T03:00:00Z', created_by_email: 'a@x', updated_at: '2026-12-01T03:00:00Z', updated_by_email: null,
  ...over,
});
const TODAY = '2026-12-10';

test('the stages are the lifecycle’s, in its order', () => {
  assert.deepEqual(STAGE_ORDER, stateIds('shipment'));
  // 'loaded' added 2026-12-08 (owner: in the container, not shipped, before the BL).
  assert.deepEqual(STAGE_ORDER, ['booked', 'loaded', 'departed', 'arrived', 'cleared', 'delivered']);
  assert.deepEqual([...groupSet('shipment', 'moving')], ['booked', 'loaded', 'departed', 'arrived', 'cleared']);
});

test('the trigger logs exactly the fields the form edits', () => {
  // The function as last replaced — migrations/shipment_loaded.sql (2026-12-08).
  const sql = readFileSync(join(process.cwd(), 'migrations/shipment_loaded.sql'), 'utf8');
  const arr = sql.match(/FOREACH f IN ARRAY ARRAY\[([\s\S]*?)\]/)![1];
  const logged = [...arr.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(logged, [...SHIPMENT_FIELDS]);
});

test('the stage follows the dates — and a received PO is delivered whatever the dates say', () => {
  assert.equal(stageOf(ship()), 'booked');
  assert.equal(stageOf(ship({ etd: '2026-12-05' })), 'booked');
  assert.equal(stageOf(ship({ atd: '2026-12-02' })), 'departed');
  assert.equal(stageOf(ship({ atd: '2026-12-02', ata: '2026-12-09' })), 'arrived');
  assert.equal(stageOf(ship({ atd: '2026-12-02', ata: '2026-12-09', sppb_at: '2026-12-12' })), 'cleared');
  assert.equal(stageOf(ship({ delivered_at: '2026-12-14' })), 'delivered');
  assert.equal(stageOf(ship({ atd: '2026-12-02' }), '2026-12-15'), 'delivered');
});

test('loaded: in the container, not sailed — sea and air only, and departure overtakes it', () => {
  assert.equal(stageOf(ship({ loaded_at: '2026-12-05', etd: '2026-12-10' })), 'loaded');
  assert.equal(stageOf(ship({ loaded_at: '2026-12-05', atd: '2026-12-11' })), 'departed');
  assert.equal(stageOf(ship({ mode: 'air', loaded_at: '2026-12-05' })), 'loaded');
  assert.equal(stageOf(ship({ mode: 'courier', loaded_at: '2026-12-05' })), 'booked', 'a courier pick-up IS the departure');
  const h = headline(ship({ loaded_at: '2026-12-05', etd: '2026-12-10' }), '2026-12-08');
  assert.deepEqual(h.main, { text: 'Loaded in the container {date} — waiting to sail', vars: { date: '2026-12-05' } });
  assert.deepEqual(h.sub, { text: 'ETD {date}', vars: { date: '2026-12-10' } });
  // The ETD has gone by and nothing sailed: ask for the new date.
  assert.ok(alerts(ship({ loaded_at: '2026-12-05', etd: '2026-12-10' }), { today: '2026-12-12' })
    .some((a) => a.text.startsWith('The ETD was {date}')));
});

test('by sea an on-board BL date is the departure; by air it is not', () => {
  assert.deepEqual(departed(ship({ doc_date: '2026-12-03' })), { date: '2026-12-03', from: 'bl' });
  assert.deepEqual(departed(ship({ doc_date: '2026-12-03', atd: '2026-12-04' })), { date: '2026-12-04', from: 'atd' });
  assert.equal(departed(ship({ mode: 'air', doc_date: '2026-12-03' })), null);
});

test('a courier or overland shipment has no customs step', () => {
  assert.deepEqual(stepsFor({ mode: 'sea' }), STAGE_ORDER);
  assert.deepEqual(stepsFor({ mode: 'courier' }), ['booked', 'departed', 'arrived', 'delivered']);
  assert.deepEqual(stepsFor({ mode: 'land' }), ['booked', 'departed', 'arrived', 'delivered']);
  // An SPPB date typed on a courier shipment does not invent a customs stage.
  assert.equal(stageOf(ship({ mode: 'courier', atd: '2026-12-02', ata: '2026-12-04', sppb_at: '2026-12-05' })), 'arrived');
});

test('the progress bar never claims arrival before it is recorded', () => {
  const s = ship({ atd: '2026-12-01', eta: '2026-12-21' });
  assert.equal(transitFraction(s, '2026-12-11'), 0.5);
  assert.equal(transitFraction(s, '2026-12-30'), 0.95);
  assert.equal(transitFraction(ship({ atd: '2026-12-01' }), TODAY), null);
  assert.equal(transitFraction({ ...s, ata: '2026-12-20' }, TODAY), null);
});

test('the headline reads like a courier page', () => {
  assert.deepEqual(headline(ship({ atd: '2026-12-01', eta: '2026-12-15' }), TODAY),
    { main: { text: 'Arrives {date}', vars: { date: '2026-12-15' } }, sub: { text: 'in {n} days', vars: { n: 5 } } });
  assert.deepEqual(headline(ship({ atd: '2026-12-01', eta: '2026-12-07' }), TODAY).sub,
    { text: '{n} days late — no arrival recorded', vars: { n: 3 } });
  assert.deepEqual(headline(ship({ atd: '2026-12-01', eta: '2026-12-11' }), TODAY).sub, { text: 'tomorrow' });
  assert.equal(headline(ship({ ata: '2026-12-09', port_discharge: 'Tanjung Priok' }), TODAY).main.text, 'Arrived at {port} {date}');
  assert.equal(headline(ship(), TODAY).main.text, 'Not departed yet');
});

test('the BL not in hand: a warning a week out, an error once the ship is in', () => {
  const near = alerts(ship({ atd: '2026-12-01', eta: '2026-12-14' }), { today: TODAY });
  assert.equal(near[0].level, 'warn');
  assert.match(near[0].text, /BL is not in hand yet/);
  const inPort = alerts(ship({ atd: '2026-12-01', ata: '2026-12-09' }), { today: TODAY });
  assert.equal(inPort[0].level, 'bad');
  // A telex release needs no original; nothing to chase.
  assert.equal(alerts(ship({ atd: '2026-12-01', ata: '2026-12-09', bl_type: 'telex', pib_at: '2026-12-09', doc_number: 'B' }), { today: TODAY }).length, 0);
  // Far out at sea, not yet.
  assert.equal(alerts(ship({ atd: '2026-12-01', eta: '2026-12-30', doc_number: 'X' }), { today: TODAY }).length, 0);
});

test('free time: a countdown, then demurrage by the day', () => {
  const base = { atd: '2026-12-01', ata: '2026-12-05', bl_in_hand_at: '2026-12-04', pib_at: '2026-12-06', doc_number: 'B' };
  const soon = alerts(ship({ ...base, free_time_until: '2026-12-12' }), { today: TODAY });
  assert.deepEqual(soon.map((a) => [a.level, a.vars?.n]), [['warn', 2]]);
  const over = alerts(ship({ ...base, free_time_until: '2026-12-08' }), { today: TODAY });
  assert.deepEqual(over.map((a) => [a.level, a.vars?.n]), [['bad', 2]]);
});

test('late, slipped, and no PIB after arrival', () => {
  const late = alerts(ship({ atd: '2026-12-01', eta: '2026-12-08', bl_type: 'telex', doc_number: 'B' }), { today: TODAY });
  assert.match(late[0].text, /no arrival is recorded/);
  const events: ShipmentEvent[] = [
    { event_id: '1', shipment_id: 's-1', at: '2026-12-01T03:00:00Z', field: 'eta', old_value: null, new_value: '2026-12-15', note: null, by_email: null },
    { event_id: '2', shipment_id: 's-1', at: '2026-12-06T03:00:00Z', field: 'eta', old_value: '2026-12-15', new_value: '2026-12-19', note: null, by_email: null },
  ];
  const slip = alerts(ship({ atd: '2026-12-01', eta: '2026-12-19', bl_type: 'telex', doc_number: 'B' }), { today: TODAY, events });
  assert.deepEqual(slip.map((a) => a.vars), [{ n: 4, date: '2026-12-15' }]);
  const noPib = alerts(ship({ atd: '2026-12-01', ata: '2026-12-06', bl_type: 'telex', doc_number: 'B' }), { today: TODAY });
  assert.deepEqual(noPib.map((a) => a.vars), [{ n: 4 }]);
  const unpaid = alerts(ship({ atd: '2026-12-01', ata: '2026-12-06', bl_type: 'telex', doc_number: 'B', pib_at: '2026-12-07' }), { today: TODAY, pibPaid: false });
  assert.match(unpaid[0].text, /record the import duty payment/);
});

test('the next step walks an Indonesian import in order, one tap each', () => {
  const steps: string[] = [];
  let s = ship({ eta: '2026-12-20' });
  for (let i = 0; i < 12; i++) {
    const n = nextStep(s, TODAY);
    if (!n) break;
    steps.push(n.label);
    if (n.receive) break;
    if (n.setToday) s = { ...s, [n.setToday]: TODAY };
    else if (n.focus === 'lane') s = { ...s, lane: 'green' };
    else if (n.focus === 'eta') s = { ...s, eta: '2026-12-20' };
  }
  assert.deepEqual(steps, ['Loaded today', 'Departed today', 'Arrived today', 'BL in hand today', 'DO received today', 'PIB lodged today', 'Set the customs lane', 'Released today (SPPB)', 'Delivered today', 'Receive the goods']);
  assert.equal(nextStep(ship({ atd: '2026-12-01' }), TODAY, '2026-12-09'), null);
  // The BL becomes the thing to chase once the ship is a week out.
  assert.equal(nextStep(ship({ atd: '2026-12-01', eta: '2026-12-14' }), TODAY)!.label, 'BL in hand today');
});

test('VesselFinder: exact by IMO, else by name; sea only', () => {
  assert.equal(vesselFinderUrl({ mode: 'sea', vessel: 'MSC ANNA', vessel_imo: '9777163' }), 'https://www.vesselfinder.com/vessels/details/9777163');
  assert.equal(vesselFinderUrl({ mode: 'sea', vessel: 'MSC ANNA', vessel_imo: null }), 'https://www.vesselfinder.com/vessels?name=MSC%20ANNA');
  assert.equal(vesselFinderUrl({ mode: 'air', vessel: 'GA 891', vessel_imo: null }), null);
  assert.equal(vesselFinderUrl({ mode: 'sea', vessel: null, vessel_imo: null }), null);
});

test('history: creation folded into one line, ETA moves in days, newest first', () => {
  const ev = (at: string, field: string, o: string | null, n: string | null, note: string | null = null): ShipmentEvent =>
    ({ event_id: at + field, shipment_id: 's', at, field, old_value: o, new_value: n, note, by_email: 'a@x' });
  const lines = history([
    ev('2026-12-01T03:00:00.000Z', 'created', null, null),
    ev('2026-12-01T03:00:00.001Z', 'vessel', null, 'MSC ANNA'),
    ev('2026-12-01T03:00:00.001Z', 'eta', null, '2026-12-15'),
    ev('2026-12-03T03:00:00Z', 'atd', null, '2026-12-03'),
    ev('2026-12-06T03:00:00Z', 'eta', '2026-12-15', '2026-12-19'),
    ev('2026-12-06T04:00:00Z', 'note', null, null, 'Forwarder: transshipment at Singapore'),
    ev('2026-12-07T03:00:00Z', 'voyage', null, '612W'),
  ]);
  assert.deepEqual(lines.map((l) => l.say.text), [
    '{field}: {value}', 'Note', 'ETA moved {n} days later: {from} → {to}', 'Departed {date}', 'ETA {date}', 'Shipment recorded',
  ]);
  assert.equal(lines[2].say.vars?.n, 4);
});

test('a BL read by the Inbox becomes a draft — and nothing is invented', () => {
  const d = draftFromDoc({
    document_type: 'bill_of_lading', bl_number: 'MEDUQ1234567', bl_date: '2026-12-03', bl_type: 'Telex',
    vessel: 'MSC ANNA', vessel_imo: 'IMO 9777163', voyage: 'QJ612W', containers: ['MSCU 123456-7', 'not a box', 'TGHU7654321'],
    port_loading: 'Ningbo', port_discharge: 'Jakarta', eta: '2026-12-19', etd: 'next week',
  }, 'po-9', 'inbox-1');
  assert.equal(d.mode, 'sea');
  assert.equal(d.bl_type, 'telex');
  assert.equal(d.vessel_imo, '9777163');
  assert.deepEqual(d.containers, ['MSCU1234567', 'TGHU7654321']);
  assert.equal(d.etd, null);
  assert.equal(d.eta, '2026-12-19');
  assert.equal(d.inbox_item_id, 'inbox-1');
  assert.equal(draftFromDoc({ document_type: 'air_waybill', bl_number: '618-1234 5675' }, 'p', null).mode, 'air');
  assert.deepEqual(parseContainers('MSCU1234567, MSCU1234567; ABC'), ['MSCU1234567']);
});

test('an update sends only what changed', () => {
  const before = { ...emptyDraft('p'), eta: '2026-12-15', containers: ['MSCU1234567'] };
  assert.deepEqual(changedFields(before, { ...before }), {});
  assert.deepEqual(changedFields(before, { ...before, eta: '2026-12-19', containers: ['MSCU1234567', 'TGHU7654321'] }),
    { eta: '2026-12-19', containers: ['MSCU1234567', 'TGHU7654321'] });
});

const OPEN = groupSet('purchase_order', 'open');
const POS = [
  { po_id: 'a', po_number: 'PIO-2026014', pi_number: 'RP20261101', supplier_id: 'sup-1', status: 'Confirmed', currency: 'CNY', po_date: '2026-11-01' },
  { po_id: 'b', po_number: 'PIO-2026015', pi_number: 'RP20261120', supplier_id: 'sup-1', status: 'Confirmed', currency: 'CNY', po_date: '2026-11-20' },
  { po_id: 'c', po_number: 'PIO-2026016', pi_number: 'JA-778', supplier_id: 'sup-2', status: 'Confirmed', currency: 'USD', po_date: '2026-11-21' },
  { po_id: 'd', po_number: 'PIO-2026001', pi_number: null, supplier_id: 'sup-3', status: 'Fully Received', currency: 'USD', po_date: '2026-01-01' },
];

test('a BL finds its PO by a number printed on it, else by the shipper', () => {
  assert.deepEqual(matchShipmentPo({ references: ['P/I NO. RP20261120'] }, POS, null, OPEN), { po_id: 'b', by: 'number', candidates: [] });
  assert.deepEqual(matchShipmentPo({ references: [] }, POS, 'sup-2', OPEN), { po_id: 'c', by: 'supplier', candidates: [] });
  // Two open POs from the same shipper: offered, never chosen.
  assert.deepEqual(matchShipmentPo({ references: [] }, POS, 'sup-1', OPEN), { po_id: null, by: null, candidates: ['b', 'a'] });
  // Received POs are not offered by supplier.
  assert.deepEqual(matchShipmentPo({ references: [] }, POS, 'sup-3', OPEN).po_id, null);
});

test('the Inbox proposes a BL as a shipment on its PO', () => {
  const p = buildProposal({
    document_type: 'bill_of_lading', supplier_name: 'Jiangsu Sun Co', bl_number: 'MEDUQ1234567', vessel: 'MSC ANNA',
    references: ['JA-778'], containers: ['MSCU1234567'],
  }, {
    suppliers: [{ supplier_id: 'sup-2', supplier_name: 'Jiangsu Sun Co' }], companies: [], components: [], quotes: [],
    pos: POS.map((p) => ({ ...p, quote_id: null })), shipments: [],
  });
  assert.equal(p.action, 'track_shipment');
  assert.equal(p.shipment?.po_id, 'c');
  assert.equal(p.shipment?.po_label, 'PIO-2026016');
  assert.equal(p.shipment?.containers, 1);
  assert.deepEqual(p.notes?.map((n) => n.text), ['No ETA on the document — add it from the forwarder’s arrival notice.']);
  const again = buildProposal({ document_type: 'bill_of_lading', bl_number: 'MEDU Q1234567', eta: '2026-12-19' }, {
    suppliers: [], companies: [], components: [], quotes: [], pos: POS.map((p) => ({ ...p, quote_id: null })),
    shipments: [{ po_id: 'c', doc_number: 'MEDUQ1234567' }],
  });
  assert.equal(again.shipment?.tracked_on, 'PIO-2026016');
  assert.match(again.warnings[0], /already tracked on PIO-2026016/);
});

// ── The agents' door: /api/agent/purchasing/shipment runs planShipmentWrite ──
const plan = (existing: Shipment[], fields: Record<string, unknown>, extra: { shipment_id?: string; correct?: boolean } = {}) =>
  planShipmentWrite(existing, { fields, ...extra }, TODAY);

test('agent write: no shipment yet → create, with exactly the facts given', () => {
  const p = plan([], { doc_number: 'MEDUQ1234567', eta: '2026-12-18', vessel_imo: 'IMO 9777163', containers: 'mscu1234567, TGHU 765 4321; mscu1234567' });
  assert.ok(p.ok);
  assert.equal(p.action, 'create');
  assert.deepEqual(p.patch, { doc_number: 'MEDUQ1234567', eta: '2026-12-18', vessel_imo: '9777163', containers: ['MSCU1234567', 'TGHU7654321'] });
  const q = plan([], { eta: '2026-12-18' });
  assert.ok(q.ok && q.warnings.some((w) => /No BL/.test(w)));
});

test('agent write: finds the shipment by its BL number, else the only one; a new BL is a second shipment', () => {
  const a = ship({ shipment_id: 'a', doc_number: 'MEDU-Q1234567' });
  const b = ship({ shipment_id: 'b', doc_number: 'COSU999' });
  const byNum = plan([a, b], { doc_number: 'meduq1234567', eta: '2026-12-20' });
  assert.ok(byNum.ok && byNum.target?.shipment_id === 'a' && byNum.action === 'update');
  assert.deepEqual(byNum.ok && byNum.patch, { eta: '2026-12-20' }); // the number matched; only the ETA changes
  const only = plan([a], { eta: '2026-12-20' });
  assert.ok(only.ok && only.target?.shipment_id === 'a');
  const several = plan([a, b], { eta: '2026-12-20' });
  assert.ok(!several.ok && several.status === 409 && several.shipments?.length === 2);
  const second = plan([a], { doc_number: 'MEDUQ7777777' });
  assert.ok(second.ok && second.action === 'create');
  const fillBlank = plan([ship({ shipment_id: 'c' })], { doc_number: 'MEDUQ7777777' });
  assert.ok(fillBlank.ok && fillBlank.target?.shipment_id === 'c' && fillBlank.action === 'update');
});

test('agent write: an ETA may move, and says by how much; nothing to change is "none"', () => {
  const s = ship({ doc_number: 'X1', eta: '2026-12-12' });
  const p = plan([s], { eta: '2026-12-16' });
  assert.ok(p.ok);
  assert.deepEqual(p.changes, [{ field: 'eta', from: '2026-12-12', to: '2026-12-16', note: 'ETA moved 4 days later' }]);
  const same = plan([s], { eta: '2026-12-12' });
  assert.ok(same.ok && same.action === 'none');
});

test('agent write: a date that happened is never in the future, never silently replaced, never silently cleared', () => {
  assert.ok(!plan([], { bl_in_hand_at: '2026-12-11' }).ok); // TODAY is 12-10
  assert.ok(plan([], { eta: '2027-01-11' }).ok);            // a plan may be anywhere ahead
  const s = ship({ doc_number: 'X1', bl_in_hand_at: '2026-12-01', eta: '2026-12-12' });
  const replace = plan([s], { bl_in_hand_at: '2026-12-03' });
  assert.ok(!replace.ok && replace.status === 409 && /correct: true/.test(replace.error));
  assert.ok(plan([s], { bl_in_hand_at: '2026-12-03' }, { correct: true }).ok);
  const clear = plan([s], { eta: null });
  assert.ok(!clear.ok && /clearing/.test(clear.error));
  const renumber = plan([s], { doc_number: 'X2' }, { shipment_id: 's-1' });
  assert.ok(!renumber.ok && /another shipment/.test(renumber.error));
});

test('agent write: typos and bad values are refused, never dropped', () => {
  const r = (f: Record<string, unknown>) => { const p = plan([], f); return p.ok ? '' : p.error; };
  assert.match(r({ eta_date: '2026-12-12' }), /Unknown field/);
  assert.match(r({ eta: '12/12/2026' }), /YYYY-MM-DD/);
  assert.match(r({ lane: 'orange' }), /green, yellow or red/);
  assert.match(r({ bl_type: 'surrender' }), /original, telex or seaway/);
  assert.match(r({ vessel_imo: '97771' }), /7-digit/);
  assert.match(r({ containers: 'MSCU1234567, 40HC' }), /40HC/);
  const ok = plan([], { lane: 'RED', mode: 'Air' });
  assert.ok(ok.ok && ok.patch.lane === 'red' && ok.patch.mode === 'air');
});

test('agent read: the same headline, alerts and next step as the tab, in words', () => {
  const s = ship({ doc_number: 'X1', atd: '2026-12-02', eta: '2026-12-15', port_discharge: 'Tanjung Priok' });
  const v = shipmentView(s, { today: TODAY, poNumber: 'PIO-1' });
  assert.equal(v.stage, 'departed');
  assert.equal(v.headline, [sayEn(headline(s, TODAY).main), sayEn(headline(s, TODAY).sub)].filter(Boolean).join(' — '));
  assert.ok(!/\{/.test(v.headline));
  assert.equal(v.next_step?.label, nextStep(s, TODAY)?.label);
  assert.deepEqual(v.alerts.map((a) => a.text), alerts(s, { today: TODAY }).map((a) => sayEn(a)));
});

test('a received PO ends the shipment — with or without its date typed', () => {
  const s = ship({ ata: '2026-12-05' });
  assert.equal(poReceivedOn(s, { actual_received_date: '2026-12-09', status: 'Fully Received' }), '2026-12-09');
  assert.equal(poReceivedOn(s, { actual_received_date: null, status: 'Fully Received' }), '2026-12-05');
  assert.equal(poReceivedOn(s, { actual_received_date: null, status: 'Sent' }), null);
  assert.equal(poReceivedOn(s, null), null);
});
