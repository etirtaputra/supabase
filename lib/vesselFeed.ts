/**
 * The ETA follows the ship — VesselFinder's AIS feed (owner, 2026-12-07:
 * "make the ETA update automatically from VesselFinder").
 *
 * A ship at sea broadcasts (AIS) where it is going and when it expects to
 * arrive. Every morning /api/cron/vessel-eta asks VesselFinder's API for each
 * tracked vessel (one call, by IMO) and this file decides, per shipment, what
 * that reading is worth. It is PURE: the route fetches and writes, nothing
 * here touches the network or the database.
 *
 * The one rule that matters: the ship's ETA is OUR ETA only when the ship is
 * bound for OUR port. A container transshipped in Singapore sits on a feeder
 * ship the BL never named; the mother vessel's ETA is for Singapore, and
 * copying it would say the goods arrive a week early. So a reading moves the
 * ETA only when its destination matches the shipment's port of discharge
 * (by UN/LOCODE or the port's name); anything else is shown, not written.
 *
 * Also refused: a position older than 3 days, an ETA already past or more
 * than 120 days out, a shipment that arrived, a shipment whose ETA a person
 * keeps by hand (`eta_auto` off).
 */
import { daysBetween, type Shipment, type Say } from './shipments.ts';

export const SHIPMENT_AIS_TABLE = '5.7_shipment_ais';
/** Who the history names for a change the feed made. */
export const FEED_ACTOR = 'VesselFinder (automatic)';
export const STALE_AFTER_DAYS = 3;
export const MAX_AHEAD_DAYS = 120;

/** One vessel's reading, as we keep it — whatever shape the API sent. */
export interface AisFix {
  imo: string;
  name: string | null;
  destination: string | null;
  locode: string | null;
  /** ISO UTC, or null when the ship broadcasts none. */
  eta: string | null;
  /** When the ship was last seen, ISO UTC. */
  position_at: string | null;
  lat: number | null;
  lon: number | null;
  speed: number | null;
}

/** A row of 5.7_shipment_ais. */
export interface AisReading extends Omit<AisFix, 'name'> {
  shipment_id: string;
  checked_at: string;
  vessel_name: string | null;
  applied: boolean;
  note: string | null;
}

// ── Reading VesselFinder's reply ─────────────────────────────────────────────
// GET https://api.vesselfinder.com/vessels?userkey=…&imo=1234567,7654321
// answers an array of { AIS: { IMO, NAME, DESTINATION, LOCODE, ETA, TIMESTAMP,
// LATITUDE, LONGITUDE, SPEED, … } }, or { error: "…" }. Read tolerantly: key
// case, a missing AIS wrapper, numbers sent as strings, "UTC" suffixes.

export class FeedReplyError extends Error {}

const pick = (o: Record<string, unknown>, ...keys: string[]): unknown => {
  const lower = new Map(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  for (const k of keys) { const v = lower.get(k.toLowerCase()); if (v !== undefined && v !== null && v !== '') return v; }
  return null;
};
const str = (v: unknown): string | null => (v == null ? null : String(v).trim() || null);
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : Number(String(v ?? '').trim()); return v == null || v === '' || !Number.isFinite(n) ? null : n; };

/** "2026-12-10 06:00:00", "2026-12-10 06:00 UTC", "2026-12-10T06:00:00Z" → ISO UTC. */
export function utcIso(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00.000Z` : null;
  const iso = `${m[1]}T${m[2]}:${m[3]}:${m[4] ?? '00'}.000Z`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

export function parseVesselFinder(json: unknown): AisFix[] {
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const err = pick(json as Record<string, unknown>, 'error', 'message');
    if (err) throw new FeedReplyError(String(err));
  }
  const list = Array.isArray(json) ? json : (json && typeof json === 'object' ? [json] : []);
  const out: AisFix[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const ais = (pick(o, 'AIS') as Record<string, unknown> | null) ?? o;
    if (!ais || typeof ais !== 'object') continue;
    const imo = (str(pick(ais, 'IMO')) ?? '').replace(/\D/g, '');
    if (imo.length !== 7) continue;
    out.push({
      imo,
      name: str(pick(ais, 'NAME', 'SHIPNAME')),
      destination: str(pick(ais, 'DESTINATION')),
      locode: str(pick(ais, 'LOCODE', 'DEST_LOCODE'))?.toUpperCase().replace(/\s+/g, '') ?? null,
      // The ETA the crew broadcasts; VesselFinder's own prediction when none.
      eta: utcIso(pick(ais, 'ETA')) ?? utcIso(pick(ais, 'ETA_PREDICTED')),
      position_at: utcIso(pick(ais, 'TIMESTAMP', 'LAST_POS', 'POSITION_TIME')),
      lat: num(pick(ais, 'LATITUDE', 'LAT')),
      lon: num(pick(ais, 'LONGITUDE', 'LON')),
      speed: num(pick(ais, 'SPEED', 'SOG')),
    });
  }
  return out;
}

// ── Is the ship bound for OUR port? ──────────────────────────────────────────
/** Indonesian discharge ports: UN/LOCODEs and the names crews type. */
export const PORTS: { name: string; codes: string[]; names: string[] }[] = [
  { name: 'Tanjung Priok (Jakarta)', codes: ['IDTPP', 'IDJKT'], names: ['TANJUNGPRIOK', 'TJPRIOK', 'TPRIOK', 'PRIOK', 'JAKARTA'] },
  { name: 'Tanjung Perak (Surabaya)', codes: ['IDSUB', 'IDTPR'], names: ['TANJUNGPERAK', 'SURABAYA', 'PERAK'] },
  { name: 'Tanjung Emas (Semarang)', codes: ['IDSRG'], names: ['SEMARANG', 'TANJUNGEMAS'] },
  { name: 'Belawan (Medan)', codes: ['IDBLW'], names: ['BELAWAN', 'MEDAN'] },
  { name: 'Batam', codes: ['IDBTH', 'IDBTM'], names: ['BATAM', 'BATUAMPAR'] },
  { name: 'Makassar', codes: ['IDMAK', 'IDUPG'], names: ['MAKASSAR', 'MAKASAR', 'UJUNGPANDANG'] },
  { name: 'Panjang (Lampung)', codes: ['IDPNJ'], names: ['PANJANG', 'LAMPUNG'] },
  { name: 'Palembang', codes: ['IDPLM'], names: ['PALEMBANG'] },
  { name: 'Pontianak', codes: ['IDPNK'], names: ['PONTIANAK'] },
  { name: 'Balikpapan', codes: ['IDBPN'], names: ['BALIKPAPAN'] },
  { name: 'Bitung', codes: ['IDBIT'], names: ['BITUNG'] },
];

const compact = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9>]/g, '');
/** A destination like "SGSIN>IDJKT" names its legs; the last one is where it ends. */
const lastLeg = (s: string | null | undefined) => { const c = compact(s); return c.includes('>') ? c.slice(c.lastIndexOf('>') + 1) : c; };

export function portOf(portDischarge: string | null | undefined) {
  const c = compact(portDischarge).replace(/>/g, '');
  if (!c) return null;
  return PORTS.find((p) => p.codes.some((k) => c.includes(k)) || p.names.some((n) => c.includes(n))) ?? null;
}

/** true = the reading is for our port; false = elsewhere; null = cannot tell. */
export function boundForOurPort(portDischarge: string | null | undefined, fix: Pick<AisFix, 'destination' | 'locode'>): boolean | null {
  const dest = lastLeg(fix.destination);
  const code = compact(fix.locode);
  if (!dest && !code) return null;
  const port = portOf(portDischarge);
  if (port) {
    if (code && port.codes.includes(code)) return true;
    if (dest && (port.codes.some((k) => dest.includes(k)) || port.names.some((n) => dest.includes(n)))) return true;
    // "ID JKT" compacts to IDJKT; a bare "JKT" / "TPP" is the code without its country.
    if (dest && port.codes.some((k) => dest === k.slice(2))) return true;
    return false;
  }
  // A port we do not know by name: Indonesia at least.
  return code.startsWith('ID') || dest.startsWith('ID') ? true : false;
}

// ── What a reading is worth ──────────────────────────────────────────────────
export type VerdictKind = 'apply' | 'same' | 'off' | 'other_port' | 'unknown_port' | 'stale' | 'no_eta' | 'past' | 'far' | 'not_moving';
export interface Verdict { kind: VerdictKind; say: Say; /** The ETA day the ship gives (Jakarta), when it gives one. */ eta: string | null }

/** An ISO UTC instant as Jakarta's calendar day — the office's day. */
export const jakartaDay = (iso: string): string => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);

/** Ships the feed reads: sea, a real IMO, not arrived. */
export function feedable(s: Pick<Shipment, 'mode' | 'vessel_imo' | 'ata' | 'delivered_at'>): boolean {
  return s.mode === 'sea' && /^\d{7}$/.test(s.vessel_imo ?? '') && !s.ata && !s.delivered_at;
}

export function verdict(
  s: Pick<Shipment, 'mode' | 'vessel_imo' | 'ata' | 'delivered_at' | 'eta' | 'port_discharge'> & { eta_auto?: boolean },
  fix: Pick<AisFix, 'destination' | 'locode' | 'eta' | 'position_at'>,
  now: string,
): Verdict {
  const today = jakartaDay(now);
  const eta = fix.eta ? jakartaDay(fix.eta) : null;
  const where = fix.destination || fix.locode || '?';
  if (!feedable(s)) return { kind: 'not_moving', eta, say: { text: 'Arrived — the ship is no longer read.' } };
  if (fix.position_at && daysBetween(today, jakartaDay(fix.position_at)) > STALE_AFTER_DAYS) {
    return { kind: 'stale', eta, say: { text: 'Last seen {date} — too old to trust. ETA not changed.', vars: { date: jakartaDay(fix.position_at) } } };
  }
  const bound = boundForOurPort(s.port_discharge, fix);
  if (bound === false) {
    return { kind: 'other_port', eta, say: { text: 'The ship is heading to {where}, not {port} — a transshipment? ETA not changed.', vars: { where, port: s.port_discharge || 'our port' } } };
  }
  if (bound === null) return { kind: 'unknown_port', eta, say: { text: 'The ship broadcasts no destination. ETA not changed.' } };
  if (!eta) return { kind: 'no_eta', eta, say: { text: 'The ship broadcasts no ETA. ETA not changed.' } };
  if (daysBetween(eta, today) < -1) return { kind: 'past', eta, say: { text: 'The ship’s ETA {date} has passed and it has not arrived — ETA not changed; ask the forwarder.', vars: { date: eta } } };
  if (daysBetween(eta, today) > MAX_AHEAD_DAYS) return { kind: 'far', eta, say: { text: 'The ship’s ETA {date} is more than {n} days out — not used.', vars: { date: eta, n: MAX_AHEAD_DAYS } } };
  if (s.eta === eta) return { kind: 'same', eta, say: { text: 'The ship confirms ETA {date}.', vars: { date: eta } } };
  if (s.eta_auto === false) return { kind: 'off', eta, say: { text: 'The ship says ETA {date}. Automatic ETA is off for this shipment.', vars: { date: eta } } };
  return { kind: 'apply', eta, say: { text: 'ETA {date}, from the ship (bound for {where}).', vars: { date: eta, where } } };
}

/** The VesselFinder request — the key goes in the query string, as their API asks. */
export function vesselFinderRequest(base: string, key: string, imos: string[]): string {
  const u = new URL('/vessels', base);
  u.searchParams.set('userkey', key);
  u.searchParams.set('imo', imos.join(','));
  return u.toString();
}
