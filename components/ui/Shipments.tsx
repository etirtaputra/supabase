'use client';
/**
 * Import shipments, told the way a courier page tells a parcel (owner,
 * 2026-12-05: "like DHL tracking or FedEx tracking") — the pieces Deal Lookup
 * is built from since the Shipments tab folded into it (owner, 2026-12-07:
 * "is there a way to just combine the Deal Lookup with the Shipment?").
 *
 *   ShipmentTracker  one shipment: the headline ("Arrives Fri 19 Dec · in 9
 *                    days"), a stepper that fills on the water, the vessel with
 *                    its VesselFinder link, what needs a person, the NEXT STEP
 *                    as one tap, edit, and the history (kept by the database,
 *                    5.6_shipment_events, so it is the same whoever moved it).
 *   PoShipments      a PO's shipments inside the opened deal, + Track a shipment.
 *   BlShipmentForm   a BL / AWB the Inbox read, pre-filled, PO to confirm
 *                    (/purchasing?tab=lookup&bl=<inbox item>); saving marks the
 *                    Inbox document Done and links it to the PO.
 *   ShipmentLine     the one line a deal row carries while its goods move.
 *   ShipmentBoard    "On the way": one row per vessel / BL / container, with
 *                    the POs that travel in it (lib/shipmentBoard.ts).
 *
 * The stage is derived (lib/shipments stageOf, lifecycle `shipment`); these
 * pieces only ever write DATES and details.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { PurchaseOrder, POCost, Supplier } from '@/types/database';
import { createSupabaseClient } from '@/lib/supabase';
import { useT } from '@/hooks/useT';
import { fmtDate, fmtDayTime } from '@/lib/formatters';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON, BAR_INPUT, BAR_SELECT, ROW_BTN } from '@/constants/controls';
import { badgeMap, groupSet } from '@/lib/lifecycles';
import { PIB_CATS } from '@/lib/poProgress';
import type { ReadDocument } from '@/lib/inboxMatch';
import {
  SHIPMENTS_TABLE, SHIPMENT_EVENTS_TABLE, SHIP_MODES, MODE_ICON, MODE_LABEL, LANE_LABEL, BL_TYPE_LABEL, FIELD_LABEL,
  stageOf, stepsFor, stepDates, transitFraction, headline, alerts, nextStep, vesselFinderUrl, history, departed,
  draftFromDoc, emptyDraft, changedFields, parseContainers, todayIso, docName, poReceivedOn,
  type Shipment, type ShipmentDraft, type ShipmentEvent, type ShipmentField, type StageId, type Say, type ShipMode, type BlType, type Lane,
} from '@/lib/shipments';
import { SHIPMENT_AIS_TABLE, verdict, feedable, type AisReading } from '@/lib/vesselFeed';
import { consolidate, sortBoard, bySupplier, boardHeadline, boardSteps, boardTransit, type BoardSort, type Consolidation, type Tone, type Why } from '@/lib/shipmentBoard';

const STAGE = badgeMap('shipment');
export const MOVING = groupSet('shipment', 'moving');
const OPEN_PO = groupSet('purchase_order', 'open');
const VOID_PO = groupSet('purchase_order', 'void');

/** The short name under each dot of the stepper. */
const STEP_LABEL: Record<StageId, string> = {
  booked: 'Booked', loaded: 'Loaded', departed: 'Departed', arrived: 'Arrived', cleared: 'Released', delivered: 'Delivered',
};

type Notify = (msg: string, kind?: 'success' | 'error') => void;

/** Everything the pieces share, computed once by the screen that holds them. */
export interface ShipmentKit {
  say: (s: Say) => string;
  today: string;
  canEdit: boolean;
  poById: Map<string, PurchaseOrder>;
  supplierName: Map<string, string>;
  pibPaid: Set<string>;
  /** POs a new shipment can belong to: still owed first, imports first, newest first. */
  poChoices: PurchaseOrder[];
  eventsOf: (shipmentId: string) => ShipmentEvent[];
  reloadEvents: () => Promise<void>;
  /** The last VesselFinder reading of a shipment (5.7), if the feed has read it. */
  aisOf: (shipmentId: string) => AisReading | undefined;
  reload: () => Promise<void>;
  notify: Notify;
  onPayments?: (poId: string) => void;
}

export function useShipmentKit({ pos, suppliers, costs, shipments, canEdit, reload, notify, onPayments }: {
  pos: PurchaseOrder[]; suppliers: Supplier[]; costs: POCost[]; shipments: Shipment[] | null;
  canEdit: boolean; reload: () => Promise<void>; notify: Notify; onPayments?: (poId: string) => void;
}): ShipmentKit {
  const { t, tf } = useT();
  const today = todayIso();
  const [events, setEvents] = useState<ShipmentEvent[]>([]);
  const [ais, setAis] = useState<AisReading[]>([]);
  const say = useCallback((s: Say) => {
    if (!s.vars) return t(s.text);
    const v: Record<string, string | number> = {};
    for (const [k, x] of Object.entries(s.vars)) v[k] = typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) ? fmtDate(x) : x;
    return tf(s.text, v);
  }, [t, tf]);
  const poById = useMemo(() => new Map(pos.map((p) => [String(p.po_id), p])), [pos]);
  const supplierName = useMemo(() => new Map(suppliers.map((s) => [String(s.supplier_id), s.supplier_name ?? ''])), [suppliers]);
  const pibPaid = useMemo(() => {
    const m = new Set<string>();
    for (const c of costs) if (PIB_CATS.has(String(c.cost_category))) m.add(String(c.po_id));
    return m;
  }, [costs]);
  const poChoices = useMemo(() => pos
    .filter((p) => !VOID_PO.has(String(p.status)) && p.status !== 'Draft')
    .sort((a, b) => {
      const oa = OPEN_PO.has(String(a.status)) ? 0 : 1, ob = OPEN_PO.has(String(b.status)) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      const ia = a.currency !== 'IDR' ? 0 : 1, ib = b.currency !== 'IDR' ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return String(b.po_date ?? '').localeCompare(String(a.po_date ?? ''));
    }), [pos]);

  // The history of every shipment (a few dozen a year — one read).
  const ids = useMemo(() => (shipments ?? []).map((s) => s.shipment_id).join(','), [shipments]);
  const loadEvents = useCallback(async () => {
    const list = ids ? ids.split(',') : [];
    if (!list.length) { setEvents([]); return; }
    const supabase = createSupabaseClient();
    const out: ShipmentEvent[] = [];
    for (let i = 0; i < list.length; i += 100) {
      const { data } = await supabase.from(SHIPMENT_EVENTS_TABLE).select('*').in('shipment_id', list.slice(i, i + 100)).order('at');
      out.push(...((data ?? []) as ShipmentEvent[]));
    }
    setEvents(out);
  }, [ids]);
  useEffect(() => {
    let alive = true;
    const list = ids ? ids.split(',') : [];
    if (!list.length) return;
    const supabase = createSupabaseClient();
    void (async () => {
      const out: ShipmentEvent[] = [];
      const readings: AisReading[] = [];
      for (let i = 0; i < list.length; i += 100) {
        const chunk = list.slice(i, i + 100);
        const [{ data }, { data: a }] = await Promise.all([
          supabase.from(SHIPMENT_EVENTS_TABLE).select('*').in('shipment_id', chunk).order('at'),
          supabase.from(SHIPMENT_AIS_TABLE).select('*').in('shipment_id', chunk),
        ]);
        out.push(...((data ?? []) as ShipmentEvent[]));
        readings.push(...((a ?? []) as AisReading[]));
      }
      if (alive) { setEvents(out); setAis(readings); }
    })();
    return () => { alive = false; };
  }, [ids]);
  // The VesselFinder readings (5.7) — one row per shipment the feed has read.
  const loadAis = useCallback(async () => {
    const list = ids ? ids.split(',') : [];
    if (!list.length) { setAis([]); return; }
    const supabase = createSupabaseClient();
    const out: AisReading[] = [];
    for (let i = 0; i < list.length; i += 100) {
      const { data } = await supabase.from(SHIPMENT_AIS_TABLE).select('*').in('shipment_id', list.slice(i, i + 100));
      out.push(...((data ?? []) as AisReading[]));
    }
    setAis(out);
  }, [ids]);
  const aisById = useMemo(() => new Map(ais.map((a) => [a.shipment_id, a])), [ais]);
  const aisOf = useCallback((id: string) => aisById.get(id), [aisById]);
  const byShipment = useMemo(() => {
    const m = new Map<string, ShipmentEvent[]>();
    for (const e of events) { const l = m.get(e.shipment_id); if (l) l.push(e); else m.set(e.shipment_id, [e]); }
    return m;
  }, [events]);
  const eventsOf = useCallback((id: string) => byShipment.get(id) ?? [], [byShipment]);
  // A date change keeps the same shipments, so the history and the readings
  // are re-read here rather than waiting for the list of ids to change.
  const reloadAll = useCallback(async () => { await Promise.all([reload(), loadEvents(), loadAis()]); }, [reload, loadEvents, loadAis]);

  return { say, today, canEdit, poById, supplierName, pibPaid, poChoices, eventsOf, reloadEvents: loadEvents, aisOf, reload: reloadAll, notify, onPayments };
}

/** When the PO's goods were received into stock — that ends the shipment too (lib/shipments poReceivedOn). */
export const receivedOn = (s: Shipment, po?: PurchaseOrder): string | null => poReceivedOn(s, po);

// ── One line on a deal row ───────────────────────────────────────────────────
/** The shipment a deal leads with: the one still moving that arrives first, else the newest. */
export function leadShipment(list: Shipment[], poById: Map<string, PurchaseOrder>): { s: Shipment; stage: StageId; received: string | null } | null {
  const rows = list.map((s) => { const received = receivedOn(s, poById.get(s.po_id)); return { s, received, stage: stageOf(s, received) }; });
  const moving = rows.filter((r) => MOVING.has(r.stage)).sort((a, b) => (a.s.ata ?? a.s.eta ?? '9999').localeCompare(b.s.ata ?? b.s.eta ?? '9999'));
  return moving[0] ?? rows.sort((a, b) => b.s.created_at.localeCompare(a.s.created_at))[0] ?? null;
}

export function ShipmentLine({ s, stage, received, kit, more = 0 }: { s: Shipment; stage: StageId; received: string | null; kit: ShipmentKit; more?: number }) {
  const { t, tf } = useT();
  const head = headline(s, kit.today, received);
  const worst = alerts(s, { today: kit.today, events: kit.eventsOf(s.shipment_id), poReceivedOn: received, pibPaid: kit.pibPaid.has(s.po_id) })[0]?.level;
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 text-[11px]">
      <span aria-hidden className="leading-none">{MODE_ICON[s.mode]}</span>
      <span className="text-slate-300 truncate">{kit.say(head.main)}</span>
      {STAGE[stage] && <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold uppercase tracking-wider leading-none flex-shrink-0 ${STAGE[stage].cls}`}>{t(STAGE[stage].label)}</span>}
      {worst && worst !== 'info' && <span className={worst === 'bad' ? 'text-red-300' : 'text-amber-300'} title={t('Needs attention — open the deal')}>⚠</span>}
      {more > 0 && <span className="text-slate-500 flex-shrink-0">{tf('+{n} more', { n: more })}</span>}
    </span>
  );
}

// ── One shipment, as a courier page shows it ─────────────────────────────────
/** A PO's goods, as the opened On the way row lists them under the PO. */
export interface BoardLine { name: string; qty: number }

/**
 * The deal of one PO, in a NEW TAB (owner, 2026-12-08: "clicking on the PO
 * will open to a new tab") — the board stays where it was. `q` narrows the list
 * to the PO at once, `po` opens it (app/purchasing ?po=).
 */
export const dealHref = (poId: string, poNumber?: string | null): string =>
  `/purchasing?tab=lookup&q=${encodeURIComponent(poNumber ?? '')}&po=${encodeURIComponent(poId)}`;

/** Two warnings are the same when they say the same thing — what the board says once for a whole container. */
const alertKey = (a: Say): string => JSON.stringify([a.text, a.vars ?? null]);

/**
 * `inBoard`: one PO's line inside an opened On the way row — the row above it
 * already shows the ship, the dates and the timeline for the whole container,
 * so the line keeps only the PO and its own buttons (owner, 2026-12-08: an
 * opened row repeated all of it per PO). `groupNext`: the row's one button
 * moves every PO on, so the line drops its own. `sharedAlerts`: warnings the
 * row already said once.
 */
export function ShipmentTracker({ s, kit, showPo = false, inBoard = false, groupNext = false, sharedAlerts, groupStage, items }: {
  s: Shipment; kit: ShipmentKit; showPo?: boolean; inBoard?: boolean; groupNext?: boolean; sharedAlerts?: Set<string>; groupStage?: StageId;
  /** inBoard: the PO's goods, listed under its line. */
  items?: BoardLine[];
}) {
  const btn = inBoard ? `${ROW_BTN} px-2.5 sm:px-3` : `${BAR_BTN} px-3`;
  const { t, tf } = useT();
  const [mode, setMode] = useState<'history' | 'edit' | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const { today, say, canEdit } = kit;
  const po = kit.poById.get(s.po_id);
  const received = receivedOn(s, po);
  const stage = stageOf(s, received);
  const ev = kit.eventsOf(s.shipment_id);
  const head = headline(s, today, received);
  const al = alerts(s, { today, events: ev, poReceivedOn: received, pibPaid: kit.pibPaid.has(s.po_id) });
  const next = canEdit ? nextStep(s, today, received) : null;
  const steps = stepsFor(s);
  const dates = stepDates(s, received);
  const reachedIdx = steps.indexOf(stage);
  const frac = transitFraction(s, today);
  const vf = vesselFinderUrl(s);
  const dep = departed(s);
  const shownAl = sharedAlerts ? al.filter((a) => !sharedAlerts.has(alertKey(a))) : al;
  const worst = al[0]?.level;
  const supabase = createSupabaseClient();

  async function setDate(field: ShipmentField, value: string) {
    setBusy(field);
    const { error } = await supabase.from(SHIPMENTS_TABLE).update({ [field]: value }).eq('shipment_id', s.shipment_id);
    setBusy(null);
    if (error) kit.notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await kit.reload();
  }
  async function saveEdit(draft: ShipmentDraft): Promise<boolean> {
    const patch = changedFields(s, draft);
    if (!Object.keys(patch).length) { setMode(undefined); return true; }
    const { error } = await supabase.from(SHIPMENTS_TABLE).update(patch).eq('shipment_id', s.shipment_id);
    if (error) { kit.notify(tf('Not saved: {error}', { error: error.message }), 'error'); return false; }
    setMode(undefined);
    await kit.reload();
    return true;
  }
  async function addNote(note: string) {
    if (!note.trim()) return;
    const { error } = await supabase.from(SHIPMENT_EVENTS_TABLE).insert({ shipment_id: s.shipment_id, field: 'note', note: note.trim() });
    if (error) kit.notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await kit.reloadEvents();
  }
  // ── The ETA from the ship (VesselFinder, lib/vesselFeed.ts) ──
  async function checkNow() {
    setBusy('ais');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch('/api/purchasing/vessel-eta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ shipment_id: s.shipment_id }),
      });
      const j = await r.json().catch(() => ({})) as { error?: string; updated?: number };
      if (!r.ok || j.error) kit.notify(tf('VesselFinder: {error}', { error: j.error ?? `HTTP ${r.status}` }), 'error');
      else kit.notify(j.updated ? t('ETA updated from the ship.') : t('Checked — the ETA did not change.'), 'success');
    } catch { kit.notify(t('The check could not reach ICAPROC.'), 'error'); }
    setBusy(null);
    await kit.reload();
  }
  async function setAuto(on: boolean) {
    setBusy('auto');
    const { error } = await supabase.from(SHIPMENTS_TABLE).update({ eta_auto: on }).eq('shipment_id', s.shipment_id);
    setBusy(null);
    if (error) kit.notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await kit.reload();
  }
  async function remove() {
    if (!window.confirm(t('Delete this shipment and its tracking history? The PO is not touched.'))) return;
    const { error } = await supabase.from(SHIPMENTS_TABLE).delete().eq('shipment_id', s.shipment_id);
    if (error) kit.notify(tf('Not deleted: {error}', { error: error.message }), 'error');
    await kit.reload();
  }

  // What the shipment IS, said once in small print under the headline: the
  // document, the ship, the route, the boxes. Each piece only when known.
  const facts: React.ReactNode[] = [];
  if (showPo && po) facts.push(<span key="po" className="font-mono font-semibold text-slate-200">{po.po_number || po.pi_number}</span>);
  if (s.doc_number) facts.push(<span key="doc">{t(docName(s.mode))} <span className="font-mono text-slate-300">{s.doc_number}</span>{s.bl_type && s.mode === 'sea' ? ` · ${t(BL_TYPE_LABEL[s.bl_type])}` : ''}</span>);
  if (s.vessel) facts.push(<span key="ves">{s.vessel}{s.voyage ? ` / ${s.voyage}` : ''}</span>);
  if (s.carrier) facts.push(<span key="car">{s.carrier}</span>);
  if (s.port_loading || s.port_discharge) facts.push(<span key="route">{s.port_loading || '?'} → {s.port_discharge || '?'}</span>);
  if (s.containers.length > 0) facts.push(<span key="box" title={s.containers.join(', ')}>{tf('{n} container(s)', { n: s.containers.length })}</span>);
  if (dep?.from === 'bl') facts.push(<span key="dep">{t('Departure = the BL on-board date')}</span>);
  if (s.lane) facts.push(<span key="lane" className={s.lane === 'red' ? 'text-red-300' : s.lane === 'yellow' ? 'text-amber-300' : 'text-emerald-300'}>{t(LANE_LABEL[s.lane])}</span>);
  if (s.free_time_until && !s.delivered_at) facts.push(<span key="free">{tf('Free time until {date}', { date: fmtDate(s.free_time_until) })}</span>);
  if (vf) facts.push(<a key="vf" href={vf} target="_blank" rel="noopener" className="text-sky-300 hover:text-sky-200">{t('Track on VesselFinder')} ↗</a>);

  // Compact (owner, 2026-12-08: "make the shipment milestone more compact.
  // Make it take less space"). One band: what and where on the left, the
  // steps in the middle, the next step on the right — a row on a desktop,
  // three tight blocks on a phone. It was five stacked rows with a 20px
  // headline; each tracker under a deal in "On the way" took ~230px.
  return (
    <article className={`rounded-lg border space-y-1.5 ${inBoard ? 'h-full px-3 pt-2 pb-2.5' : 'px-3 py-2'} ${worst === 'bad' && !inBoard ? 'border-red-500/40 bg-red-500/[0.04]' : inBoard ? 'border-transparent bg-slate-800/45' : 'border-slate-700/60 bg-slate-900/40'}`}>
      <div className={`${inBoard ? 'flex flex-row flex-wrap items-center gap-x-3' : 'flex flex-col lg:flex-row lg:items-center gap-x-5'} gap-y-2`}>
        {inBoard && (
          <p className="flex items-center gap-2 min-w-0">
            <a href={dealHref(s.po_id, po?.po_number)} target="_blank" rel="noopener" title={t('Open the deal in a new tab')}
              className="font-mono text-[12px] font-semibold text-sky-200 hover:text-sky-100 hover:underline">{po?.po_number || po?.pi_number || '—'} ↗</a>
            {items && items.length > 0 && <span className="text-[11px] text-slate-500">{tf('{n} item(s)', { n: items.length })}</span>}
            {groupStage && stage !== groupStage && STAGE[stage] && (
              <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold uppercase tracking-wider leading-none ${STAGE[stage].cls}`}>{t(STAGE[stage].label)}</span>
            )}
          </p>
        )}
        {!inBoard && <>
        {/* What and where */}
        <div className="min-w-0 lg:w-[34%] lg:flex-shrink-0">
          <p className="flex items-start lg:items-center gap-1.5 min-w-0">
            <span aria-hidden className="text-sm leading-snug flex-shrink-0">{MODE_ICON[s.mode]}</span>
            <span className="text-[13px] font-semibold text-slate-100 leading-snug min-w-0 lg:truncate" title={say(head.main)}>{say(head.main)}</span>
            {STAGE[stage] && <span className={`mt-0.5 lg:mt-0 px-1.5 py-0.5 rounded text-[9.5px] font-semibold uppercase tracking-wider leading-none flex-shrink-0 ${STAGE[stage].cls}`}>{t(STAGE[stage].label)}</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
            {head.sub && <span className={head.sub.text.startsWith('{n} days late') ? 'text-amber-300' : 'text-slate-400'}>{say(head.sub)}</span>}
            {facts}
          </p>
        </div>

        {/* The stepper */}
        <ol className="flex items-start flex-1 min-w-0" aria-label={t('Shipment progress')}>
          {steps.map((id, i) => {
            const reached = i <= reachedIdx;
            const last = i === steps.length - 1;
            // The segment AFTER this step: full when the next is reached; part-filled on the water.
            const fill = i < reachedIdx ? 1 : (i === reachedIdx && id === 'departed' && frac != null ? frac : 0);
            const when = dates[id] ? fmtDate(dates[id]) : id === 'arrived' && s.eta ? tf('ETA {date}', { date: fmtDate(s.eta) }) : id === 'departed' && s.etd ? tf('ETD {date}', { date: fmtDate(s.etd) }) : '';
            return (
              <li key={id} className={`flex flex-col ${last ? '' : 'flex-1'} min-w-0`}>
                <div className="flex items-center">
                  <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 border-2 ${reached ? (i === reachedIdx && !last ? 'bg-sky-400 border-sky-400 ring-[3px] ring-sky-400/20' : 'bg-emerald-400 border-emerald-400') : 'bg-transparent border-slate-600'}`} />
                  {!last && (
                    <span className="flex-1 h-0.5 mx-0.5 sm:mx-1 rounded-full bg-slate-700 overflow-hidden">
                      <span className={`block h-full rounded-full ${fill >= 1 ? 'bg-emerald-400' : 'bg-sky-400'}`} style={{ width: `${Math.round(fill * 100)}%` }} />
                    </span>
                  )}
                </div>
                <span className={`mt-1 text-[9.5px] sm:text-[10.5px] leading-tight ${reached ? 'text-slate-200' : 'text-slate-500'} truncate sm:pr-1`} title={when ? `${t(STEP_LABEL[id])} · ${when}` : t(STEP_LABEL[id])}>{t(STEP_LABEL[id])}</span>
                <span className="text-[9.5px] sm:text-[10px] leading-tight text-slate-500 tabular-nums sm:truncate sm:pr-1">{when}</span>
              </li>
            );
          })}
        </ol>
        </>}

        {/* The next step, one tap — smaller inside a board row (ROW_BTN) */}
        <div className={`flex flex-wrap items-center gap-1.5 lg:flex-shrink-0 lg:justify-end ${inBoard ? 'ml-auto' : ''}`}>
          {next?.receive && (
            <a href={`/stock/receive?po=${encodeURIComponent(s.po_id)}`} className={`${btn} ${BAR_BTN_ON}`}>{t(next.label)} →</a>
          )}
          {next && !next.receive && next.setToday && !groupNext && (
            <button type="button" disabled={busy === next.setToday} onClick={() => void setDate(next.setToday!, today)}
              className={`${btn} ${BAR_BTN_ON} disabled:opacity-50`}>✓ {t(next.label)}</button>
          )}
          {next && !next.receive && !next.setToday && (
            <button type="button" onClick={() => setMode('edit')} className={`${btn} ${BAR_BTN_ON}`}>{t(next.label)}</button>
          )}
          {s.pib_at && !kit.pibPaid.has(s.po_id) && kit.onPayments && (
            <button type="button" onClick={() => kit.onPayments!(s.po_id)} className={`${btn} ${BAR_BTN_OFF}`}>{t('Log PIB / OPS')} →</button>
          )}
          {canEdit && (
            <button type="button" onClick={() => setMode(mode === 'edit' ? undefined : 'edit')}
              className={`${btn} ${mode === 'edit' ? BAR_BTN_ON : BAR_BTN_OFF}`}>{t('Edit')}</button>
          )}
          <button type="button" onClick={() => setMode(mode === 'history' ? undefined : 'history')}
            className={`${btn} ${mode === 'history' ? BAR_BTN_ON : BAR_BTN_OFF}`}>{tf('History ({n})', { n: history(ev).length })}</button>
        </div>
      </div>

      {/* What is in this PO — the goods on the water, by PO (owner, 2026-12-08). */}
      {inBoard && items && items.length > 0 && (
        <ul className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-[12px] border-t border-slate-700/40 pt-1.5">
          {/* Two columns sized by the longest quantity, so "10.800 ×" never
              wraps and every name starts on one edge (owner, 2026-12-08). */}
          {items.map((l, i) => (
            <li key={i} className="contents">
              <span className="py-[2px] pl-3 tabular-nums text-slate-400 text-right whitespace-nowrap">{l.qty ? `${l.qty.toLocaleString('id-ID')} ×` : ''}</span>
              <span className="py-[2px] text-slate-200 min-w-0 break-words">{l.name}</span>
            </li>
          ))}
        </ul>
      )}
      {shownAl.length > 0 && (
        <ul className="space-y-0.5 text-[11.5px]">
          {shownAl.map((a, i) => (
            <li key={i} className={a.level === 'bad' ? 'text-red-300' : a.level === 'warn' ? 'text-amber-300/90' : 'text-sky-300/90'}>
              {a.level === 'info' ? 'ℹ' : '⚠'} {say(a)}
            </li>
          ))}
        </ul>
      )}

      {/* The ETA from the ship — VesselFinder, every morning (2026-12-07). Shown
          only once the feed has read this ship: the feed is switched off until
          a VesselFinder key is set (owner, 2026-12-07), and a line or a button
          for a feed that never runs would only send people after IMO numbers. */}
      {s.mode === 'sea' && !s.ata && !s.delivered_at && stage !== 'delivered' && (() => {
        const r = kit.aisOf(s.shipment_id);
        if (!r) return null;
        const seen = r.position_at || r.destination || r.eta;
        const v = seen ? verdict(s, r, r.checked_at) : null;
        const tone = !v ? 'text-slate-400' : v.kind === 'same' || v.kind === 'apply' ? 'text-emerald-300' : v.kind === 'other_port' || v.kind === 'past' || v.kind === 'stale' ? 'text-amber-300' : 'text-slate-300';
        return (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] rounded-lg border border-slate-700/50 bg-slate-800/30 px-3 py-2">
            <span aria-hidden>📡</span>
            <span className={tone}>{v ? say(v.say) : (r.note ?? t('VesselFinder has no position for this ship.'))}</span>
            <span className="text-slate-500">
              {tf('VesselFinder, checked {when}', { when: fmtDayTime(r.checked_at) })}
              {r.position_at ? ` · ${tf('ship seen {when}', { when: fmtDayTime(r.position_at) })}` : ''}
              {r.speed != null ? ` · ${tf('{n} knots', { n: Number(r.speed).toFixed(1) })}` : ''}
            </span>
            {canEdit && feedable(s) && (
              <span className="ml-auto flex flex-wrap gap-2">
                <button type="button" disabled={busy === 'ais'} onClick={() => void checkNow()} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} disabled:opacity-50`}>
                  {busy === 'ais' ? t('Checking…') : t('Check now')}
                </button>
                <button type="button" disabled={busy === 'auto'} onClick={() => void setAuto(s.eta_auto === false)} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} disabled:opacity-50`}
                  title={s.eta_auto === false ? undefined : t('For a transshipment the ship does not know about: keep the forwarder’s ETA')}>
                  {s.eta_auto === false ? t('Update the ETA from the ship') : t('Keep the ETA by hand')}
                </button>
              </span>
            )}
          </div>
        );
      })()}

      {mode === 'edit' && canEdit && (
        <div className="border-t border-slate-800 pt-3">
          <ShipmentForm draft={s} poChoices={kit.poChoices} suggested={[]} supplierName={kit.supplierName}
            onCancel={() => setMode(undefined)} onSave={saveEdit} onDelete={() => void remove()} />
        </div>
      )}
      {mode === 'history' && (
        <HistoryList lines={history(ev)} say={say} canEdit={canEdit} onNote={(n) => void addNote(n)} />
      )}
    </article>
  );
}

/** Save a new shipment; a BL from the Inbox is marked done and linked to the PO. */
async function insertShipment(draft: ShipmentDraft, inboxItemId: string | null, kit: ShipmentKit, t: (s: string) => string, tf: (s: string, v: Record<string, string | number>) => string): Promise<boolean> {
  if (!draft.po_id) { kit.notify(t('Pick the PO this shipment belongs to.'), 'error'); return false; }
  const supabase = createSupabaseClient();
  const { error } = await supabase.from(SHIPMENTS_TABLE).insert(draft);
  if (error) { kit.notify(tf('Not saved: {error}', { error: error.message }), 'error'); return false; }
  if (inboxItemId) {
    const { data: auth } = await supabase.auth.getUser();
    const { error: e2 } = await supabase.from('43.0_inbox_items').update({
      status: 'done', done_at: new Date().toISOString(), done_by_email: auth.user?.email ?? null, po_id: draft.po_id,
    }).eq('item_id', inboxItemId);
    if (e2) kit.notify(tf('Shipment saved, but the Inbox document could not be marked done: {error}', { error: e2.message }), 'error');
  }
  kit.notify(t('Shipment saved — it is tracked in its deal.'), 'success');
  await kit.reload();
  return true;
}

// ── A PO's shipments, inside the opened deal ─────────────────────────────────
export function PoShipments({ po, list, kit, label }: { po: PurchaseOrder; list: Shipment[]; kit: ShipmentKit; label?: string }) {
  const { t, tf } = useT();
  const [creating, setCreating] = useState(false);
  if (!list.length && !kit.canEdit) return null;
  return (
    <div className="space-y-2">
      {label && <p className="text-[11px] font-mono text-slate-400">{label}</p>}
      {list.map((s) => <ShipmentTracker key={s.shipment_id} s={s} kit={kit} />)}
      {creating ? (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.04] p-3">
          <ShipmentForm draft={emptyDraft(String(po.po_id), po.method_of_shipment === 'Air' ? 'air' : 'sea')} poChoices={kit.poChoices} suggested={[]}
            supplierName={kit.supplierName} fixedPo
            onCancel={() => setCreating(false)}
            onSave={async (d) => { const ok = await insertShipment(d, null, kit, t, tf); if (ok) setCreating(false); return ok; }} />
        </div>
      ) : kit.canEdit && (
        list.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-3 flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
            <span>{t('Not shipped yet — or the BL has not been recorded.')}</span>
            <button type="button" onClick={() => setCreating(true)} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} ml-auto`}>+ {t('Track a shipment')}</button>
          </div>
        ) : (
          <button type="button" onClick={() => setCreating(true)} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>+ {t('Another shipment (split order)')}</button>
        )
      )}
    </div>
  );
}

// ── A BL / AWB the Inbox read ────────────────────────────────────────────────
interface InboxBl { item_id: string; file_name: string; status: string; extracted: ReadDocument | null; proposal: { shipment?: { po_id: string | null; candidates: { po_id: string; label: string }[] }; notes?: Say[] } | null }

export function BlShipmentForm({ itemId, kit, onSaved, onCancel }: { itemId: string; kit: ShipmentKit; onSaved: (poId: string) => void; onCancel: () => void }) {
  const { t, tf } = useT();
  const [item, setItem] = useState<InboxBl | null>(null);
  useEffect(() => {
    let alive = true;
    createSupabaseClient().from('43.0_inbox_items').select('item_id, file_name, status, extracted, proposal').eq('item_id', itemId).maybeSingle()
      .then(({ data }) => { if (alive && data) setItem(data as InboxBl); });
    return () => { alive = false; };
  }, [itemId]);
  if (!item || item.status === 'done' || !item.extracted || !kit.canEdit) return null;
  const draft = draftFromDoc(item.extracted, item.proposal?.shipment?.po_id ?? '', item.item_id);
  return (
    <section className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] p-4 space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-slate-100 font-semibold">{t('Track a shipment')}</h3>
        <span className="text-[12px] text-sky-300">{tf('Read from {file} — check it, then save.', { file: item.file_name })}</span>
      </div>
      {item.proposal?.notes && item.proposal.notes.length > 0 && (
        <ul className="text-[12px] text-amber-300/90 space-y-0.5">
          {item.proposal.notes.map((n, i) => <li key={i}>⚠ {n.vars ? tf(n.text, n.vars) : t(n.text)}</li>)}
        </ul>
      )}
      <ShipmentForm draft={draft} poChoices={kit.poChoices}
        suggested={item.proposal?.shipment?.candidates?.map((c) => c.po_id) ?? []}
        supplierName={kit.supplierName} onCancel={onCancel}
        onSave={async (d) => { const ok = await insertShipment(d, item.item_id, kit, t, tf); if (ok) onSaved(d.po_id); return ok; }} />
    </section>
  );
}

// ── The history, newest first ────────────────────────────────────────────────
function HistoryList({ lines, say, canEdit, onNote }: { lines: ReturnType<typeof history>; say: (s: Say) => string; canEdit: boolean; onNote: (n: string) => void }) {
  const { t } = useT();
  const [note, setNote] = useState('');
  return (
    <div className="border-t border-slate-800 pt-3 space-y-3">
      {canEdit && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onNote(note); setNote(''); }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Add a note — e.g. what the forwarder said')} className={`${BAR_INPUT} flex-1 min-w-0`} />
          <button type="submit" disabled={!note.trim()} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} disabled:opacity-50`}>{t('Add')}</button>
        </form>
      )}
      <ol className="relative border-l border-slate-700 ml-1.5 space-y-2.5">
        {lines.map((l, i) => (
          <li key={i} className="pl-4 relative">
            <span className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ${l.kind === 'milestone' ? 'bg-emerald-400' : l.kind === 'eta' ? 'bg-sky-400' : l.kind === 'note' ? 'bg-amber-400' : 'bg-slate-500'}`} />
            <p className="text-[13px] text-slate-200">{l.kind === 'note' ? l.note : say(l.say)}</p>
            <p className="text-[11px] text-slate-500">{fmtDayTime(l.at)}{l.by ? ` · ${l.by.split('@')[0]}` : ''}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── The form (new and edit) ──────────────────────────────────────────────────
export function ShipmentForm({ draft, poChoices, suggested, supplierName, onSave, onCancel, onDelete, fixedPo = false }: {
  draft: ShipmentDraft; poChoices: PurchaseOrder[]; suggested: string[]; supplierName: Map<string, string>;
  onSave: (d: ShipmentDraft) => Promise<boolean>; onCancel: () => void; onDelete?: () => void;
  /** Opened from inside a deal: the PO is that deal's, no picker. */
  fixedPo?: boolean;
}) {
  const { t } = useT();
  const [d, setD] = useState<ShipmentDraft>(() => ({ ...draft, containers: [...(draft.containers ?? [])] }));
  const [boxes, setBoxes] = useState((draft.containers ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const isNew = !('shipment_id' in draft) && !fixedPo;
  const set = <K extends keyof ShipmentDraft>(k: K, v: ShipmentDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const text = (k: ShipmentField) => (e: React.ChangeEvent<HTMLInputElement>) => set(k as keyof ShipmentDraft, (e.target.value.trim() ? e.target.value : null) as never);
  const date = (k: ShipmentField) => (e: React.ChangeEvent<HTMLInputElement>) => set(k as keyof ShipmentDraft, (e.target.value || null) as never);
  // "BL number" by sea, "AWB number" by air, the courier's tracking number otherwise.
  const label = (k: ShipmentField) => {
    if (k !== 'doc_number' && k !== 'doc_date') return t(FIELD_LABEL[k]);
    if (d.mode !== 'sea' && d.mode !== 'air') return k === 'doc_number' ? t('Tracking number') : t('Shipping date');
    return t(FIELD_LABEL[k]).replace('BL / AWB', docName(d.mode));
  };
  const field = (k: ShipmentField, input: React.ReactNode) => (
    <label key={k} className="flex flex-col gap-1 min-w-0">
      <span className="text-[11px] text-slate-400">{label(k)}</span>
      {input}
    </label>
  );
  const txt = (k: ShipmentField, ph?: string) => field(k, <input value={(d[k as keyof ShipmentDraft] as string | null) ?? ''} onChange={text(k)} placeholder={ph} className={BAR_INPUT} />);
  const dt = (k: ShipmentField) => field(k, <input type="date" value={(d[k as keyof ShipmentDraft] as string | null) ?? ''} onChange={date(k)} className={BAR_INPUT} />);
  const sea = d.mode === 'sea';
  const customs = d.mode === 'sea' || d.mode === 'air';
  const order = [...suggested.map((id) => poChoices.find((p) => String(p.po_id) === id)).filter(Boolean) as PurchaseOrder[],
    ...poChoices.filter((p) => !suggested.includes(String(p.po_id)))];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const imo = (d.vessel_imo ?? '').replace(/\D/g, '');
    await onSave({ ...d, containers: parseContainers(boxes), vessel_imo: imo.length === 7 ? imo : null });
    setSaving(false);
  }

  const group = (title: string, children: React.ReactNode) => (
    <fieldset className="space-y-2">
      <legend className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</legend>
      <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </fieldset>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      {group(t('Shipment'), <>
        {isNew && (
          <label className="flex flex-col gap-1 min-w-0 sm:col-span-2">
            <span className="text-[11px] text-slate-400">{t('PO')}</span>
            <select value={d.po_id} onChange={(e) => set('po_id', e.target.value)} className={BAR_SELECT} required>
              <option value="">{t('Pick the PO…')}</option>
              {order.map((p) => (
                <option key={String(p.po_id)} value={String(p.po_id)}>
                  {suggested.includes(String(p.po_id)) ? '★ ' : ''}{p.po_number || p.pi_number} · {supplierName.get(String(p.supplier_id)) ?? ''} · {p.currency}
                </option>
              ))}
            </select>
          </label>
        )}
        {field('mode', (
          <select value={d.mode} onChange={(e) => set('mode', e.target.value as ShipMode)} className={BAR_SELECT}>
            {SHIP_MODES.map((m) => <option key={m} value={m}>{MODE_ICON[m]} {t(MODE_LABEL[m])}</option>)}
          </select>
        ))}
        {txt('carrier')}
        {txt('forwarder')}
        {txt('doc_number')}
        {dt('doc_date')}
        {sea && field('bl_type', (
          <select value={d.bl_type ?? ''} onChange={(e) => set('bl_type', (e.target.value || null) as BlType | null)} className={BAR_SELECT}>
            <option value="">—</option>
            {(['original', 'telex', 'seaway'] as BlType[]).map((b) => <option key={b} value={b}>{t(BL_TYPE_LABEL[b])}</option>)}
          </select>
        ))}
        {sea && dt('bl_in_hand_at')}
      </>)}

      {group(t('Vessel and route'), <>
        {txt('vessel')}
        {sea && txt('vessel_imo', '9777163')}
        {sea && txt('voyage')}
        {sea && field('containers', <input value={boxes} onChange={(e) => setBoxes(e.target.value)} placeholder="MSCU1234567, TGHU7654321" className={BAR_INPUT} />)}
        {txt('port_loading')}
        {txt('port_discharge')}
      </>)}

      {group(t('Dates'), <>
        {dt('etd')}{dt('loaded_at')}{dt('atd')}{dt('eta')}{dt('ata')}
      </>)}

      {group(customs ? t('Customs and delivery') : t('Delivery'), <>
        {sea && dt('do_at')}
        {customs && dt('pib_at')}
        {customs && field('lane', (
          <select value={d.lane ?? ''} onChange={(e) => set('lane', (e.target.value || null) as Lane | null)} className={BAR_SELECT}>
            <option value="">—</option>
            {(['green', 'yellow', 'red'] as Lane[]).map((l) => <option key={l} value={l}>{t(LANE_LABEL[l])}</option>)}
          </select>
        ))}
        {customs && dt('sppb_at')}
        {sea && dt('free_time_until')}
        {dt('delivered_at')}
      </>)}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving || !d.po_id} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>{saving ? t('Saving…') : t('Save')}</button>
        <button type="button" onClick={onCancel} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('Cancel')}</button>
        {onDelete && <button type="button" onClick={onDelete} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} ml-auto hover:text-rose-300`}>{t('Delete shipment')}</button>}
      </div>
    </form>
  );
}

// ── On the way: one row per consolidation ────────────────────────────────────
/**
 * The board (owner, 2026-12-08: "shows the vessel and the PO it is grouped
 * together with? and arranged by supplier, Loaded, ETD, ETA" — then: "the
 * layout is less intuitive"). Each supplier once, as a heading; under it one
 * row per container / BL / vessel, which reads top to bottom: WHEN IT ARRIVES
 * (bold), where it is now, what travels in it — and a small timeline
 * (loaded · departed · arrived · released) where three loose date columns and
 * a stage chip used to be. Which shipments travel together, the sentences and
 * the dots are decided in lib/shipmentBoard.ts. A row opens the trackers of
 * its POs; a PO chip opens that PO's deal.
 */
const WHY_LABEL: Record<Why, string> = {
  bl: 'Same BL', container: 'Same container', vessel: 'Same vessel', loaded: 'Loaded the same day — not confirmed', single: '',
};
const TONE_TEXT: Record<Tone, string> = { ok: 'text-slate-100', warn: 'text-slate-100', bad: 'text-red-300' };
const TONE_SUB: Record<Tone, string> = { ok: 'text-slate-400', warn: 'text-amber-300', bad: 'text-slate-400' };

export function ShipmentBoard({ shipments, kit, itemsOf }: { shipments: Shipment[]; kit: ShipmentKit; itemsOf?: (poId: string) => BoardLine[] }) {
  const { t, tf } = useT();
  const [sort, setSort] = useState<BoardSort>('eta');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const sections = useMemo(() => bySupplier(sortBoard(consolidate(shipments.map((s) => {
    const po = kit.poById.get(s.po_id);
    const supplierId = po?.supplier_id != null ? String(po.supplier_id) : null;
    return {
      s, poNumber: po?.po_number ?? '—', supplierId,
      supplierName: (supplierId && kit.supplierName.get(supplierId)) || '',
      receivedOn: receivedOn(s, po),
    };
  })), sort)), [shipments, kit.poById, kit.supplierName, sort]);
  const toggle = (k: string) => setOpen((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const SORTS: Array<[BoardSort, string]> = [['eta', 'Arrival'], ['etd', 'Departure'], ['loaded', 'Loaded']];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-500">{t('Soonest first')}</span>
        {SORTS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setSort(k)} aria-pressed={sort === k}
            className={`${BAR_BTN} px-3 ${sort === k ? BAR_BTN_ON : BAR_BTN_OFF}`}>{t(l)}</button>
        ))}
      </div>
      {sections.map((sec) => (
        <section key={sec.key} className="rounded-xl border border-slate-800/80 bg-slate-900/30">
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2.5 border-b border-slate-800/80">
            <h3 className="text-[13px] font-bold text-white">{sec.name || t('No vendor')}</h3>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {tf('{n} shipment(s) · {m} PO(s)', { n: sec.rows.length, m: sec.pos })}
            </span>
          </header>
          <div className="divide-y divide-slate-800/80">
            {sec.rows.map((r) => <BoardRow key={r.key} r={r} kit={kit} open={open.has(r.key)} onToggle={() => toggle(r.key)} itemsOf={itemsOf} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * A step not reached yet is named the way the forwarder's update names it —
 * ETD, ETA — and becomes Departed / Arrived once it happened (owner's summary
 * on WhatsApp, 2026-12-08: "Loaded · ETD · ETA").
 */
const boardStepLabel = (id: StageId, reached: boolean): string =>
  !reached && id === 'departed' ? 'ETD' : !reached && id === 'arrived' ? 'ETA' : STEP_LABEL[id];

/** Loaded ● ── ETD ○ ── ETA ○ ── Released ○ — filled = happened, hollow = planned. */
export function BoardTimeline({ r, today }: { r: Consolidation; today: string }) {
  const { t } = useT();
  const steps = boardSteps(r);
  const transit = boardTransit(r, today);
  const lastReached = steps.reduce((n, s, i) => (s.reached ? i : n), -1);
  return (
    <ol className="flex items-start w-full" aria-label={t('Shipment progress')}>
      {steps.map((st, i) => {
        const last = i === steps.length - 1;
        const fill = i < lastReached ? 1 : i === lastReached && st.id === 'departed' ? transit : 0;
        const here = i === lastReached && !last;
        return (
          <li key={st.id} className={`flex flex-col min-w-0 ${last ? '' : 'flex-1'}`}>
            <div className="flex items-center">
              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 border-2 ${st.reached
                ? (here ? 'bg-sky-400 border-sky-400 ring-[3px] ring-sky-400/20' : 'bg-emerald-400 border-emerald-400')
                : 'bg-transparent border-slate-600'}`} />
              {!last && (
                <span className="flex-1 h-0.5 mx-1 rounded-full bg-slate-700 overflow-hidden">
                  <span className={`block h-full rounded-full ${fill >= 1 ? 'bg-emerald-400' : 'bg-sky-400'}`} style={{ width: `${Math.round(fill * 100)}%` }} />
                </span>
              )}
            </div>
            <span className={`mt-1 text-[10px] sm:text-[10.5px] leading-tight pr-1 ${st.reached ? 'text-slate-200' : 'text-slate-500'}`}>{t(boardStepLabel(st.id, st.reached))}</span>
            <span className={`text-[10px] sm:text-[10.5px] leading-tight tabular-nums pr-1 ${st.date?.actual ? 'text-slate-300' : 'text-slate-500 italic'}`}
              title={st.date ? `${st.date.actual ? t('Happened') : t('Planned')}${st.date.mixed ? ` · ${t('POs differ — earliest shown')}` : ''}` : undefined}>
              {st.date ? <>{fmtDate(st.date.date)}{st.date.mixed && <span className="not-italic text-amber-300/80"> *</span>}</> : '—'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function BoardRow({ r, kit, open, onToggle, itemsOf }: { r: Consolidation; kit: ShipmentKit; open: boolean; onToggle: () => void; itemsOf?: (poId: string) => BoardLine[] }) {
  const { t, tf } = useT();
  const head = boardHeadline(r, kit.today);
  const worst = r.items.some((it) => alerts(it.s, { today: kit.today, events: kit.eventsOf(it.s.shipment_id), poReceivedOn: it.receivedOn ?? null, pibPaid: kit.pibPaid.has(it.s.po_id) })[0]?.level === 'bad');
  const vf = r.items.map((it) => vesselFinderUrl(it.s)).find(Boolean);
  const [busy, setBusy] = useState(false);
  // One container, one move: when every PO in it waits for the same step
  // ("Departed today"), one button records it on all of them.
  const nexts = kit.canEdit ? r.items.map((it) => nextStep(it.s, kit.today, it.receivedOn ?? null)) : [];
  // A row of ONE PO keeps the button in its own panel, beside Edit / History.
  const shared = nexts.length > 1 && nexts.every((n) => n && !n.receive && n.setToday && n.setToday === nexts[0]!.setToday) ? nexts[0] : null;
  // Warnings every PO in the row carries are said once, above the PO lines.
  const perPo = r.items.map((it) => alerts(it.s, { today: kit.today, events: kit.eventsOf(it.s.shipment_id), poReceivedOn: it.receivedOn ?? null, pibPaid: kit.pibPaid.has(it.s.po_id) }));
  const sharedKeys = new Set(perPo[0]?.map(alertKey).filter((k) => perPo.every((l) => l.some((a) => alertKey(a) === k))) ?? []);
  const sharedList = (perPo[0] ?? []).filter((a) => sharedKeys.has(alertKey(a)));
  async function moveAll() {
    if (!shared?.setToday) return;
    setBusy(true);
    const { error } = await createSupabaseClient().from(SHIPMENTS_TABLE)
      .update({ [shared.setToday]: kit.today }).in('shipment_id', r.items.map((it) => it.s.shipment_id));
    setBusy(false);
    if (error) kit.notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await kit.reload();
  }
  const where = [
    r.docNumber && `${docName(r.mode)} ${r.docNumber}`,
    r.containers.length === 1 ? r.containers[0] : r.containers.length > 1 ? tf('{n} container(s)', { n: r.containers.length }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <div className={`border-l-2 ${open ? '!border-l-sky-400/70 bg-slate-800/25' : '!border-l-transparent'}`}>
      <div role="button" tabIndex={0} aria-expanded={open}
        onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) onToggle(); }}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onToggle(); } }}
        className={`flex flex-col lg:flex-row lg:items-center gap-x-6 gap-y-2.5 pl-2.5 pr-3 py-3 cursor-pointer transition-colors group/row ${open ? '' : 'hover:bg-slate-800/25'}`}>
        <div className="min-w-0 lg:w-[400px] xl:w-[460px] 2xl:w-[500px] lg:flex-shrink-0 flex gap-2">
          <svg className={`mt-1 w-3 h-3 flex-shrink-0 transition-transform ${open ? 'rotate-90 text-sky-300' : 'text-slate-500 group-hover/row:text-slate-300'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
          <div className="min-w-0 space-y-1">
            {/* WHICH POs — the key the team reads the board by ("PIO-2026016 +
                PIO-2026019"), each opening its deal in a new tab. */}
            <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              {r.items.map((it, i) => (
                <span key={it.s.shipment_id} className="inline-flex items-baseline gap-1.5">
                  {i > 0 && <span className="text-slate-500 text-[13px]" aria-hidden>+</span>}
                  <a href={dealHref(it.s.po_id, it.poNumber)} target="_blank" rel="noopener"
                    title={`${t('Open the deal in a new tab')} — ${it.poNumber}`}
                    className="text-[15px] font-bold font-mono tracking-tight text-white hover:text-sky-200 hover:underline underline-offset-2">
                    {it.poNumber}<span className="ml-0.5 text-[11px] font-sans text-slate-500" aria-hidden>↗</span>
                  </a>
                </span>
              ))}
              {r.why !== 'single' && <span className={`ml-1 text-[10.5px] ${r.why === 'loaded' ? 'text-amber-300/80' : 'text-slate-500'}`}>{t(WHY_LABEL[r.why])}</span>}
              {worst && <span className="text-red-300 text-[11px]" title={t('Needs attention — open the deal')}>⚠</span>}
            </p>
            {/* When it arrives, and where it is now — smaller, under the POs */}
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px]">
              <span className={`font-medium ${TONE_TEXT[head.tone]}`}>{kit.say(head.main)}</span>
              {head.sub && <span className={`text-[11.5px] ${TONE_SUB[head.tone]}`}>{kit.say(head.sub)}</span>}
            </p>
            {/* What it travels on */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] min-w-0">
              <span aria-hidden>{MODE_ICON[r.mode]}</span>
              {r.vessel
                ? <span className="text-slate-400">{r.vessel}{r.voyage && <span className="text-slate-500"> · {r.voyage}</span>}</span>
                : <span className="text-slate-500 italic">{t('No vessel yet')}</span>}
              {vf && <a href={vf} target="_blank" rel="noopener" className="text-sky-300 hover:text-sky-200" title={t('Track on VesselFinder')}>↗</a>}
              {where && <span className="text-slate-500 text-[10.5px]" title={r.containers.join(', ')}>{where}</span>}
            </div>
          </div>
        </div>
        {/* Kept compact so the dots sit close together (owner, 2026-12-08). */}
        <div className="flex-1 min-w-0 pl-5 lg:pl-0 lg:max-w-[600px] xl:max-w-[760px] 2xl:max-w-[920px]">
          <BoardTimeline r={r} today={kit.today} />
        </div>
      </div>
      {open && (
        <div className="pl-2.5 pr-3 pb-3.5 sm:pl-[30px] space-y-2 lg:max-w-[1064px] xl:max-w-[1284px] 2xl:max-w-[1484px]">
          {sharedList.length > 0 && (
            <ul className="space-y-0.5 text-[11.5px] -mt-1">
              {sharedList.map((a, i) => (
                <li key={i} className={a.level === 'bad' ? 'text-red-300' : a.level === 'warn' ? 'text-amber-300/90' : 'text-sky-300/90'}>
                  {a.level === 'info' ? 'ℹ' : '⚠'} {kit.say(a)}
                </li>
              ))}
            </ul>
          )}
          {/* The POs side by side on a desktop (owner: one narrow column "looks
              too empty"), one under the other on a phone; each lists its goods
              downwards. The one move for the whole container closes the row at
              the bottom right — beside the last PO when there is room. */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 items-stretch">
            {r.items.map((it) => (
              <ShipmentTracker key={it.s.shipment_id} s={it.s} kit={kit} inBoard groupNext={!!shared} sharedAlerts={sharedKeys} groupStage={r.stage} items={itemsOf?.(it.s.po_id)} />
            ))}
          </div>
          {shared && (
            <div className="flex justify-end">
              <button type="button" disabled={busy} onClick={() => void moveAll()}
                className={`${BAR_BTN} px-3 ${BAR_BTN_ON} disabled:opacity-50`}>
                ✓ {r.items.length > 1 ? tf('{label} · {n} POs', { label: t(shared.label), n: r.items.length }) : t(shared.label)}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
