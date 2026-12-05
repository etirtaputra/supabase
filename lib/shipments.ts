/**
 * Import shipment tracking — where a PO's goods are, told the way a courier
 * tells it (owner, 2026-12-05: "so the tracking can be show like DHL tracking
 * or FedEx tracking").
 *
 * A shipment (5.5_shipments) carries its milestones as DATES — departed,
 * arrived, released by customs, delivered — and every change to them is kept
 * in 5.6_shipment_events by a trigger. This file decides, from those dates:
 *
 *   - the STAGE (lifecycle `shipment`, lib/lifecycles.ts) — derived, never
 *     stored, so a stage can never disagree with the dates beneath it;
 *   - the HEADLINE a courier page leads with ("Arrives Thu 18 Dec · in 5 days");
 *   - how far along the water it is, for the progress bar;
 *   - what needs a person NOW (alerts — the BL not in hand when the ship is in,
 *     free time running out, an ETA that keeps slipping) and the next step,
 *     one tap away;
 *   - the history, in words.
 *
 * ETA: typed, or read from the BL by the Inbox (lib/inboxRead), with a
 * one-click VesselFinder link per vessel. An automatic VesselFinder feed is
 * planned once there is an API account (owner's choice, 2026-12-05).
 *
 * Pure: no fetch, no React. Tested in lib/shipments.test.ts.
 */
import { stateIds } from './lifecycles.ts';
import type { ReadDocument } from './inboxMatch.ts';

export const SHIPMENTS_TABLE = '5.5_shipments';
export const SHIPMENT_EVENTS_TABLE = '5.6_shipment_events';

export type ShipMode = 'sea' | 'air' | 'courier' | 'land';
export const SHIP_MODES: ShipMode[] = ['sea', 'air', 'courier', 'land'];
export type BlType = 'original' | 'telex' | 'seaway';
export type Lane = 'green' | 'yellow' | 'red';

export interface Shipment {
  shipment_id: string;
  po_id: string;
  mode: ShipMode;
  carrier: string | null;
  forwarder: string | null;
  doc_number: string | null;
  doc_date: string | null;
  bl_type: BlType | null;
  bl_in_hand_at: string | null;
  vessel: string | null;
  vessel_imo: string | null;
  voyage: string | null;
  containers: string[];
  port_loading: string | null;
  port_discharge: string | null;
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  do_at: string | null;
  pib_at: string | null;
  lane: Lane | null;
  sppb_at: string | null;
  free_time_until: string | null;
  delivered_at: string | null;
  note: string | null;
  inbox_item_id: string | null;
  created_at: string;
  created_by_email: string | null;
  updated_at: string;
  updated_by_email: string | null;
}

/** What a person types or the Inbox proposes — everything but the stamps. */
export type ShipmentDraft = Omit<Shipment, 'shipment_id' | 'created_at' | 'created_by_email' | 'updated_at' | 'updated_by_email'>;

export interface ShipmentEvent {
  event_id: string;
  shipment_id: string;
  at: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  by_email: string | null;
}

/** The columns a person edits, in the order the form shows them. The trigger logs exactly these. */
export const SHIPMENT_FIELDS = [
  'mode', 'carrier', 'forwarder', 'doc_number', 'doc_date', 'bl_type', 'bl_in_hand_at',
  'vessel', 'vessel_imo', 'voyage', 'containers', 'port_loading', 'port_discharge',
  'etd', 'atd', 'eta', 'ata', 'do_at', 'pib_at', 'lane', 'sppb_at', 'free_time_until', 'delivered_at',
] as const;
export type ShipmentField = (typeof SHIPMENT_FIELDS)[number];

export const DATE_FIELDS = new Set<ShipmentField>([
  'doc_date', 'bl_in_hand_at', 'etd', 'atd', 'eta', 'ata', 'do_at', 'pib_at', 'sppb_at', 'free_time_until', 'delivered_at',
]);

/** Field names as the screen and the history say them (English; screens translate with t()). */
export const FIELD_LABEL: Record<ShipmentField, string> = {
  mode: 'Mode', carrier: 'Shipping line / airline', forwarder: 'Forwarder',
  doc_number: 'BL / AWB number', doc_date: 'BL / AWB date', bl_type: 'BL type', bl_in_hand_at: 'BL in hand',
  vessel: 'Vessel / flight', vessel_imo: 'IMO number', voyage: 'Voyage', containers: 'Containers',
  port_loading: 'Port of loading', port_discharge: 'Port of discharge',
  etd: 'ETD', atd: 'Departed (ATD)', eta: 'ETA', ata: 'Arrived (ATA)',
  do_at: 'DO from the shipping line', pib_at: 'PIB lodged', lane: 'Customs lane', sppb_at: 'Released (SPPB)',
  free_time_until: 'Free time until', delivered_at: 'Delivered',
};

export const MODE_ICON: Record<ShipMode, string> = { sea: '🚢', air: '✈️', courier: '📦', land: '🚚' };
export const MODE_LABEL: Record<ShipMode, string> = { sea: 'Sea', air: 'Air', courier: 'Courier', land: 'Land' };
export const LANE_LABEL: Record<Lane, string> = { green: 'Green lane', yellow: 'Yellow lane', red: 'Red lane' };
export const BL_TYPE_LABEL: Record<BlType, string> = { original: 'Original BL', telex: 'Telex release', seaway: 'Sea waybill' };

/** The transport document's name for this mode — "BL" by sea, "AWB" by air. */
export const docName = (mode: ShipMode): string => (mode === 'sea' ? 'BL' : mode === 'air' ? 'AWB' : 'Tracking number');

// ── Dates ────────────────────────────────────────────────────────────────────
const day = (iso: string): number => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
/** a − b in whole days. */
export const daysBetween = (a: string, b: string): number => Math.round((day(a) - day(b)) / 86_400_000);
export const todayIso = (now: Date = new Date()): string => {
  // Jakarta's calendar day: the office's "today", whatever the server's zone.
  const j = new Date(now.getTime() + 7 * 3_600_000);
  return j.toISOString().slice(0, 10);
};

// ── Stage ────────────────────────────────────────────────────────────────────
export type StageId = 'booked' | 'departed' | 'arrived' | 'cleared' | 'delivered';
/** The lifecycle's own order — one source (lib/lifecycles.ts `shipment`). */
export const STAGE_ORDER = stateIds('shipment') as StageId[];

/** Does this shipment clear Indonesian customs itself? By courier the courier does it; overland there is none. */
export const clearsCustoms = (s: Pick<Shipment, 'mode'>): boolean => s.mode === 'sea' || s.mode === 'air';

/** The steps the tracker draws for this mode. */
export const stepsFor = (s: Pick<Shipment, 'mode'>): StageId[] =>
  STAGE_ORDER.filter((id) => id !== 'cleared' || clearsCustoms(s));

/**
 * When it left. ATD when typed; by sea the BL date stands in — an on-board BL
 * is dated the day the goods were loaded on the vessel, which is the
 * departure for every purpose here. `from` says which, so the screen can say so.
 */
export function departed(s: Pick<Shipment, 'atd' | 'doc_date' | 'mode'>): { date: string; from: 'atd' | 'bl' } | null {
  if (s.atd) return { date: s.atd, from: 'atd' };
  if (s.mode === 'sea' && s.doc_date) return { date: s.doc_date, from: 'bl' };
  return null;
}

/** Goods in at our end: the shipment's own delivered date, else the PO's receipt. */
export function deliveredOn(s: Pick<Shipment, 'delivered_at'>, poReceivedOn?: string | null): string | null {
  return s.delivered_at || poReceivedOn || null;
}

export function stageOf(s: Shipment, poReceivedOn?: string | null): StageId {
  if (deliveredOn(s, poReceivedOn)) return 'delivered';
  if (s.sppb_at && clearsCustoms(s)) return 'cleared';
  if (s.ata) return 'arrived';
  if (departed(s)) return 'departed';
  return 'booked';
}

/** The date each step was reached (null = not yet), for the stepper's labels. */
export function stepDates(s: Shipment, poReceivedOn?: string | null): Record<StageId, string | null> {
  return {
    booked: s.created_at.slice(0, 10),
    departed: departed(s)?.date ?? null,
    arrived: s.ata,
    cleared: clearsCustoms(s) ? s.sppb_at : null,
    delivered: deliveredOn(s, poReceivedOn),
  };
}

/**
 * How far between departure and ETA — the bar under the stepper. Never shows
 * 100 % before an arrival is recorded: a ship past its ETA is LATE, not there.
 */
export function transitFraction(s: Shipment, today: string): number | null {
  const dep = departed(s);
  if (!dep || s.ata || !s.eta) return null;
  const span = daysBetween(s.eta, dep.date);
  if (span <= 0) return 0.95;
  return Math.max(0, Math.min(0.95, daysBetween(today, dep.date) / span));
}

// ── The headline ─────────────────────────────────────────────────────────────
/** A sentence for the screen: English phrase-book text + values (screens use tf()). */
export interface Say { text: string; vars?: Record<string, string | number> }

/** The line a courier page leads with, and the smaller line under it. Dates are ISO; the screen formats them. */
export function headline(s: Shipment, today: string, poReceivedOn?: string | null): { main: Say; sub: Say | null } {
  const st = stageOf(s, poReceivedOn);
  if (st === 'delivered') return { main: { text: 'Delivered {date}', vars: { date: deliveredOn(s, poReceivedOn)! } }, sub: null };
  if (st === 'cleared') return { main: { text: 'Released by customs {date}', vars: { date: s.sppb_at! } }, sub: { text: 'Waiting for delivery to the warehouse' } };
  if (st === 'arrived') {
    return {
      main: s.port_discharge ? { text: 'Arrived at {port} {date}', vars: { port: s.port_discharge, date: s.ata! } } : { text: 'Arrived {date}', vars: { date: s.ata! } },
      sub: clearsCustoms(s) ? { text: 'At the port — customs clearance next' } : { text: 'Waiting for delivery to the warehouse' },
    };
  }
  if (st === 'departed') {
    if (!s.eta) return { main: { text: 'In transit' }, sub: { text: 'No ETA yet' } };
    const d = daysBetween(s.eta, today);
    return {
      main: { text: 'Arrives {date}', vars: { date: s.eta } },
      sub: d > 1 ? { text: 'in {n} days', vars: { n: d } }
        : d === 1 ? { text: 'tomorrow' }
        : d === 0 ? { text: 'today' }
        : { text: '{n} days late — no arrival recorded', vars: { n: -d } },
    };
  }
  if (s.etd) return { main: { text: 'Departs {date}', vars: { date: s.etd } }, sub: s.eta ? { text: 'ETA {date}', vars: { date: s.eta } } : null };
  return { main: { text: 'Not departed yet' }, sub: s.eta ? { text: 'ETA {date}', vars: { date: s.eta } } : null };
}

// ── What needs a person ──────────────────────────────────────────────────────
export interface Alert extends Say { level: 'bad' | 'warn' | 'info' }

/** The first ETA anyone recorded — to say how far it has slipped. */
export function firstEta(events: ShipmentEvent[]): string | null {
  const etas = events.filter((e) => e.field === 'eta' && e.new_value).sort((a, b) => a.at.localeCompare(b.at));
  return etas[0]?.new_value?.slice(0, 10) ?? null;
}

export interface AlertContext {
  today: string;
  events?: ShipmentEvent[];
  poReceivedOn?: string | null;
  /** A PIB / import-duty payment is recorded on the PO (lib/poProgress PIB_CATS). */
  pibPaid?: boolean;
}

/**
 * Everything worth a person's attention, worst first. Each one names the
 * consequence — a container nobody can release, demurrage by the day, a
 * landed cost that is wrong until the duty is entered — not just the gap.
 */
export function alerts(s: Shipment, ctx: AlertContext): Alert[] {
  const out: Alert[] = [];
  const st = stageOf(s, ctx.poReceivedOn);
  if (st === 'delivered') {
    if (clearsCustoms(s) && s.pib_at && ctx.pibPaid === false) out.push({ level: 'warn', text: 'PIB lodged but no import duty payment is recorded — the landed cost is understated until it is.' });
    return out;
  }
  const dep = departed(s);
  const daysToEta = s.eta ? daysBetween(s.eta, ctx.today) : null;

  // The original BL is the key to the container: no BL, no DO, no release.
  const needsOriginal = s.mode === 'sea' && s.bl_type !== 'telex' && s.bl_type !== 'seaway' && !s.bl_in_hand_at;
  if (needsOriginal && s.ata) {
    out.push({ level: 'bad', text: 'The ship is in and the BL is not in hand — the shipping line will not release the container without the original or a telex release.' });
  } else if (needsOriginal && dep && daysToEta != null && daysToEta <= 7) {
    out.push({ level: 'warn', text: 'Arrives {date} and the BL is not in hand yet — chase the supplier for the original or a telex release.', vars: { date: s.eta! } });
  }

  // Free time at the port, then demurrage by the day.
  if (s.free_time_until && s.ata) {
    const left = daysBetween(s.free_time_until, ctx.today);
    if (left < 0) out.push({ level: 'bad', text: 'Free time ended {date} — demurrage has been running for {n} days.', vars: { date: s.free_time_until, n: -left } });
    else if (left <= 3) out.push({ level: 'warn', text: 'Free time ends {date} — {n} days left before demurrage.', vars: { date: s.free_time_until, n: left } });
  }

  if (dep && !s.ata) {
    if (daysToEta == null) out.push({ level: 'warn', text: 'Departed with no ETA — ask the forwarder for one.' });
    else if (daysToEta < 0) out.push({ level: 'warn', text: 'The ETA was {date}, {n} days ago, and no arrival is recorded — ask the forwarder.', vars: { date: s.eta!, n: -daysToEta } });
  }
  if (dep && !s.doc_number && clearsCustoms(s)) out.push({ level: 'warn', text: 'Departed, but no {doc} number is recorded.', vars: { doc: docName(s.mode) } });

  if (clearsCustoms(s) && s.ata && !s.sppb_at) {
    if (s.lane === 'red') out.push({ level: 'warn', text: 'Red lane: physical inspection — expect a few extra days.' });
    if (!s.pib_at) {
      const since = daysBetween(ctx.today, s.ata);
      if (since >= 3) out.push({ level: 'warn', text: 'Arrived {n} days ago and no PIB is lodged yet.', vars: { n: since } });
    }
  }
  if (clearsCustoms(s) && s.pib_at && ctx.pibPaid === false) {
    out.push({ level: 'info', text: 'PIB lodged — record the import duty payment so the landed cost is right.' });
  }

  const first = ctx.events ? firstEta(ctx.events) : null;
  if (first && s.eta && !s.ata) {
    const slip = daysBetween(s.eta, first);
    if (slip > 0) out.push({ level: 'info', text: 'The ETA has moved {n} days later since the first estimate ({date}).', vars: { n: slip, date: first } });
  }
  const rank = { bad: 0, warn: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// ── The next step, one tap away ──────────────────────────────────────────────
export interface NextStep {
  /** The button's words. */
  label: string;
  /** Set this date field to today with one tap; null = open the form at `focus` instead. */
  setToday: ShipmentField | null;
  /** The field the form opens at. */
  focus: ShipmentField;
  /** Goods delivered: the next screen is Receive Goods for this PO. */
  receive?: boolean;
}

/**
 * The one thing that moves this shipment on. Ordered the way an import runs
 * in Indonesia: leaves → BL in hand → arrives → DO → PIB → lane → SPPB →
 * delivered → received into stock.
 */
export function nextStep(s: Shipment, today: string, poReceivedOn?: string | null): NextStep | null {
  if (poReceivedOn) return null;
  if (s.delivered_at) return { label: 'Receive the goods', setToday: null, focus: 'delivered_at', receive: true };
  const dep = departed(s);
  if (!dep) return { label: 'Departed today', setToday: 'atd', focus: 'atd' };
  if (!s.eta && !s.ata) return { label: 'Add the ETA', setToday: null, focus: 'eta' };
  const needsOriginal = s.mode === 'sea' && s.bl_type !== 'telex' && s.bl_type !== 'seaway' && !s.bl_in_hand_at;
  if (!s.ata) {
    // The BL can come before or after the ship; once it is close, it is the next thing to chase.
    if (needsOriginal && s.eta && daysBetween(s.eta, today) <= 7) return { label: 'BL in hand today', setToday: 'bl_in_hand_at', focus: 'bl_in_hand_at' };
    return { label: 'Arrived today', setToday: 'ata', focus: 'ata' };
  }
  if (needsOriginal) return { label: 'BL in hand today', setToday: 'bl_in_hand_at', focus: 'bl_in_hand_at' };
  if (clearsCustoms(s)) {
    if (s.mode === 'sea' && !s.do_at) return { label: 'DO received today', setToday: 'do_at', focus: 'do_at' };
    if (!s.pib_at) return { label: 'PIB lodged today', setToday: 'pib_at', focus: 'pib_at' };
    if (!s.lane) return { label: 'Set the customs lane', setToday: null, focus: 'lane' };
    if (!s.sppb_at) return { label: 'Released today (SPPB)', setToday: 'sppb_at', focus: 'sppb_at' };
  }
  return { label: 'Delivered today', setToday: 'delivered_at', focus: 'delivered_at' };
}

// ── Links ────────────────────────────────────────────────────────────────────
/**
 * VesselFinder for this vessel: the vessel's own page when the IMO number is
 * known (exact), otherwise its search by name. Sea only.
 */
export function vesselFinderUrl(s: Pick<Shipment, 'mode' | 'vessel' | 'vessel_imo'>): string | null {
  if (s.mode !== 'sea') return null;
  if (s.vessel_imo && /^\d{7}$/.test(s.vessel_imo)) return `https://www.vesselfinder.com/vessels/details/${s.vessel_imo}`;
  const name = (s.vessel ?? '').trim();
  return name ? `https://www.vesselfinder.com/vessels?name=${encodeURIComponent(name)}` : null;
}

// ── History ──────────────────────────────────────────────────────────────────
export interface HistoryLine { at: string; by: string | null; say: Say; note?: string | null; kind: 'created' | 'milestone' | 'eta' | 'detail' | 'note' }

const MILESTONE_SAY: Partial<Record<ShipmentField, string>> = {
  atd: 'Departed {date}', ata: 'Arrived {date}', bl_in_hand_at: 'BL in hand {date}', do_at: 'DO received {date}',
  pib_at: 'PIB lodged {date}', sppb_at: 'Released by customs (SPPB) {date}', delivered_at: 'Delivered {date}',
};

/**
 * The tracking history, newest first, in words. The values a shipment was
 * created with are folded into one "Shipment recorded" line — a courier page
 * does not list the form's fields one by one.
 */
export function history(events: ShipmentEvent[]): HistoryLine[] {
  const created = events.find((e) => e.field === 'created');
  const createdAt = created ? Date.parse(created.at) : null;
  const lines: HistoryLine[] = [];
  for (const e of events) {
    const by = e.by_email;
    if (e.field === 'created') { lines.push({ at: e.at, by, kind: 'created', say: { text: 'Shipment recorded' } }); continue; }
    if (e.field === 'note') { lines.push({ at: e.at, by, kind: 'note', say: { text: 'Note' }, note: e.note }); continue; }
    // Part of the creation itself (same statement).
    const atCreation = createdAt != null && Math.abs(Date.parse(e.at) - createdAt) < 2000;
    const f = e.field as ShipmentField;
    if (f === 'eta' && e.new_value) {
      if (atCreation || !e.old_value) lines.push({ at: e.at, by, kind: 'eta', say: { text: 'ETA {date}', vars: { date: e.new_value } } });
      else {
        const d = daysBetween(e.new_value, e.old_value);
        lines.push({ at: e.at, by, kind: 'eta', say: { text: d > 0 ? 'ETA moved {n} days later: {from} → {to}' : 'ETA moved {n} days earlier: {from} → {to}', vars: { n: Math.abs(d), from: e.old_value, to: e.new_value } } });
      }
      continue;
    }
    const ms = MILESTONE_SAY[f];
    if (ms && e.new_value) { lines.push({ at: e.at, by, kind: 'milestone', say: { text: ms, vars: { date: e.new_value } } }); continue; }
    if (atCreation) continue;
    lines.push({
      at: e.at, by, kind: 'detail',
      say: e.new_value == null
        ? { text: '{field} cleared', vars: { field: FIELD_LABEL[f] ?? e.field } }
        : { text: '{field}: {value}', vars: { field: FIELD_LABEL[f] ?? e.field, value: e.new_value } },
    });
  }
  return lines.sort((a, b) => b.at.localeCompare(a.at));
}

// ── From a BL the Inbox read ─────────────────────────────────────────────────
const clean = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim();
  return s ? s : null;
};
const isoDate = (v: unknown): string | null => {
  const s = clean(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** Container numbers as ISO 6346 writes them: 4 letters + 7 digits. Anything else is dropped, not guessed. */
export function parseContainers(raw: unknown): string[] {
  const parts = Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(/[\s,;/]+/);
  const out: string[] = [];
  for (const p of parts) {
    const m = p.toUpperCase().replace(/[^A-Z0-9]/g, '').match(/^([A-Z]{4})(\d{7})$/);
    if (m && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

export function emptyDraft(poId: string, mode: ShipMode = 'sea'): ShipmentDraft {
  return {
    po_id: poId, mode, carrier: null, forwarder: null, doc_number: null, doc_date: null, bl_type: null, bl_in_hand_at: null,
    vessel: null, vessel_imo: null, voyage: null, containers: [], port_loading: null, port_discharge: null,
    etd: null, atd: null, eta: null, ata: null, do_at: null, pib_at: null, lane: null, sppb_at: null,
    free_time_until: null, delivered_at: null, note: null, inbox_item_id: null,
  };
}

/** A shipment pre-filled from what the Inbox read off a BL / AWB. Nothing is invented: a field not on the document stays empty. */
export function draftFromDoc(doc: ReadDocument, poId: string, inboxItemId: string | null): ShipmentDraft {
  const mode: ShipMode = doc.transport_mode === 'air' || doc.document_type === 'air_waybill' ? 'air'
    : doc.transport_mode === 'courier' ? 'courier' : 'sea';
  const imo = clean(doc.vessel_imo)?.replace(/\D/g, '') ?? null;
  const bl = clean(doc.bl_type)?.toLowerCase() ?? null;
  return {
    ...emptyDraft(poId, mode),
    carrier: clean(doc.carrier), forwarder: clean(doc.forwarder),
    doc_number: clean(doc.bl_number), doc_date: isoDate(doc.bl_date),
    bl_type: mode === 'sea' && (bl === 'original' || bl === 'telex' || bl === 'seaway') ? bl : null,
    vessel: clean(doc.vessel), vessel_imo: imo && imo.length === 7 ? imo : null, voyage: clean(doc.voyage),
    containers: parseContainers(doc.containers),
    port_loading: clean(doc.port_loading), port_discharge: clean(doc.port_discharge),
    etd: isoDate(doc.etd), eta: isoDate(doc.eta),
    inbox_item_id: inboxItemId,
  };
}

/** Only the fields that changed — what an update sends, so the history logs only real changes. */
export function changedFields(before: Partial<ShipmentDraft>, after: ShipmentDraft): Partial<ShipmentDraft> {
  const out: Record<string, unknown> = {};
  for (const f of SHIPMENT_FIELDS) {
    const a = before[f], b = after[f];
    const same = Array.isArray(a) || Array.isArray(b)
      ? JSON.stringify(a ?? []) === JSON.stringify(b ?? [])
      : (a ?? null) === (b ?? null);
    if (!same) out[f] = b;
  }
  return out as Partial<ShipmentDraft>;
}

// ── Which PO a BL belongs to ─────────────────────────────────────────────────
export interface PoForMatch {
  po_id: string;
  po_number: string | null;
  pi_number: string | null;
  supplier_id: string | null;
  status?: string | null;
  currency?: string | null;
  po_date?: string | null;
}

const normRef = (v: unknown): string => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export interface PoMatch {
  po_id: string | null;
  by: 'number' | 'supplier' | null;
  /** The POs a person picks from when no single one fits (newest first). */
  candidates: string[];
}

/**
 * Find the PO a shipping document covers. A BL often prints the PI or PO
 * number in its marks or goods description — that wins. Otherwise the
 * shipper (matched to a supplier) with ONE open PO is a match; several open
 * POs are offered to the person, never chosen for them.
 */
export function matchShipmentPo(doc: ReadDocument, pos: PoForMatch[], supplierId: string | null, openStates: ReadonlySet<string>): PoMatch {
  const refs = [...(doc.references ?? []), doc.pi_number, doc.po_number, doc.quote_number].map(normRef).filter((r) => r.length >= 4);
  const hits = (p: PoForMatch) => [p.po_number, p.pi_number].map(normRef).filter((n) => n.length >= 4)
    .some((n) => refs.some((r) => r === n || (n.length >= 6 && r.includes(n)) || (r.length >= 6 && n.includes(r))));
  const byNumber = pos.filter(hits);
  const newest = (a: PoForMatch, b: PoForMatch) => String(b.po_date ?? '').localeCompare(String(a.po_date ?? ''));
  if (byNumber.length === 1) return { po_id: byNumber[0].po_id, by: 'number', candidates: [] };
  if (byNumber.length > 1) return { po_id: null, by: null, candidates: byNumber.sort(newest).map((p) => p.po_id) };
  const open = pos.filter((p) => openStates.has(String(p.status ?? '')));
  const bySupplier = supplierId ? open.filter((p) => p.supplier_id === supplierId) : [];
  if (bySupplier.length === 1) return { po_id: bySupplier[0].po_id, by: 'supplier', candidates: [] };
  if (bySupplier.length > 1) return { po_id: null, by: null, candidates: bySupplier.sort(newest).map((p) => p.po_id) };
  return { po_id: null, by: null, candidates: open.filter((p) => p.currency && p.currency !== 'IDR').sort(newest).map((p) => p.po_id) };
}
