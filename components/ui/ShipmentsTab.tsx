'use client';
/**
 * Purchasing › Shipments — every import tracked the way a courier page tracks
 * a parcel (owner, 2026-12-05: "like DHL tracking or FedEx tracking").
 *
 * One card per shipment: where it is (a stepper with the days filling in
 * between departure and ETA), the headline a courier leads with ("Arrives
 * Fri 19 Dec · in 9 days"), the vessel with a VesselFinder link, what needs
 * a person (the BL not in hand when the ship is in, free time running out, an
 * ETA that keeps slipping) and the NEXT STEP as one tap ("Arrived today"). The
 * history is kept by the database itself (5.6_shipment_events), so it is the
 * same whoever moved the shipment.
 *
 * A BL or AWB dropped into the Inbox arrives here pre-filled
 * (/purchasing?tab=shipments&bl=<inbox item>); saving it marks the Inbox
 * document Done and links it to the PO, so MIRA files it in the deal's folder.
 *
 * The stage is derived (lib/shipments stageOf, lifecycle `shipment`); this
 * screen only ever writes DATES and details.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { PurchaseOrder, POCost, Supplier } from '@/types/database';
import { createSupabaseClient } from '@/lib/supabase';
import { useT } from '@/hooks/useT';
import { fmtDate, fmtDayTime } from '@/lib/formatters';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON, BAR_INPUT, BAR_SELECT } from '@/constants/controls';
import { badgeMap, groupSet } from '@/lib/lifecycles';
import { PIB_CATS, goodsReceived } from '@/lib/poProgress';
import type { ReadDocument } from '@/lib/inboxMatch';
import {
  SHIPMENTS_TABLE, SHIPMENT_EVENTS_TABLE, SHIP_MODES, MODE_ICON, MODE_LABEL, LANE_LABEL, BL_TYPE_LABEL, FIELD_LABEL,
  stageOf, stepsFor, stepDates, transitFraction, headline, alerts, nextStep, vesselFinderUrl, history, departed,
  draftFromDoc, emptyDraft, changedFields, parseContainers, todayIso, docName,
  type Shipment, type ShipmentDraft, type ShipmentEvent, type ShipmentField, type StageId, type Say, type ShipMode, type BlType, type Lane,
} from '@/lib/shipments';

const STAGE = badgeMap('shipment');
const MOVING = groupSet('shipment', 'moving');
const OPEN_PO = groupSet('purchase_order', 'open');
const VOID_PO = groupSet('purchase_order', 'void');

/** The short name under each dot of the stepper. */
const STEP_LABEL: Record<StageId, string> = {
  booked: 'Booked', departed: 'Departed', arrived: 'Arrived', cleared: 'Released', delivered: 'Delivered',
};

type View = 'moving' | 'delivered' | 'all';

/**
 * When the PO's goods were received into stock — that ends the shipment too.
 * A PO marked Fully Received with no date typed still counts (lib/poProgress
 * goodsReceived); the shipment's own last date stands in for the day.
 */
function receivedOn(s: Shipment, po?: PurchaseOrder): string | null {
  if (!po) return null;
  if (po.actual_received_date) return po.actual_received_date;
  return goodsReceived(po) ? (s.delivered_at ?? s.ata ?? s.created_at.slice(0, 10)) : null;
}

interface Props {
  pos: PurchaseOrder[];
  suppliers: Supplier[];
  costs: POCost[];
  shipments: Shipment[] | null;
  reload: () => Promise<void>;
  canEdit: boolean;
  /** /purchasing?tab=shipments&po=<po_id> — open on this PO's shipment (or a new one for it). */
  initialPoId?: string | null;
  /** /purchasing?tab=shipments&bl=<inbox item> — a BL / AWB the Inbox read. */
  blItemId?: string | null;
  notify: (msg: string, kind?: 'success' | 'error') => void;
  onOpenDeal: (po: PurchaseOrder) => void;
  onPayments: (poId: string) => void;
}

interface InboxBl { item_id: string; file_name: string; status: string; extracted: ReadDocument | null; proposal: { shipment?: { po_id: string | null; candidates: { po_id: string; label: string }[] }; notes?: Say[] } | null }

export default function ShipmentsTab({ pos, suppliers, costs, shipments, reload, canEdit, initialPoId, blItemId, notify, onOpenDeal, onPayments }: Props) {
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const today = todayIso();
  const [view, setView] = useState<View>('moving');
  const [q, setQ] = useState('');
  const [events, setEvents] = useState<ShipmentEvent[]>([]);
  const [open, setOpen] = useState<Record<string, 'history' | 'edit' | undefined>>({});
  const [creating, setCreating] = useState<{ draft: ShipmentDraft; inbox: InboxBl | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  /** A phrase-book sentence with its values; dates formatted for this person. */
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
  const poLabel = (p?: PurchaseOrder) => (p ? p.po_number || p.pi_number || '—' : '—');

  // The history of every shipment on screen.
  const loadEvents = useCallback(async (ids: string[]) => {
    if (!ids.length) { setEvents([]); return; }
    const out: ShipmentEvent[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await supabase.from(SHIPMENT_EVENTS_TABLE).select('*').in('shipment_id', ids.slice(i, i + 100)).order('at');
      out.push(...((data ?? []) as ShipmentEvent[]));
    }
    setEvents(out);
  }, [supabase]);
  useEffect(() => { if (shipments) void loadEvents(shipments.map((s) => s.shipment_id)); }, [shipments, loadEvents]);
  const eventsOf = useMemo(() => {
    const m = new Map<string, ShipmentEvent[]>();
    for (const e of events) { const l = m.get(e.shipment_id); if (l) l.push(e); else m.set(e.shipment_id, [e]); }
    return m;
  }, [events]);

  // A BL from the Inbox: open the form pre-filled from what was read.
  useEffect(() => {
    if (!blItemId) return;
    let alive = true;
    supabase.from('43.0_inbox_items').select('item_id, file_name, status, extracted, proposal').eq('item_id', blItemId).maybeSingle()
      .then(({ data }) => {
        if (!alive || !data) return;
        const it = data as InboxBl;
        if (it.status === 'done' || !it.extracted) return;
        const poId = it.proposal?.shipment?.po_id ?? '';
        setCreating({ draft: draftFromDoc(it.extracted, poId, it.item_id), inbox: it });
      });
    return () => { alive = false; };
  }, [blItemId, supabase]);

  // ?po= : open that PO's shipment, or start one for it.
  useEffect(() => {
    if (!initialPoId || !shipments || blItemId) return;
    const s = shipments.find((x) => x.po_id === initialPoId);
    if (s) { setView('all'); setQ(poLabel(poById.get(initialPoId))); }
    else if (canEdit) setCreating({ draft: emptyDraft(initialPoId, poById.get(initialPoId)?.method_of_shipment === 'Air' ? 'air' : 'sea'), inbox: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPoId, shipments === null]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (shipments ?? []).map((s) => {
      const po = poById.get(s.po_id);
      const received = receivedOn(s, po);
      return { s, po, received, stage: stageOf(s, received), supplier: supplierName.get(String(po?.supplier_id)) ?? '' };
    }).filter((r) => {
      if (view === 'moving' && !MOVING.has(r.stage)) return false;
      if (view === 'delivered' && MOVING.has(r.stage)) return false;
      if (!needle) return true;
      return [r.po?.po_number, r.po?.pi_number, r.supplier, r.s.doc_number, r.s.vessel, r.s.carrier, ...r.s.containers]
        .some((v) => (v ?? '').toLowerCase().includes(needle));
    }).sort((a, b) => {
      // Soonest to arrive first; delivered ones newest first.
      const ka = MOVING.has(a.stage) ? (a.s.ata ?? a.s.eta ?? '9999') : `~${a.s.delivered_at ?? ''}`;
      const kb = MOVING.has(b.stage) ? (b.s.ata ?? b.s.eta ?? '9999') : `~${b.s.delivered_at ?? ''}`;
      return MOVING.has(a.stage) ? ka.localeCompare(kb) : kb.localeCompare(ka);
    });
  }, [shipments, poById, supplierName, q, view]);

  const movingCount = useMemo(() => (shipments ?? []).filter((s) => {
    return MOVING.has(stageOf(s, receivedOn(s, poById.get(s.po_id))));
  }).length, [shipments, poById]);

  // ── Writes ────────────────────────────────────────────────────────────────
  async function setDate(s: Shipment, field: ShipmentField, value: string) {
    setBusy(`${s.shipment_id}-${field}`);
    const { error } = await supabase.from(SHIPMENTS_TABLE).update({ [field]: value }).eq('shipment_id', s.shipment_id);
    setBusy(null);
    if (error) notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await reload();
  }

  async function saveNew(draft: ShipmentDraft, inbox: InboxBl | null): Promise<boolean> {
    if (!draft.po_id) { notify(t('Pick the PO this shipment belongs to.'), 'error'); return false; }
    const { error } = await supabase.from(SHIPMENTS_TABLE).insert(draft);
    if (error) { notify(tf('Not saved: {error}', { error: error.message }), 'error'); return false; }
    if (inbox) {
      const { data: auth } = await supabase.auth.getUser();
      const { error: e2 } = await supabase.from('43.0_inbox_items').update({
        status: 'done', done_at: new Date().toISOString(), done_by_email: auth.user?.email ?? null, po_id: draft.po_id,
      }).eq('item_id', inbox.item_id);
      if (e2) notify(tf('Shipment saved, but the Inbox document could not be marked done: {error}', { error: e2.message }), 'error');
    }
    notify(t('Shipment saved — it is tracked below.'), 'success');
    setCreating(null);
    setView('moving');
    await reload();
    return true;
  }

  async function saveEdit(s: Shipment, draft: ShipmentDraft): Promise<boolean> {
    const patch = changedFields(s, draft);
    if (!Object.keys(patch).length) { setOpen((o) => ({ ...o, [s.shipment_id]: undefined })); return true; }
    const { error } = await supabase.from(SHIPMENTS_TABLE).update(patch).eq('shipment_id', s.shipment_id);
    if (error) { notify(tf('Not saved: {error}', { error: error.message }), 'error'); return false; }
    setOpen((o) => ({ ...o, [s.shipment_id]: undefined }));
    await reload();
    return true;
  }

  async function addNote(s: Shipment, note: string) {
    if (!note.trim()) return;
    const { error } = await supabase.from(SHIPMENT_EVENTS_TABLE).insert({ shipment_id: s.shipment_id, field: 'note', note: note.trim() });
    if (error) notify(tf('Not saved: {error}', { error: error.message }), 'error');
    await loadEvents((shipments ?? []).map((x) => x.shipment_id));
  }

  async function remove(s: Shipment) {
    if (!window.confirm(t('Delete this shipment and its tracking history? The PO is not touched.'))) return;
    const { error } = await supabase.from(SHIPMENTS_TABLE).delete().eq('shipment_id', s.shipment_id);
    if (error) notify(tf('Not deleted: {error}', { error: error.message }), 'error');
    await reload();
  }

  // POs a new shipment can belong to: still owed first, imports first, newest first.
  const poChoices = useMemo(() => pos
    .filter((p) => !VOID_PO.has(String(p.status)) && p.status !== 'Draft')
    .sort((a, b) => {
      const oa = OPEN_PO.has(String(a.status)) ? 0 : 1, ob = OPEN_PO.has(String(b.status)) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      const ia = a.currency !== 'IDR' ? 0 : 1, ib = b.currency !== 'IDR' ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return String(b.po_date ?? '').localeCompare(String(a.po_date ?? ''));
    }), [pos]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4 max-w-[1100px]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label={t('Show')}>
          <button type="button" onClick={() => setView('moving')} aria-pressed={view === 'moving'} className={`${BAR_BTN} px-3 ${view === 'moving' ? BAR_BTN_ON : BAR_BTN_OFF}`}>
            {tf('On the way ({n})', { n: movingCount })}
          </button>
          <button type="button" onClick={() => setView('delivered')} aria-pressed={view === 'delivered'} className={`${BAR_BTN} px-3 ${view === 'delivered' ? BAR_BTN_ON : BAR_BTN_OFF}`}>
            {t('Delivered')}
          </button>
          <button type="button" onClick={() => setView('all')} aria-pressed={view === 'all'} className={`${BAR_BTN} px-3 ${view === 'all' ? BAR_BTN_ON : BAR_BTN_OFF}`}>
            {t('All')}
          </button>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('PO, BL, container, vessel…')}
          className={`${BAR_INPUT} flex-1 min-w-[180px] max-w-xs`} />
        {canEdit && !creating && (
          <button type="button" onClick={() => setCreating({ draft: emptyDraft(''), inbox: null })} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} ml-auto`}>
            + {t('Track a shipment')}
          </button>
        )}
      </div>

      {creating && (
        <section className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] p-4 space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-slate-100 font-semibold">{t('Track a shipment')}</h3>
            {creating.inbox && (
              <span className="text-[12px] text-sky-300">{tf('Read from {file} — check it, then save.', { file: creating.inbox.file_name })}</span>
            )}
          </div>
          {creating.inbox?.proposal?.notes && creating.inbox.proposal.notes.length > 0 && (
            <ul className="text-[12px] text-amber-300/90 space-y-0.5">
              {creating.inbox.proposal.notes.map((n, i) => <li key={i}>⚠ {n.vars ? tf(n.text, n.vars) : t(n.text)}</li>)}
            </ul>
          )}
          <ShipmentForm
            draft={creating.draft}
            poChoices={poChoices}
            suggested={creating.inbox?.proposal?.shipment?.candidates?.map((c) => c.po_id) ?? []}
            supplierName={supplierName}
            onCancel={() => setCreating(null)}
            onSave={(d) => saveNew(d, creating.inbox)}
          />
        </section>
      )}

      {shipments === null ? (
        <p className="text-slate-500">{t('Loading…')}</p>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center space-y-1.5">
          <p className="text-slate-400">{view === 'moving' ? t('Nothing on the way.') : t('No shipments yet.')}</p>
          <p className="text-[12px] text-slate-500 max-w-md mx-auto">{t('Drop a BL or AWB into the Inbox and it is read for you, or track one by hand with + Track a shipment.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map(({ s, po, received, stage, supplier }) => {
            const ev = eventsOf.get(s.shipment_id) ?? [];
            const head = headline(s, today, received);
            const al = alerts(s, { today, events: ev, poReceivedOn: received, pibPaid: pibPaid.has(s.po_id) });
            const next = canEdit ? nextStep(s, today, received) : null;
            const steps = stepsFor(s);
            const dates = stepDates(s, received);
            const reachedIdx = steps.indexOf(stage);
            const frac = transitFraction(s, today);
            const vf = vesselFinderUrl(s);
            const dep = departed(s);
            const mode = open[s.shipment_id];
            const worst = al[0]?.level;
            return (
              <article key={s.shipment_id}
                className={`rounded-2xl border p-4 space-y-3 ${worst === 'bad' ? 'border-red-500/40 bg-red-500/[0.04]' : 'border-slate-800 bg-slate-900/40'}`}>
                {/* Who and what */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span aria-hidden className="text-lg leading-none">{MODE_ICON[s.mode]}</span>
                  <button type="button" onClick={() => po && onOpenDeal(po)} className="font-semibold text-slate-100 hover:text-sky-300 font-mono text-[13px]">
                    {poLabel(po)}
                  </button>
                  <span className="text-slate-400 text-[13px] truncate">{supplier}</span>
                  {STAGE[stage] && <span className={`ml-auto px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${STAGE[stage].cls}`}>{t(STAGE[stage].label)}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-400">
                  {s.doc_number && <span>{t(docName(s.mode))} <span className="font-mono text-slate-200">{s.doc_number}</span>{s.bl_type && s.mode === 'sea' ? ` · ${t(BL_TYPE_LABEL[s.bl_type])}` : ''}</span>}
                  {s.vessel && <span>{s.vessel}{s.voyage ? ` / ${s.voyage}` : ''}</span>}
                  {vf && <a href={vf} target="_blank" rel="noopener" className="text-sky-300 hover:text-sky-200">{t('Track on VesselFinder')} ↗</a>}
                  {s.carrier && <span>{s.carrier}</span>}
                </div>

                {/* The headline, as a courier page leads with it */}
                <div>
                  <p className="text-xl sm:text-2xl font-semibold text-slate-50 leading-tight">{say(head.main)}</p>
                  {head.sub && <p className={`text-[13px] mt-0.5 ${head.sub.text.startsWith('{n} days late') ? 'text-amber-300' : 'text-slate-400'}`}>{say(head.sub)}</p>}
                </div>

                {/* The stepper */}
                <ol className="flex items-start" aria-label={t('Shipment progress')}>
                  {steps.map((id, i) => {
                    const reached = i <= reachedIdx;
                    const last = i === steps.length - 1;
                    // The segment AFTER this step: full when the next is reached; part-filled on the water.
                    const fill = i < reachedIdx ? 1 : (i === reachedIdx && id === 'departed' && frac != null ? frac : 0);
                    return (
                      <li key={id} className={`flex flex-col ${last ? '' : 'flex-1'} min-w-0`}>
                        <div className="flex items-center">
                          <span className={`w-3.5 h-3.5 rounded-full flex-shrink-0 border-2 ${reached ? (i === reachedIdx && !last ? 'bg-sky-400 border-sky-400 ring-4 ring-sky-400/20' : 'bg-emerald-400 border-emerald-400') : 'bg-transparent border-slate-600'}`} />
                          {!last && (
                            <span className="flex-1 h-1 mx-1 rounded-full bg-slate-700 overflow-hidden">
                              <span className={`block h-full rounded-full ${fill >= 1 ? 'bg-emerald-400' : 'bg-sky-400'}`} style={{ width: `${Math.round(fill * 100)}%` }} />
                            </span>
                          )}
                        </div>
                        <span className={`mt-1.5 text-[11px] sm:text-[12px] ${reached ? 'text-slate-200' : 'text-slate-500'} truncate pr-1`}>{t(STEP_LABEL[id])}</span>
                        <span className="text-[10.5px] sm:text-[11px] text-slate-500 tabular-nums">
                          {dates[id] ? fmtDate(dates[id]) : id === 'arrived' && s.eta ? tf('ETA {date}', { date: fmtDate(s.eta) }) : id === 'departed' && s.etd ? tf('ETD {date}', { date: fmtDate(s.etd) }) : ''}
                        </span>
                      </li>
                    );
                  })}
                </ol>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-400">
                  {(s.port_loading || s.port_discharge) && <span>{s.port_loading || '?'} → {s.port_discharge || '?'}</span>}
                  {s.containers.length > 0 && <span title={s.containers.join(', ')}>{tf('{n} container(s)', { n: s.containers.length })}: <span className="font-mono">{s.containers.slice(0, 3).join(', ')}{s.containers.length > 3 ? ' …' : ''}</span></span>}
                  {dep?.from === 'bl' && <span>{t('Departure = the BL on-board date')}</span>}
                  {s.lane && <span className={s.lane === 'red' ? 'text-red-300' : s.lane === 'yellow' ? 'text-amber-300' : 'text-emerald-300'}>{t(LANE_LABEL[s.lane])}</span>}
                  {s.free_time_until && !s.delivered_at && <span>{tf('Free time until {date}', { date: fmtDate(s.free_time_until) })}</span>}
                </div>

                {al.length > 0 && (
                  <ul className="space-y-0.5 text-[12px]">
                    {al.map((a, i) => (
                      <li key={i} className={a.level === 'bad' ? 'text-red-300' : a.level === 'warn' ? 'text-amber-300/90' : 'text-sky-300/90'}>
                        {a.level === 'info' ? 'ℹ' : '⚠'} {say(a)}
                      </li>
                    ))}
                  </ul>
                )}

                {/* The next step, one tap */}
                <div className="flex flex-wrap items-center gap-2">
                  {next?.receive && (
                    <a href={`/stock/receive?po=${encodeURIComponent(s.po_id)}`} className={`${BAR_BTN} px-4 ${BAR_BTN_ON}`}>{t(next.label)} →</a>
                  )}
                  {next && !next.receive && next.setToday && (
                    <button type="button" disabled={busy === `${s.shipment_id}-${next.setToday}`} onClick={() => void setDate(s, next.setToday!, today)}
                      className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>✓ {t(next.label)}</button>
                  )}
                  {next && !next.receive && !next.setToday && (
                    <button type="button" onClick={() => setOpen((o) => ({ ...o, [s.shipment_id]: 'edit' }))} className={`${BAR_BTN} px-4 ${BAR_BTN_ON}`}>{t(next.label)}</button>
                  )}
                  {s.pib_at && !pibPaid.has(s.po_id) && (
                    <button type="button" onClick={() => onPayments(s.po_id)} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('Log PIB / OPS')} →</button>
                  )}
                  {canEdit && (
                    <button type="button" onClick={() => setOpen((o) => ({ ...o, [s.shipment_id]: mode === 'edit' ? undefined : 'edit' }))}
                      className={`${BAR_BTN} px-3 ${mode === 'edit' ? BAR_BTN_ON : BAR_BTN_OFF}`}>{t('Edit')}</button>
                  )}
                  <button type="button" onClick={() => setOpen((o) => ({ ...o, [s.shipment_id]: mode === 'history' ? undefined : 'history' }))}
                    className={`${BAR_BTN} px-3 ${mode === 'history' ? BAR_BTN_ON : BAR_BTN_OFF}`}>{tf('History ({n})', { n: history(ev).length })}</button>
                </div>

                {mode === 'edit' && canEdit && (
                  <div className="border-t border-slate-800 pt-3">
                    <ShipmentForm draft={s} poChoices={poChoices} suggested={[]} supplierName={supplierName}
                      onCancel={() => setOpen((o) => ({ ...o, [s.shipment_id]: undefined }))}
                      onSave={(d) => saveEdit(s, d)}
                      onDelete={() => void remove(s)} />
                  </div>
                )}
                {mode === 'history' && (
                  <HistoryList lines={history(ev)} say={say} canEdit={canEdit} onNote={(n) => void addNote(s, n)} />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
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
function ShipmentForm({ draft, poChoices, suggested, supplierName, onSave, onCancel, onDelete }: {
  draft: ShipmentDraft; poChoices: PurchaseOrder[]; suggested: string[]; supplierName: Map<string, string>;
  onSave: (d: ShipmentDraft) => Promise<boolean>; onCancel: () => void; onDelete?: () => void;
}) {
  const { t } = useT();
  const [d, setD] = useState<ShipmentDraft>(() => ({ ...draft, containers: [...(draft.containers ?? [])] }));
  const [boxes, setBoxes] = useState((draft.containers ?? []).join(', '));
  const [saving, setSaving] = useState(false);
  const isNew = !('shipment_id' in draft);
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
        {dt('etd')}{dt('atd')}{dt('eta')}{dt('ata')}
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
