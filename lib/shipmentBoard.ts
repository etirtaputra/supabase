/**
 * The "On the way" board — what is on the water, one row per CONSOLIDATION
 * (owner, 2026-12-08: "maybe the shipment tab is more useful if it shows the
 * vessel and the PO it is grouped together with? and arranged by supplier,
 * Loaded, ETD, ETA?").
 *
 * A supplier often stuffs several of our POs into one container, under one
 * BL, on one vessel. Each PO keeps its own shipment row (5.5_shipments — the
 * stage, the PIB and the receipt are per PO), so this file only decides which
 * rows travel TOGETHER, and what the group's dates are. Nothing is stored.
 *
 * Two shipments are one consolidation when they share
 *   - the BL / AWB number (any supplier — it is one document),
 *   - a container number (any supplier — it is one box),
 *   - the vessel and voyage, for the same supplier, or
 *   - nothing to identify them yet, but the same supplier, the same mode and
 *     the same day loaded (or planned to sail) — "loaded together" is a
 *     strong guess, not a fact, and `why` says so to the screen.
 * The links are transitive (020 shares a BL with 021, 021 a container with
 * 016 → all three), so it is a union-find, not a pairwise match.
 */
import {
  STAGE_ORDER, departed, stageOf, daysBetween,
  type Say, type Shipment, type ShipMode, type StageId,
} from './shipments.ts';

export interface BoardItem {
  s: Shipment;
  poNumber: string;
  supplierId: string | null;
  supplierName: string;
  /** When the PO's goods were received — ends the shipment (lib/shipments poReceivedOn). */
  receivedOn?: string | null;
}

/** A date on the board, and whether it happened or is only planned. */
export interface BoardDate { date: string; actual: boolean; mixed: boolean }

export type Why = 'bl' | 'container' | 'vessel' | 'loaded' | 'single';

export interface Consolidation {
  key: string;
  items: BoardItem[];
  suppliers: string[];
  mode: ShipMode;
  vessel: string | null;
  voyage: string | null;
  docNumber: string | null;
  containers: string[];
  loaded: BoardDate | null;
  etd: BoardDate | null;
  eta: BoardDate | null;
  /** Released by customs (SPPB) — sea and air only; actual dates, never planned. */
  cleared: BoardDate | null;
  /** The least advanced member's stage — the group is only as far as its slowest PO. */
  stage: StageId;
  why: Why;
}

const norm = (v: string | null | undefined): string => (v ?? '').toUpperCase().replace(/[\s\-_./]/g, '');

/** Every member's value; earliest wins; actual only when every member's is actual. */
function pick(vals: Array<{ date: string; actual: boolean } | null>): BoardDate | null {
  const got = vals.filter((v): v is { date: string; actual: boolean } => !!v);
  if (!got.length) return null;
  const sorted = [...got].sort((a, b) => a.date.localeCompare(b.date));
  return {
    date: sorted[0].date,
    actual: got.length === vals.length && got.every((v) => v.actual),
    mixed: new Set(got.map((v) => v.date)).size > 1 || got.length < vals.length,
  };
}

export function consolidate(items: BoardItem[]): Consolidation[] {
  const n = items.length;
  const parent = items.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const why: Why[] = items.map(() => 'single');
  const RANK: Record<Why, number> = { bl: 4, container: 3, vessel: 2, loaded: 1, single: 0 };
  const join = (a: number, b: number, w: Why) => {
    const ra = find(a), rb = find(b);
    const best = [w, why[ra], why[rb]].reduce((x, y) => (RANK[y] > RANK[x] ? y : x));
    if (ra !== rb) parent[rb] = ra;
    why[ra] = best;
  };
  const byKey = (keyOf: (it: BoardItem) => string[], w: Why) => {
    const first = new Map<string, number>();
    items.forEach((it, i) => {
      for (const k of keyOf(it)) {
        if (!k) continue;
        const f = first.get(k);
        if (f === undefined) first.set(k, i); else join(f, i, w);
      }
    });
  };
  const hasId = (s: Shipment) => !!(norm(s.doc_number) || norm(s.vessel) || (s.containers ?? []).some((c) => norm(c)));

  byKey((it) => [norm(it.s.doc_number) && `${it.s.mode}|${norm(it.s.doc_number)}`], 'bl');
  byKey((it) => (it.s.containers ?? []).map((c) => norm(c)), 'container');
  byKey((it) => [norm(it.s.vessel) && `${it.supplierId ?? it.supplierName}|${norm(it.s.vessel)}|${norm(it.s.voyage)}`], 'vessel');
  byKey((it) => {
    if (hasId(it.s)) return [];
    const day = it.s.loaded_at || it.s.etd;
    return [day ? `${it.supplierId ?? it.supplierName}|${it.s.mode}|${day}` : ''];
  }, 'loaded');

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const r = find(i); const g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); }

  const out: Consolidation[] = [];
  for (const [root, idx] of groups) {
    const members = idx.map((i) => items[i]).sort((a, b) => a.poNumber.localeCompare(b.poNumber, undefined, { numeric: true }));
    const first = <T,>(f: (it: BoardItem) => T | null | undefined): T | null => {
      for (const it of members) { const v = f(it); if (v) return v; }
      return null;
    };
    const stages = members.map((it) => stageOf(it.s, it.receivedOn ?? null));
    const stage = stages.reduce((lo, st) => (STAGE_ORDER.indexOf(st) < STAGE_ORDER.indexOf(lo) ? st : lo), stages[0]);
    const boxes = new Map<string, string>();
    for (const it of members) for (const c of it.s.containers ?? []) if (norm(c) && !boxes.has(norm(c))) boxes.set(norm(c), c.trim());
    const containers = [...boxes.values()];
    out.push({
      key: members.map((it) => it.s.shipment_id).sort().join('+'),
      items: members,
      suppliers: [...new Set(members.map((it) => it.supplierName).filter(Boolean))],
      mode: members[0].s.mode,
      vessel: first((it) => it.s.vessel),
      voyage: first((it) => it.s.voyage),
      docNumber: first((it) => it.s.doc_number),
      containers,
      loaded: pick(members.map((it) => (it.s.loaded_at ? { date: it.s.loaded_at, actual: true } : null))),
      etd: pick(members.map((it) => {
        const d = departed(it.s);
        return d ? { date: d.date, actual: true } : it.s.etd ? { date: it.s.etd, actual: false } : null;
      })),
      eta: pick(members.map((it) => (it.s.ata ? { date: it.s.ata, actual: true } : it.s.eta ? { date: it.s.eta, actual: false } : null))),
      cleared: pick(members.map((it) => (it.s.sppb_at ? { date: it.s.sppb_at, actual: true } : null))),
      stage,
      why: members.length > 1 ? why[root] : 'single',
    });
  }
  return sortBoard(out, 'supplier');
}

export type BoardSort = 'supplier' | 'loaded' | 'etd' | 'eta';

const dateKey = (d: BoardDate | null): string => d?.date ?? '9999-12-31';
const supplierKey = (c: Consolidation): string => (c.suppliers[0] ?? '~').toLowerCase();

/**
 * Supplier first, then when it was loaded, when it sails, when it lands — the
 * owner's order. Sorting by a date column puts that date first and keeps the
 * rest as tie-breaks; an empty date goes last, never first.
 */
export function sortBoard(list: Consolidation[], by: BoardSort): Consolidation[] {
  const chain: Array<(c: Consolidation) => string> = [supplierKey, (c) => dateKey(c.loaded), (c) => dateKey(c.etd), (c) => dateKey(c.eta)];
  const lead = by === 'loaded' ? 1 : by === 'etd' ? 2 : by === 'eta' ? 3 : 0;
  const order = [chain[lead], ...chain.filter((_, i) => i !== lead), (c: Consolidation) => c.items[0]?.poNumber ?? ''];
  return [...list].sort((a, b) => {
    for (const k of order) { const x = k(a).localeCompare(k(b), undefined, { numeric: true }); if (x) return x; }
    return 0;
  });
}

export interface SupplierSection {
  key: string;
  name: string;
  rows: Consolidation[];
  pos: number;
}

/**
 * The board's sections — one per supplier, its name said once (owner,
 * 2026-12-08: "the layout is less intuitive" — the same truncated name on
 * every row). Sections go by name; the rows inside keep the order they came
 * in, so the chosen sort (soonest arrival by default) decides within a
 * supplier. A consolidation of two suppliers is its own section.
 */
export function bySupplier(rows: Consolidation[]): SupplierSection[] {
  const m = new Map<string, SupplierSection>();
  for (const r of rows) {
    const name = r.suppliers.join(' + ');
    const key = name.toLowerCase() || '~';
    const sec = m.get(key) ?? { key, name, rows: [], pos: 0 };
    sec.rows.push(r);
    sec.pos += r.items.length;
    m.set(key, sec);
  }
  return [...m.values()].sort((a, b) => (a.key === '~' ? 1 : b.key === '~' ? -1 : a.key.localeCompare(b.key)));
}

// ── How a row reads: arrival first ───────────────────────────────────────────
export type Tone = 'ok' | 'warn' | 'bad';

const NO_CUSTOMS: ReadonlySet<ShipMode> = new Set(['courier', 'land']);

/**
 * The row's two lines (owner, 2026-12-08: make it more intuitive) — the line
 * answers the question people open the board with, WHEN DOES IT ARRIVE, and
 * the line under it says where it is now. Dates are the group's (earliest
 * member's; the stage is the slowest member's).
 */
export function boardHeadline(c: Consolidation, today: string): { main: Say; sub: Say | null; tone: Tone } {
  if (c.stage === 'cleared' && c.cleared) {
    return { main: { text: 'Released by customs {date}', vars: { date: c.cleared.date } }, sub: { text: 'Waiting for delivery to the warehouse' }, tone: 'ok' };
  }
  if (c.stage === 'arrived' && c.eta) {
    return {
      main: { text: 'Arrived {date}', vars: { date: c.eta.date } },
      sub: NO_CUSTOMS.has(c.mode) ? { text: 'Waiting for delivery to the warehouse' } : { text: 'At the port — customs clearance next' },
      tone: 'ok',
    };
  }
  let main: Say = { text: 'No ETA yet' };
  let tone: Tone = 'ok';
  if (c.eta) {
    const d = daysBetween(c.eta.date, today);
    if (d > 1) main = { text: 'Arrives {date} · in {n} days', vars: { date: c.eta.date, n: d } };
    else if (d === 1) main = { text: 'Arrives {date} · tomorrow', vars: { date: c.eta.date } };
    else if (d === 0) main = { text: 'Arrives {date} · today', vars: { date: c.eta.date } };
    else { main = { text: 'Due {date} · {n} days late', vars: { date: c.eta.date, n: -d } }; tone = 'bad'; }
  }
  let sub: Say | null;
  if (c.stage === 'departed' && c.etd) sub = { text: 'Departed {date}', vars: { date: c.etd.date } };
  else if (c.etd && daysBetween(c.etd.date, today) < 0) {
    sub = { text: 'Was to depart {date} — no departure recorded', vars: { date: c.etd.date } };
    if (tone === 'ok') tone = 'warn';
  } else if (c.etd) sub = { text: 'Departs {date}', vars: { date: c.etd.date } };
  else sub = { text: 'No ETD yet' };
  return { main, sub, tone };
}

export interface BoardStep { id: StageId; date: BoardDate | null; reached: boolean }

/**
 * The dots of the row's little timeline — loaded, departed, arrived and (sea,
 * air) released. Booked and delivered are the ends of the board, not steps on
 * it: a row is on the board BECAUSE it is past booked and short of delivered.
 */
export function boardSteps(c: Consolidation): BoardStep[] {
  const ids: StageId[] = [
    ...(c.mode === 'sea' || c.mode === 'air' ? (['loaded'] as StageId[]) : []),
    'departed', 'arrived',
    ...(NO_CUSTOMS.has(c.mode) ? [] : (['cleared'] as StageId[])),
  ];
  const at = STAGE_ORDER.indexOf(c.stage);
  const dateOf: Record<string, BoardDate | null> = { loaded: c.loaded, departed: c.etd, arrived: c.eta, cleared: c.cleared };
  return ids.map((id) => ({ id, date: dateOf[id] ?? null, reached: STAGE_ORDER.indexOf(id) <= at }));
}

/** How far between departure and arrival, for the line between those two dots (never 100 % before an arrival). */
export function boardTransit(c: Consolidation, today: string): number {
  if (c.stage !== 'departed' || !c.etd || !c.eta) return 0;
  const span = daysBetween(c.eta.date, c.etd.date);
  if (span <= 0) return 0.95;
  return Math.max(0, Math.min(0.95, daysBetween(today, c.etd.date) / span));
}
