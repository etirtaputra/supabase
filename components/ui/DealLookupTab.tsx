/**
 * DealLookupTab
 *
 * Unified lookup combining price quotes and purchase orders into "deal groups"
 * keyed by PI number. Each row represents one deal and shows the full chain:
 * Quote status → PO status → payment progress.
 *
 * Three view modes: All / By Vendor / By Company
 */
'use client';
import { Fragment, useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useDragReorder, DRAGGING_ROW, REORDER_ROW } from './dragReorder';
import type {
  PriceQuote, PriceQuoteLineItem,
  PurchaseOrder, PurchaseLineItem, POCost,
  Supplier, Company, Component,
} from '@/types/database';
import { checkPoTotal, totalDisagrees } from '@/lib/poTotals';
import { buildDealGroups, type DealGroup } from '@/lib/dealGroups';
import { dealBalance, poBalance, remainingLabel, type DealBalance } from '@/lib/dealBalance';
import { fetchLiveFx } from '@/lib/liveFx';
import { copyOnly } from '@/lib/whatsappQuote';
import { createSupabaseClient } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { receiptGaps, type ReceiptMove } from '@/lib/receiptGap';
import { PRINCIPAL_CATS, BANK_FEE_CATS, TAX_CATS } from '@/constants/costCategories';
import { fmtIdr, fmtCcy, fmtDate, fmtMoneyCell, moneyUnit, fmtInt } from '@/lib/formatters';
import DateRangeFilter from './DateRangeFilter';
import { useT } from '@/hooks/useT';
import Link from 'next/link';
import { SourceLine, ReasonChip } from './DealContext';
import { SOURCE_CHANNELS, sourceFieldsFromForm, isoToLocalInput } from '@/lib/dealContext';
import LayoutToggle from './LayoutToggle';
import { useListLayout } from '@/hooks/useListLayout';
import { useListDefaults } from '@/hooks/useListDefaults';
import { inRange, isOpenRange, ALL_TIME, type DateRange } from '@/lib/dateRange';
import PurchasingInbox from './PurchasingInbox';
import { BAR_INPUT, BAR_SELECT, BAR_SELECT_ON, BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON_SKY } from '@/constants/controls';
import { useFxBenchmarks } from '@/hooks/useFxBenchmarks';
import { compareToBenchmark } from '@/lib/fxBenchmark';
import { groupByVendor, NO_VENDOR } from '@/lib/dealVendors';
import { inGroup, menuFor, stateIds, type LifecycleId } from '@/lib/lifecycles';
import { useShipmentKit, leadShipment, ShipmentLine, ShipmentBoard, PoShipments, BlShipmentForm, MOVING } from './Shipments';
import { stageOf, poReceivedOn, type Shipment } from '@/lib/shipments';
import { journeyOf, quoteJourney, laggard, nextStepId, STEP_LABEL, type Journey, type JourneyPo, type TickField, type StepId } from '@/lib/dealJourney';
import { JourneyBar, JourneyStepper } from './DealJourney';
import { milestonesReached, nextAction } from '@/lib/poProgress';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Deals a vendor section renders before it offers "show all". Paging, not
 *  truncation: the count beside the heading is always the true one. */
const SECTION_PAGE = 10;

/** True when a PO is superseded or called off (lib/lifecycles.ts, group `void`). */
const isVoidPo = (status: string | null | undefined) => inGroup('purchase_order', 'void', status);

/**
 * A status menu that reads its lifecycle: the current state, then the NEXT
 * STEPS the app itself takes from it, then everything else under "Correction".
 * Nothing is removed — a mistaken status can still be put right — but the
 * ordinary next step is no longer buried among states that make no sense
 * from here (Draft for a received PO). Labels are translated.
 */
function StatusOptions({ lifecycle, current, t }: {
  lifecycle: LifecycleId;
  current: string | null | undefined;
  t: (s: string) => string;
}) {
  const { next, corrections } = menuFor(lifecycle, current);
  const opt = (s: string) => <option key={s} value={s} className="bg-canvas text-slate-200">{t(s)}</option>;
  return (
    <>
      {current && stateIds(lifecycle).includes(current) && opt(current)}
      {next.length > 0 && <optgroup label={t('Next step')}>{next.map(opt)}</optgroup>}
      {corrections.length > 0 && <optgroup label={t('Correction')}>{corrections.map(opt)}</optgroup>}
    </>
  );
}

/** Rupiah in the app's own notation, anything else as "CNY 81,060". */
const fmtMoney = (amount: number, ccy: string): string =>
  ccy === 'IDR' ? fmtIdr(amount) : fmtCcy(amount, ccy);

/** Where the rupiah estimate's rate came from — a number without its source
 *  cannot be checked, and this one decides how much money leaves the bank. */
const rateNote = (b: { idrRate: number | null; idrSource: string | null }): string =>
  b.idrSource === 'live' ? `at today's rate ${Math.round(b.idrRate ?? 0).toLocaleString()}`
  : b.idrSource === 'po' ? `at the PO rate ${Math.round(b.idrRate ?? 0).toLocaleString()}`
  : b.idrSource === 'mixed' ? 'rates differ between the POs'
  : '';

// ── Status color helpers (text only — for inline display) ─────────────────────

function poColor(status?: string | null): string {
  const map: Record<string, string> = {
    Draft:                'text-slate-500',
    Sent:                 'text-blue-400 tone-step',
    Confirmed:            'text-blue-300 tone-step',
    Replaced:             'text-slate-500',
    'Partially Received': 'text-amber-400',
    'Fully Received':     'text-emerald-400',
    Cancelled:            'text-red-400',
  };
  return map[status ?? ''] ?? 'text-slate-500';
}

// ── Badge helpers (full pill — for <select> elements only) ────────────────────

function quoteBadge(status?: string | null) {
  const map: Record<string, string> = {
    Open:     'bg-sky-500/20 text-sky-300 border border-sky-500/30 tone-step',
    Accepted: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
    Replaced: 'bg-slate-600/40 text-slate-400 border border-slate-600/40',
    Rejected: 'bg-red-500/20 text-red-300 border border-red-500/30',
    Expired:  'bg-amber-500/20 text-amber-300 border border-amber-500/30',
  };
  return map[status ?? ''] ?? 'bg-slate-700/60 text-slate-400';
}

function poBadge(status?: string | null) {
  const map: Record<string, string> = {
    Draft:                'bg-slate-700 text-slate-300',
    Sent:                 'bg-blue-500/20 text-blue-300 border border-blue-500/30 tone-step',
    Confirmed:            'bg-blue-500/20 text-blue-300 border border-blue-500/30 tone-step',
    Replaced:             'bg-slate-600/40 text-slate-400 border border-slate-600/40',
    'Partially Received': 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    'Fully Received':     'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
    Cancelled:            'bg-red-500/20 text-red-300 border border-red-500/30',
  };
  return map[status ?? ''] ?? 'bg-slate-700/60 text-slate-400';
}

// ── Copy button ───────────────────────────────────────────────────────────────

/**
 * Copy one reference (a PI or PO number) and say whether it worked.
 *
 * `copyOnly` rather than `navigator.clipboard` directly: that object is absent
 * inside in-app browsers (a link opened from WhatsApp or Telegram) and over
 * plain http, and calling `.writeText` on it throws before anything is copied —
 * on a phone the tap simply did nothing. The helper falls back to an offscreen
 * textarea and reports when even that failed, so the icon turns amber instead
 * of pretending.
 */
function useCopy(text: string, ms: number) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = useCallback(async (e: React.SyntheticEvent) => {
    // The card around this toggles open. Copying is not a reason to toggle it.
    e.stopPropagation();
    e.preventDefault();
    const how = await copyOnly(text);
    setState(how === 'copied' ? 'ok' : 'fail');
    // Both routes refused: a phone has no tooltip to read the amber icon's
    // explanation, so hand the text over in a box it can be copied from.
    if (how !== 'copied' && typeof window !== 'undefined') window.prompt('Copy:', text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), ms);
  }, [text, ms]);
  return { state, copy };
}

function CopyBtn({ text, className = '' }: { text: string; className?: string }) {
  const { state, copy } = useCopy(text, 1500);
  return (
    <button
      type="button"
      onClick={copy}
      title={state === 'fail' ? 'Could not reach the clipboard — select the text and copy by hand' : 'Copy'}
      aria-label="Copy"
      // A thumb needs more than the 20px a pointer hits exactly; the negative
      // margin keeps the target big without making the row taller.
      className={`inline-flex items-center justify-center w-8 h-8 -my-1.5 sm:w-5 sm:h-5 sm:my-0 rounded hover:bg-white/10 transition-colors flex-shrink-0 ${
        state === 'ok' ? 'text-emerald-400' : state === 'fail' ? 'text-amber-400' : 'text-slate-500 sm:text-slate-600 hover:text-slate-300'
      } ${className}`}
    >
      {state === 'ok'
        ? <svg className="w-4 h-4 sm:w-3 sm:h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
        : <svg className="w-4 h-4 sm:w-3 sm:h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>
      }
    </button>
  );
}

/**
 * Text that copies itself when clicked. Item names are the thing people paste
 * into a chat or a supplier email, so the name IS the button — no icon to aim
 * at. Stops propagation so copying never opens or closes the deal row.
 */
function CopyText({ text, className = '', children }: { text: string; className?: string; children?: React.ReactNode }) {
  const { state, copy } = useCopy(text, 1200);
  if (!text) return <>{children}</>;
  return (
    <span
      role="button"
      tabIndex={0}
      title={state === 'ok' ? 'Copied' : state === 'fail' ? 'Could not reach the clipboard — select the text and copy by hand' : `Click to copy — ${text}`}
      onClick={copy}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') copy(e); }}
      className={`cursor-copy transition-colors ${state === 'ok' ? 'text-emerald-400' : state === 'fail' ? 'text-amber-400' : 'hover:text-emerald-300'} ${className}`}
    >
      {children ?? text}
      {state === 'ok' && <span className="ml-1.5 text-[9px] font-normal text-emerald-400 align-middle">copied</span>}
    </span>
  );
}

// ── Inline component re-assignment combobox ───────────────────────────────────

function ComponentCombobox({ components, onSelect, onCancel }: {
  components: Component[];
  onSelect: (componentId: string) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [dropStyle, setDropStyle] = useState<React.CSSProperties>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const pool = q
      ? components.filter((c) =>
          c.supplier_model?.toLowerCase().includes(q) ||
          c.internal_description?.toLowerCase().includes(q) ||
          c.brand?.toLowerCase().includes(q)
        )
      : components;
    return pool.slice(0, 40);
  }, [components, query]);

  const openDrop = () => {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    setDropStyle({ position: 'fixed', top: r.bottom + 2, left: r.left, width: Math.max(300, r.width), zIndex: 9999 });
    setOpen(true);
  };

  useEffect(() => {
    setTimeout(() => { inputRef.current?.focus(); openDrop(); }, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => { setQuery(e.target.value); if (!open) openDrop(); }}
        onFocus={openDrop}
        onBlur={() => setTimeout(() => { setOpen(false); onCancel(); }, 160)}
        placeholder="Search component…"
        autoComplete="off"
        className="w-full px-2 py-1 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400 placeholder-slate-600"
      />
      {open && typeof document !== 'undefined' && createPortal(
        <div style={dropStyle} className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          {query && <div className="px-3 py-1.5 border-b border-white/5 text-[10px] text-slate-500">{filtered.length} match{filtered.length !== 1 ? 'es' : ''}</div>}
          <div className="max-h-64 overflow-y-auto">
            {filtered.length === 0
              ? <p className="px-3 py-3 text-xs text-slate-500 italic">No matches</p>
              : filtered.map((c) => (
                <button
                  key={c.component_id}
                  onMouseDown={(e) => { e.preventDefault(); onSelect(c.component_id); }}
                  className="w-full text-left px-3 py-2 border-b border-white/[0.04] last:border-0 hover:bg-white/10 transition-colors"
                >
                  <p className="text-xs font-semibold text-white leading-tight">{c.supplier_model}</p>
                  {c.internal_description && <p className="text-[10px] text-slate-500 truncate mt-0.5">{c.internal_description}</p>}
                </button>
              ))
            }
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ── Mismatch detection ────────────────────────────────────────────────────────

type MismatchType = 'duplicate_in_quote' | 'qty_diff' | 'only_in_quote' | 'only_in_po';
interface MismatchItem {
  type: MismatchType;
  componentId: string;
  componentName: string;
  detail: string;
}

function detectMismatches(
  quoteId: number | string,
  poId: number | string,
  quoteItems: PriceQuoteLineItem[],
  poItems: PurchaseLineItem[],
  components: Component[],
): MismatchItem[] {
  const qItems = quoteItems.filter((i) => String(i.quote_id) === String(quoteId));
  const pItems = poItems.filter((i) => String(i.po_id) === String(poId));
  if (qItems.length === 0 && pItems.length === 0) return [];

  const compName = (cid: string) => {
    const c = components.find((x) => x.component_id === cid);
    return c?.supplier_model ?? c?.internal_description ?? '(unknown)';
  };

  const qQty = new Map<string, number>();
  const qCount = new Map<string, number>();
  qItems.forEach((i) => {
    if (!i.component_id) return;
    qQty.set(i.component_id, (qQty.get(i.component_id) ?? 0) + Number(i.quantity));
    qCount.set(i.component_id, (qCount.get(i.component_id) ?? 0) + 1);
  });

  const pQty = new Map<string, number>();
  pItems.forEach((i) => {
    if (!i.component_id) return;
    pQty.set(i.component_id, (pQty.get(i.component_id) ?? 0) + Number(i.quantity));
  });

  const out: MismatchItem[] = [];

  // Duplicate component in quote (same component_id appears 2+ times → likely wrong association)
  qCount.forEach((cnt, cid) => {
    if (cnt > 1) out.push({ type: 'duplicate_in_quote', componentId: cid, componentName: compName(cid), detail: `Appears ${cnt}× in quote — possible wrong component association` });
  });

  // In quote but absent or different qty in PO
  qQty.forEach((qty, cid) => {
    const p = pQty.get(cid);
    if (p === undefined) {
      out.push({ type: 'only_in_quote', componentId: cid, componentName: compName(cid), detail: `Quoted qty ${qty} — not found in PO` });
    } else if (p !== qty) {
      out.push({ type: 'qty_diff', componentId: cid, componentName: compName(cid), detail: `Qty mismatch: quote ${qty} → PO ${p}` });
    }
  });

  // In PO but not in quote
  pQty.forEach((qty, cid) => {
    if (!qQty.has(cid)) out.push({ type: 'only_in_po', componentId: cid, componentName: compName(cid), detail: `PO qty ${qty} — not found in linked quote` });
  });

  return out;
}

// ── Group-level mismatch: the quote vs the UNION of its POs ───────────────────
// A quote is often split into several POs (order part now, part later, or by
// container). Checking each PO against the WHOLE quote falsely flags every
// split, because each PO is "missing" the other PO's lines. Aggregate instead:
// sum PO quantities across all active POs, then a mismatch is only a genuine
// discrepancy — a component on a PO that was never quoted, MORE ordered than
// quoted, or the same component quoted twice. Ordering LESS than quoted
// (a partial / not-yet-complete order) is normal and never flagged.
function detectGroupMismatches(
  g: DealGroup,
  quoteItems: PriceQuoteLineItem[],
  poItems: PurchaseLineItem[],
  components: Component[],
): MismatchItem[] {
  const activePos = g.pos.filter((p) => !isVoidPo(p.status));
  const liveQuotes = g.quotes.filter((q) => !inGroup('price_quote', 'dead', q.status));
  if (liveQuotes.length === 0 || activePos.length === 0) return [];   // need both sides to compare

  const compName = (cid: string) => {
    const c = components.find((x) => x.component_id === cid);
    return c?.supplier_model ?? c?.internal_description ?? '(unknown)';
  };
  const quoteIds = new Set(liveQuotes.map((q) => String(q.quote_id)));
  const poIds = new Set(activePos.map((p) => String(p.po_id)));
  const qItems = quoteItems.filter((i) => quoteIds.has(String(i.quote_id)) && i.component_id);
  const pItems = poItems.filter((i) => poIds.has(String(i.po_id)) && i.component_id);

  const qQty = new Map<string, number>();
  for (const i of qItems) qQty.set(i.component_id!, (qQty.get(i.component_id!) ?? 0) + Number(i.quantity));
  const pQty = new Map<string, number>();
  for (const i of pItems) pQty.set(i.component_id!, (pQty.get(i.component_id!) ?? 0) + Number(i.quantity));

  // Duplicate = a component on 2+ lines within a SINGLE quote.
  const dup = new Set<string>();
  for (const q of liveQuotes) {
    const per = new Map<string, number>();
    for (const i of qItems) if (String(i.quote_id) === String(q.quote_id)) per.set(i.component_id!, (per.get(i.component_id!) ?? 0) + 1);
    for (const [cid, n] of per) if (n > 1) dup.add(cid);
  }

  const out: MismatchItem[] = [];
  for (const cid of dup) out.push({ type: 'duplicate_in_quote', componentId: cid, componentName: compName(cid), detail: 'On more than one line in a quote — possible wrong component association' });
  qQty.forEach((qty, cid) => {
    const p = pQty.get(cid);
    if (p !== undefined && p > qty + 1e-6) out.push({ type: 'qty_diff', componentId: cid, componentName: compName(cid), detail: `POs total ${p} — more than the quoted ${qty}` });
  });
  pQty.forEach((qty, cid) => {
    if (!qQty.has(cid)) out.push({ type: 'only_in_po', componentId: cid, componentName: compName(cid), detail: `PO qty ${qty} — not on the linked quote` });
  });
  return out;
}

// ── Deal stage (module-level so useMemos can reference it) ────────────────────

function dealStage(g: DealGroup): 'quote' | 'draft' | 'active' | 'received' | 'completed' | 'void' {
  if (g.pos.length === 0) return 'quote';
  if (isVoidPo(g.poStatus)) return 'void';
  if (g.poStatus === 'Fully Received') {
    return (g.totalIdr > 0 && g.outstandingIdr === 0) ? 'completed' : 'received';
  }
  // A DRAFT PO has not been issued to anybody — no money is running against it
  // and no goods are coming. Counting it as "active" put 148 unissued POs into
  // the section whose whole job is showing the running money (measured
  // 2026-08-27: 148 Drafts against 25 genuinely Confirmed, 125 of the Drafts
  // over a year old, the newest from 2025-11-18).
  if (g.poStatus === 'Draft') return 'draft';
  return 'active';
}

type DealStage = ReturnType<typeof dealStage>;

/**
 * One description of the six deal stages — the stage chips, the row tag, the
 * compact table and the vendor headers all read it (2026-11-14). It replaced a
 * separate colour-legend row (the legend's swatches matched nothing you could
 * click) and three hand-kept label maps.
 */
/** The journey's steps in strip order — STEP_LABEL is written in that order. */
const STEP_ORDER = Object.keys(STEP_LABEL) as StepId[];

const STAGE_META: Record<DealStage, { label: string; dot: string; tag: string }> = {
  quote:      { label: 'Quote',     dot: 'bg-slate-400',   tag: 'bg-slate-500/15 text-slate-300 tone-off' },
  draft:      { label: 'Draft PO',  dot: 'bg-slate-600',   tag: 'bg-slate-500/10 text-slate-400 tone-off' },
  active:     { label: 'Active PO', dot: 'bg-blue-500',    tag: 'bg-blue-500/15 text-blue-300 tone-step' },
  received:   { label: 'Received',  dot: 'bg-emerald-400', tag: 'bg-emerald-500/15 text-emerald-300 tone-wait' },
  completed:  { label: 'Completed', dot: 'bg-emerald-600', tag: 'bg-emerald-500/20 text-emerald-300 tone-done' },
  void:       { label: 'Void',      dot: 'bg-slate-700',   tag: 'bg-slate-700/40 text-slate-500 tone-off' },
};
const STAGE_KEYS = Object.keys(STAGE_META) as DealStage[];

/** Bar colour for "how much is paid": settled reads green whatever the rupiah
 *  percentage says (a foreign order paid in full is never "99.6%"). */
const payBarCls = (settled: boolean, pct: number) =>
  settled || pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-amber-400' : 'bg-slate-600';

/** Drag handle. Same six-dot grip the proposal editor uses, so "this row can
 *  be moved" reads the same everywhere in the app. */
const GRIP = (
  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="7" cy="5" r="1.4" /><circle cx="13" cy="5" r="1.4" />
    <circle cx="7" cy="10" r="1.4" /><circle cx="13" cy="10" r="1.4" />
    <circle cx="7" cy="15" r="1.4" /><circle cx="13" cy="15" r="1.4" />
  </svg>
);

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  quotes: PriceQuote[];
  quoteItems: PriceQuoteLineItem[];
  pos: PurchaseOrder[];
  poItems: PurchaseLineItem[];
  poCosts: POCost[];
  suppliers: Supplier[];
  companies: Company[];
  components: Component[];
  onQuoteStatusChange?: (quoteId: string, status: string) => Promise<void>;
  onPoStatusChange?: (poId: string, status: string) => Promise<void>;
  onUpdatePo?: (poId: string, changes: Partial<PurchaseOrder>) => Promise<void>;
  /** Update a quote header. `pi_number` cascades to its POs; `replaces_quote_id`
   *  also marks the target quote Replaced. The page owns that logic. */
  onUpdateQuote?: (quoteId: string, changes: Record<string, any>) => Promise<void>;
  onMarkFullyPaid?: (poId: string, amount: number, currency: string) => Promise<void>;
  onCreatePO?: (quoteId: string) => void;
  /** Load this PO into the New Deal form to amend, split, or supersede it. */
  onRevisePo?: (poId: string) => void;
  /** Hard-delete a single PO (+ its line items). Only offered when the PO has
   *  no payments and no goods received — the page re-verifies before deleting. */
  onDeletePo?: (poId: string) => Promise<void>;
  /** Hard-delete a whole deal — every quote and PO in the group. Same guard. */
  onDeleteDeal?: (quoteIds: string[], poIds: string[]) => Promise<void>;
  onRelinkQuoteLine?: (quoteLineId: number, componentId: string) => Promise<void>;
  onRelinkPoLine?: (poItemId: number, componentId: string) => Promise<void>;
  onUpdateQuoteLineItem?: (id: number, updates: { component_id?: string; quantity?: number; unit_price?: number }) => Promise<void>;
  onUpdatePoLineItem?: (id: number, updates: { component_id?: string; quantity?: number; unit_cost?: number }) => Promise<void>;
  onAddPoLineItem?: (poId: number, data: { component_id?: string; quantity: number; unit_cost: number; currency: string }) => Promise<void>;
  onAddQuoteLineItem?: (quoteId: number, data: { component_id?: string; quantity: number; unit_price: number; currency: string }) => Promise<void>;
  onDeletePoLineItem?: (poLineItemId: number) => Promise<void>;
  onDeleteQuoteLineItem?: (quoteLineId: number) => Promise<void>;
  /** Persist a hand-dragged line order. `orderedIds` is every line of that one
   *  document, first to last; the page writes them as sort_order 1..n. */
  onReorderQuoteLineItems?: (quoteId: string, orderedIds: string[]) => Promise<void>;
  onReorderPoLineItems?: (poId: string, orderedIds: string[]) => Promise<void>;
  initialSearch?: string;  // e.g. a PI/PO number from the global search palette
  /** id → name for what a line's reason points at (EPC proposals, sales orders). */
  reasonNames?: Map<string, string>;
  // ── Shipments (owner, 2026-12-07: the Shipments tab folded in here) ──
  /** Every tracked shipment (5.5); null while loading. */
  shipments?: Shipment[] | null;
  onShipmentsChanged?: () => Promise<void>;
  canEditShipments?: boolean;
  /** Open on the "On the way" view (old Shipments links, the nav entry). */
  initialShipping?: boolean;
  /** A PO to open on arrival (?po=<po_id> — Progress, the Inbox's "Open the shipment"). */
  openPoId?: string | null;
  /** An Inbox BL / AWB to confirm into a shipment (?bl=<item>). */
  blItemId?: string | null;
  notify?: (msg: string, kind?: 'success' | 'error') => void;
  /** Open Financials on this PO (a shipment's "pay the import duty" step). */
  onPayments?: (poId: string) => void;
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function DealLookupTab({
  quotes, quoteItems, pos, poItems, poCosts,
  suppliers, companies, components,
  onQuoteStatusChange, onPoStatusChange, onUpdatePo, onUpdateQuote, onMarkFullyPaid, onCreatePO, onRevisePo, onDeletePo, onDeleteDeal,
  onRelinkQuoteLine: onUpdateQuoteItem, onRelinkPoLine: onUpdatePoItem,
  onUpdateQuoteLineItem, onUpdatePoLineItem,
  onAddPoLineItem, onAddQuoteLineItem,
  onDeletePoLineItem, onDeleteQuoteLineItem,
  onReorderQuoteLineItems, onReorderPoLineItems,
  initialSearch, reasonNames,
  shipments = null, onShipmentsChanged, canEditShipments = false, initialShipping = false, openPoId = null, blItemId = null, notify, onPayments,
}: Props) {
  const { t, tf } = useT();
  // What a line's reason points at, by name: proposals / sales orders from the
  // page, an old model from the catalogue.
  const reasonNameOf = useCallback((id: string) => {
    const n = reasonNames?.get(id);
    if (n) return n;
    const c = components.find((x) => String(x.component_id) === id);
    return c ? (c.supplier_model || c.internal_description || undefined) : undefined;
  }, [reasonNames, components]);
  // Editing a quote's source in place (channel, when, from, received by).
  const [editingSource, setEditingSource] = useState<string | null>(null);
  const [sourceDraft, setSourceDraft] = useState<Record<string, string>>({});

  // ── Drag a line into place ──────────────────────────────────────────────
  // This screen mirrors a document, and the document has an order. Neither
  // line-item table had one, so rows came back in Postgres physical order.
  // Dragging writes sort_order for every line of THAT document, so the screen
  // can be made to read like the supplier's PI.
  //
  // Rows only reorder within their own quote/PO — `parent` is checked on every
  // dragover, so a row can never be dropped into a different document.
  const [reordering, setReordering]     = useState<string | null>(null);
  /** Locally-dragged order, applied over the server's until the refetch lands. */
  const [lineOrder, setLineOrder]       = useState<Record<string, string[]>>({});

  const applyLineOrder = useCallback(function <T>(key: string, rows: T[], idOf: (r: T) => string): T[] {
    const want = lineOrder[key];
    if (!want) return rows;
    const byId = new Map(rows.map((r) => [idOf(r), r] as const));
    const seen = new Set(want);
    const out = want.map((id) => byId.get(id)).filter((r): r is T => r !== undefined);
    // A line added since the drag has no place in the remembered order — it
    // goes last rather than disappearing.
    for (const r of rows) if (!seen.has(idOf(r))) out.push(r);
    return out;
  }, [lineOrder]);

  // A row's drag key is `kind|parent|line`, so `canDrop` can refuse a line
  // dropped into a different quote or PO — the only rule this list adds on top
  // of the shared mechanism.
  const partsOf = (key: string) => {
    const [kind, parent, id] = key.split('|');
    return { kind: kind as 'quote' | 'po', parent, id };
  };

  const orderedIdsFor = useCallback((kind: 'quote' | 'po', parent: string): string[] => {
    const rows = kind === 'quote'
      ? quoteItems.filter((i) => String(i.quote_id) === parent).map((i) => String(i.quote_line_id))
      : poItems.filter((i) => String(i.po_id) === parent).map((i) => String(i.po_line_item_id));
    return applyLineOrder(`${kind}:${parent}`, rows, (id) => id);
  }, [quoteItems, poItems, applyLineOrder]);

  const drag = useDragReorder<string>(
    (fromKey, toKey, after) => {
      const from = partsOf(fromKey);
      const to = partsOf(toKey);
      const ids = orderedIdsFor(from.kind, from.parent);
      const i = ids.indexOf(from.id);
      let j = ids.indexOf(to.id);
      if (i < 0 || j < 0) return;
      const next = ids.slice();
      next.splice(i, 1);
      j = next.indexOf(to.id) + (after ? 1 : 0);
      next.splice(j, 0, from.id);
      if (next.join() === ids.join()) return;
      const key = `${from.kind}:${from.parent}`;
      setLineOrder((prev) => ({ ...prev, [key]: next }));
      const persist = from.kind === 'quote' ? onReorderQuoteLineItems : onReorderPoLineItems;
      if (!persist) return;
      setReordering(key);
      void persist(from.parent, next).finally(() => setReordering(null));
    },
    { canDrop: (from, to) => {
      const a = partsOf(from); const b = partsOf(to);
      return a.kind === b.kind && a.parent === b.parent;
    } },
  );

  const [search, setSearch]                   = useState(initialSearch ?? '');
  // ACTIVE is the default view (owner, 2026-09-16: *"Deal Lookup page should
  // default into Active page"*). Opening on all 287 deals meant the first act
  // of every visit was narrowing to the ~58 that are actually running — goods
  // ordered, not yet received, money moving. That is the screen's job.
  //
  // A deep link is the exception: arriving from the command palette with a PO
  // number means you want THAT deal, and it is usually completed. Landing on
  // Active would show an empty list over a search that matched.
  const [stageFilter, setStageFilter]         = useState<'all' | 'quote' | 'draft' | 'active' | 'received' | 'completed' | 'void'>(
    initialSearch || initialShipping ? 'all' : 'active');
  const [filterMismatch, setFilterMismatch]   = useState(false);
  // Deals filter on latestDate = max(quote date, PO date) — the date the deal
  // last moved, which is what "POs this month" means on the buy side.
  const listDefaults                          = useListDefaults('deals');
  // "On the way" and an Inbox BL look across every date: an import ordered in
  // March is still on the water in May.
  const [range, setRange]                     = useState<DateRange>(initialShipping || blItemId ? ALL_TIME : listDefaults.range);
  const rangeTouched                          = useRef(false);
  // Table = the compact view; the house default comes from Settings › Layout
  // and flipping it here is remembered for this screen only.
  const [layout, setLayout]                   = useListLayout('deals');

  // ── What is IN a deal, in one line (2026-11-14) ──────────────────────────
  // The list used to say who and how much but never what — you opened a deal
  // to learn it held 520 panels. The biggest line by value leads.
  const compNameById = useMemo(() => new Map(components.map((c) =>
    [String(c.component_id), (c.internal_description || c.supplier_model || '').trim()])), [components]);
  const linesByPo = useMemo(() => {
    const m = new Map<string, PurchaseLineItem[]>();
    for (const l of poItems) { const k = String(l.po_id); const a = m.get(k) ?? []; a.push(l); m.set(k, a); }
    return m;
  }, [poItems]);
  const linesByQuote = useMemo(() => {
    const m = new Map<string, PriceQuoteLineItem[]>();
    for (const l of quoteItems) { const k = String(l.quote_id); const a = m.get(k) ?? []; a.push(l); m.set(k, a); }
    return m;
  }, [quoteItems]);
  const contentsOf = useCallback((g: DealGroup): { lead: string; more: number; all: string } | null => {
    const livePos = g.pos.filter((p) => !isVoidPo(p.status));
    const raw: { name: string; qty: number; value: number }[] = livePos.length
      ? livePos.flatMap((p) => (linesByPo.get(String(p.po_id)) ?? []).map((l) => ({
          name: compNameById.get(String(l.component_id)) || l.supplier_description || '', qty: Number(l.quantity) || 0,
          value: (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0) })))
      : g.quotes.slice(0, 1).flatMap((q) => (linesByQuote.get(String(q.quote_id)) ?? []).map((l) => ({
          name: compNameById.get(String(l.component_id)) || l.supplier_description || '', qty: Number(l.quantity) || 0,
          value: (Number(l.quantity) || 0) * (Number(l.unit_price) || 0) })));
    const lines = raw.filter((l) => l.name);
    if (!lines.length) return null;
    lines.sort((a, b) => b.value - a.value);
    const fmtQ = (q: number) => (q ? ` ×${q.toLocaleString('id-ID')}` : '');
    return {
      lead: `${lines[0].name}${fmtQ(lines[0].qty)}`,
      more: lines.length - 1,
      all: lines.map((l) => `${l.name}${fmtQ(l.qty)}`).join('\n'),
    };
  }, [linesByPo, linesByQuote, compNameById]);
  // ── Shipments live here (owner, 2026-12-07: "is there a way to just combine
  // the Deal Lookup with the Shipment?"). A deal row carries its shipment line,
  // the opened deal carries the tracker, and "On the way" lists every import
  // still moving — the old Shipments tab, as a filter on the deals it belongs to.
  const [shipping, setShipping]               = useState(initialShipping);
  const [stepFilter, setStepFilter]           = useState<StepId | ''>('');
  const [blOpen, setBlOpen]                   = useState(true);
  const noReload = useCallback(async () => {}, []);
  const noNotify = useCallback(() => {}, []);
  const shipKit = useShipmentKit({
    pos, suppliers, costs: poCosts, shipments, canEdit: canEditShipments,
    reload: onShipmentsChanged ?? noReload, notify: notify ?? noNotify, onPayments,
  });
  const shipmentsByPo = useMemo(() => {
    const m = new Map<string, Shipment[]>();
    for (const s of shipments ?? []) { const a = m.get(s.po_id) ?? []; a.push(s); m.set(s.po_id, a); }
    return m;
  }, [shipments]);
  /** A deal's shipments — its live POs' only; a superseded PO's are history. */
  const shipmentsOf = useCallback((g: DealGroup) =>
    g.pos.filter((p) => !isVoidPo(p.status)).flatMap((p) => shipmentsByPo.get(String(p.po_id)) ?? []), [shipmentsByPo]);
  const isMoving = useCallback((s: Shipment) =>
    MOVING.has(stageOf(s, poReceivedOn(s, shipKit.poById.get(s.po_id)))), [shipKit.poById]);

  // ── The journey (owner, 2026-12-08): one milestone strip per live PO, from
  // the PI to the goods on the shelf — lib/dealJourney.ts decides every step.
  // A deal card shows its SLOWEST PO; a quote-only deal shows how far a quote
  // gets; a deal that is all void/replaced shows nothing.
  const journeyOfPo = useCallback((p: PurchaseOrder): Journey =>
    journeyOf(p as unknown as JourneyPo, poCosts, shipmentsByPo.get(String(p.po_id)) ?? [], shipKit.today),
  [poCosts, shipmentsByPo, shipKit.today]);
  const journeyOfDeal = useCallback((g: DealGroup): Journey | null => {
    const live = g.pos.filter((p) => !isVoidPo(p.status));
    if (live.length) return laggard(live.map((p) => ({ j: journeyOfPo(p), item: p })))?.j ?? null;
    if (g.pos.length) return null;
    return g.quotes.length ? quoteJourney(g.piNumber ?? g.quotes[0]?.pi_number ?? null) : null;
  }, [journeyOfPo]);
  const [tickBusy, setTickBusy] = useState<string | null>(null);
  const tickPo = useCallback(async (p: PurchaseOrder, field: TickField, on: boolean) => {
    if (!onUpdatePo) return;
    const key = `${p.po_id}:${field}`;
    setTickBusy(key);
    try {
      await onUpdatePo(String(p.po_id), { [field]: on ? new Date().toISOString() : null } as Partial<PurchaseOrder>);
      const what: Record<TickField, string> = {
        ci_received_at: 'CI received', pl_received_at: 'PL received',
        docs_checked_at: 'Docs checked', hard_copy_received_at: 'Hard copy received',
      };
      notify?.(tf(on ? '{what} — ticked on {po}.' : '{what} — undone on {po}.', { what: t(what[field]), po: p.po_number ?? String(p.po_id) }));
    } catch { /* the page already said what went wrong */ } finally { setTickBusy(null); }
  }, [onUpdatePo, notify, t, tf]);
  // The tracker is a card, so "On the way" is always the card view.
  const tableView = layout === 'compact' && !shipping;
  const [expandedKey, setExpandedKey]         = useState<string | null>(null);
  // Which sections the user has asked to see in full. A section renders its
  // first PAGE rows and says how many it is holding back — never a silent cut.
  // Vendor sections (owner, 2026-10-24): which are folded, and which show all their deals.
  const [fullSections, setFullSections]       = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed]             = useState<Set<string>>(new Set());
  // Column-header sort for the table view: click a title to sort by it, click
  // again to flip. Text columns start A→Z; date and money start biggest-first.
  const [colSort, setColSort] = useState<{ key: 'pi' | 'supplier' | 'date' | 'stage' | 'total' | 'paid' | 'outstanding'; dir: 'asc' | 'desc' } | null>(null);
  const clickCol = (key: NonNullable<typeof colSort>['key']) =>
    setColSort((s) => s?.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['date', 'total', 'paid', 'outstanding'].includes(key) ? 'desc' : 'asc' });
  const [selectedSuppId, setSelectedSuppId]   = useState<string | null>(null);
  const [selectedCompId, setSelectedCompId]   = useState<string | null>(null);
  const [updatingQuote, setUpdatingQuote]     = useState<string | null>(null);
  const [updatingPo, setUpdatingPo]           = useState<string | null>(null);
  const [trackingPo, setTrackingPo]           = useState<string | null>(null);
  // Two-step delete confirm: first click arms it (key = `po:<id>` or `deal:<key>`),
  // second click destroys. `busyDelete` guards against a double-fire mid-request.
  const [confirmDelete, setConfirmDelete]     = useState<string | null>(null);
  const [busyDelete, setBusyDelete]           = useState(false);
  const [markingPaid, setMarkingPaid]         = useState<string | null>(null);
  // Intercept "Fully Received" to capture received date before saving
  const [pendingReceived, setPendingReceived] = useState<{ poId: string; date: string } | null>(null);
  // After a PO is marked (Partially/Fully) Received, prompt the next obvious
  // step: book the goods into stock — one click, PO pre-selected. Marking the
  // status records the FACT; receiving writes the on-hand and landed cost.
  const [receivePrompt, setReceivePrompt] = useState<string | null>(null);
  // What the stock ledger has actually received per PO. A PO marked received
  // that the ledger has not caught up with gets a banner that does not go
  // away until the goods are booked (lib/receiptGap) — the dismissible prompt
  // above was missed, and PIO-2026012 sat "Fully Received" with 2,200 panels
  // nowhere in stock (2026-10-22).
  const [receiptMoves, setReceiptMoves] = useState<ReceiptMove[] | null>(null);
  useEffect(() => {
    const supabase = createSupabaseClient();
    fetchAllRows<ReceiptMove>((f, t) => supabase.from('30.0_stock_movements')
      .select('source_id, component_id, quantity').eq('source_type', 'receipt').order('movement_id').range(f, t))
      .then((r) => setReceiptMoves(r.rows ?? []));
  }, []);
  /** From "Needs action": narrow the list to that one deal, whatever the filters were. */
  const openDealFromInbox = (poNumber: string) => {
    setSearch(poNumber);
    setStageFilter('all');
    setStepFilter('');
    rangeTouched.current = true;
    setRange(ALL_TIME);
    setSelectedSuppId(null);
    setSelectedCompId(null);
  };
  const gapByPo = useMemo(() => new Map(receiptMoves
    ? receiptGaps(pos, poItems, receiptMoves).map((g) => [g.poId, g] as const)
    : []), [pos, poItems, receiptMoves]);
  // A PO with no stock lines (everything "For a project") goes to site: marking it received is the whole job.
  const hasStockLines = useCallback((poId: string) =>
    poItems.some((i) => String(i.po_id) === poId && i.component_id && i.reason !== 'project' && Number(i.quantity) > 0), [poItems]);
  const [editingReceivedId, setEditingReceivedId] = useState<string | null>(null);
  const [editingReceivedDate, setEditingReceivedDate] = useState('');
  const [editingPoSupplier, setEditingPoSupplier] = useState<string | null>(null);
  const [editingPoCompany, setEditingPoCompany]   = useState<string | null>(null);
  // Inline rename (PO number / PI number) and "this quote replaces that one".
  const [editingPoNumber, setEditingPoNumber]     = useState<string | null>(null);
  const [editingPi, setEditingPi]                 = useState<string | null>(null);
  const [editingQuoteReplaces, setEditingQuoteReplaces] = useState<string | null>(null);
  // The inverse link, set from the SUPERSEDED quote's card: "this quote is
  // replaced by …" — writes replaces_quote_id on the chosen successor.
  const [editingQuoteReplacedBy, setEditingQuoteReplacedBy] = useState<string | null>(null);
  const [editingDate, setEditingDate]             = useState<string | null>(null);
  const [dateDraft, setDateDraft]                 = useState('');
  // One draft for the PI-number and PO-number editors: opening either closes
  // the other, so a save can never write one document's number into the other.
  const [renameDraft, setRenameDraft]             = useState('');
  const [renameBusy, setRenameBusy]               = useState(false);
  const [acknowledgedMismatches, setAcknowledgedMismatches] = useState<Set<string>>(new Set());
  const acknowledgeMismatch = (key: string) => setAcknowledgedMismatches((prev) => new Set([...prev, key]));
  const [acknowledgedDealMismatches, setAcknowledgedDealMismatches] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('acknowledgedDealMismatches');
      return stored ? new Set(JSON.parse(stored)) : new Set<string>();
    } catch { return new Set<string>(); }
  });
  useEffect(() => {
    try { localStorage.setItem('acknowledgedDealMismatches', JSON.stringify([...acknowledgedDealMismatches])); } catch {}
  }, [acknowledgedDealMismatches]);
  const [editingItem, setEditingItem] = useState<{ type: 'quote' | 'po'; id: number } | null>(null);
  const [editingSaving, setEditingSaving] = useState(false);
  const [editingLine, setEditingLine] = useState<{
    mode: 'edit' | 'add';
    type: 'quote' | 'po';
    id: number;        // line item id (edit mode); unused in add mode
    rowIdx: number;    // row index in comparison table
    targetId: number;  // po_id or quote_id (add mode)
    currency: string;  // currency for new line (add mode)
    componentId: string | null;
    showCompSearch: boolean;
    qty: string;
    price: string;
    saving: boolean;
  } | null>(null);

  const handleSaveLine = async () => {
    if (!editingLine) return;
    const { mode, type, id, targetId, componentId, qty, price, currency } = editingLine;
    setEditingLine((prev) => prev && { ...prev, saving: true });
    try {
      const qtyNum   = parseFloat(qty.replace(/,/g, ''));
      const priceNum = parseFloat(price.replace(/,/g, ''));
      const cmpField = componentId ? { component_id: componentId } : {};
      if (mode === 'add') {
        if (type === 'po') {
          await onAddPoLineItem?.(targetId, { ...cmpField, quantity: isNaN(qtyNum) ? 1 : qtyNum, unit_cost: isNaN(priceNum) ? 0 : priceNum, currency });
        } else {
          await onAddQuoteLineItem?.(targetId, { ...cmpField, quantity: isNaN(qtyNum) ? 1 : qtyNum, unit_price: isNaN(priceNum) ? 0 : priceNum, currency });
        }
      } else {
        const updates = {
          ...cmpField,
          ...(!isNaN(qtyNum) ? { quantity: qtyNum } : {}),
        };
        if (type === 'quote') {
          await onUpdateQuoteLineItem?.(id, { ...updates, ...(!isNaN(priceNum) ? { unit_price: priceNum } : {}) });
        } else {
          await onUpdatePoLineItem?.(id, { ...updates, ...(!isNaN(priceNum) ? { unit_cost: priceNum } : {}) });
        }
      }
      setEditingLine(null);
    } catch {
      setEditingLine((prev) => prev && { ...prev, saving: false });
    }
  };

  const handleReassign = async (type: 'quote' | 'po', id: number, componentId: string) => {
    setEditingSaving(true);
    try {
      if (type === 'quote') await onUpdateQuoteItem?.(id, componentId);
      else await onUpdatePoItem?.(id, componentId);
    } finally {
      setEditingSaving(false);
      setEditingItem(null);
    }
  };

  // ── Deal groups ──────────────────────────────────────────────────────────
  const allGroups = useMemo(
    () => buildDealGroups(quotes, pos, suppliers, companies, poCosts),
    [quotes, pos, suppliers, companies, poCosts]
  );

  // ── What is still owed, in the currency it is owed in ─────────────────────
  //
  // Owner, 2026-09-22: *"so they know how much to transfer without calculating
  // manually."* The rupiah figure beside it is what that transfer costs TODAY,
  // which is why the live reference rate is fetched: the rate the PO was booked
  // at is months old and is not what the bank will charge. It is cached in
  // localStorage by `fetchLiveFx`, so this costs one request an hour at most,
  // and a failure simply leaves the booked rate as the labelled fallback.
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);
  // The company exchange rates (Settings › Exchange rates) — a paid PO shows the
  // rate it was paid at against the one in force on its PO date.
  const { rows: fxBenchmarks } = useFxBenchmarks();
  useEffect(() => {
    let cancelled = false;
    void fetchLiveFx().then((snap) => { if (!cancelled && snap) setLiveRates(snap.rates); });
    return () => { cancelled = true; };
  }, []);

  const balances = useMemo(() => {
    const m = new Map<string, DealBalance>();
    for (const g of allGroups) m.set(g.key, dealBalance(g.pos, poCosts, { liveRates }));
    return m;
  }, [allGroups, poCosts, liveRates]);
  const balanceOf = useCallback(
    (g: DealGroup): DealBalance => balances.get(g.key) ?? dealBalance(g.pos, poCosts, { liveRates }),
    [balances, poCosts, liveRates],
  );

  // ── Portfolio summary counts ──────────────────────────────────────────────
  // ── Groups with quote↔PO mismatches ──────────────────────────────────────
  // Group-level: the quote vs the UNION of all its active POs, so a quote
  // legitimately split across several POs is not flagged (see
  // detectGroupMismatches). Dismissed deals are skipped.
  const mismatchGroupIds = useMemo(() => {
    const ids = new Set<string>();
    allGroups.forEach((g) => {
      if (acknowledgedDealMismatches.has(g.key)) return; // dismissed by user
      if (detectGroupMismatches(g, quoteItems, poItems, components).length > 0) ids.add(g.key);
    });
    return ids;
  }, [allGroups, quoteItems, poItems, components, acknowledgedDealMismatches]);

  // ── What you are looking at, in two steps ────────────────────────────────
  // SCOPED is everything EXCEPT the stage chip: vendor, company, date, search,
  // mismatch. The stage chips then count WITHIN it, so picking a vendor
  // renumbers them instead of leaving "Active (58)" describing the whole
  // catalogue. That is the whole reason By Vendor and By Company stopped
  // needing to be separate pages (owner, 2026-09-16: *"can we somehow filter by
  // vendor and company all in the All Deals so we don't need to switch to other
  // sub-tabs"* · *"three tabs in Deal Lookup is not a good UX"*).
  // ?po=<id> lands with that deal OPEN — the link said "open the shipment",
  // and the shipment is inside the deal. Once, when the deals have loaded.
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (openedFromLink.current || !openPoId) return;
    const g = allGroups.find((x) => x.pos.some((p) => String(p.po_id) === openPoId));
    if (!g) return;
    openedFromLink.current = true;
    setExpandedKey(g.key);
  }, [openPoId, allGroups]);

  /** Deals with goods on the way — what the "On the way" chip counts and keeps. */
  const movingKeys = useMemo(() => new Set(allGroups.filter((g) => shipmentsOf(g).some(isMoving)).map((g) => g.key)),
    [allGroups, shipmentsOf, isMoving]);

  const scoped = useMemo(() => {
    const q = search.toLowerCase().trim();
    let base = allGroups;
    if (shipping) base = base.filter((g) => movingKeys.has(g.key));
    if (selectedSuppId) base = base.filter((g) => g.supplierId === selectedSuppId);
    if (selectedCompId) base = base.filter((g) => g.company && String(g.company.company_id) === selectedCompId);
    if (!isOpenRange(range)) base = base.filter((g) => inRange(g.latestDate, range));
    if (filterMismatch) base = base.filter((g) => mismatchGroupIds.has(g.key) && !acknowledgedDealMismatches.has(g.key));
    if (!q) return base;
    return base.filter((g) => {
      const code = g.supplier?.supplier_code?.toLowerCase() ?? '';
      const name = g.supplier?.supplier_name?.toLowerCase() ?? '';
      const pi   = (g.piNumber ?? '').toLowerCase();
      const company = g.company?.legal_name?.toLowerCase() ?? '';
      return pi.includes(q) || code.includes(q) || name.includes(q) || company.includes(q)
        || g.pos.some((p) => (p.po_number ?? '').toLowerCase().includes(q));
    });
  }, [allGroups, search, selectedSuppId, selectedCompId, range, filterMismatch, mismatchGroupIds, acknowledgedDealMismatches, shipping, movingKeys]);

  const summary = useMemo(() => {
    let quoteOnlyDeals = 0, activeDeals = 0, drafts = 0, received = 0, completed = 0, voided = 0, outstandingTotal = 0;
    for (const g of scoped) {
      const s = dealStage(g);
      if (s === 'quote')          quoteOnlyDeals++;
      else if (s === 'draft')     drafts++;
      else if (s === 'active')    activeDeals++;
      else if (s === 'received')  received++;
      else if (s === 'completed') completed++;
      else if (s === 'void')      voided++;
      outstandingTotal += g.outstandingIdr;
    }
    return { quoteOnlyDeals, activeDeals, drafts, received, completed, voided, outstandingTotal, total: scoped.length };
  }, [scoped]);

  // NOT capped. This used to be `base.slice(0, 80)`, which silently hid 207 of
  // 287 deals — including ELEVEN Confirmed POs, ordered and unreceived, findable
  // only by typing their number (measured 2026-08-27). Rendering is paged per
  // section instead, and the page says what it is holding back.
  const staged = useMemo(
    () => (stageFilter === 'all' ? scoped : scoped.filter((g) => dealStage(g) === stageFilter)),
    [scoped, stageFilter]);
  // "Waiting for …" (2026-12-08, with the Progress tab retired): the board's
  // columns answered "how many orders are waiting for the balance / the docs /
  // the PIB". The same question, asked of the journey strip: the step each
  // deal is waiting for is its journey's `current` (the slowest live PO's).
  const nextStepOf = useCallback((g: DealGroup): StepId | null => {
    return nextStepId(journeyOfDeal(g));
  }, [journeyOfDeal]);
  const stepCounts = useMemo(() => {
    const m = new Map<StepId, number>();
    for (const g of staged) { const s = nextStepOf(g); if (s) m.set(s, (m.get(s) ?? 0) + 1); }
    return m;
  }, [staged, nextStepOf]);
  const filtered = useMemo(
    () => (stepFilter ? staged.filter((g) => nextStepOf(g) === stepFilter) : staged),
    [staged, stepFilter, nextStepOf]);
  // The list is sectioned by VENDOR, like the sections of an EPC proposal
  // (owner, 2026-10-24): each supplier's deals together, newest first, and the
  // vendor with the newest deal on top. A stage chip narrows the deals inside.
  const vendorSections = useMemo(() => groupByVendor(filtered), [filtered]);
  /** On the way, an opened row: each PO's goods, in the PO's own line order. */
  const boardItemsOf = useCallback((poId: string) => [...(linesByPo.get(poId) ?? [])]
    .sort((a, b) => (Number(a.sort_order ?? 1e9) - Number(b.sort_order ?? 1e9)))
    .map((l) => ({ name: compNameById.get(String(l.component_id)) || l.supplier_description || '—', qty: Number(l.quantity) || 0 })),
  [linesByPo, compNameById]);
  /** On the way: the moving shipments of the deals the filters leave (search, supplier, step…). */
  const movingShipments = useMemo(() => (shipping ? filtered.flatMap(shipmentsOf).filter(isMoving) : []),
    [shipping, filtered, shipmentsOf, isMoving]);

  // The three figures that used to be big cards on the By Vendor page. They
  // read off `filtered`, so they describe exactly the rows on screen — pick a
  // vendor and they become that vendor's position, with no page to switch to.
  // Paid is derived, never stored: ordered − outstanding. Two numbers that must
  // agree should never be two sources.
  const money = useMemo(() => {
    let ordered = 0, outstanding = 0;
    for (const g of filtered) { ordered += g.totalIdr; outstanding += g.outstandingIdr; }
    return { ordered, outstanding, paid: ordered - outstanding };
  }, [filtered]);

  // Deep-linked search (e.g. a PO number from the global palette): when it
  // resolves to exactly one deal, open its card automatically
  const autoExpandedRef = useRef(false);
  useEffect(() => {
    if (autoExpandedRef.current || !initialSearch || !search) return;
    if (filtered.length === 1) {
      setExpandedKey(filtered[0].key);
      autoExpandedRef.current = true;
    }
  }, [filtered, initialSearch, search]);

  // ── By-vendor stats ───────────────────────────────────────────────────────
  const vendorStats = useMemo(() => {
    const map: Record<string, {
      supplier: Supplier;
      dealCount: number;
      openQuotes: number;
      outstandingIdr: number;
      totalIdr: number;
      lastDate: string;
    }> = {};
    for (const g of allGroups) {
      if (!g.supplier) continue;
      const id = String(g.supplier.supplier_id);
      if (!map[id]) map[id] = { supplier: g.supplier, dealCount: 0, openQuotes: 0, outstandingIdr: 0, totalIdr: 0, lastDate: '' };
      map[id].dealCount++;
      if (g.quoteStatus === 'Open' || (!g.quoteStatus && g.quotes.length > 0)) map[id].openQuotes++;
      map[id].outstandingIdr += g.outstandingIdr;
      map[id].totalIdr += g.totalIdr;
      if (!map[id].lastDate || g.latestDate > map[id].lastDate) map[id].lastDate = g.latestDate;
    }
    return Object.values(map).sort((a, b) => b.outstandingIdr - a.outstandingIdr || b.dealCount - a.dealCount);
  }, [allGroups]);

  // ── By-company stats ──────────────────────────────────────────────────────
  const companyStats = useMemo(() => {
    const map: Record<string, { company: Company; dealCount: number; openQuotes: number }> = {};
    for (const g of allGroups) {
      if (!g.company) continue;
      const id = String(g.company.company_id);
      if (!map[id]) map[id] = { company: g.company, dealCount: 0, openQuotes: 0 };
      map[id].dealCount++;
      if (g.quoteStatus === 'Open' || (!g.quoteStatus && g.quotes.length > 0)) map[id].openQuotes++;
    }
    return Object.values(map).sort((a, b) => b.dealCount - a.dealCount);
  }, [allGroups]);

  // ── Detail renderer ───────────────────────────────────────────────────────

  const renderDetail = (g: DealGroup) => {
    const gQuoteItems = quoteItems.filter((i) => g.quotes.some((q) => String(q.quote_id) === String(i.quote_id)));
    const gPoItems    = poItems.filter((i) => g.pos.some((p) => String(p.po_id) === String(i.po_id)));
    const gPoCosts    = poCosts.filter((c) => g.pos.some((p) => String(p.po_id) === String(c.po_id)));

    const targetQuote = g.quotes.find((q) => q.status === 'Accepted')
                     ?? g.quotes.find((q) => q.status === 'Open' || !q.status)
                     ?? g.quotes[0];
    const hasLinkedPO = g.pos.length > 0;
    const showCreatePO = onCreatePO && targetQuote && !hasLinkedPO;

    const hasBoth = g.quotes.length > 0 && g.pos.length > 0;

    // A record is safe to hard-delete only with no payments and no goods
    // received; received POs carry that state in their status. The whole deal
    // is deletable when every PO is (a quote-only deal has none to block it).
    const poDeletable = (p: PurchaseOrder) =>
      !inGroup('purchase_order', 'received', p.status) &&
      !gPoCosts.some((c) => String(c.po_id) === String(p.po_id));
    const dealDeletable = g.pos.every(poDeletable);
    const dealKey = `deal:${g.key}`;
    const dealArmed = confirmDelete === dealKey;

    // The journey on top (owner, 2026-12-08): one strip per live PO, the PO
    // number above it when the deal has more than one; a quote-only deal shows
    // how far a quote gets.
    const livePos = g.pos.filter((p) => !isVoidPo(p.status));
    const canTick = !!onUpdatePo && canEditShipments;
    const journeys = livePos.length
      ? livePos.map((p) => ({ p, j: journeyOfPo(p) }))
      : !g.pos.length && g.quotes.length ? [{ p: null, j: quoteJourney(g.piNumber ?? g.quotes[0]?.pi_number ?? null) }] : [];

    return (
      <div className="mt-3 pt-3 border-t border-slate-700/40">
        {journeys.length > 0 && (
          <div className="mb-4 space-y-2">
            {journeys.map(({ p, j }) => (
              <JourneyStepper key={p ? String(p.po_id) : 'quote'} j={j}
                title={p && livePos.length > 1 ? (p.po_number ?? `PO#${p.po_id}`) : null}
                ticks={p ? {
                  ci_received_at: Boolean(p.ci_received_at), pl_received_at: Boolean(p.pl_received_at),
                  docs_checked_at: Boolean(p.docs_checked_at), hard_copy_received_at: Boolean(p.hard_copy_received_at),
                } : undefined}
                onTick={p && canTick ? (field, on) => { void tickPo(p, field, on); } : undefined}
                action={(() => {
                  // The Progress board's next money step, by its own rule
                  // (poProgress nextAction): Log DP / Log balance / Log PIB / OPS.
                  if (!p || !onPayments || !canTick) return null;
                  const pc = gPoCosts.filter((c) => String(c.po_id) === String(p.po_id));
                  const next = nextAction(milestonesReached(p, pc), p);
                  return next?.action ? { label: next.action.label, onClick: () => onPayments(String(p.po_id)) } : null;
                })()}
                busy={p && tickBusy?.startsWith(`${p.po_id}:`) ? tickBusy.split(':')[1] as TickField : null} />
            ))}
          </div>
        )}
        {/* Quote + PO sit side-by-side only on wide screens; on phones/tablets
            they stack so the dense fields aren't crushed into half-width columns */}
        <div className={hasBoth ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-3 items-start' : 'space-y-5'}>

        {/* ── Quote section ── */}
        {g.quotes.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-2">
              Quote{g.quotes.length > 1 ? `s (${g.quotes.length})` : ''}
            </p>
            <div className="space-y-3">
              {g.quotes.map((qt) => {
                const qKey  = String(qt.quote_id);
                const items = applyLineOrder(`quote:${qKey}`,
                  quoteItems.filter((i) => String(i.quote_id) === qKey),
                  (i) => String(i.quote_line_id));
                // Only worth a handle when there is something to reorder and
                // somewhere to save it.
                const canDragQuote = !!onReorderQuoteLineItems && items.length > 1;
                const sup   = suppliers.find((s) => s.supplier_id === qt.supplier_id);
                const co    = companies.find((c) => c.company_id === qt.company_id);
                // Quote replacement lineage (mirrors the PO cards).
                const qReplacesId  = (qt as any).replaces_quote_id;
                const qRevisionOf  = qReplacesId ? quotes.find((x) => String(x.quote_id) === String(qReplacesId)) : null;
                const qSupersededBy = quotes.filter((x) => String((x as any).replaces_quote_id ?? '') === qKey);
                const qLabel = (q: any) => q.pi_number || `Q#${q.quote_id}`;
                return (
                  <div key={qKey} className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2">
                    {/* Quote meta */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5 text-xs">
                      {/* The PI number IS the quote's reference — copyable here
                          so it can be pasted into an email without retyping. */}
                      {(qt.pi_number || onUpdateQuote) && (
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">PI #</p>
                          {editingPi === qKey ? (
                            <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                              <input autoFocus value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Escape') setEditingPi(null); if (e.key === 'Enter') (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); }}
                                placeholder="PI / quote reference" className="w-40 text-xs rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none" />
                              <button disabled={renameBusy} title="Save — also renames the PI on this deal's POs"
                                onClick={async (e) => { e.stopPropagation(); const v = renameDraft.trim(); if (v !== (qt.pi_number ?? '') && onUpdateQuote) { setRenameBusy(true); try { await onUpdateQuote(qKey, { pi_number: v || null }); } finally { setRenameBusy(false); } } setEditingPi(null); }}
                                className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                              <button onClick={(e) => { e.stopPropagation(); setEditingPi(null); }} className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                            </div>
                          ) : (
                            <p className="text-slate-300 mt-0.5 inline-flex items-center gap-1">
                              {onUpdateQuote ? (
                                <button onClick={(e) => { e.stopPropagation(); setEditingPoNumber(null); setRenameDraft(qt.pi_number ?? ''); setEditingPi(qKey); }}
                                  className="font-mono hover:text-sky-300 transition-colors text-left" title="Click to rename this PI / quote reference (updates its POs too)">
                                  {qt.pi_number || <span className="text-slate-600 italic font-sans">Set PI #…</span>}
                                </button>
                              ) : <span className="font-mono">{qt.pi_number}</span>}
                              {qt.pi_number && <CopyBtn text={qt.pi_number} />}
                            </p>
                          )}
                        </div>
                      )}
                      {/* The DATE is editable in place.
                          A supplier who revises a quote often reissues it under
                          the SAME PI number and only moves the date, so the
                          fast path is to retype the date here rather than
                          create a replacement quote. Anything more than a date
                          change still belongs on a new quote, linked with
                          "replaces a quote" below — this does not replace that,
                          it just stops a date edit from needing it. */}
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Date</p>
                        {editingDate === qKey ? (
                          <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                            <input autoFocus type="date" value={dateDraft} onChange={(e) => setDateDraft(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Escape') setEditingDate(null); if (e.key === 'Enter') (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); }}
                              className="text-xs rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none" />
                            <button disabled={renameBusy} title="Save the quote date"
                              onClick={async (e) => {
                                e.stopPropagation();
                                const v = dateDraft.trim();
                                if (v && v !== (qt.quote_date ?? '') && onUpdateQuote) {
                                  setRenameBusy(true);
                                  try { await onUpdateQuote(qKey, { quote_date: v }); } finally { setRenameBusy(false); }
                                }
                                setEditingDate(null);
                              }}
                              className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                            <button onClick={(e) => { e.stopPropagation(); setEditingDate(null); }} className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                          </div>
                        ) : onUpdateQuote ? (
                          <button onClick={(e) => { e.stopPropagation(); setDateDraft(qt.quote_date ?? ''); setEditingDate(qKey); }}
                            className="text-slate-300 mt-0.5 hover:text-sky-300 transition-colors text-left"
                            title="Click to change the quote date — for a supplier who reissues under the same PI number">
                            {qt.quote_date || <span className="text-slate-600 italic">Set date…</span>}
                          </button>
                        ) : (
                          <p className="text-slate-300 mt-0.5">{qt.quote_date}</p>
                        )}
                      </div>
                      {/* Supplier, buyer and currency are said ONCE: on the PO
                          card beside this one when the deal has a PO (where they
                          can be edited), here when it is still only a quote. The
                          total carries its currency code either way. */}
                      {[
                        { label: 'Supplier',  value: hasBoth ? null : sup?.supplier_name },
                        { label: 'Currency',  value: hasBoth || (qt.total_value != null && Number(qt.total_value) > 0) || items.length > 0 ? null : qt.currency },
                        { label: 'Lead Time', value: qt.estimated_lead_time_days },
                        { label: 'To',        value: hasBoth ? null : co?.legal_name },
                        // Document total first (it may include freight); items sum only
                        // when no total was stored — same basis as the PO card.
                        { label: 'Total',     value: qt.total_value != null && Number(qt.total_value) > 0 ? fmtCcy(Number(qt.total_value), qt.currency) : items.length > 0 ? fmtCcy(items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_price), 0), qt.currency) : null },
                      ].map(({ label, value }) => value ? (
                        <div key={label}>
                          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{label}</p>
                          <p className="text-slate-300 mt-0.5">{value}</p>
                        </div>
                      ) : null)}
                    </div>

                    {/* Where it came from — editable in place, for quotes entered before the fields existed */}
                    {editingSource === qKey && onUpdateQuote ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]" onClick={(e) => e.stopPropagation()}>
                        <span className="text-slate-500">{t('Source')}</span>
                        <select value={sourceDraft.source_channel ?? ''} onChange={(e) => setSourceDraft((d) => ({ ...d, source_channel: e.target.value }))}
                          className="rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none">
                          <option value="">—</option>
                          {SOURCE_CHANNELS.map((c) => <option key={c.value} value={c.value}>{t(c.label)}</option>)}
                        </select>
                        <input type="datetime-local" value={sourceDraft.source_at ?? ''} onChange={(e) => setSourceDraft((d) => ({ ...d, source_at: e.target.value }))}
                          className="rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none [&::-webkit-calendar-picker-indicator]:invert" />
                        <input value={sourceDraft.source_contact ?? ''} placeholder={t('Supplier contact')} onChange={(e) => setSourceDraft((d) => ({ ...d, source_contact: e.target.value }))}
                          className="w-28 rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none" />
                        <input value={sourceDraft.received_by ?? ''} placeholder={t('Our contact')} onChange={(e) => setSourceDraft((d) => ({ ...d, received_by: e.target.value }))}
                          className="w-28 rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none" />
                        <button disabled={renameBusy} onClick={async () => { setRenameBusy(true); try { await onUpdateQuote(qKey, sourceFieldsFromForm(sourceDraft)); } finally { setRenameBusy(false); setEditingSource(null); } }}
                          className="text-emerald-400 hover:text-emerald-300 font-semibold disabled:opacity-40">{t('Save')}</button>
                        <button onClick={() => setEditingSource(null)} className="text-slate-500 hover:text-slate-300">✕</button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <SourceLine s={qt} />
                        {onUpdateQuote && (
                          <button onClick={(e) => { e.stopPropagation(); const x = qt; setSourceDraft({ source_channel: x.source_channel ?? '', source_at: isoToLocalInput(x.source_at), source_contact: x.source_contact ?? '', received_by: x.received_by ?? '' }); setEditingSource(qKey); }}
                            className="text-slate-500 hover:text-sky-300 transition-colors">
                            {qt.source_channel ? t('Edit source') : t('+ Where did this quote come from?')}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Replacement lineage + one-click "this quote replaces that one" */}
                    {(qRevisionOf || qSupersededBy.length > 0 || onUpdateQuote) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" onClick={(e) => e.stopPropagation()}>
                        {editingQuoteReplaces === qKey && onUpdateQuote ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-slate-500">Replaces</span>
                            <select autoFocus defaultValue={qReplacesId ?? ''} disabled={renameBusy}
                              onChange={async (e) => { const val = e.target.value || null; setRenameBusy(true); try { await onUpdateQuote(qKey, { replaces_quote_id: val }); } finally { setRenameBusy(false); setEditingQuoteReplaces(null); } }}
                              className="text-[11px] rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none max-w-[220px]">
                              <option value="">— replaces nothing —</option>
                              {quotes.filter((x) => String(x.quote_id) !== qKey).map((x) => (
                                <option key={x.quote_id} value={x.quote_id}>{qLabel(x)}{x.quote_date ? ` · ${x.quote_date}` : ''}</option>
                              ))}
                            </select>
                            <button onClick={(e) => { e.stopPropagation(); setEditingQuoteReplaces(null); }} className="text-slate-500 hover:text-slate-300">✕</button>
                          </span>
                        ) : editingQuoteReplacedBy === qKey && onUpdateQuote ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-slate-500">Replaced by</span>
                            <select autoFocus defaultValue="" disabled={renameBusy}
                              onChange={async (e) => {
                                const successor = e.target.value;
                                if (!successor) { setEditingQuoteReplacedBy(null); return; }
                                setRenameBusy(true);
                                // Written on the SUCCESSOR; the handler also marks THIS quote Replaced.
                                try { await onUpdateQuote(successor, { replaces_quote_id: qKey }); } finally { setRenameBusy(false); setEditingQuoteReplacedBy(null); }
                              }}
                              className="text-[11px] rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none max-w-[220px]">
                              <option value="">— pick the newer quote —</option>
                              {quotes.filter((x) => String(x.quote_id) !== qKey).map((x) => (
                                <option key={x.quote_id} value={x.quote_id}>{qLabel(x)}{x.quote_date ? ` · ${x.quote_date}` : ''}</option>
                              ))}
                            </select>
                            <button onClick={(e) => { e.stopPropagation(); setEditingQuoteReplacedBy(null); }} className="text-slate-500 hover:text-slate-300">✕</button>
                          </span>
                        ) : (
                          <>
                            {qRevisionOf && <span className="text-slate-500">↩ Revision of <span className="text-slate-300 font-medium">{qLabel(qRevisionOf)}</span></span>}
                            {qSupersededBy.length > 0 && <span className="text-amber-400/90">⤷ Replaced by <span className="font-medium">{qSupersededBy.map(qLabel).join(', ')}</span></span>}
                            {onUpdateQuote && (
                              <button onClick={(e) => { e.stopPropagation(); setEditingQuoteReplaces(qKey); }}
                                className="text-slate-500 hover:text-sky-300 underline underline-offset-2"
                                title="Mark this quote as replacing an earlier one — the old quote is set to Replaced and linked">
                                {qRevisionOf ? t('Change') : <>+ {t('Replaces a quote')}</>}
                              </button>
                            )}
                            {onUpdateQuote && qSupersededBy.length === 0 && (
                              <button onClick={(e) => { e.stopPropagation(); setEditingQuoteReplacedBy(qKey); }}
                                className="text-slate-500 hover:text-amber-300 underline underline-offset-2"
                                title="Mark this quote as superseded — pick the newer quote that replaces it; this one is set to Replaced and linked">
                                + {t('Replaced by…')}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* Quote document link */}
                    {qt.document_url && (
                      <div>
                        <a
                          href={qt.document_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 text-[11px] text-sky-400 hover:text-sky-300 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                          </svg>
                          Quote Document
                        </a>
                      </div>
                    )}

                    {/* Quote status selector */}
                    {onQuoteStatusChange && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={qt.status ?? ''}
                          disabled={updatingQuote === qKey}
                          onClick={(e) => e.stopPropagation()}
                          onChange={async (e) => {
                            e.stopPropagation();
                            setUpdatingQuote(qKey);
                            try { await onQuoteStatusChange(qKey, e.target.value); } finally { setUpdatingQuote(null); }
                          }}
                          className={`flex-1 text-[11px] font-semibold rounded-lg px-2 py-1 border bg-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500/40 cursor-pointer disabled:opacity-60 ${quoteBadge(qt.status)}`}
                        >
                          <StatusOptions lifecycle="price_quote" current={qt.status} t={t} />
                        </select>
                        {updatingQuote === qKey && <span className="text-[10px] text-slate-500 animate-pulse">saving…</span>}
                      </div>
                    )}

                    {/* Quote line items — hidden when side-by-side comparison is shown */}
                    {!hasBoth && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-slate-700/60">
                              {canDragQuote && <th className="w-5" />}
                              <th className="text-left py-1.5 pr-4 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Component</th>
                              <th className="text-right py-1.5 pr-4 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Qty</th>
                              <th className="text-right py-1.5 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Unit / Total</th>
                              <th className="w-16" />
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((item) => {
                              const comp = components.find((c) => c.component_id === item.component_id);
                              const lineTotal = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
                              const isEditingComp = editingItem?.type === 'quote' && editingItem.id === item.quote_line_id;
                              const isEditingLine = editingLine?.mode === 'edit' && editingLine.type === 'quote' && editingLine.id === item.quote_line_id && editingLine.rowIdx === -1;
                              const dragKey = `quote|${qKey}|${item.quote_line_id}`;
                              const canThis = canDragQuote;
                              return (
                                <tr key={item.quote_line_id} data-drag-row
                                  {...(canThis ? drag.rowProps(dragKey) : {})}
                                  className={`border-b border-slate-800/40 last:border-0 group ${REORDER_ROW} ${isEditingLine ? 'bg-sky-500/5' : ''} ${canThis ? drag.lineAt(dragKey, { table: true }) : ''} ${drag.dragKey === dragKey ? DRAGGING_ROW : ''}`}>
                                  {/* Drag handle — grab area only, so text in the
                                      cells stays selectable and copyable. */}
                                  {canThis && (
                                    <td className="py-2 pr-1 align-top w-5">
                                      <span
                                        {...drag.handleProps(dragKey, { rowImage: true })}
                                        title="Drag to reorder this quote's lines"
                                        className="inline-flex cursor-grab active:cursor-grabbing text-slate-700 group-hover:text-slate-500 hover:!text-sky-400 transition-colors"
                                      >
                                        {GRIP}
                                      </span>
                                    </td>
                                  )}
                                  {/* Component */}
                                  <td className="py-2 pr-4">
                                    {isEditingComp ? (
                                      <div className="flex items-center gap-1.5">
                                        <div className="flex-1 min-w-0"><ComponentCombobox components={components} onSelect={(cid) => handleReassign('quote', item.quote_line_id, cid)} onCancel={() => setEditingItem(null)} /></div>
                                        {editingSaving && <span className="text-[10px] text-slate-500 flex-shrink-0">saving…</span>}
                                      </div>
                                    ) : isEditingLine && editingLine?.showCompSearch ? (
                                      <ComponentCombobox components={components} onSelect={(cid) => setEditingLine((prev) => prev && { ...prev, componentId: cid, showCompSearch: false })} onCancel={() => setEditingLine((prev) => prev && { ...prev, showCompSearch: false })} />
                                    ) : (
                                      <div className="min-w-0">
                                        <p className="font-semibold text-white leading-tight">
                                          <CopyText text={comp?.supplier_model ?? ''}>{comp?.supplier_model ?? <span className="text-slate-600 italic">unlinked</span>}</CopyText>
                                        </p>
                                        {comp?.internal_description && (
                                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-xs">
                                            <CopyText text={comp.internal_description}>{comp.internal_description}</CopyText>
                                          </p>
                                        )}
                                        <ReasonChip l={item} nameOf={reasonNameOf} className="mt-0.5" />
                                        {isEditingLine && <button onMouseDown={(e) => { e.preventDefault(); setEditingLine((prev) => prev && { ...prev, showCompSearch: true }); }} className="text-[10px] text-sky-400 hover:text-sky-300 transition-colors">{t('Change product')}</button>}
                                      </div>
                                    )}
                                  </td>
                                  {/* Qty */}
                                  <td className="py-2 pr-4 text-right tabular-nums">
                                    {isEditingLine ? (
                                      <input type="number" value={editingLine!.qty} onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400" />
                                    ) : <span className="text-slate-300">{Number(item.quantity).toLocaleString()}</span>}
                                  </td>
                                  {/* Unit / Total */}
                                  <td className="py-2 text-right">
                                    {isEditingLine ? (
                                      <div className="flex items-center justify-end gap-1">
                                        <input type="number" value={editingLine!.price} onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400" />
                                        <button onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }} disabled={editingLine!.saving} title="Save" className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                                        <button onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }} title="Cancel" className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                                      </div>
                                    ) : (
                                      <div>
                                        <p className="text-slate-300 tabular-nums">{fmtCcy(Number(item.unit_price), item.currency)}</p>
                                        <p className="font-semibold text-white tabular-nums">{fmtCcy(lineTotal, item.currency)}</p>
                                      </div>
                                    )}
                                  </td>
                                  {/* Actions column — all icons together, reveal on hover */}
                                  <td className="py-2 pl-2 text-right">
                                    {!isEditingLine && !isEditingComp && (
                                      <div className="[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:opacity-100 flex items-center justify-end gap-0.5 transition-opacity">
                                        {onUpdateQuoteItem && (
                                          <button onClick={() => setEditingItem({ type: 'quote', id: item.quote_line_id })} title="Re-assign product" className="p-1 text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg></button>
                                        )}
                                        {onUpdateQuoteLineItem && (
                                          <button onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'edit', type: 'quote', id: item.quote_line_id, rowIdx: -1, targetId: 0, currency: item.currency, componentId: item.component_id ?? null, showCompSearch: false, qty: String(item.quantity), price: String(item.unit_price), saving: false }); }} title="Edit qty & price" className="p-1 text-slate-500 hover:text-sky-400 hover:bg-sky-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>
                                        )}
                                        {onDeleteQuoteLineItem && (
                                          <button onClick={async (e) => { e.stopPropagation(); if (!window.confirm('Delete this quote line item?')) return; await onDeleteQuoteLineItem(item.quote_line_id); }} title="Delete" className="p-1 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                            {/* New quote item row */}
                            {editingLine?.mode === 'add' && editingLine.type === 'quote' && editingLine.rowIdx === -2 && (() => {
                              const displayComp = editingLine.componentId ? components.find((c) => c.component_id === editingLine.componentId) : null;
                              return (
                                <tr className="border-b border-slate-800/40 bg-sky-500/5">
                                  {canDragQuote && <td className="w-5" />}
                                  <td className="py-2 pr-4">
                                    {editingLine.showCompSearch ? (
                                      <ComponentCombobox components={components} onSelect={(cid) => setEditingLine((prev) => prev && { ...prev, componentId: cid, showCompSearch: false })} onCancel={() => setEditingLine((prev) => prev && { ...prev, showCompSearch: false })} />
                                    ) : (
                                      <button className="text-left w-full" onMouseDown={(e) => { e.preventDefault(); setEditingLine((prev) => prev && { ...prev, showCompSearch: true }); }}>
                                        {displayComp ? (
                                          <div><p className="font-semibold text-white leading-tight">{displayComp.supplier_model}</p>{displayComp.internal_description && <p className="text-[11px] text-slate-500 truncate">{displayComp.internal_description}</p>}</div>
                                        ) : <span className="text-slate-500 italic text-xs">Select product…</span>}
                                      </button>
                                    )}
                                  </td>
                                  <td className="py-2 pr-4 text-right"><input type="number" value={editingLine.qty} onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} placeholder="Qty" className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400" /></td>
                                  <td className="py-2 text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      <input type="number" value={editingLine.price} onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} placeholder="Unit price" className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400" />
                                      <button onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }} disabled={editingLine.saving} title="Save" className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                                      <button onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }} title="Cancel" className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                                    </div>
                                  </td>
                                  <td />
                                </tr>
                              );
                            })()}
                          </tbody>
                        </table>
                        {reordering === `quote:${qKey}` && (
                          <p className="mt-1.5 text-[10px] text-slate-500">Saving order…</p>
                        )}
                        {!editingLine && onAddQuoteLineItem && (
                          <div className="mt-2">
                            <button onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'add', type: 'quote', id: 0, rowIdx: -2, targetId: qt.quote_id, currency: qt.currency, componentId: null, showCompSearch: true, qty: '', price: '', saving: false }); }} className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-400 hover:text-sky-300 px-2 py-1 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 rounded-lg transition-colors">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                              {t('Add item')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Create PO CTA */}
            {showCreatePO && (
              <button
                onClick={(e) => { e.stopPropagation(); onCreatePO(String(targetQuote.quote_id)); }}
                className="mt-2 w-full text-left px-3 py-2 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 text-violet-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-2"
              >
                <span>{t('Create PO from this quote')} →</span>
              </button>
            )}
          </div>
        )}

        {/* ── PO section ── */}
        {g.pos.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-2">
              Purchase Order{g.pos.length > 1 ? `s (${g.pos.length})` : ''}
            </p>
            <div className="space-y-3">
              {g.pos.map((po) => {
                const pKey    = String(po.po_id);
                const items   = applyLineOrder(`po:${pKey}`,
                  poItems.filter((i) => String(i.po_id) === pKey),
                  (i) => String(i.po_line_item_id));
                const canDragPo = !!onReorderPoLineItems && items.length > 1;
                const costs   = poCosts.filter((c) => String(c.po_id) === pKey);
                const princ   = costs.filter((c) => PRINCIPAL_CATS.has(c.cost_category));
                const fees    = costs.filter((c) => BANK_FEE_CATS.has(c.cost_category));
                const taxes   = costs.filter((c) => TAX_CATS.has(c.cost_category));
                const landed  = costs.filter((c) => !PRINCIPAL_CATS.has(c.cost_category) && !BANK_FEE_CATS.has(c.cost_category) && !TAX_CATS.has(c.cost_category));
                const poTotalIdr     = Number(po.total_value || 0) * (po.currency === 'IDR' ? 1 : (Number(po.exchange_rate) || 1));
                const princPay = princ;   // overpayment_credit counts, signed (PRINCIPAL_CATS, 2026-11-16)
                // Actual IDR paid — uses cost-level rate when available, else PO rate
                const paidIdr  = princPay.reduce((s, c) => {
                  if (c.currency === 'IDR') return s + Number(c.amount);
                  const rate = Number(c.exchange_rate) || Number(po.exchange_rate) || 1;
                  return s + Number(c.amount) * rate;
                }, 0);

                // Foreign obligation tracking (rate-agnostic: obligation = units, not IDR)
                const foreignPaid    = po.currency !== 'IDR'
                  ? princPay.filter((c) => c.currency === po.currency).reduce((s, c) => s + Number(c.amount), 0)
                  : 0;
                const paidInPoCurrency = po.currency !== 'IDR' && foreignPaid > 0;
                const foreignTotal       = paidInPoCurrency ? (Number(po.total_value) || 0) : 0;
                const foreignRemaining         = paidInPoCurrency ? Math.max(0, foreignTotal - foreignPaid) : 0;
                const foreignObligationMet    = paidInPoCurrency && foreignRemaining < 0.005;

                // Progress % — track in original currency when possible
                const pct = paidInPoCurrency && foreignTotal > 0
                  ? Math.min(100, (foreignPaid / foreignTotal) * 100)
                  : poTotalIdr > 0 ? Math.min(100, (paidIdr / poTotalIdr) * 100) : 0;

                // What to show as "outstanding obligation"
                const outIdr       = foreignObligationMet ? 0 : Math.max(0, poTotalIdr - paidIdr);
                // FX variance: only meaningful when obligation met (rate diff, not missing payment)
                const fxVariance   = foreignObligationMet ? paidIdr - poTotalIdr : 0;
                const hasFxVariance = foreignObligationMet && Math.abs(fxVariance) >= 1;

                // Total cash out = every cost converted to IDR at actual rate
                const toIdrLocal = (c: typeof costs[number]) => {
                  if (c.currency === 'IDR') return Number(c.amount);
                  return Number(c.amount) * (Number(c.exchange_rate) || Number(po.exchange_rate) || 1);
                };
                const totalCashOutIdr        = costs.reduce((s, c) => s + toIdrLocal(c), 0);
                const totalCashOutExclTaxIdr = costs.filter((c) => !TAX_CATS.has(c.cost_category)).reduce((s, c) => s + toIdrLocal(c), 0);

                // ── Lead time (computed once per PO, shared across all line items) ──
                const ltRecDate = po.status === 'Fully Received' && po.actual_received_date
                  ? new Date(po.actual_received_date) : null;
                const ltDiff = (d: string) => ltRecDate
                  ? Math.round((ltRecDate.getTime() - new Date(d).getTime()) / 86_400_000) : null;
                const ltPo = ltRecDate && po.po_date ? ltDiff(po.po_date) : null;
                const ltQuote = (() => {
                  const q = quotes.find((q) => String(q.quote_id) === String(po.quote_id));
                  return ltRecDate && q?.quote_date ? ltDiff(q.quote_date) : null;
                })();
                const ltFirstPay = costs.filter((c) => c.payment_date != null)
                  .sort((a, b) => (a.payment_date! < b.payment_date! ? -1 : 1))[0];
                const ltPayment = ltRecDate && ltFirstPay?.payment_date ? ltDiff(ltFirstPay.payment_date) : null;

                // Replacement lineage: this PO may revise an earlier one, or have
                // been superseded by later one(s). Resolve across ALL POs (not just
                // this group) so a supersede that changed the PI still links.
                const replacesId = (po as any).replaces_po_id;
                const revisionOf = replacesId ? pos.find((p) => String(p.po_id) === String(replacesId)) : null;
                const supersededBy = pos.filter((p) => String((p as any).replaces_po_id ?? '') === String(po.po_id));

                return (
                  <div key={pKey} className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2">
                    {/* PO meta */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5 text-xs">
                      {(po.po_number || onUpdatePo) && (
                        <div key="PO #">
                          <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">PO #</p>
                          {editingPoNumber === pKey ? (
                            <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                              <input autoFocus value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Escape') setEditingPoNumber(null); if (e.key === 'Enter') (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); }}
                                placeholder="PO number" className="w-28 text-xs rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none" />
                              <button disabled={renameBusy} title="Save"
                                onClick={async (e) => { e.stopPropagation(); const v = renameDraft.trim(); if (v && v !== po.po_number && onUpdatePo) { setRenameBusy(true); try { await onUpdatePo(pKey, { po_number: v }); } finally { setRenameBusy(false); } } setEditingPoNumber(null); }}
                                className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                              <button onClick={(e) => { e.stopPropagation(); setEditingPoNumber(null); }} className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 mt-0.5">
                              {onUpdatePo ? (
                                <button onClick={(e) => { e.stopPropagation(); setEditingPi(null); setRenameDraft(po.po_number ?? ''); setEditingPoNumber(pKey); }}
                                  className="text-slate-300 hover:text-sky-300 transition-colors text-left" title="Click to rename the PO number">
                                  {po.po_number || <span className="text-slate-600 italic">Set PO #…</span>}
                                </button>
                              ) : <p className="text-slate-300">{po.po_number}</p>}
                              {po.po_number && <CopyBtn text={po.po_number} />}
                            </div>
                          )}
                        </div>
                      )}
                      {(revisionOf || supersededBy.length > 0) && (
                        <div key="lineage" className="col-span-2 sm:col-span-4 -mt-0.5">
                          {revisionOf && (
                            <p className="text-[11px] text-slate-500">
                              ↩ Revision of <span className="text-slate-300 font-medium">{revisionOf.po_number}</span>
                            </p>
                          )}
                          {supersededBy.length > 0 && (
                            <p className="text-[11px] text-amber-400/90">
                              ⤷ Replaced by <span className="font-medium">{supersededBy.map((p) => p.po_number).filter(Boolean).join(', ')}</span>
                            </p>
                          )}
                        </div>
                      )}
                      {[
                        { label: 'PO Date',      value: po.po_date },
                        { label: 'PI Date',      value: po.pi_date },
                        { label: 'Incoterms',    value: po.incoterms },
                        { label: 'Est. Delivery',value: po.estimated_delivery_date },
                        // The value line below carries the currency code
                        { label: 'Currency',     value: (items.length > 0 || po.total_value) ? null : po.currency },
                        { label: 'Ship Via',     value: po.method_of_shipment },
                      ].map(({ label, value }) => value ? (
                        <div key={label}>
                          <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">{label}</p>
                          <p className="text-slate-300 mt-0.5">{value}</p>
                        </div>
                      ) : null)}

                      {/* Editable supplier */}
                      {onUpdatePo && (() => {
                        const linkedSupplier = po.quote_id
                          ? suppliers.find((s) => s.supplier_id === quotes.find((q) => String(q.quote_id) === String(po.quote_id))?.supplier_id)
                          : null;
                        const currentSupplier = linkedSupplier ?? suppliers.find((s) => s.supplier_id === po.supplier_id) ?? null;
                        return (
                          <div>
                            <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Supplier</p>
                            {editingPoSupplier === pKey ? (
                              <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                                <select
                                  autoFocus
                                  defaultValue={po.supplier_id ?? ''}
                                  onChange={async (e) => {
                                    const val = e.target.value || null;
                                    if (onUpdatePo) { setUpdatingPo(pKey); try { await onUpdatePo(pKey, { supplier_id: val ?? undefined }); } finally { setUpdatingPo(null); } }
                                    setEditingPoSupplier(null);
                                  }}
                                  className="flex-1 text-[11px] rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none"
                                >
                                  <option value="">— none —</option>
                                  {suppliers.map((s) => (
                                    <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>
                                  ))}
                                </select>
                                <button onClick={(e) => { e.stopPropagation(); setEditingPoSupplier(null); }} className="text-slate-500 hover:text-slate-300 text-[10px]">✕</button>
                              </div>
                            ) : (
                              <button
                                onClick={(e) => { e.stopPropagation(); setEditingPoSupplier(pKey); }}
                                className="text-slate-300 mt-0.5 text-xs hover:text-sky-300 transition-colors text-left"
                                title="Click to set supplier"
                              >
                                {currentSupplier?.supplier_name ?? <span className="text-slate-600 italic">Set supplier…</span>}
                                {linkedSupplier && <span className="text-slate-600 text-[10px] ml-1">(via quote)</span>}
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {/* Editable addressed to (company) */}
                      {onUpdatePo && (() => {
                        const linkedCompany = po.quote_id
                          ? companies.find((c) => c.company_id === quotes.find((q) => String(q.quote_id) === String(po.quote_id))?.company_id)
                          : null;
                        const currentCompany = linkedCompany ?? companies.find((c) => c.company_id === po.company_id) ?? null;
                        return (
                          <div>
                            <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Addressed To</p>
                            {editingPoCompany === pKey ? (
                              <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                                <select
                                  autoFocus
                                  defaultValue={po.company_id ?? ''}
                                  onChange={async (e) => {
                                    const val = e.target.value || null;
                                    if (onUpdatePo) { setUpdatingPo(pKey); try { await onUpdatePo(pKey, { company_id: val ?? undefined }); } finally { setUpdatingPo(null); } }
                                    setEditingPoCompany(null);
                                  }}
                                  className="flex-1 text-[11px] rounded px-1.5 py-0.5 bg-slate-900 border border-sky-500/40 text-white focus:outline-none"
                                >
                                  <option value="">— none —</option>
                                  {companies.map((c) => (
                                    <option key={c.company_id} value={c.company_id}>{c.legal_name}</option>
                                  ))}
                                </select>
                                <button onClick={(e) => { e.stopPropagation(); setEditingPoCompany(null); }} className="text-slate-500 hover:text-slate-300 text-[10px]">✕</button>
                              </div>
                            ) : (
                              <button
                                onClick={(e) => { e.stopPropagation(); setEditingPoCompany(pKey); }}
                                className="text-slate-300 mt-0.5 text-xs hover:text-sky-300 transition-colors text-left"
                                title="Click to set company"
                              >
                                {currentCompany?.legal_name ?? <span className="text-slate-600 italic">Set company…</span>}
                                {linkedCompany && <span className="text-slate-600 text-[10px] ml-1">(via quote)</span>}
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {/* Editable received date */}
                      {po.status === 'Fully Received' && (
                        <div>
                          <p className="text-[10px] font-medium text-emerald-500/80 uppercase tracking-wider">Received</p>
                          {editingReceivedId === pKey ? (
                            <div className="flex items-center gap-1 mt-0.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="date"
                                value={editingReceivedDate}
                                onChange={(e) => setEditingReceivedDate(e.target.value)}
                                className="px-1.5 py-0.5 bg-slate-950 border border-emerald-500/40 rounded text-xs text-white focus:outline-none w-32"
                              />
                              <button
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (onUpdatePo) { setUpdatingPo(pKey); try { await onUpdatePo(pKey, { actual_received_date: editingReceivedDate }); } finally { setUpdatingPo(null); } }
                                  setEditingReceivedId(null);
                                }}
                                className="text-emerald-400 hover:text-emerald-300 text-[10px] font-bold"
                              >{t('Save')}</button>
                              <button onClick={(e) => { e.stopPropagation(); setEditingReceivedId(null); }} className="text-slate-500 hover:text-slate-300 text-[10px]">✕</button>
                            </div>
                          ) : (
                            <button
                              onClick={(e) => { e.stopPropagation(); setEditingReceivedId(pKey); setEditingReceivedDate(po.actual_received_date ?? new Date().toISOString().slice(0, 10)); }}
                              className="text-emerald-300 mt-0.5 text-xs hover:text-emerald-200 transition-colors text-left"
                              title="Click to edit received date"
                            >
                              {po.actual_received_date ?? <span className="text-slate-600 italic">Set date…</span>}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* PO document link */}
                    {po.document_url && (
                      <div>
                        <a
                          href={po.document_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 text-[11px] text-sky-400 hover:text-sky-300 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                          </svg>
                          PO / PI Document
                        </a>
                      </div>
                    )}

                    {/* Lead-time breakdown — shown once received date is set */}
                    {ltRecDate && (() => {
                      const fmt = (d: number | null) => d == null ? '—' : d < 0 ? '—' : d === 0 ? 'same day' : d === 1 ? '1 day' : `${d} days`;
                      return (
                        <div className="rounded-lg bg-emerald-500/5 border border-emerald-500/15 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-500/70 mb-2">Lead Time</p>
                          <div className="grid grid-cols-3 gap-2 text-center">
                            {[
                              { label: 'Quote → Received',      days: ltQuote },
                              { label: 'PO → Received',         days: ltPo },
                              { label: '1st Payment → Received', days: ltPayment },
                            ].map(({ label, days }) => (
                              <div key={label}>
                                <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${days != null && days >= 0 ? 'text-emerald-300' : 'text-slate-600'}`}>
                                  {fmt(days)}
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{label}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* PO value. The DOCUMENT total leads (total_value is the committed
                        obligation — freight included when the supplier bills it); the
                        items sum is detail, shown when it differs so the same line never
                        mixes two bases (the 57,980-vs-60,765 mismatch, 2026-08-14).

                        A gap freight explains and a gap nothing explains used to be
                        drawn identically, in the same grey — so PO-149-MBS-08-2026
                        could sit there committed at TWICE its own lines, with
                        "items …" beside it reading as a footnote rather than a
                        contradiction (owner, 2026-08-24). The arithmetic lives in
                        lib/poTotals.ts now, and a disagreement is amber. */}
                    {/* Money, in two lines (2026-11-14). It was three blocks — the
                        value line, a bar with its percentage, then a box
                        repeating the committed rupiah — plus a separate FX box
                        that said what the "FX gain" tag in that box already said.
                        Line 1: what it costs, and what is left to transfer.
                        Line 2: what is paid, and what the paying cost on top. */}
                    {(items.length > 0 || po.total_value || poTotalIdr > 0) && (() => {
                      const itemsSum = items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_cost), 0);
                      const docTotal = Number(po.total_value) || itemsSum;
                      const freight = Number((po as any).freight_charges_intl) || 0;
                      const verdict = checkPoTotal({ docTotal, itemsSum, freight });
                      const off = items.length > 0 && totalDisagrees(verdict);
                      const b = poBalance(po, costs, { liveRates });
                      const fx = compareToBenchmark(po, costs, fxBenchmarks);
                      const effRate = (() => {
                        const fxPaid = princPay.filter((c) => c.currency !== 'IDR' && c.exchange_rate != null);
                        const foreignPaidSum = fxPaid.reduce((s2, c) => s2 + Number(c.amount), 0);
                        const idrPaidSum = fxPaid.reduce((s2, c) => s2 + Number(c.amount) * (Number(c.exchange_rate) || 0), 0);
                        return foreignPaidSum > 0 ? idrPaidSum / foreignPaidSum : null;
                      })();
                      return (
                      <div className="space-y-1.5 text-xs">
                        {/* ── Line 1: cost · left to transfer ── */}
                        <div className="flex items-baseline gap-x-3 gap-y-1 flex-wrap">
                          {(items.length > 0 || po.total_value) && (
                            <span className={`font-semibold tabular-nums ${off ? 'text-amber-300' : 'text-white'}`}>{fmtCcy(docTotal, po.currency)}</span>
                          )}
                          {items.length > 0 && verdict.state === 'freight' && (
                            <span className="text-slate-600 tabular-nums" title="The document total = line items + freight">
                              items {fmtCcy(itemsSum, po.currency)} + freight {fmtCcy(freight, po.currency)}
                            </span>
                          )}
                          {off && (
                            <span className="flex items-center gap-1.5 text-amber-300 tabular-nums font-medium"
                              title={verdict.state === 'over'
                                ? 'The PO total is higher than its own line items, and no freight on this PO accounts for the difference. Outstanding, the paid percentage and "We owe" are all computed from this total, so they are wrong until it is corrected.'
                                : 'The PO total is lower than its line items plus freight, so this PO under-states what we owe the supplier.'}>
                              <span aria-hidden>⚠</span>
                              {verdict.state === 'over' ? 'over by' : 'short by'} {fmtCcy(verdict.gap, po.currency)}
                              <span className="text-amber-300/70 font-normal">
                                · lines {fmtCcy(itemsSum, po.currency)}{freight > 0 ? ` + freight ${fmtCcy(freight, po.currency)}` : ''}
                              </span>
                            </span>
                          )}
                          {po.currency !== 'IDR' && po.exchange_rate && (
                            <span className="text-slate-500 tabular-nums">
                              @ {Number(po.exchange_rate).toLocaleString()} = {fmtIdr(poTotalIdr)}
                            </span>
                          )}
                          {/* THE number this panel exists for: what to type into
                              the transfer, in the currency the supplier is owed
                              in. The rupiah beside it is an estimate and names
                              its rate. */}
                          {poTotalIdr > 0 && (b.remaining <= 0 ? (
                            <span className="ml-auto sm:whitespace-nowrap">
                              <span className="text-[10px] text-slate-500 mr-1">To transfer</span>
                              <span className="font-bold tabular-nums text-emerald-400">
                                ✓ Settled
                                {b.overpaid > 0 && (
                                  <span className="text-[10px] font-normal text-amber-400 ml-1">
                                    {fmtMoney(b.overpaid, b.currency)} over
                                  </span>
                                )}
                              </span>
                            </span>
                          ) : (
                            // Wraps on a phone — nowrap here pushed the whole page
                            // 6px wider than a 390px screen (2026-11-14).
                            <span className="ml-auto sm:whitespace-nowrap">
                              <span className="text-[10px] text-slate-500 mr-1">To transfer</span>
                              <span className="font-bold tabular-nums text-amber-400">{fmtMoney(b.remaining, b.currency)}</span>
                              {b.remainingIdr != null && b.currency !== 'IDR' && b.idrSource && (
                                <span className="text-[10px] font-normal text-slate-500 tabular-nums ml-1"
                                  title={`${fmtMoney(b.total, b.currency)} ordered − ${fmtMoney(b.paid, b.currency)} paid${b.derived ? ' (payments recorded in another currency, converted back' + (b.assumedRate ? " at the PO's rate — approximate)" : ' at their own rate)') : ''}`}>
                                  ≈ {fmtIdr(b.remainingIdr)} {rateNote(b)}
                                </span>
                              )}
                              {b.rateSuspect && (
                                <span className="text-[10px] font-normal text-red-400 ml-1"
                                  title={`This PO is booked at ${Math.round(Number(po.exchange_rate) || 0).toLocaleString()} per ${b.currency}, which is far from the market rate. The ${b.currency} figure above is unaffected — it does not depend on any rate — but every rupiah total for this PO is suspect until it is corrected.`}>
                                  ⚠ booked rate looks wrong
                                </span>
                              )}
                            </span>
                          ))}
                        </div>

                        {/* ── Line 2: paid · what paying cost on top ── */}
                        {poTotalIdr > 0 && (
                          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px]">
                            <span className="w-24 sm:w-40 h-1.5 bg-slate-700 rounded-full overflow-hidden flex-shrink-0">
                              <span className={`block h-full rounded-full transition-all ${payBarCls(b.remaining <= 0 || foreignObligationMet, pct)}`}
                                style={{ width: `${b.remaining <= 0 || foreignObligationMet ? 100 : pct}%` }} />
                            </span>
                            <span className="whitespace-nowrap">
                              <span className="text-[10px] text-slate-500 mr-1">{t('Paid')}</span>
                              <span className="font-bold text-emerald-400 tabular-nums">{fmtIdr(paidIdr)}</span>
                              <span className="text-slate-500 tabular-nums ml-1">
                                · {b.remaining <= 0 || foreignObligationMet ? '100' : pct.toFixed(pct > 0 && pct < 1 ? 1 : 0)}%
                                {paidInPoCurrency && <span className="text-[10px] ml-1">({po.currency})</span>}
                              </span>
                              {totalCashOutExclTaxIdr > paidIdr && (
                                <span className="text-[10px] text-slate-600 tabular-nums ml-1">+{fmtIdr(totalCashOutExclTaxIdr - paidIdr)} fees/landed</span>
                              )}
                            </span>
                            {/* FX gain / loss once the supplier is paid in full:
                                what the rupiah cost differed from the PO rate. */}
                            {hasFxVariance && (
                              <span className={`whitespace-nowrap font-semibold tabular-nums ${fxVariance > 0 ? 'text-red-400' : 'text-emerald-400'}`}
                                title={`PO rate ${Number(po.exchange_rate).toLocaleString()}; effective paid rate ${effRate != null ? effRate.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '—'}`}>
                                FX {fxVariance > 0 ? 'loss' : 'gain'} {fxVariance > 0 ? '+' : ''}{fmtIdr(fxVariance)}
                                <span className="text-[10px] font-normal text-slate-500 ml-1">
                                  {Number(po.exchange_rate).toLocaleString()} → {effRate != null ? effRate.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '—'}
                                </span>
                              </span>
                            )}
                            {fx && (() => {
                              const more = fx.diffIdr > 0.5, less = fx.diffIdr < -0.5;
                              return (
                                <span className="whitespace-nowrap"
                                  title={tf('Paid at {paid} per {ccy}; the company rate on {date} was {company}.', {
                                    paid: fmtInt(Math.round(fx.paid.rate)), ccy: fx.currency, date: fmtDate(fx.poDate), company: fmtInt(fx.benchmarkRate) })}>
                                  <span className="text-[10px] text-slate-500 mr-1">{t('Rate paid')}</span>
                                  <span className="font-semibold tabular-nums text-slate-200">{fmtInt(Math.round(fx.paid.rate))}</span>
                                  <span className="text-[10px] text-slate-500 ml-1">{tf('vs company {rate}', { rate: fmtInt(fx.benchmarkRate) })}</span>
                                  {(more || less) && (
                                    <span className={`text-[10px] tabular-nums ml-1 ${more ? 'text-red-400' : 'text-emerald-400'}`}>
                                      {more ? tf('{amount} more', { amount: fmtIdr(fx.diffIdr) }) : tf('{amount} less', { amount: fmtIdr(-fx.diffIdr) })}
                                    </span>
                                  )}
                                </span>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                      );
                    })()}

                    {poTotalIdr > 0 && (
                      <div>
                        {/* Total spend row with cost breakdown */}
                        {totalCashOutIdr > 0 && (() => {
                          const princIdr  = princ.reduce((s, c) => s + toIdrLocal(c), 0);
                          const feesIdr   = fees.reduce((s, c) => s + toIdrLocal(c), 0);
                          const landedIdr = landed.reduce((s, c) => s + toIdrLocal(c), 0);
                          const brkTotal  = princIdr + feesIdr + landedIdr;
                          const pctFees    = brkTotal > 0 ? (feesIdr   / brkTotal) * 100 : 0;
                          const pctLanded  = brkTotal > 0 ? (landedIdr / brkTotal) * 100 : 0;
                          const pctBase    = 100 - pctFees - pctLanded;
                          return (
                            <div className="mt-2 pt-2 border-t border-slate-700/40 space-y-1.5">
                              <div className="flex items-center gap-3 flex-wrap text-[11px]">
                                <span className="text-slate-500 font-semibold uppercase tracking-widest">Total Spend</span>
                                <span className="font-bold text-slate-200 tabular-nums">{fmtIdr(totalCashOutExclTaxIdr)}</span>
                                <span className="text-slate-600">excl. tax</span>
                                {totalCashOutIdr !== totalCashOutExclTaxIdr && (
                                  <span className="text-slate-600 tabular-nums">({fmtIdr(totalCashOutIdr)} incl. tax)</span>
                                )}
                              </div>
                              {brkTotal > 0 && (
                                <>
                                  <div className="h-1.5 rounded-full overflow-hidden flex">
                                    <div className="h-full bg-sky-500/60" style={{ width: `${pctBase}%` }} />
                                    {pctFees   > 0 && <div className="h-full bg-purple-500/60" style={{ width: `${pctFees}%` }} />}
                                    {pctLanded > 0 && <div className="h-full bg-orange-500/60" style={{ width: `${pctLanded}%` }} />}
                                  </div>
                                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
                                    <span><span className="text-sky-400">●</span> <span className="text-slate-500">Principal</span> <span className="tabular-nums text-slate-300 font-semibold">{fmtIdr(princIdr)}</span> <span className="text-sky-400 font-semibold">({pctBase.toFixed(1)}%)</span></span>
                                    {feesIdr   > 0 && <span><span className="text-purple-400">●</span> <span className="text-slate-500">Bank fees</span> <span className="tabular-nums text-slate-300 font-semibold">{fmtIdr(feesIdr)}</span> <span className="text-purple-400 font-semibold">(+{pctFees.toFixed(1)}%)</span></span>}
                                    {landedIdr > 0 && <span><span className="text-orange-400">●</span> <span className="text-slate-500">Landed</span> <span className="tabular-nums text-slate-300 font-semibold">{fmtIdr(landedIdr)}</span> <span className="text-orange-400 font-semibold">(+{pctLanded.toFixed(1)}%)</span></span>}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* PO status selector */}
                    {onPoStatusChange && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={po.status ?? ''}
                            disabled={updatingPo === pKey}
                            onClick={(e) => e.stopPropagation()}
                            onChange={async (e) => {
                              e.stopPropagation();
                              const newStatus = e.target.value;
                              if (newStatus === 'Fully Received') {
                                // Intercept — ask for received date first
                                setPendingReceived({ poId: pKey, date: new Date().toISOString().slice(0, 10) });
                                return;
                              }
                              setUpdatingPo(pKey);
                              try {
                                await onPoStatusChange(pKey, newStatus);
                                if (newStatus === 'Partially Received') setReceivePrompt(pKey);
                              } finally { setUpdatingPo(null); }
                            }}
                            className={`flex-1 text-[11px] font-semibold rounded-lg px-2 py-1 border bg-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 cursor-pointer disabled:opacity-60 ${poBadge(po.status)}`}
                          >
                            <StatusOptions lifecycle="purchase_order" current={po.status} t={t} />
                          </select>
                          {updatingPo === pKey && <span className="text-[10px] text-slate-500 animate-pulse">saving…</span>}
                          {onRevisePo && po.po_number && !isVoidPo(po.status) && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); onRevisePo(String(po.po_id)); }}
                              className="text-[11px] font-semibold text-violet-300 hover:text-violet-200 px-2 py-1 rounded-lg border border-violet-500/30 hover:border-violet-500/50 hover:bg-violet-500/10 transition-colors whitespace-nowrap"
                              title="Load this PO into New Deal — amend it, split lines into a new PO, or supersede it">
                              {t('Revise')} →
                            </button>
                          )}
                          {onDeletePo && poDeletable(po) && (
                            confirmDelete === `po:${pKey}` ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px]" onClick={(e) => e.stopPropagation()}>
                                <span className="text-red-300">Delete {po.po_number || 'this PO'}?</span>
                                <button type="button" disabled={busyDelete}
                                  onClick={async () => { setBusyDelete(true); try { await onDeletePo(String(po.po_id)); } finally { setBusyDelete(false); setConfirmDelete(null); } }}
                                  className="font-bold text-white bg-red-600 hover:bg-red-500 px-2 py-1 rounded-lg disabled:opacity-50">{busyDelete ? t('Deleting…') : t('Yes, delete')}</button>
                                <button type="button" onClick={(e) => { e.stopPropagation(); setConfirmDelete(null); }} className="text-slate-400 hover:text-slate-200 px-1.5 py-1">{t('Cancel')}</button>
                              </span>
                            ) : (
                              <button type="button" onClick={(e) => { e.stopPropagation(); setConfirmDelete(`po:${pKey}`); }}
                                className="text-[11px] font-semibold text-red-300/80 hover:text-red-300 px-2 py-1 rounded-lg border border-red-500/25 hover:border-red-500/40 hover:bg-red-500/10 transition-colors whitespace-nowrap"
                                title="Permanently delete this PO and its line items">
                                {t('Delete')}
                              </button>
                            )
                          )}
                        </div>

                        {/* `track_progress` — the Progress board's flag. The board
                            retired into this screen (2026-12-08); the flag stays
                            because MIRA's daily progress check
                            (GET /api/agent/purchasing/progress) and the Basecamp
                            card sync follow exactly these POs. */}
                        {onUpdatePo && !isVoidPo(po.status) && (
                          <label className="flex items-center gap-2 cursor-pointer select-none group w-fit"
                            onClick={(e) => e.stopPropagation()}
                            title="MIRA's daily progress check — and its Basecamp card — follows this PO">
                            <input type="checkbox"
                              checked={Boolean(po.track_progress)}
                              disabled={trackingPo === pKey}
                              onChange={async (e) => {
                                const on = e.target.checked;
                                setTrackingPo(pKey);
                                try { await onUpdatePo(pKey, { track_progress: on }); } finally { setTrackingPo(null); }
                              }}
                              className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-800 text-violet-500 focus:ring-1 focus:ring-violet-500/50 disabled:opacity-50" />
                            <span className={`text-[11px] transition-colors ${po.track_progress ? 'text-violet-300' : 'text-slate-500 group-hover:text-slate-300'}`}>
                              {trackingPo === pKey ? t('saving…') : t('Tracked by MIRA')}
                            </span>
                          </label>
                        )}

                        {/* Received date picker — shown when intercepting "Fully Received" for this PO */}
                        {pendingReceived?.poId === pKey && (
                          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 space-y-2" onClick={(e) => e.stopPropagation()}>
                            <p className="text-[11px] font-semibold text-emerald-300">When was this received?</p>
                            <input
                              type="date"
                              value={pendingReceived.date}
                              onChange={(e) => setPendingReceived((p) => p && { ...p, date: e.target.value })}
                              className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-sky-500"
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() => setPendingReceived(null)}
                                className="flex-1 py-1.5 text-[11px] text-slate-400 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-all"
                              >{t('Cancel')}</button>
                              {/* Goods for the warehouse: receiving IS marking received —
                                  the Receive page books the stock at landed cost and
                                  sets this status and date itself, so the two can't
                                  disagree. Status-only stays one click away for goods
                                  that went straight to site. */}
                              {hasStockLines(pKey) && pendingReceived.date && (
                                <a href={`/stock/receive?po=${encodeURIComponent(pKey)}&date=${pendingReceived.date}`}
                                  className="flex-1 py-1.5 text-center text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all">
                                  {t('Receive into stock')} →
                                </a>
                              )}
                              <button
                                disabled={!pendingReceived.date || updatingPo === pKey}
                                onClick={async () => {
                                  if (!pendingReceived.date) return;
                                  setUpdatingPo(pKey);
                                  try {
                                    await onPoStatusChange(pKey, 'Fully Received');
                                    if (onUpdatePo) await onUpdatePo(pKey, { actual_received_date: pendingReceived.date });
                                    setPendingReceived(null);
                                    if (hasStockLines(pKey)) setReceivePrompt(pKey);
                                  } finally { setUpdatingPo(null); }
                                }}
                                title={hasStockLines(pKey) ? t('Changes the status only — the goods stay out of stock until received') : undefined}
                                className={hasStockLines(pKey)
                                  ? 'flex-1 py-1.5 text-[11px] text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-all disabled:opacity-40'
                                  : 'flex-1 py-1.5 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all disabled:opacity-40'}
                              >{updatingPo === pKey ? t('Saving…') : hasStockLines(pKey) ? t('Status only') : t('Confirm')}</button>
                            </div>
                          </div>
                        )}

                        {/* The next obvious step, one click away: the status
                            records the FACT of arrival; RECEIVING writes the
                            stock and its landed cost. PO pre-selected. */}
                        {gapByPo.has(pKey) && receivePrompt !== pKey && (() => {
                          const g = gapByPo.get(pKey)!;
                          return (
                            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-semibold text-amber-300">{tf('Marked {status}, but not in stock', { status: g.status })}</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">{tf('{qty} units on {n} lines were never booked into the warehouse — ON HAND and sales orders cannot see them.', { qty: fmtInt(g.missingQty), n: g.missing.length })}</p>
                              </div>
                              <a href={`/stock/receive?po=${encodeURIComponent(pKey)}${po.actual_received_date ? `&date=${po.actual_received_date.slice(0, 10)}` : ''}`}
                                className="flex-shrink-0 px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/40 hover:bg-amber-500/25 text-[11px] font-bold transition-colors whitespace-nowrap">
                                {t('Receive goods')} →
                              </a>
                            </div>
                          );
                        })()}
                        {receivePrompt === pKey && (
                          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2.5 flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-semibold text-sky-300">Goods marked received — now book them into stock</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">Receiving writes on-hand and landed cost; until then this PO isn’t in the warehouse.</p>
                            </div>
                            <a href={`/stock/receive?po=${encodeURIComponent(pKey)}`}
                              className="flex-shrink-0 px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30 hover:bg-sky-500/25 text-[11px] font-bold transition-colors whitespace-nowrap">
                              Receive goods →
                            </a>
                            <button onClick={() => setReceivePrompt(null)} title="Dismiss"
                              className="flex-shrink-0 text-slate-600 hover:text-slate-300 transition-colors text-sm leading-none">×</button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Mark as Fully Paid — only show when ≥80% paid (final gap close, not mid-payment).
                        Hidden once poBalance calls it settled — the same verdict as "✓ Settled"
                        above. outIdr > 0 alone let a fraction of a rupiah through, so a paid
                        PO offered to "close IDR 0 gap" (2026-11-14). */}
                    {onMarkFullyPaid && !isVoidPo(po.status) && !foreignObligationMet && pct >= 80 && (paidInPoCurrency ? foreignRemaining > 0.005 : outIdr > 0)
                      && !poBalance(po, costs, { liveRates }).settled && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          disabled={markingPaid === pKey}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setMarkingPaid(pKey);
                            // System derives amount and currency — no user input needed
                            const amount   = paidInPoCurrency ? foreignRemaining : outIdr;
                            const currency = paidInPoCurrency ? po.currency : 'IDR';
                            try { await onMarkFullyPaid(pKey, amount, currency); }
                            finally { setMarkingPaid(null); }
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold rounded-lg transition-colors disabled:opacity-50"
                        >
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          {markingPaid === pKey ? t('Saving…') : t('Mark as fully paid')}
                        </button>
                        <span className="text-[10px] text-slate-600 tabular-nums">
                          closes {paidInPoCurrency ? `${po.currency} ${foreignRemaining.toFixed(2)}` : fmtIdr(outIdr)} gap
                        </span>
                      </div>
                    )}

                    {/* PO line items — hidden when side-by-side comparison is shown */}
                    {!hasBoth && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-slate-700/60">
                              {canDragPo && <th className="w-5" />}
                              <th className="text-left py-1.5 pr-4 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Component</th>
                              <th className="text-right py-1.5 pr-4 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Qty</th>
                              <th className="text-right py-1.5 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Unit / Total</th>
                              <th className="w-16" />
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((item) => {
                              const comp = components.find((c) => c.component_id === item.component_id);
                              const lineTotal = (Number(item.quantity) || 0) * (Number(item.unit_cost) || 0);
                              const isEditingComp = editingItem?.type === 'po' && editingItem.id === item.po_line_item_id;
                              const isEditingLine = editingLine?.mode === 'edit' && editingLine.type === 'po' && editingLine.id === item.po_line_item_id && editingLine.rowIdx === -1;
                              const dragKey = `po|${pKey}|${item.po_line_item_id}`;
                              const canThis = canDragPo;
                              return (
                                <tr key={item.po_line_item_id} data-drag-row
                                  {...(canThis ? drag.rowProps(dragKey) : {})}
                                  className={`border-b border-slate-800/40 last:border-0 group ${REORDER_ROW} ${isEditingLine ? 'bg-emerald-500/5' : ''} ${canThis ? drag.lineAt(dragKey, { table: true }) : ''} ${drag.dragKey === dragKey ? DRAGGING_ROW : ''}`}>
                                  {canThis && (
                                    <td className="py-2 pr-1 align-top w-5">
                                      <span
                                        {...drag.handleProps(dragKey, { rowImage: true })}
                                        title="Drag to reorder this PO's lines"
                                        className="inline-flex cursor-grab active:cursor-grabbing text-slate-700 group-hover:text-slate-500 hover:!text-emerald-400 transition-colors"
                                      >
                                        {GRIP}
                                      </span>
                                    </td>
                                  )}
                                  {/* Component */}
                                  <td className="py-2 pr-4">
                                    {isEditingComp ? (
                                      <div className="flex items-center gap-1.5">
                                        <div className="flex-1 min-w-0"><ComponentCombobox components={components} onSelect={(cid) => handleReassign('po', item.po_line_item_id, cid)} onCancel={() => setEditingItem(null)} /></div>
                                        {editingSaving && <span className="text-[10px] text-slate-500 flex-shrink-0">saving…</span>}
                                      </div>
                                    ) : isEditingLine && editingLine?.showCompSearch ? (
                                      <ComponentCombobox components={components} onSelect={(cid) => setEditingLine((prev) => prev && { ...prev, componentId: cid, showCompSearch: false })} onCancel={() => setEditingLine((prev) => prev && { ...prev, showCompSearch: false })} />
                                    ) : (
                                      <div className="min-w-0">
                                        <p className="font-semibold text-white leading-tight">
                                          <CopyText text={comp?.supplier_model ?? ''}>{comp?.supplier_model ?? <span className="text-slate-600 italic">unlinked</span>}</CopyText>
                                        </p>
                                        {comp?.internal_description && (
                                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-xs">
                                            <CopyText text={comp.internal_description}>{comp.internal_description}</CopyText>
                                          </p>
                                        )}
                                        {!isEditingLine && (ltPo != null || ltPayment != null) && (
                                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                                            {ltPo != null && <span className="text-[10px] text-slate-600"><span className="font-semibold text-emerald-500/70 tabular-nums">{ltPo}d</span> PO→rcvd</span>}
                                            {ltQuote != null && <span className="text-[10px] text-slate-600"><span className="font-semibold text-emerald-500/70 tabular-nums">{ltQuote}d</span> quote→rcvd</span>}
                                            {ltPayment != null && <span className="text-[10px] text-slate-600"><span className="font-semibold text-sky-500/70 tabular-nums">{ltPayment}d</span> 1st pay→rcvd</span>}
                                          </div>
                                        )}
                                        <ReasonChip l={item} nameOf={reasonNameOf} className="mt-0.5" />
                                        {isEditingLine && <button onMouseDown={(e) => { e.preventDefault(); setEditingLine((prev) => prev && { ...prev, showCompSearch: true }); }} className="text-[10px] text-emerald-400 hover:text-emerald-300 transition-colors">{t('Change product')}</button>}
                                      </div>
                                    )}
                                  </td>
                                  {/* Qty */}
                                  <td className="py-2 pr-4 text-right tabular-nums">
                                    {isEditingLine ? (
                                      <input type="number" value={editingLine!.qty} onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400" />
                                    ) : <span className="text-slate-300">{Number(item.quantity).toLocaleString()}</span>}
                                  </td>
                                  {/* Unit / Total */}
                                  <td className="py-2 text-right">
                                    {isEditingLine ? (
                                      <div className="flex items-center justify-end gap-1">
                                        <input type="number" value={editingLine!.price} onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400" />
                                        <button onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }} disabled={editingLine!.saving} title="Save" className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                                        <button onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }} title="Cancel" className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                                      </div>
                                    ) : (
                                      <div>
                                        <p className="text-slate-300 tabular-nums">{fmtCcy(Number(item.unit_cost), item.currency)}</p>
                                        <p className="font-semibold text-white tabular-nums">{fmtCcy(lineTotal, item.currency)}</p>
                                      </div>
                                    )}
                                  </td>
                                  {/* Actions column */}
                                  <td className="py-2 pl-2 text-right">
                                    {!isEditingLine && !isEditingComp && (
                                      <div className="[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:opacity-100 flex items-center justify-end gap-0.5 transition-opacity">
                                        {onUpdatePoItem && (
                                          <button onClick={() => setEditingItem({ type: 'po', id: item.po_line_item_id })} title="Re-assign product" className="p-1 text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg></button>
                                        )}
                                        {onUpdatePoLineItem && (
                                          <button onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'edit', type: 'po', id: item.po_line_item_id, rowIdx: -1, targetId: 0, currency: item.currency, componentId: item.component_id ?? null, showCompSearch: false, qty: String(item.quantity), price: String(item.unit_cost), saving: false }); }} title="Edit qty & price" className="p-1 text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>
                                        )}
                                        {onDeletePoLineItem && (
                                          <button onClick={async (e) => { e.stopPropagation(); if (!window.confirm('Delete this PO line item?')) return; await onDeletePoLineItem(item.po_line_item_id); }} title="Delete" className="p-1 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-all"><svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                            {/* New PO item row */}
                            {editingLine?.mode === 'add' && editingLine.type === 'po' && editingLine.rowIdx === -2 && (() => {
                              const displayComp = editingLine.componentId ? components.find((c) => c.component_id === editingLine.componentId) : null;
                              return (
                                <tr className="border-b border-slate-800/40 bg-emerald-500/5">
                                  {canDragPo && <td className="w-5" />}
                                  <td className="py-2 pr-4">
                                    {editingLine.showCompSearch ? (
                                      <ComponentCombobox components={components} onSelect={(cid) => setEditingLine((prev) => prev && { ...prev, componentId: cid, showCompSearch: false })} onCancel={() => setEditingLine((prev) => prev && { ...prev, showCompSearch: false })} />
                                    ) : (
                                      <button className="text-left w-full" onMouseDown={(e) => { e.preventDefault(); setEditingLine((prev) => prev && { ...prev, showCompSearch: true }); }}>
                                        {displayComp ? (
                                          <div><p className="font-semibold text-white leading-tight">{displayComp.supplier_model}</p>{displayComp.internal_description && <p className="text-[11px] text-slate-500 truncate">{displayComp.internal_description}</p>}</div>
                                        ) : <span className="text-slate-500 italic text-xs">Select product…</span>}
                                      </button>
                                    )}
                                  </td>
                                  <td className="py-2 pr-4 text-right"><input type="number" value={editingLine.qty} onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} placeholder="Qty" className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400" /></td>
                                  <td className="py-2 text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      <input type="number" value={editingLine.price} onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }} placeholder="Unit cost" className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400" />
                                      <button onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }} disabled={editingLine.saving} title="Save" className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg></button>
                                      <button onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }} title="Cancel" className="text-slate-500 hover:text-slate-300 p-0.5"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
                                    </div>
                                  </td>
                                  <td />
                                </tr>
                              );
                            })()}
                          </tbody>
                        </table>
                        {reordering === `po:${pKey}` && (
                          <p className="mt-1.5 text-[10px] text-slate-500">Saving order…</p>
                        )}
                        {!editingLine && onAddPoLineItem && (
                          <div className="mt-2">
                            <button onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'add', type: 'po', id: 0, rowIdx: -2, targetId: po.po_id, currency: po.currency, componentId: null, showCompSearch: true, qty: '', price: '', saving: false }); }} className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 px-2 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg transition-colors">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                              {t('Add item')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── Mismatch detection — hidden when comparison table is shown ── */}
                    {!hasBoth && (() => {
                      if (!po.quote_id) return null;
                      const ackKey = String(po.po_id);
                      if (acknowledgedMismatches.has(ackKey)) return null;
                      const mismatches = detectMismatches(po.quote_id, po.po_id, quoteItems, poItems, components);
                      if (mismatches.length === 0) return null;
                      const iconFor = (t: MismatchType) => ({
                        duplicate_in_quote: '⚠',
                        qty_diff:           '↕',
                        only_in_quote:      '←',
                        only_in_po:         '→',
                      }[t]);
                      return (
                        <div className="mt-3 p-3 bg-amber-500/8 border border-amber-500/30 rounded-xl">
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <p className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                              <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>
                              {mismatches.length} mismatch{mismatches.length !== 1 ? 'es' : ''} vs linked quote
                            </p>
                            <button
                              onClick={() => acknowledgeMismatch(ackKey)}
                              className="text-[10px] text-slate-500 hover:text-slate-300 border border-slate-700 hover:border-slate-500 px-2 py-0.5 rounded transition-colors flex-shrink-0"
                            >
                              {t('Dismiss')}
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {mismatches.map((m, i) => (
                              <div key={i} className="flex items-start gap-2">
                                <span className="text-[11px] text-amber-500/80 flex-shrink-0 w-4 text-center font-bold">{iconFor(m.type)}</span>
                                <div className="min-w-0">
                                  <span className="text-[11px] font-semibold text-white">{m.componentName}</span>
                                  <span className="text-[11px] text-slate-400 ml-1.5">{m.detail}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <p className="text-[10px] text-slate-600 mt-2.5">Check component associations in the quote or PO line items if this is unintentional.</p>
                        </div>
                      );
                    })()}

                    {/* PO costs */}
                    {[
                      { label: 'Principal Payments', rows: princ,   dim: false },
                      { label: 'Bank Fees',          rows: fees,    dim: false },
                      { label: 'Landed Costs',       rows: landed,  dim: false },
                      { label: 'Taxes (excl. TUC)',  rows: taxes,   dim: true  },
                    ].map(({ label, rows, dim }) => rows.length === 0 ? null : (
                      <div key={label}>
                        <p className={`text-[10px] font-semibold uppercase tracking-widest mb-1 ${dim ? 'text-slate-600' : 'text-slate-500'}`}>{label}</p>
                        {rows.map((c) => {
                          const rowIdr = toIdrLocal(c);
                          return (
                            <div key={c.cost_id} className={`flex justify-between gap-3 text-xs py-1 border-b border-slate-800/30 last:border-0 ${dim ? 'opacity-50' : ''}`}>
                              <span className="text-slate-400 capitalize min-w-0 break-words">{c.cost_category.replace(/_/g, ' ')}{c.notes ? ` · ${c.notes}` : ''}</span>
                              <span className="text-right flex-shrink-0">
                                <span className="text-white font-semibold tabular-nums">{fmtCcy(Number(c.amount), c.currency)}</span>
                                {c.currency !== 'IDR' && (
                                  <span className="block text-[10px] text-slate-500 tabular-nums">= {fmtIdr(rowIdr)}</span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                        {/* Section subtotal (IDR) */}
                        {rows.length > 1 && (
                          <div className="flex justify-between text-[10px] pt-1 text-slate-500">
                            <span className="uppercase tracking-widest">Subtotal</span>
                            <span className="tabular-nums font-semibold">{fmtIdr(rows.reduce((s, c) => s + toIdrLocal(c), 0))}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </div>

        {/* ── Side-by-side line item comparison ── */}
        {hasBoth && g.quotes.map((qt) => {
          const linkedPOs = g.pos.filter((p) => String(p.quote_id) === String(qt.quote_id));
          if (linkedPOs.length === 0) return null;
          return linkedPOs.map((po) => {
            const qItems = quoteItems.filter((i) => String(i.quote_id) === String(qt.quote_id));
            const pItems = poItems.filter((i) => String(i.po_id) === String(po.po_id));

            // Build matched rows — one row per quote line item so duplicates are visible.
            // PO items are greedily matched to the first unmatched quote row with the same
            // component_id; remaining PO items become standalone "PO only" rows.
            type CmpRow = { cid: string | null; q?: typeof qItems[0]; p?: typeof pItems[0] };
            const rows: CmpRow[] = qItems.map((q) => ({ cid: q.component_id ?? null, q }));
            const matchedIdx = new Set<number>();
            pItems.forEach((pi) => {
              if (pi.component_id) {
                const idx = rows.findIndex((r, i) => r.cid === pi.component_id && !matchedIdx.has(i) && !r.p);
                if (idx >= 0) { rows[idx] = { ...rows[idx], p: pi }; matchedIdx.add(idx); return; }
              }
              rows.push({ cid: pi.component_id ?? null, p: pi });
            });

            // Which OTHER active PO of this deal carries a given component —
            // so a line that is on a sibling PO reads "on EB.42278" instead of
            // the misleading "quote only" (it IS ordered, just on another PO).
            const siblingPos = g.pos.filter((p) => String(p.po_id) !== String(po.po_id) && !isVoidPo(p.status));
            const compOnSibling = (cid: string | null): string | null => {
              if (!cid) return null;
              for (const sp of siblingPos) {
                if (poItems.some((i) => String(i.po_id) === String(sp.po_id) && i.component_id === cid)) return sp.po_number || `PO ${sp.po_id}`;
              }
              return null;
            };

            return (
              <div key={`cmp-${qt.quote_id}-${po.po_id}`} className="mt-4 pt-3 border-t border-slate-700/40">
                {/* Each PO's line items sit in their OWN clearly-labelled
                    section, so a quote split across POs shows which items went
                    on which PO. */}
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Line Items</span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/10 text-white text-[11px] font-mono font-semibold leading-none">{po.po_number || `PO ${po.po_id}`}</span>
                  {po.po_date && <span className="text-[10px] text-slate-500 tabular-nums">{fmtDate(po.po_date)}</span>}
                  {po.status && <span className={`text-[10px] font-medium ${poColor(po.status)}`}>{t(po.status)}</span>}
                  {g.pos.length > 1 && <span className="text-[10px] text-slate-600">· 1 of {g.pos.length} POs on this quote</span>}
                </div>
                <div className="overflow-x-auto">
                  {/* w-full on Component makes it absorb all slack, so on a wide
                      monitor the four number columns cluster tight on the right
                      instead of drifting apart; each number column is a fixed
                      width so Q and PO line up cleanly. */}
                  {/* Full width since 2026-11-14 (was capped at 1000px, leaving a
                      third of the panel empty), with a line total. Component
                      still absorbs the slack, so the numbers stay together on the
                      right. */}
                  <table className="w-full min-w-[720px] text-xs border-collapse table-fixed">
                    <thead>
                      <tr className="border-b border-slate-700/40">
                        <th className="w-full text-left py-1.5 pr-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Component</th>
                        <th className="w-24 text-right py-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-sky-400/70">Q Qty</th>
                        <th className="w-28 text-right py-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-sky-400/70 border-r border-slate-700/50">Q Price</th>
                        <th className="w-24 text-right py-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-emerald-400/70">PO Qty</th>
                        <th className="w-28 text-right py-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-emerald-400/70">PO Price</th>
                        <th className="w-32 text-right py-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">{t('Line total')}</th>
                        {/* Actions live in their OWN fixed column so the number
                            columns stay flush-right and perfectly aligned. */}
                        <th className="w-16" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, idx) => {
                        const comp = row.cid ? components.find((c) => c.component_id === row.cid) : null;
                        const qtyDiff   = !!(row.q && row.p && Number(row.q.quantity)   !== Number(row.p.quantity));
                        const priceDiff = !!(row.q && row.p && Number(row.q.unit_price) !== Number(row.p.unit_cost));
                        const onlyQ = !!(row.q && !row.p);
                        const onlyP = !!(!row.q && row.p);
                        // A "quote only" line that is actually on ANOTHER PO of
                        // this deal isn't missing — it belongs to that PO.
                        const onSibling = onlyQ ? compOnSibling(row.cid) : null;
                        const pricePct = priceDiff && row.q && row.p && Number(row.q.unit_price) > 0
                          ? ((Number(row.p.unit_cost) - Number(row.q.unit_price)) / Number(row.q.unit_price)) * 100 : null;

                        const lineEditQ = !!(editingLine?.mode === 'edit' && editingLine.type === 'quote' && row.q && editingLine.id === row.q.quote_line_id);
                        const lineEditP = !!(editingLine?.mode === 'edit' && editingLine.type === 'po'    && row.p && editingLine.id === row.p.po_line_item_id);
                        const addingP   = !!(editingLine?.mode === 'add'  && editingLine.type === 'po'    && editingLine.rowIdx === idx);
                        const addingQ   = !!(editingLine?.mode === 'add'  && editingLine.type === 'quote' && editingLine.rowIdx === idx);
                        const activeEdit = lineEditQ || lineEditP || addingP || addingQ;

                        // Resolved display name (may be overridden by in-progress edit)
                        const displayComp = (lineEditQ || lineEditP || addingP || addingQ) && editingLine?.componentId
                          ? components.find((c) => c.component_id === editingLine.componentId) ?? comp
                          : comp;

                        return (
                          <tr
                            key={idx}
                            className={`border-b border-slate-800/40 last:border-0 group ${
                              activeEdit ? 'bg-blue-500/5' :
                              onSibling ? 'opacity-45' :                     // ordered on another PO — dim, not flagged
                              onlyQ ? 'bg-sky-500/5' : onlyP ? 'bg-emerald-500/5' :
                              (qtyDiff || priceDiff) ? 'bg-amber-500/5' : ''
                            }`}
                          >
                            {/* ── Component cell (column flexes; content truncates) ── */}
                            <td className="py-2 pr-3">
                              {(lineEditQ || lineEditP || addingP || addingQ) && editingLine?.showCompSearch ? (
                                <div className="flex items-center gap-1">
                                  <span className={`text-[9px] font-bold flex-shrink-0 ${(lineEditQ || addingQ) ? 'text-sky-400' : 'text-emerald-400'}`}>
                                    {(lineEditQ || addingQ) ? 'Q' : 'PO'}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <ComponentCombobox
                                      components={components}
                                      onSelect={(cid) => setEditingLine((prev) => prev && { ...prev, componentId: cid, showCompSearch: false })}
                                      onCancel={() => setEditingLine((prev) => prev && { ...prev, showCompSearch: false })}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <div className="min-w-0">
                                  <p className="font-semibold text-white leading-tight truncate">
                                    <CopyText text={displayComp?.supplier_model ?? row.q?.supplier_description ?? row.p?.supplier_description ?? ''}>
                                      {displayComp?.supplier_model ?? (row.q?.supplier_description ?? row.p?.supplier_description ?? <span className="italic text-slate-600">unlinked</span>)}
                                    </CopyText>
                                  </p>
                                  {displayComp?.internal_description && (
                                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                      <CopyText text={displayComp.internal_description}>{displayComp.internal_description}</CopyText>
                                    </p>
                                  )}
                                  {/* Why it was asked for / ordered — the PO line's own reason, else the quote's */}
                                  <ReasonChip l={((row.p?.reason || row.p?.reason_note ? row.p : row.q) ?? {})} nameOf={reasonNameOf} className="mt-0.5" />
                                  {(onlyQ || onlyP) && !activeEdit && (
                                    onSibling ? (
                                      <span className="text-[10px] font-semibold text-slate-500">on {onSibling}</span>
                                    ) : (
                                      <span className={`text-[10px] font-semibold ${onlyQ ? 'text-sky-400' : 'text-emerald-400'}`}>
                                        {onlyQ ? '← quote only' : '→ PO only'}
                                      </span>
                                    )
                                  )}
                                  {activeEdit && (
                                    <button
                                      onMouseDown={(e) => { e.preventDefault(); setEditingLine((prev) => prev && { ...prev, showCompSearch: true }); }}
                                      className="text-[10px] text-blue-400 hover:text-blue-300 transition-colors"
                                    >
                                      {t('Change item')}
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>

                            {/* ── Q Qty ── */}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                              {(lineEditQ || addingQ) ? (
                                <input
                                  type="number"
                                  value={editingLine!.qty}
                                  onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })}
                                  onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }}
                                  className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400"
                                />
                              ) : (
                                <span className={!row.q ? 'text-slate-700' : qtyDiff ? 'text-amber-400 font-semibold' : (lineEditP || addingP) ? 'text-slate-600' : 'text-slate-400'}>
                                  {row.q ? Number(row.q.quantity).toLocaleString() : '—'}
                                </span>
                              )}
                            </td>

                            {/* ── Q Price + Q pencil ── */}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap border-r border-slate-700/50">
                              {(lineEditQ || addingQ) ? (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    value={editingLine!.price}
                                    onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }}
                                    className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-sky-500/50 rounded text-xs text-white focus:outline-none focus:border-sky-400"
                                  />
                                  <button
                                    onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }}
                                    disabled={editingLine!.saving}
                                    title="Save"
                                    className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                                  </button>
                                  <button
                                    onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }}
                                    title="Cancel"
                                    className="text-slate-500 hover:text-slate-300 p-0.5"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                                  </button>
                                </div>
                              ) : (
                                <span className={!row.q ? 'text-slate-700' : priceDiff ? 'text-amber-400 font-semibold' : (lineEditP || addingP) ? 'text-slate-600' : 'text-slate-400'}>
                                  {row.q ? fmtCcy(Number(row.q.unit_price), row.q.currency) : '—'}
                                </span>
                              )}
                            </td>

                            {/* ── PO Qty ── */}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                              {(lineEditP || addingP) ? (
                                <input
                                  type="number"
                                  value={editingLine!.qty}
                                  onChange={(e) => setEditingLine((prev) => prev && { ...prev, qty: e.target.value })}
                                  onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }}
                                  className="w-16 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400"
                                />
                              ) : (
                                <span className={!row.p ? 'text-slate-700' : qtyDiff ? 'text-amber-400 font-semibold' : (lineEditQ || addingQ) ? 'text-slate-600' : 'text-slate-400'}>
                                  {row.p
                                    ? <>{Number(row.p.quantity).toLocaleString()}{qtyDiff && row.q && <span className="text-[10px] text-amber-500/70 ml-1">({Number(row.p.quantity) - Number(row.q.quantity) > 0 ? '+' : ''}{(Number(row.p.quantity) - Number(row.q.quantity)).toLocaleString()})</span>}</>
                                    : '—'
                                  }
                                </span>
                              )}
                            </td>

                            {/* ── PO Price ── */}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                              {(lineEditP || addingP) ? (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    value={editingLine!.price}
                                    onChange={(e) => setEditingLine((prev) => prev && { ...prev, price: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditingLine(null); if (e.key === 'Enter') handleSaveLine(); }}
                                    className="w-20 text-right px-1.5 py-0.5 bg-slate-900 border border-emerald-500/50 rounded text-xs text-white focus:outline-none focus:border-emerald-400"
                                  />
                                  <button
                                    onMouseDown={(e) => { e.preventDefault(); handleSaveLine(); }}
                                    disabled={editingLine!.saving}
                                    title="Save"
                                    className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40 p-0.5"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                                  </button>
                                  <button
                                    onMouseDown={(e) => { e.preventDefault(); setEditingLine(null); }}
                                    title="Cancel"
                                    className="text-slate-500 hover:text-slate-300 p-0.5"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                                  </button>
                                </div>
                              ) : (
                                <span className={!row.p ? 'text-slate-700' : priceDiff ? 'text-amber-400 font-semibold' : (lineEditQ || addingQ) ? 'text-slate-600' : 'text-slate-400'}>
                                  {row.p
                                    ? <>{fmtCcy(Number(row.p.unit_cost), row.p.currency)}{pricePct !== null && <span className={`text-[10px] ml-1 ${pricePct > 0 ? 'text-red-400' : 'text-emerald-400'}`}>({pricePct > 0 ? '+' : ''}{pricePct.toFixed(1)}%)</span>}</>
                                    : '—'
                                  }
                                </span>
                              )}
                            </td>

                            {/* ── Line total — the PO's when it has the line, else the
                                   quote's (dimmer: not ordered on this PO) ── */}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                              {row.p ? (
                                <span className="text-slate-200 font-semibold">{fmtCcy(Number(row.p.quantity) * Number(row.p.unit_cost), row.p.currency)}</span>
                              ) : row.q ? (
                                <span className="text-slate-600">{fmtCcy(Number(row.q.quantity) * Number(row.q.unit_price), row.q.currency)}</span>
                              ) : <span className="text-slate-700">—</span>}
                            </td>

                            {/* ── Row actions — their OWN column, so nothing shifts
                                   the Q/PO number columns out of alignment. Icons
                                   reveal on row hover. ── */}
                            <td className="py-2 pl-2 align-middle">
                              {!activeEdit && (
                                <div className="flex items-center justify-end gap-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                  {row.q && onUpdateQuoteLineItem && (
                                    <button type="button" title="Edit quote line"
                                      className="flex-shrink-0 p-0.5 text-sky-500 hover:text-sky-300 hover:bg-sky-500/10 rounded transition-colors"
                                      onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'edit', type: 'quote', id: row.q!.quote_line_id, rowIdx: idx, targetId: 0, currency: '', componentId: null, showCompSearch: false, qty: String(row.q!.quantity), price: String(row.q!.unit_price), saving: false }); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                                    </button>
                                  )}
                                  {row.p && onUpdatePoLineItem && (
                                    <button type="button" title="Edit PO line"
                                      className="flex-shrink-0 p-0.5 text-emerald-500 hover:text-emerald-300 hover:bg-emerald-500/10 rounded transition-colors"
                                      onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'edit', type: 'po', id: row.p!.po_line_item_id, rowIdx: idx, targetId: 0, currency: '', componentId: null, showCompSearch: false, qty: String(row.p!.quantity), price: String(row.p!.unit_cost), saving: false }); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                                    </button>
                                  )}
                                  {row.q && onDeleteQuoteLineItem && onlyQ && (
                                    <button type="button" title="Delete quote line"
                                      className="flex-shrink-0 p-0.5 text-red-700 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                      onClick={async (e) => { e.stopPropagation(); if (!window.confirm('Delete this quote line item?')) return; await onDeleteQuoteLineItem(row.q!.quote_line_id); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                    </button>
                                  )}
                                  {row.p && onDeletePoLineItem && onlyP && (
                                    <button type="button" title="Delete PO line"
                                      className="flex-shrink-0 p-0.5 text-red-700 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                      onClick={async (e) => { e.stopPropagation(); if (!window.confirm('Delete this PO line item?')) return; await onDeletePoLineItem(row.p!.po_line_item_id); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                    </button>
                                  )}
                                  {onlyQ && !onSibling && onAddPoLineItem && (
                                    <button type="button" title="Add this item to PO"
                                      className="flex-shrink-0 p-0.5 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 rounded transition-colors"
                                      onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'add', type: 'po', id: 0, rowIdx: idx, targetId: po.po_id, currency: po.currency, componentId: row.q!.component_id ?? null, showCompSearch: false, qty: String(row.q!.quantity ?? ''), price: String(row.q!.unit_price ?? ''), saving: false }); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14"/></svg>
                                    </button>
                                  )}
                                  {onlyP && onAddQuoteLineItem && (
                                    <button type="button" title="Add this item to Quote"
                                      className="flex-shrink-0 p-0.5 text-sky-400 hover:text-sky-300 hover:bg-sky-500/15 rounded transition-colors"
                                      onMouseDown={(e) => { e.preventDefault(); setEditingLine({ mode: 'add', type: 'quote', id: 0, rowIdx: idx, targetId: qt.quote_id, currency: qt.currency, componentId: row.p!.component_id ?? null, showCompSearch: false, qty: String(row.p!.quantity ?? ''), price: String(row.p!.unit_cost ?? ''), saving: false }); }}>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14"/></svg>
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          });
        })}

        {/* ── Shipment — the courier-page tracker, per live PO (2026-12-07) ──
            Every PO that is a real order can be tracked; a Draft or a
            superseded PO cannot ship. A deal with two POs labels each. */}
        {(() => {
          const shippable = g.pos.filter((p) => !isVoidPo(p.status) && p.status !== 'Draft');
          if (!shippable.length) return null;
          if (!canEditShipments && !shippable.some((p) => (shipmentsByPo.get(String(p.po_id)) ?? []).length)) return null;
          return (
            <div className="mt-4 pt-3 border-t border-slate-700/40 space-y-3" onClick={(e) => e.stopPropagation()}>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">🚢 {t('Shipment')}</p>
              {shipments === null ? (
                <p className="text-[12px] text-slate-500">{t('Loading…')}</p>
              ) : shippable.map((p) => (
                <PoShipments key={p.po_id} po={p} list={shipmentsByPo.get(String(p.po_id)) ?? []} kit={shipKit}
                  label={shippable.length > 1 ? (p.po_number ?? undefined) : undefined} />
              ))}
            </div>
          );
        })()}

        {/* Deleting the whole deal is rare and cannot be undone — it sits at
            the END of the panel now, not above everything you came to read
            (2026-11-14). */}
        {onDeleteDeal && (g.quotes.length > 0 || g.pos.length > 0) && (
          <div className="flex justify-end mt-4 pt-3 border-t border-slate-700/40" onClick={(e) => e.stopPropagation()}>
            {!dealDeletable ? (
              <span className="text-[10px] text-slate-600" title="A PO here has payments or received goods — cancel it instead of deleting the deal">
                🔒 Paid / received — cancel instead of deleting
              </span>
            ) : dealArmed ? (
              <span className="inline-flex items-center gap-1.5 text-[11px]">
                <span className="text-red-300">Delete this whole deal — {g.quotes.length} quote{g.quotes.length !== 1 ? 's' : ''} + {g.pos.length} PO{g.pos.length !== 1 ? 's' : ''}? Cannot be undone.</span>
                <button type="button" disabled={busyDelete}
                  onClick={async () => { setBusyDelete(true); try { await onDeleteDeal(g.quotes.map((q) => String(q.quote_id)), g.pos.map((p) => String(p.po_id))); } finally { setBusyDelete(false); setConfirmDelete(null); } }}
                  className="font-bold text-white bg-red-600 hover:bg-red-500 px-2 py-1 rounded-lg disabled:opacity-50">{busyDelete ? t('Deleting…') : t('Yes, delete')}</button>
                <button type="button" onClick={() => setConfirmDelete(null)} className="text-slate-400 hover:text-slate-200 px-1.5 py-1">{t('Cancel')}</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(dealKey)}
                className="text-[11px] font-semibold text-red-300/80 hover:text-red-300 px-2 py-1 rounded-lg border border-red-500/25 hover:border-red-500/40 hover:bg-red-500/10 transition-colors"
                title="Permanently delete this deal — every quote and PO in it">
                {t('Delete deal')}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  // ── Deal stage → background colors ──────────────────────────────────────

  const STAGE_CLS = {
    quote:      { row: 'border-white/10 hover:bg-white/5',                               open: 'bg-white/5 border-white/15' },
    // Draft reads quieter than active on purpose — it is paperwork, not money
    draft:      { row: 'border-white/5 hover:bg-white/5',                                open: 'bg-white/5 border-white/10' },
    active:     { row: 'bg-blue-500/5 border-blue-500/10 hover:bg-blue-500/10',          open: 'bg-blue-500/10 border-blue-500/20' },
    received:   { row: 'bg-emerald-500/5 border-emerald-500/10 hover:bg-emerald-500/10', open: 'bg-emerald-500/10 border-emerald-500/15' },
    completed:  { row: 'bg-emerald-500/10 border-emerald-500/15 hover:bg-emerald-500/15', open: 'bg-emerald-500/15 border-emerald-500/25' },
    void:       { row: 'border-white/5 hover:bg-white/5 opacity-40',                    open: 'bg-white/5 border-white/10 opacity-50' },
  };

  // ── Deal row renderer ─────────────────────────────────────────────────────

  const renderDealRow = (g: DealGroup, showSupplier = true) => {
    const expanded = expandedKey === g.key;
    const paidPct  = g.totalIdr > 0 ? Math.min(100, (g.paidIdr / g.totalIdr) * 100) : 0;
    const bal      = balanceOf(g);
    const owed     = remainingLabel(bal, fmtMoney);

    return (
      <div
        key={g.key}
        className={`rounded-xl border transition-colors ${expanded ? STAGE_CLS[dealStage(g)].open : STAGE_CLS[dealStage(g)].row}`}
      >
        {/* Two lines (2026-11-14): WHO + WHICH + STAGE + WHEN + HOW MUCH, then
            WHAT is in it and where the money stands. It was three lines with a
            full-width bar, and still never said what the deal held. */}
        {/* A div with a button role, not a <button>: the PO and quote copy
            buttons live inside this header, and a button inside a button is
            not valid HTML — Safari and Firefox hand the tap to the outer one,
            so the card toggled and nothing was copied (owner, 2026-12-08:
            "the copy buttons in deal lookup not working"). Enter / Space on
            the header itself still opens it; on a copy button they copy. */}
        <div
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          className="w-full text-left px-3 py-2 cursor-pointer"
          onClick={() => setExpandedKey(expanded ? null : g.key)}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            setExpandedKey(expanded ? null : g.key);
          }}
        >
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
            <svg
              className={`w-3 h-3 text-slate-600 flex-shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>

            {showSupplier && g.supplier?.supplier_code && (
              <span className="inline-block px-1.5 py-0.5 bg-white/10 text-slate-300 text-[10px] font-semibold rounded leading-none flex-shrink-0">
                {g.supplier.supplier_code}
              </span>
            )}

            {/* Once a deal reaches PO, the PO NUMBER leads (what the warehouse
                and finance quote back); the quote name follows, dimmer. Each PO
                is its own chip, so two POs off one quote read as two orders. */}
            {(() => {
              const activePos = g.pos.filter((p) => !isVoidPo(p.status));
              const shownPos = (activePos.length ? activePos : g.pos).map((p) => p.po_number).filter(Boolean) as string[];
              const quoteName = g.piNumber ?? (g.quotes[0] ? `Q#${g.quotes[0].quote_id}` : null);
              if (shownPos.length > 0) {
                const visible = shownPos.slice(0, 3);
                return (
                  <>
                    {shownPos.length > 1 && (
                      <span className="text-[11px] font-semibold text-slate-400 flex-shrink-0">{shownPos.length} POs</span>
                    )}
                    {visible.map((n) => (
                      <span key={n} className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/10 text-white text-[11px] font-mono font-semibold leading-none flex-shrink-0">{n}</span>
                    ))}
                    {shownPos.length > visible.length && (
                      <span className="text-[11px] text-slate-500 flex-shrink-0">+{shownPos.length - visible.length}</span>
                    )}
                    <CopyBtn text={shownPos.join(', ')} />
                    {quoteName && quoteName !== shownPos[0] && (
                      <span className="text-[11px] text-slate-500 truncate min-w-0 max-w-[140px] sm:max-w-[260px]" title={`Quote source: ${quoteName}`}>{quoteName}</span>
                    )}
                  </>
                );
              }
              return (
                <>
                  <span className="text-xs font-semibold text-white truncate min-w-0 max-w-[240px] sm:max-w-[360px]" title={quoteName ?? undefined}>{quoteName ?? `PO#${g.key}`}</span>
                  <CopyBtn text={quoteName ?? g.key} />
                </>
              );
            })()}

            {/* One stage tag, coloured as on the stage buttons above. The raw
                quote and PO statuses it is made from are on hover and in the
                opened deal. */}
            {(() => {
              const st = dealStage(g);
              return (
                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none flex-shrink-0 ${STAGE_META[st].tag}`}
                  title={[g.quoteStatus && `Quote: ${g.quoteStatus}`, g.poStatus && `PO: ${g.poStatus}`].filter(Boolean).join(' · ')}>
                  <span className={`w-1.5 h-1.5 rounded-full ${STAGE_META[st].dot}`} />
                  {t(STAGE_META[st].label)}
                </span>
              );
            })()}

            {mismatchGroupIds.has(g.key) && !acknowledgedDealMismatches.has(g.key) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-semibold rounded leading-none flex-shrink-0">
                ⚠ {t('Mismatch')}
                <button
                  title="Dismiss mismatch warning for this deal"
                  onClick={(e) => { e.stopPropagation(); setAcknowledgedDealMismatches((prev) => new Set([...prev, g.key])); }}
                  className="ml-0.5 opacity-60 hover:opacity-100 hover:text-amber-200 transition-opacity leading-none"
                >
                  ×
                </button>
              </span>
            )}

            {/* No PO: show Create PO button for any quote-only deal */}
            {g.quotes.length > 0 && g.pos.length === 0 && (() => {
              const tq = g.quotes.find((q) => q.status === 'Accepted')
                      ?? g.quotes.find((q) => q.status === 'Open' || !q.status)
                      ?? g.quotes[0];
              return onCreatePO && tq ? (
                <button
                  onMouseDown={(e) => { e.stopPropagation(); onCreatePO(String(tq.quote_id)); }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white/10 text-slate-300 text-[10px] font-semibold rounded leading-none flex-shrink-0 hover:bg-white/15 transition-colors"
                >
                  <span>+</span><span>{t('Create PO')}</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-600 flex-shrink-0">No PO</span>
              );
            })()}

            {/* When and how much, at the right edge where the eye scans a column */}
            <span className="ml-auto flex items-baseline gap-3 text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
              <span>{fmtDate(g.latestDate)}</span>
              {g.totalIdr > 0 && (
                g.totalForeignCurrency && g.totalForeignAmount > 0 ? (
                  <span className="text-slate-200 font-semibold" title={`= ${fmtIdr(g.totalIdr)}`}>
                    {fmtCcy(g.totalForeignAmount, g.totalForeignCurrency)}
                    <span className="text-slate-500 font-normal ml-1">≈ {fmtIdr(g.totalIdr)}</span>
                  </span>
                ) : (
                  <span className="text-slate-200 font-semibold">{fmtIdr(g.totalIdr)}</span>
                )
              )}
            </span>
          </div>

          {/* Line 2: what is in it · how far the deal has got · where the money stands */}
          {(() => {
            const c = contentsOf(g);
            const jr = journeyOfDeal(g);
            if (!c && !(g.totalIdr > 0) && !jr) return null;
            return (
              <div className="mt-1 pl-5 flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px]">
                {showSupplier && g.supplier && <span className="text-slate-400">{g.supplier.supplier_name}</span>}
                {c && (
                  <span className="text-slate-400 truncate min-w-0 flex-1 basis-[12rem]" title={c.all}>
                    {c.lead}
                    {c.more > 0 && <span className="text-slate-500"> {tf('+{n} more', { n: c.more })}</span>}
                  </span>
                )}
                {(g.totalIdr > 0 || jr) && (
                  // Wraps on a phone: the journey bar and the money each stay
                  // whole, the money dropping under the bar when it must.
                  <span className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1 tabular-nums [&>*]:whitespace-nowrap">
                    {/* The journey's preview (2026-12-08) replaces the plain
                        payment bar: its balance segment fills as the money
                        goes out, and the rest says how far the order is. */}
                    {jr ? <JourneyBar j={jr} /> : (
                      <span className="w-16 sm:w-24 h-1.5 bg-slate-700/80 rounded-full overflow-hidden flex-shrink-0">
                        <span className={`block h-full rounded-full ${payBarCls(bal.settled, paidPct)}`}
                          style={{ width: `${bal.settled ? 100 : paidPct}%` }} />
                      </span>
                    )}
                    {g.totalIdr > 0 && (<>
                    {/* The amount to TRANSFER, in the currency the supplier is
                        owed in; the rupiah beside it is what it costs today
                        (the tooltip names the rate). `bal.settled`, not the
                        rupiah figure, decides "paid": a foreign order paid in
                        full still shows a rupiah difference when the rate moved. */}
                    {owed ? (
                      <span className="font-semibold text-amber-400"
                        title={`Still to transfer${bal.remainingIdr ? ` — about ${fmtIdr(bal.remainingIdr)} ${rateNote(bal)}` : ''}${bal.anyAssumedRate ? '. Some payments carry no rate of their own, so this is approximate.' : ''}`}>
                        {tf('{amount} to pay', { amount: owed })}
                        {bal.remainingIdr != null && bal.remainingIdr > 0 && bal.idrSource && (
                          <span className="text-[10px] font-normal text-slate-500 ml-1">≈ {fmtIdr(bal.remainingIdr)}</span>
                        )}
                      </span>
                    ) : (
                      <span className={bal.settled ? 'text-emerald-400' : 'text-slate-500'}>
                        {bal.settled ? t('Paid') : tf('{pct}% paid', { pct: paidPct.toFixed(0) })}
                      </span>
                    )}
                    </>)}
                  </span>
                )}
              </div>
            );
          })()}

          {/* Line 3, only while goods move: where they are, as one line. */}
          {!shipping && (() => {
            const list = shipmentsOf(g);
            const lead = leadShipment(list, shipKit.poById);
            if (!lead || !MOVING.has(lead.stage)) return null;
            return (
              <div className="mt-1 pl-5 flex min-w-0">
                <ShipmentLine s={lead.s} stage={lead.stage} received={lead.received} kit={shipKit} more={list.filter(isMoving).length - 1} />
              </div>
            );
          })()}
        </div>

        {/* Expanded detail */}
        {expanded && (
          <div className="px-3 pb-3">
            {renderDetail(g)}
          </div>
        )}
      </div>
    );
  };

  // ── Compact table view ───────────────────────────────────────────────────

  const renderDealTable = (groups: DealGroup[], showSupplier = true) => {
    // Header sort overrides the incoming order until cleared by another click
    const STAGE_ORDER = ['quote', 'draft', 'active', 'received', 'completed', 'void'];
    const refOf = (g: DealGroup) => g.piNumber ?? (g.quotes[0] ? `Q#${g.quotes[0].quote_id}` : `PO#${g.pos[0]?.po_number ?? g.key}`);
    const sortedGroups = !colSort ? groups : [...groups].sort((a, b) => {
      let cmp = 0;
      switch (colSort.key) {
        case 'pi':          cmp = refOf(a).localeCompare(refOf(b), undefined, { numeric: true }); break;
        case 'supplier':    cmp = (a.supplier?.supplier_name ?? '').localeCompare(b.supplier?.supplier_name ?? ''); break;
        case 'date':        cmp = (a.latestDate ?? '').localeCompare(b.latestDate ?? ''); break;
        case 'stage':       cmp = STAGE_ORDER.indexOf(dealStage(a)) - STAGE_ORDER.indexOf(dealStage(b)); break;
        case 'total':       cmp = a.totalIdr - b.totalIdr; break;
        case 'paid':        cmp = (a.totalIdr > 0 ? a.paidIdr / a.totalIdr : 0) - (b.totalIdr > 0 ? b.paidIdr / b.totalIdr : 0); break;
        // Rank by what is actually still to be sent, converted to rupiah so a
        // CNY deal and a USD deal can sit in one ordering. `outstandingIdr` is
        // the old books figure and would rank a settled foreign PO above an
        // unpaid one whenever the rate moved.
        case 'outstanding': cmp = (balanceOf(a).remainingIdr ?? 0) - (balanceOf(b).remainingIdr ?? 0); break;
      }
      return colSort.dir === 'asc' ? cmp : -cmp;
    });
    return (
    <div className="overflow-x-auto rounded-xl border border-slate-800/80">
      {/* Fixed column widths (2026-11-14): every vendor group is its own
          table, and with automatic widths each one put its columns somewhere
          else — "Date" wandered 190px between groups on one screen. Now the
          reference column takes what is left and the rest line up. */}
      <table className="w-full min-w-[760px] table-fixed text-xs border-collapse">
        <colgroup>
          <col />
          {showSupplier && <col className="w-[200px]" />}
          <col className="w-[92px]" />
          <col className="w-[104px]" />
          <col className="w-[140px]" />
          <col className="w-[170px]" />
          <col className="w-[170px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-slate-700/60 bg-slate-900/80">
            {([
              ['pi', 'Deal', 'text-left'], ['supplier', 'Supplier', 'text-left'], ['date', 'Date', 'text-left'], ['stage', 'Stage', 'text-left'],
              ['total', 'Total', 'text-right'], ['paid', 'Paid', 'text-right'], ['outstanding', 'To transfer', 'text-right'],
            ] as const).filter(([k]) => showSupplier || k !== 'supplier').map(([k, label, align]) => (
              <th key={k} className={`py-2 px-3 whitespace-nowrap ${align}`}>
                <button onClick={() => clickCol(k)} title={`Sort by ${label.toLowerCase()} — click again to flip`}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-widest transition-colors ${
                    colSort?.key === k ? 'text-slate-200' : 'text-slate-400 hover:text-slate-300'}`}>
                  {/* Total and Paid are rupiah-converted on every deal, so the
                      unit is said once here; To transfer stays per-row (each
                      deal owes in its own currency). */}
                  {k === 'total' ? <>{t('Total')} ({moneyUnit()})</>
                    : k === 'paid' ? <>{t('Amount paid')} ({moneyUnit()})</>
                    : t(label)}
                  <span className={`text-[8px] ${colSort?.key === k ? 'text-emerald-400' : 'text-transparent'}`}>
                    {colSort?.key === k && colSort.dir === 'desc' ? '▼' : '▲'}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedGroups.map((g) => {
            const stage   = dealStage(g);
            const expanded = expandedKey === g.key;
            const dealRef = g.piNumber ?? (g.quotes[0] ? `Q#${g.quotes[0].quote_id}` : `PO#${g.pos[0]?.po_number ?? g.key}`);
            const paidPct = g.totalIdr > 0 ? Math.min(100, (g.paidIdr / g.totalIdr) * 100) : 0;
            const settled = balanceOf(g).settled;
            const contents = contentsOf(g);
            return (
              <Fragment key={g.key}>
              <tr
                onClick={() => setExpandedKey(expanded ? null : g.key)}
                aria-expanded={expanded}
                className={`border-b border-slate-800/40 last:border-0 cursor-pointer transition-colors hover:bg-slate-800/30 ${
                  expanded ? 'bg-slate-800/40' :
                  stage === 'active'     ? 'bg-indigo-500/5' :
                  stage === 'received'   ? 'bg-emerald-500/5' :
                  stage === 'completed'  ? 'bg-emerald-500/8' :
                  stage === 'void' ? 'opacity-40' : ''
                }`}
              >
                <td className="py-2 px-3 font-semibold text-white min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0 whitespace-nowrap overflow-hidden">
                    {/* The chevron is what says "this row opens" */}
                    <svg className={`w-3 h-3 text-slate-600 flex-shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90 text-slate-300' : ''}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                    {dealRef}
                    {/* Copy the reference without opening the row */}
                    <CopyBtn text={dealRef} />
                    {/* One PO on the deal: copy its number from the list too */}
                    {g.pos.length === 1 && g.pos[0].po_number && g.pos[0].po_number !== dealRef && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-normal text-slate-600">
                        <span className="font-mono">{g.pos[0].po_number}</span>
                        <CopyBtn text={g.pos[0].po_number} />
                      </span>
                    )}
                  </span>
                  {/* What is in it — the biggest line, then how many more */}
                  {contents && (
                    <span className="block pl-[18px] text-[11px] font-normal text-slate-500 truncate" title={contents.all}>
                      {contents.lead}{contents.more > 0 ? ` ${tf('+{n} more', { n: contents.more })}` : ''}
                    </span>
                  )}
                  {(() => {
                    const list = shipmentsOf(g);
                    const lead = leadShipment(list, shipKit.poById);
                    if (!lead || !MOVING.has(lead.stage)) return null;
                    return (
                      <span className="flex pl-[18px] font-normal min-w-0 overflow-hidden">
                        <ShipmentLine s={lead.s} stage={lead.stage} received={lead.received} kit={shipKit} more={list.filter(isMoving).length - 1} />
                      </span>
                    );
                  })()}
                </td>
                {showSupplier && (
                <td className="py-2 px-3 whitespace-nowrap">
                  {g.supplier?.supplier_code && (
                    <span className="inline-block px-1.5 py-0.5 bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold rounded leading-none mr-1.5">
                      {g.supplier.supplier_code}
                    </span>
                  )}
                  <span className="text-slate-400">{g.supplier?.supplier_name ?? '—'}</span>
                </td>
                )}
                <td className="py-2 px-3 text-slate-400 whitespace-nowrap tabular-nums">{fmtDate(g.latestDate)}</td>
                <td className="py-2 px-3 whitespace-nowrap">
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none ${STAGE_META[stage].tag}`}
                    title={[g.quoteStatus && `Quote: ${g.quoteStatus}`, g.poStatus && `PO: ${g.poStatus}`].filter(Boolean).join(' · ')}>
                    <span className={`w-1.5 h-1.5 rounded-full ${STAGE_META[stage].dot}`} />
                    {t(STAGE_META[stage].label)}
                  </span>
                  {(() => { const jr = journeyOfDeal(g); return jr && <div className="mt-1.5"><JourneyBar j={jr} label={false} barClass="w-20" /></div>; })()}
                </td>
                <td className="py-2 px-3 text-right text-slate-300 tabular-nums whitespace-nowrap">
                  {g.totalIdr > 0 ? fmtMoneyCell(g.totalIdr) : '—'}
                </td>
                <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  <div className="flex items-center justify-end gap-2">
                    {g.totalIdr > 0 && (
                      <div className="w-10 h-1 bg-slate-700 rounded-full overflow-hidden flex-shrink-0">
                        <div
                          className={`h-full rounded-full ${payBarCls(settled, paidPct)}`}
                          style={{ width: `${settled ? 100 : paidPct}%` }}
                        />
                      </div>
                    )}
                    <span className="text-emerald-300">{g.paidIdr > 0 ? fmtMoneyCell(g.paidIdr) : '—'}</span>
                  </div>
                </td>
                <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                  {/* The transfer amount leads; the rupiah it will cost sits
                      under it, quieter, because it is an estimate and the
                      first number is not. */}
                  {(() => {
                    const bal  = balanceOf(g);
                    const owed = remainingLabel(bal, fmtMoney);
                    if (!owed) return <span className="text-slate-600">—</span>;
                    return (
                      <span className="inline-flex flex-col items-end leading-tight"
                        title={`Still to transfer${bal.remainingIdr ? ` — about ${fmtIdr(bal.remainingIdr)} ${rateNote(bal)}` : ''}`}>
                        <span className="text-amber-300 font-bold">
                          {owed}
                          {/* Visible without expanding the row: a booked rate
                              this far from the market makes every rupiah total
                              for the deal wrong, and the person reading this
                              column is the one about to move money. */}
                          {bal.anySuspectRate && <span className="text-red-400 ml-1" title="This deal's PO is booked at an exchange rate far from the market — the foreign amount is right, every rupiah figure for it is not. Open the deal for detail.">⚠</span>}
                        </span>
                        {bal.remainingIdr != null && bal.remainingIdr > 0 && bal.idrSource && (
                          <span className="text-[10px] text-slate-500">≈ {fmtIdr(bal.remainingIdr)}</span>
                        )}
                      </span>
                    );
                  })()}
                </td>
              </tr>
              {expanded && (
                <tr className="border-b border-slate-800/40 bg-slate-950/50">
                  {/* Exactly the table's column count: one more and a fixed-layout
                      table invents an empty column and shrinks the real ones. */}
                  <td colSpan={showSupplier ? 7 : 6} className="px-3 py-3">{renderDetail(g)}</td>
                </tr>
              )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
    );
  };

  // ── Left-panel item (vendor or company) ───────────────────────────────────


  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* ── One view, one toolbar ────────────────────────────────────────────
          There used to be three tabs here — All Deals / By Vendor / By Company
          — and a visit began by guessing which one held your answer. They were
          not three questions, they were one question with a filter on it: the
          two extra pages re-rendered the same deals behind a picker.

          So the picker moved into the bar. Choosing a vendor now narrows the
          list in place, renumbers every stage chip, and re-reads the three
          money figures for that vendor — which is exactly what By Vendor did,
          minus the page. (Owner, 2026-09-16.)

          The four big stat cards went with them: the stage chips below already
          carry the same counts, and a number shown twice is a number that can
          disagree with itself. */}
      {/* A BL / AWB the Inbox read (/purchasing?tab=lookup&bl=<item>): confirm
          it into a shipment, then land on its deal with the tracker open. */}
      {blItemId && blOpen && (
        <div className="mb-4">
          <BlShipmentForm itemId={blItemId} kit={shipKit} onCancel={() => setBlOpen(false)}
            onSaved={(poId) => {
              setBlOpen(false);
              const po = pos.find((p) => String(p.po_id) === poId);
              const g = allGroups.find((x) => x.pos.some((p) => String(p.po_id) === poId));
              setShipping(false);
              setStageFilter('all');
              setStepFilter('');
              rangeTouched.current = true;
              setRange(ALL_TIME);
              setSelectedSuppId(null);
              setSelectedCompId(null);
              if (po) setSearch(po.pi_number || po.po_number || '');
              if (g) setExpandedKey(g.key);
            }} />
        </div>
      )}
      {/* What to do next on the buy side (2026-10-23). Hidden when nothing needs doing. */}
      <PurchasingInbox pos={pos} poItems={poItems} poCosts={poCosts} quotes={quotes}
        supplierName={(id) => suppliers.find((x) => x.supplier_id === id)?.supplier_name ?? ''}
        receiptMoves={receiptMoves} onOpenDeal={openDealFromInbox} onPayments={onPayments} />
      <div>
          {/* ── Row 1: what you are looking at ──────────────────────────────
              Every control dresses from constants/controls.ts — one height, one
              radius, one border (owner's standing rule, 2026-09-10). The vendor
              and company pickers are the two deleted tabs, in their proper
              form. */}
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search PI, PO, supplier or company…')}
              className={`${BAR_INPUT} flex-1 min-w-[160px] sm:min-w-[200px] max-w-sm`}
            />
            {/* New Deal left the menu (2026-10-23); starting one is a button where the deals are. */}
            <Link href="/purchasing?tab=quoting" className={`${BAR_BTN} ${BAR_BTN_ON_SKY} px-3 font-semibold`}>+ {t('New deal')}</Link>
            {/* Zero-entry (2026-11-22): the same deal, read from the supplier's document instead of typed. */}
            <Link href="/inbox" className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`} title={t('Drop a supplier PI or quote; ICAPROC reads it and proposes the deal')}>{t('From a document')}</Link>
            {/* Vendors are ordered by what we OWE them, not alphabetically:
                opening the list should answer "who is waiting for money" before
                it answers "where is B". */}
            <select
              value={selectedSuppId ?? ''}
              onChange={(e) => { setSelectedSuppId(e.target.value || null); setExpandedKey(null); }}
              className={`${BAR_SELECT} grow basis-[calc(50%-0.25rem)] min-w-0 sm:grow-0 sm:basis-auto sm:max-w-[190px]`}
              title="Narrow to one vendor — the stage counts and the totals follow"
            >
              <option value="">{t('All vendors')}</option>
              {vendorStats.map(({ supplier, dealCount }) => (
                <option key={String(supplier.supplier_id)} value={String(supplier.supplier_id)}>
                  {supplier.supplier_code ? `${supplier.supplier_code} · ` : ''}{supplier.supplier_name} ({dealCount})
                </option>
              ))}
            </select>
            <select
              value={selectedCompId ?? ''}
              onChange={(e) => { setSelectedCompId(e.target.value || null); setExpandedKey(null); }}
              className={`${BAR_SELECT} grow basis-[calc(50%-0.25rem)] min-w-0 sm:grow-0 sm:basis-auto sm:max-w-[190px]`}
              title="Narrow to the company that bought — the stage counts and the totals follow"
            >
              <option value="">{t('All companies')}</option>
              {companyStats.map(({ company, dealCount }) => (
                <option key={String(company.company_id)} value={String(company.company_id)}>
                  {company.legal_name} ({dealCount})
                </option>
              ))}
            </select>
            {/* The Progress board's columns, as a filter: deals waiting for one step. */}
            <select
              value={stepFilter}
              onChange={(e) => { setStepFilter(e.target.value as StepId | ''); setExpandedKey(null); }}
              className={`${stepFilter ? BAR_SELECT_ON : BAR_SELECT} grow basis-[calc(50%-0.25rem)] min-w-0 sm:grow-0 sm:basis-auto sm:max-w-[210px]`}
              title={t('Deals whose next step is this one — the counts follow the other filters')}
            >
              <option value="">{t('Any next step')}</option>
              {STEP_ORDER.filter((id) => stepCounts.has(id) || id === stepFilter).map((id) => (
                <option key={id} value={id}>{tf('Waiting for {step}', { step: t(STEP_LABEL[id]) })} ({stepCounts.get(id) ?? 0})</option>
              ))}
            </select>
            <DateRangeFilter value={range} onChange={(r) => { rangeTouched.current = true; setRange(r); }} label="Deal date" accent="sky" align="left" />
            <span className="flex-1 hidden sm:block" />
            {/* On the way is always cards (each carries its tracker), so the toggle steps aside. */}
            {!shipping && <span className="ml-auto sm:ml-0"><LayoutToggle value={layout} onChange={setLayout} accent="sky" /></span>}
          </div>

          {/* ── Row 2: stage chips, then the position ─────────────────────────
              Each chip carries its stage's colour — the same dot as the tag on
              every deal — which is what the old legend row tried to say from
              a line nobody could click. On a phone the chips are one line that
              scrolls sideways instead of three wrapped rows. */}
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            <div className="flex items-center gap-1.5 overflow-x-auto sm:overflow-visible sm:flex-wrap max-w-full -mx-1 px-1 pb-0.5 sm:pb-0 scrollbar-none">
            {[
              { key: 'active' as const,     label: 'Active',   count: summary.activeDeals },
              { key: 'quote' as const,      label: 'Quotes',   count: summary.quoteOnlyDeals },
              { key: 'draft' as const,      label: 'Drafts',   count: summary.drafts },
              { key: 'received' as const,   label: 'Received', count: summary.received },
              { key: 'completed' as const,  label: 'Done',     count: summary.completed },
              { key: 'void' as const,       label: 'Void',     count: summary.voided },
              { key: 'all' as const,        label: 'All',      count: summary.total },
            ].map(({ key, label, count }) => {
              const on = stageFilter === key;
              // A chip holding nothing is not a filter, it is a dead end — say
              // so by look rather than by letting someone click into an empty
              // list. Same rule as the Selling Prices chips.
              const dead = count === 0 && !on;
              return (
                <button key={key} type="button" disabled={dead} aria-pressed={on}
                  onClick={() => setStageFilter(key)}
                  className={`${BAR_BTN} flex-shrink-0 gap-1.5 pl-2.5 pr-2 ${
                    dead ? 'bg-slate-800/40 border-slate-800 text-slate-600 cursor-default'
                    : on ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>
                  {key !== 'all' && <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dead ? 'opacity-40' : ''} ${STAGE_META[key].dot}`} aria-hidden="true" />}
                  {t(label)}
                  <span className={`tabular-nums text-xs sm:text-[11px] font-semibold px-1 rounded ${
                    dead ? 'text-slate-700' : on ? 'bg-black/25' : 'text-slate-500'}`}>{count}</span>
                </button>
              );
            })}
            {mismatchGroupIds.size > 0 && (
              <button type="button" aria-pressed={filterMismatch}
                onClick={() => setFilterMismatch((v) => !v)}
                title="Deals whose quote and PO do not agree on what was ordered"
                className={`${BAR_BTN} flex-shrink-0 gap-1.5 pl-2.5 pr-2 ${
                  filterMismatch ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-amber-300 hover:border-amber-500/40'}`}>
                ⚠ {t('Mismatch')}
                <span className={`tabular-nums text-xs sm:text-[11px] font-semibold px-1 rounded ${
                  filterMismatch ? 'bg-black/25' : 'text-slate-500'}`}>{mismatchGroupIds.size}</span>
              </button>
            )}
            {(movingKeys.size > 0 || shipping) && (
              <button type="button" aria-pressed={shipping}
                onClick={() => {
                  const on = !shipping;
                  setShipping(on);
                  if (on) { setStageFilter('all'); rangeTouched.current = true; setRange(ALL_TIME); }
                }}
                title={t('Imports still moving — booked, on the water, at port or in customs')}
                className={`${BAR_BTN} flex-shrink-0 gap-1.5 pl-2.5 pr-2 ${shipping ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>
                🚢 {t('On the way')}
                <span className={`tabular-nums text-xs sm:text-[11px] font-semibold px-1 rounded ${
                  shipping ? 'bg-black/25' : 'text-slate-500'}`}>{movingKeys.size}</span>
              </button>
            )}
            </div>

            {/* The three figures from the old By Vendor header. They describe
                the rows ON SCREEN, so they re-read themselves as you filter —
                which is what made the separate page unnecessary. Not buttons:
                nothing to click, so nothing that looks clickable. */}
            {/* On the way is about WHEN, not money (owner, 2026-12-08: "no need to show
                value of PO in shipment tracker"). */}
            {money.ordered > 0 && !shipping && (
              <div className={`${BAR_BTN} w-full sm:w-auto sm:ml-auto gap-3 px-3 max-w-full overflow-x-auto bg-slate-800/60 border-slate-700/60 cursor-default whitespace-nowrap`}
                title="Across the deals currently shown. Paid is ordered minus outstanding.">
                <span className="text-slate-500">{t('Ordered')} <span className="text-slate-200 font-semibold tabular-nums">{fmtIdr(money.ordered)}</span></span>
                <span className="text-slate-500">{t('Paid')} <span className="text-emerald-300 font-semibold tabular-nums">{fmtIdr(money.paid)}</span></span>
                <span className="text-slate-500">{t('Outstanding')} <span className={`font-semibold tabular-nums ${money.outstanding > 0 ? 'text-amber-300' : 'text-slate-400'}`}>{fmtIdr(money.outstanding)}</span></span>
              </div>
            )}
          </div>

          {/* Opening on Active is right for the daily job and wrong for a
              search: type a PO number for a deal that has since completed and
              the list goes quiet while the match sits one chip away. Say so,
              and offer the one click — never silently widen the filter, and
              never leave someone staring at an empty list that HAS an answer. */}
          {search.trim() && stageFilter !== 'all' && scoped.length > filtered.length && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/25 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-sky-200">
                {scoped.length - filtered.length} more {scoped.length - filtered.length === 1 ? 'match' : 'matches'} outside <span className="font-semibold">{stageFilter}</span>.
              </span>
              <button type="button" onClick={() => setStageFilter('all')}
                className="ml-auto px-2 py-1 rounded-md border border-sky-500/40 text-sky-200 font-semibold hover:bg-sky-500/15 transition-colors">
                {t('Show all stages')}
              </button>
            </div>
          )}

          {/* ── Deal list or table, one section per vendor ── */}
          {filtered.length === 0 ? (
            <p className="text-xs text-slate-600 italic py-6 text-center">{shipping ? t('Nothing on the way.') : t('No deals found')}</p>
          ) : shipping ? (
            /* On the way (owner, 2026-12-08): one row per vessel / BL /
               container with the POs that travel in it, by supplier → loaded
               → ETD → ETA. A PO chip opens its deal. */
            <ShipmentBoard shipments={movingShipments} kit={shipKit} itemsOf={boardItemsOf} />
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>{vendorSections.length === 1 ? t('1 vendor') : tf('{n} vendors', { n: vendorSections.length })}</span>
                <button type="button"
                  onClick={() => setCollapsed(collapsed.size >= vendorSections.length ? new Set() : new Set(vendorSections.map((v) => v.key)))}
                  className="ml-auto font-semibold text-slate-400 hover:text-white transition-colors">
                  {collapsed.size >= vendorSections.length ? t('Expand all') : t('Collapse all')}
                </button>
              </div>
              {vendorSections.map((v) => {
                const open = !collapsed.has(v.key);
                const shown = fullSections.has(v.key) ? v.deals : v.deals.slice(0, SECTION_PAGE);
                const ordered = v.deals.reduce((sum, g) => sum + g.totalIdr, 0);
                // The TRANSFER total at today's rate — the same basis as the
                // column under it.
                const out = v.deals.reduce((sum, g) => sum + (balanceOf(g).remainingIdr || 0), 0);
                const stages = new Map<string, number>();
                for (const g of v.deals) stages.set(dealStage(g), (stages.get(dealStage(g)) ?? 0) + 1);
                return (
                  <section key={v.key} className="rounded-xl border border-slate-800/80 bg-slate-900/30">
                    <button type="button" aria-expanded={open}
                      onClick={() => setCollapsed((prev) => { const n = new Set(prev); if (n.has(v.key)) n.delete(v.key); else n.add(v.key); return n; })}
                      className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left hover:bg-white/[0.03] rounded-xl transition-colors">
                      <svg className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                      {v.code && (
                        <span className="px-1.5 py-0.5 bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold rounded leading-none">{v.code}</span>
                      )}
                      <span className="text-[13px] font-bold text-white">{v.key === NO_VENDOR ? t('No vendor') : v.name || '—'}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">{v.deals.length === 1 ? t('1 deal') : tf('{n} deals', { n: v.deals.length })}</span>
                      <span className="hidden sm:inline-flex items-center gap-2.5 text-[11px] text-slate-500">
                        {STAGE_KEYS.filter((k) => stages.get(k)).map((k) => (
                          <span key={k} className="inline-flex items-center gap-1">
                            <span className={`w-1.5 h-1.5 rounded-full ${STAGE_META[k].dot}`} aria-hidden="true" />
                            {t(STAGE_META[k].label)} {stages.get(k)}
                          </span>
                        ))}
                      </span>
                      <span className="ml-auto flex items-baseline gap-3 text-[11px] text-slate-500 tabular-nums">
                        {ordered > 0 && <span>{t('Ordered')} <span className="text-slate-300 font-semibold">{fmtIdr(ordered)}</span></span>}
                        {out > 0 && (
                          <span title="What is still to be transferred on these deals, converted at today's reference rate">
                            {t('to transfer')} ≈ <span className="text-amber-300 font-semibold">{fmtIdr(out)}</span>
                          </span>
                        )}
                      </span>
                    </button>
                    {open && (
                      <div className="px-2 pb-2">
                        {tableView ? renderDealTable(shown, false) : (
                          <div className="space-y-1.5">{shown.map((g) => renderDealRow(g, false))}</div>
                        )}
                        {v.deals.length > shown.length && (
                          <button onClick={() => setFullSections((prev) => new Set(prev).add(v.key))}
                            className="mt-2 w-full py-2 rounded-lg border border-slate-800 text-[11px] text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors">
                            {tf('Show all {n} — {m} more not shown', { n: v.deals.length, m: v.deals.length - shown.length })}
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
      </div>
    </div>
  );
}
