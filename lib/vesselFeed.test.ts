/**
 * The ETA feed's rules (lib/vesselFeed.ts). The one that matters most: the
 * ship's ETA becomes ours only when the ship is bound for OUR port.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseVesselFinder, utcIso, boundForOurPort, portOf, verdict, feedable, jakartaDay, vesselFinderRequest, FeedReplyError,
} from './vesselFeed.ts';

const NOW = '2026-12-07T01:00:00.000Z'; // 08:00 in Jakarta
const ship = (over: Record<string, unknown> = {}) => ({
  mode: 'sea' as const, vessel_imo: '9777163', ata: null, delivered_at: null, eta: '2026-12-10',
  port_discharge: 'Tanjung Priok', eta_auto: true, ...over,
});
const fix = (over: Record<string, unknown> = {}) => ({
  destination: 'ID JKT', locode: 'IDTPP', eta: '2026-12-12T22:00:00.000Z', position_at: '2026-12-06T23:40:00.000Z', ...over,
});

test('reads VesselFinder’s reply — the AIS wrapper, string numbers, "UTC" suffixes', () => {
  const fixes = parseVesselFinder([
    { AIS: { MMSI: 636019825, TIMESTAMP: '2026-12-06 23:40:00 UTC', LATITUDE: '1.2345', LONGITUDE: 104.1, SPEED: 14.2, IMO: 9777163,
      NAME: 'MSC ANNA', DESTINATION: 'SGSIN>IDJKT', LOCODE: 'IDTPP', ETA: '2026-12-12 22:00:00' } },
    { AIS: { IMO: '0', NAME: 'NO IMO' } },
    { imo: '9321483', name: 'COSCO HONG KONG', destination: 'SG SIN', eta_predicted: '2026-12-09 10:30' },
  ]);
  assert.equal(fixes.length, 2);
  assert.deepEqual(fixes[0], { imo: '9777163', name: 'MSC ANNA', destination: 'SGSIN>IDJKT', locode: 'IDTPP',
    eta: '2026-12-12T22:00:00.000Z', position_at: '2026-12-06T23:40:00.000Z', lat: 1.2345, lon: 104.1, speed: 14.2 });
  assert.equal(fixes[1].eta, '2026-12-09T10:30:00.000Z', 'no reported ETA → the predicted one');
  assert.equal(fixes[1].locode, null);
});

test('an error reply is an error, not "no ships"', () => {
  assert.throws(() => parseVesselFinder({ error: 'Invalid userkey' }), FeedReplyError);
  assert.deepEqual(parseVesselFinder([]), []);
});

test('dates: VesselFinder’s formats become ISO UTC; Jakarta’s day is the office’s', () => {
  assert.equal(utcIso('2026-12-12 22:00'), '2026-12-12T22:00:00.000Z');
  assert.equal(utcIso('2026-12-12T22:00:00Z'), '2026-12-12T22:00:00.000Z');
  assert.equal(utcIso('soon'), null);
  // 22:00 UTC on the 12th is 05:00 on the 13th in Jakarta.
  assert.equal(jakartaDay('2026-12-12T22:00:00.000Z'), '2026-12-13');
});

test('our port: by UN/LOCODE, by the name a crew types, by the last leg of a route', () => {
  assert.equal(portOf('JAKARTA')?.codes[0], 'IDTPP');
  assert.equal(portOf('Tanjung Priok, Indonesia')?.codes[0], 'IDTPP');
  assert.equal(portOf('Surabaya')?.codes[0], 'IDSUB');
  for (const f of [{ destination: 'ID JKT', locode: null }, { destination: 'JAKARTA', locode: null }, { destination: 'TANJUNG PRIOK', locode: null },
    { destination: null, locode: 'IDTPP' }, { destination: 'SGSIN>IDJKT', locode: null }, { destination: 'ID TPP', locode: null }]) {
    assert.equal(boundForOurPort('Tanjung Priok', f), true, JSON.stringify(f));
  }
  // The transshipment case: the mother vessel is going to Singapore.
  assert.equal(boundForOurPort('Tanjung Priok', { destination: 'SG SIN', locode: 'SGSIN' }), false);
  assert.equal(boundForOurPort('Tanjung Priok', { destination: 'IDJKT>SGSIN', locode: null }), false, 'the LAST leg counts');
  assert.equal(boundForOurPort('Surabaya', { destination: 'ID JKT', locode: 'IDJKT' }), false, 'another Indonesian port is not ours');
  assert.equal(boundForOurPort('Tanjung Priok', { destination: null, locode: null }), null);
  // A port we do not know by name: Indonesia is the best we can say.
  assert.equal(boundForOurPort(null, { destination: 'ID XYZ', locode: null }), true);
  assert.equal(boundForOurPort('Kuala Tanjung', { destination: 'MY PKG', locode: 'MYPKG' }), false);
});

test('the feed reads sea shipments with an IMO that have not arrived', () => {
  assert.equal(feedable(ship()), true);
  assert.equal(feedable(ship({ vessel_imo: null })), false);
  assert.equal(feedable(ship({ vessel_imo: '97771' })), false);
  assert.equal(feedable(ship({ mode: 'air' })), false);
  assert.equal(feedable(ship({ ata: '2026-12-06' })), false);
});

test('bound for our port with a new ETA → the ETA moves (Jakarta’s day)', () => {
  const v = verdict(ship(), fix(), NOW);
  assert.equal(v.kind, 'apply');
  assert.equal(v.eta, '2026-12-13');
});

test('the same day → confirmed, nothing written', () => {
  assert.equal(verdict(ship({ eta: '2026-12-13' }), fix(), NOW).kind, 'same');
});

test('never moved: another port, no destination, stale, past, absurd, or kept by hand', () => {
  assert.equal(verdict(ship(), fix({ destination: 'SG SIN', locode: 'SGSIN' }), NOW).kind, 'other_port');
  assert.equal(verdict(ship(), fix({ destination: null, locode: null }), NOW).kind, 'unknown_port');
  assert.equal(verdict(ship(), fix({ eta: null }), NOW).kind, 'no_eta');
  assert.equal(verdict(ship(), fix({ position_at: '2026-12-02T00:00:00.000Z' }), NOW).kind, 'stale');
  assert.equal(verdict(ship(), fix({ eta: '2026-12-01T00:00:00.000Z' }), NOW).kind, 'past');
  assert.equal(verdict(ship(), fix({ eta: '2027-06-01T00:00:00.000Z' }), NOW).kind, 'far');
  assert.equal(verdict(ship({ eta_auto: false }), fix(), NOW).kind, 'off');
  assert.equal(verdict(ship({ ata: '2026-12-06' }), fix(), NOW).kind, 'not_moving');
});

test('the request carries every IMO in one call', () => {
  const u = new URL(vesselFinderRequest('https://api.vesselfinder.com', 'K', ['9777163', '9321483']));
  assert.equal(u.pathname, '/vessels');
  assert.equal(u.searchParams.get('imo'), '9777163,9321483');
  assert.equal(u.searchParams.get('userkey'), 'K');
});

test('the cron is scheduled, and both routes run the same runner', () => {
  const cron = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')).crons as { path: string }[];
  assert.ok(cron.some((c) => c.path === '/api/cron/vessel-eta'));
  for (const f of ['app/api/cron/vessel-eta/route.ts', 'app/api/purchasing/vessel-eta/route.ts']) {
    assert.match(readFileSync(join(process.cwd(), f), 'utf8'), /runVesselFeed\(/, f);
  }
});

test('switched off without a key: the cron stops before it reads anything (owner, 2026-12-07)', () => {
  const src = readFileSync(join(process.cwd(), 'app/api/cron/vessel-eta/route.ts'), 'utf8');
  const stop = src.indexOf('if (!process.env.VESSELFINDER_API_KEY)');
  assert.ok(stop > 0, 'the route checks for the key');
  assert.ok(stop < src.indexOf('createClient('), 'before it opens the database');
  // …and the screen shows the feed only for a ship it has actually read.
  const ui = readFileSync(join(process.cwd(), 'components/ui/Shipments.tsx'), 'utf8');
  assert.match(ui, /const r = kit\.aisOf\(s\.shipment_id\);\s*if \(!r\) return null;/);
});
