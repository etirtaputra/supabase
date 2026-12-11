'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createSupabaseClient } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { useSupabaseData } from '@/hooks/useSupabaseData';
import { useProposalsGate } from '@/hooks/useProposalsGate';
import { computeTUCMap, pickCost, fxFromHistory, priceAgeDays, AGED_PRICE_DAYS, type CostEntry } from '@/lib/computeTUC';
import { useEpcCostBase } from '@/hooks/useEpcCostBase';
import { deriveExchangeRates } from '@/lib/exchangeRates';
import { fetchUsedEntries, quoteContext, QUOTE_CONTEXT_COLS, type QuoteContextRow } from '@/lib/usedPrices';
import { EXPORT_COL_KEYS, EXPORT_COL_LABELS } from '@/lib/exportCols';
import { useExportCols } from '@/hooks/useExportCols';
import { quoteFileName } from '@/lib/quoteFilename';
import { useDragReorder, DRAGGING_ROW, REORDER_ROW } from '@/components/ui/dragReorder';
import QuoteNoteThread from '@/components/ui/QuoteNoteThread';
import { lineWp, wpPerModule, systemWp } from '@/lib/quoteWp';
import MigrationBanner from '@/components/ui/MigrationBanner';
import MobileNotice from '@/components/ui/MobileNotice';
import DocumentPresence from '@/components/ui/DocumentPresence';
import Celebrate from '@/components/ui/Celebrate';
import { peersByFocus, firstName as presenceFirstName, type DocPeer } from '@/lib/presence';
import { useEpcLobby } from '@/hooks/useEpcLobby';
import { normField, nearestDuplicate } from '@/lib/proposalFields';
import { evalFormula } from '@/lib/formula';
import ProposalFieldInput from '@/components/ui/ProposalFieldInput';
import EnergyEconomicsCard from '@/components/ui/EnergyEconomicsCard';
import type { EconAssumptions } from '@/lib/energyEconomics';
import { PROJECT_TYPES, composeDescription, specFileTag, isSolarType, specsForType, type ProjectType, type SystemSpecs, type Phase } from '@/lib/projectSpec';
import { storageSize } from '@/lib/quoteStorage';
import { lineAcWatts } from '@/lib/quoteAc';
import { SECTION_GROUPS, STANDARD_SECTIONS, QUOTE_UNITS, type SectionGroup, type ProjectQuote, type QuoteSection, type QuoteItem } from '@/types/quotes';
import type { Component } from '@/types/database';
import { fmtDayTime, fmtRupiah, fmtRupiahDoc, fmtIntDoc, fmtMoneyCell, moneyUnit } from '@/lib/formatters';
import { isOfferable } from '@/lib/itemVisibility';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { badgeMap, stateIds, isProposalLocked } from '@/lib/lifecycles';
import { groupProposals, type GroupableQuote } from '@/lib/proposalGroups';
import { proposalChecks } from '@/lib/proposalChecks';
import { catalogMatches, lastQuotedDates } from '@/lib/catalogSearch';
import { rankLibrary, exactEntry, nearEntries, mainComponentKind, libraryErrorKey, libNorm, type MainKind } from '@/lib/libraryMatch';
import { useSettings } from '@/hooks/useSettings';
import { useT } from '@/hooks/useT';
import { usePageTitle } from '@/hooks/usePageTitle';
import { FlagDialog, FlagIcon, WaitingStrip, PdfGuard, type Person } from '@/components/ui/QuoteFlags';
import { BomStrip, BomLineMark } from '@/components/bomCalc/BomOrigin';
import { fetchBomOrigin, type BomOrigin } from '@/lib/bomOrigin';
import { bomDeviations } from '@/lib/bomCalc/proposal';
import {
  fetchFlags, raiseFlag, reassignFlag, clearFlag, openFlagByItem, waitingLines, personName, TAGGABLE_ROLES,
  type FlagKind, type QuoteFlag,
} from '@/lib/quoteFlags';

// ── Types ──────────────────────────────────────────────────────────────────────

interface DraftItem {
  item_id: string;
  parent_item_id: string | null;
  component_id: string | null;
  description: string;
  brand: string;
  quantity: string;
  qty_formula: string;   // internal Excel-style formula behind quantity
  eng_note: string;      // internal engineering notes, never exported
  unit: string;
  cost_price: string;
  sell_price: string;
  sort_order: number;
  /** Supplied by owner — this line alone (see DraftSection.sbo for a whole section). */
  sbo: boolean;
  /** The prices this line had before SBO zeroed them — switching SBO off puts them back. */
  sboPrev?: { cost: string; sell: string };
  _deleted?: boolean;
}
interface DraftSection {
  section_id: string;
  group_key: SectionGroup;
  title: string;
  lead_time: string;
  sort_order: number;
  /** Supplied by owner: every line priced 0, tinted, printed "Supplied by owner". */
  sbo: boolean;
  items: DraftItem[];
  _deleted?: boolean;
}

/** A line the owner supplies — on its own, or because its whole section is. */
const isOwnerSupplied = (sec: Pick<DraftSection, 'sbo'>, item: Pick<DraftItem, 'sbo'>) => sec.sbo || item.sbo;

// ── Helpers ────────────────────────────────────────────────────────────────────

function uid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function num(s: string) { const n = parseFloat(s); return isNaN(n) ? null : n; }

// Excel-style quantity formulas: "=2520*720" → 1814400 — shared with the
// sales quote editor via lib/formula.ts.

// A qty formula may reference another line by its row number: "=R3*2" or "=#3/4"
// (R3 = the quantity of row 3). getRow(n) returns that row's resolved quantity.
const QTY_REF_RE = /[R#]\d+/i;
function evalFormulaRefs(raw: string, getRow: (n: number) => number | null): number | null {
  let bad = false;
  const expr = raw.replace(/^=/, '').replace(/,/g, '')
    .replace(/[R#](\d+)/gi, (_m, d: string) => {
      const v = getRow(parseInt(d, 10));
      if (v == null || !isFinite(v)) { bad = true; return '0'; }
      return `(${v})`;
    }).trim();
  if (bad || !expr || !/^[0-9+\-*/().\s]+$/.test(expr)) return null;
  try {
    const v = Function(`"use strict"; return (${expr});`)();
    return typeof v === 'number' && isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

// Ordered "rows" = non-deleted main line items in display order (row 1 = first).
function orderedRows(sections: DraftSection[]): DraftItem[] {
  const rows: DraftItem[] = [];
  for (const s of sections) {
    if (s._deleted) continue;
    for (const it of s.items) if (!it.parent_item_id && !it._deleted) rows.push(it);
  }
  return rows;
}
// Resolve every row's quantity, honoring =R<n> references (cycle-safe via a
// visited stack; a referenced-cell cycle falls back to the stored value).
function resolveRowValues(sections: DraftSection[]): Map<string, number> {
  const rows = orderedRows(sections);
  const memo = new Map<string, number>();
  const stack = new Set<string>();
  const resolveIdx = (idx: number): number | null => {
    const it = rows[idx];
    if (!it) return null;
    if (memo.has(it.item_id)) return memo.get(it.item_id)!;
    const f = it.qty_formula;
    if (!f || !QTY_REF_RE.test(f)) { const v = num(it.quantity) ?? 0; memo.set(it.item_id, v); return v; }
    if (stack.has(it.item_id)) return null; // reference cycle
    stack.add(it.item_id);
    const v = evalFormulaRefs(f, (n) => resolveIdx(n - 1));
    stack.delete(it.item_id);
    const val = v ?? (num(it.quantity) ?? 0);
    memo.set(it.item_id, val);
    return val;
  };
  rows.forEach((_, i) => resolveIdx(i));
  return memo;
}

// Editor UI (internal). The client-facing Excel export below uses the
// document profile instead — same split as lib/formatters.ts.
function fmtIdr(v: number | null | undefined) {
  if (v == null) return '—';
  return fmtRupiah(v);
}
const fmtIdrDoc = (v: number | null | undefined) => (v == null ? '—' : fmtRupiahDoc(v));

function fmtDateTime(s: string | undefined) {
  return fmtDayTime(s);   // internal screen — house en-GB style
}

const ACTIVITY_BADGE: Record<string, string> = {
  flagged: 'bg-sky-500/20 text-sky-300',
  cleared: 'bg-emerald-500/20 text-emerald-300',
  pdf:     'bg-amber-500/20 text-amber-300',
  created: 'bg-emerald-500/20 text-emerald-300',
  edited:  'bg-slate-600/40 text-slate-300',
  status:  'bg-sky-500/20 text-sky-300',
  deleted: 'bg-red-500/20 text-red-300',
  archived: 'bg-slate-700/40 text-slate-400',
  restored: 'bg-emerald-500/20 text-emerald-300',
};

function gmFromPrices(cost: string, sell: string): string {
  const c = num(cost), s = num(sell);
  if (!c || !s || s <= 0) return '';
  return ((1 - c / s) * 100).toFixed(1);
}

function sellFromGm(cost: string, gm: string): string {
  const c = num(cost), g = num(gm);
  if (!c || g == null || g >= 100) return '';
  return String(Math.round(c / (1 - g / 100)));
}

const LEAD_TIMES = ['Ready', '1 minggu', '2 minggu', '3 minggu', '1 bulan', '2 bulan', '3 bulan', 'Custom'];

// Cost source presentation (TUC from POs / supplier price quote / last used in a project quote)
const SOURCE_LABEL: Record<string, string> = { tuc: 'TUC', quote: 'latest quote', used: 'last used' };

// Client-facing name for a catalog component: our internal description, never
// the supplier MODEL/SKU (which is buy-side info) — SKU only as a fallback.
const compName = (c?: Component | null) => (c?.internal_description?.trim() || c?.supplier_model || '');
// Buffered items surface as "Std Cost", never as raw TUC
const srcLabel = (cc: { source: string; buffered?: boolean }) => (cc.buffered ? 'Std Cost' : SOURCE_LABEL[cc.source]);
const SOURCE_TEXT:  Record<string, string> = { tuc: 'text-violet-400', quote: 'text-sky-400', used: 'text-amber-400' };
const SOURCE_BADGE: Record<string, string> = {
  tuc: 'bg-violet-500/20 text-violet-300',
  quote: 'bg-sky-500/20 text-sky-300',
  used: 'bg-amber-500/20 text-amber-300',
};
const UNITS = QUOTE_UNITS;
// The proposal lifecycle — states, colours and legal moves — is declared in
// lib/lifecycles.ts (epc_proposal); the list page reads the same map.
const PROPOSAL_STATUS = badgeMap('epc_proposal');
const STATUS_OPTS = stateIds('epc_proposal') as ProjectQuote['status'][];

// ── Spreadsheet-style arrow navigation between cells ───────────────────────────
// ↑/↓ jump to the same column in the previous/next row (across sub-sections and
// groups, following DOM order). ←/→ move to the adjacent cell once the caret is
// at the text boundary, skipping cells the row doesn't have (e.g. GM without cost).
const NAV_COLS = ['desc', 'brand', 'qty', 'unit', 'cost', 'sell', 'gm'] as const;

function navCell(e: React.KeyboardEvent<HTMLInputElement>, row: string, col: string) {
  const { key } = e;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const nodes = Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-nav-col="${col}"]`));
    const i = nodes.findIndex((n) => n.dataset.navRow === row);
    if (i < 0) return;
    const next = nodes[i + (key === 'ArrowDown' ? 1 : -1)];
    if (next) { e.preventDefault(); next.focus(); next.select(); }
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const el = e.currentTarget;
    let atStart = true, atEnd = true;
    try {
      atStart = el.selectionStart === 0 && el.selectionEnd === 0;
      atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    } catch { /* selection unavailable — treat as boundary */ }
    if ((key === 'ArrowLeft' && !atStart) || (key === 'ArrowRight' && !atEnd)) return;
    const dir = key === 'ArrowRight' ? 1 : -1;
    let ci = NAV_COLS.indexOf(col as typeof NAV_COLS[number]) + dir;
    while (ci >= 0 && ci < NAV_COLS.length) {
      const target = document.querySelector<HTMLInputElement>(`input[data-nav-col="${NAV_COLS[ci]}"][data-nav-row="${row}"]`);
      if (target) { e.preventDefault(); target.focus(); target.select(); return; }
      ci += dir;
    }
  }
}

const TC_TEMPLATE = `-Solar Modules: (product warranty & power guarantee)
-Inverters: (warranty)
-Actual Energy Production in Year-1: Minimum 90% of the PVSyst As-built result (Produced Energy).
 -- Operational anomalies shall be excluded and not considered in the benchmark, such as:
  > Unpredictable blackout or grid power failure.
  > System shutdown for maintenance or renovation purposes.
  > Product failure not caused by improper installation.
  > Force majeure.

Pricing terms:
-Prices are valid for 14 days.
-Detailed engineering design will be given after PO is received.
-Exclude NIDI & SLO

Payment terms:
-DP I, 30%: against BG, as confirmation of PO and before ordering of materials.
-DP II, 20%: when materials are ready in warehouse and before delivery to site.
-DP III, 45%: after final testing & commissioning.
-DP IV, 5%: 1-year after commissioning (retention period).

Delivery terms:
-Products will be ready to deliver 3 months after receiving DP I.

Thank you for the opportunity. Should you require further clarification please do not hesitate to contact us.`;

function SpecInput({ label, unit, value, onChange, derived, derivedNote }: {
  label: string; unit: string; value: number | null | undefined;
  onChange: (v: number | null) => void;
  /** What the quote's own line items add up to — 0 when nothing to go on. */
  derived?: number;
  derivedNote?: string;
}) {
  // The items ARE the system. A typed capacity that disagrees with them is
  // either a deliberate override or a slip, and only the person here can tell
  // which — so it is never overwritten, only shown with the real number one
  // click away. A blank one is just an offer.
  const d = derived ?? 0;
  const typed = typeof value === 'number' && isFinite(value) && value > 0;
  const agrees = typed && Math.abs(value! - d) <= Math.max(0.02, d * 0.005);
  const show = d > 0 && !agrees;
  const { tf } = useT();
  return (
    <div className="w-40">
      <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">{label}</label>
      <div className="flex items-baseline gap-1.5 border-b border-slate-700 focus-within:border-violet-500 transition-colors">
        <input
          type="number"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
          placeholder={d > 0 ? String(d) : '0'}
          className="w-full bg-transparent outline-none text-white py-1 text-sm text-right placeholder:text-slate-600"
        />
        <span className="text-[10px] text-slate-500 whitespace-nowrap pb-1">{unit}</span>
      </div>
      {show ? (
        <button type="button" onClick={() => onChange(d)}
          title={`${derivedNote ?? 'From the line items'} — click to use ${d}`}
          className={`mt-1 text-[10px] leading-tight text-left transition-colors ${
            typed ? 'text-amber-300/90 hover:text-amber-200' : 'text-emerald-500/80 hover:text-emerald-400'}`}>
          {typed ? <>⚠ {tf('Items say {value} — use', { value: d })}</> : tf('Items: {value} — use', { value: d })}
        </button>
      ) : agrees ? (
        <p className="mt-1 text-[10px] leading-tight text-slate-600">✓ matches the items</p>
      ) : null}
    </div>
  );
}

const GRIP = (
  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="7" cy="5" r="1.4" /><circle cx="13" cy="5" r="1.4" />
    <circle cx="7" cy="10" r="1.4" /><circle cx="13" cy="10" r="1.4" />
    <circle cx="7" cy="15" r="1.4" /><circle cx="13" cy="15" r="1.4" />
  </svg>
);

// ── Main Page ──────────────────────────────────────────────────────────────────

// ── Collaborative-editing helpers ──────────────────────────────────────────
// Simultaneous editing is the norm: a save writes only the rows THIS tab
// changed since it last synced (its "base" snapshot), colleagues' saves are
// merged in automatically, and only rows BOTH sides edited count as
// conflicts. Nothing ever overwrites a whole quote again.
const ITEM_CMP_FIELDS = ['parent_item_id', 'component_id', 'description', 'brand', 'quantity', 'qty_formula', 'eng_note', 'unit', 'cost_price', 'sell_price', 'sbo'] as const;

function sameItem(a: DraftItem | undefined, b: DraftItem | undefined): boolean {
  if (!a || !b) return false;
  return ITEM_CMP_FIELDS.every((f) => String(a[f] ?? '') === String(b[f] ?? ''));
}

interface ItemPos { item: DraftItem; secId: string; idx: number }
// Live rows only: id → row + owning section + per-section sort index
function itemPositions(secs: DraftSection[]): Map<string, ItemPos> {
  const m = new Map<string, ItemPos>();
  for (const s of secs) {
    if (s._deleted) continue;
    s.items.filter((i) => !i._deleted).forEach((item, idx) => m.set(item.item_id, { item, secId: s.section_id, idx }));
  }
  return m;
}

function headerFingerprint(q: ProjectQuote | null): string {
  if (!q) return '';
  return JSON.stringify([q.quote_number, q.quote_date, q.company_id ?? null, q.customer_id ?? null, q.customer_name, q.customer_address,
    q.project_description, q.project_type ?? 'custom', q.system_specs ?? {}, q.location ?? '',
    String(q.ppn_pct), q.status, q.notes, q.group_margins ?? {}]);
}

// DB rows → the editor's draft shape (used by initial load and by remote merges)
function dbToDraft(dbSections: QuoteSection[], dbItems: QuoteItem[]): DraftSection[] {
  return dbSections.map((sec) => ({
    section_id: sec.section_id,
    group_key: (sec.group_key as SectionGroup) || 'bos',
    title: sec.title,
    lead_time: sec.lead_time,
    sort_order: sec.sort_order,
    sbo: !!sec.supplied_by_owner,
    items: dbItems
      .filter((i) => i.section_id === sec.section_id)
      .map((i) => ({
        item_id: i.item_id,
        parent_item_id: i.parent_item_id,
        component_id: i.component_id,
        description: i.description,
        brand: i.brand,
        quantity: i.quantity != null ? String(i.quantity) : '',
        qty_formula: i.qty_formula ?? '',
        eng_note: i.eng_note ?? '',
        unit: i.unit,
        cost_price: i.cost_price != null ? String(i.cost_price) : '',
        sell_price: i.sell_price != null ? String(i.sell_price) : '',
        sort_order: i.sort_order,
        sbo: !!i.supplied_by_owner,
      })),
  }));
}

export default function QuoteEditorPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const gate = useProposalsGate();
  const { data: catalog, loading: catalogLoading } = useSupabaseData();

  // ── Quote header state ─────────────────────────────────────────────────────
  const [quote, setQuote] = useState<ProjectQuote | null>(null);
  // SENT quotes are read-only for everyone except Owners (also enforced by RLS).
  // The lock keys on the last SAVED status, never this tab's unsaved edit: a
  // non-owner choosing SENT in the dropdown must still be able to SAVE that
  // transition. Locking on the local value froze the tab the moment SENT was
  // picked, so save() refused and the send silently never reached the
  // database — closing the editor then "reverted" the quote to Drafts
  // (field report, 2026-07-30). RLS agrees: can_edit_quote() only blocks
  // engineers once the ROW is already sent, so draft→sent is theirs to make.
  const isOwner = gate.profile?.role === 'owner';
  // The main-component nudge links to the Item Editor only for roles that can add items there
  const canEditCatalog = !!(gate.profile && ROLE_PERMISSIONS[gate.profile.role]?.tabs.catalog && ROLE_PERMISSIONS[gate.profile.role]?.canEdit);
  /**
   * May pull a SENT proposal back to draft (owner, 2026-09-20). Deliberately
   * SEPARATE from `isOwner`, which still gates the raw pre-buffer cost figures
   * further down — folding the Project Engineer into `isOwner` would have
   * handed them supplier costs as a side effect of a status permission.
   *
   * It is not permission to EDIT a sent proposal either: `locked` below is
   * unchanged, so the content stays read-only and only the status control is
   * live. The database agrees and is the real gate — `quotes unsend` +
   * `guard_quote_unsend()` in migrations/epc_engineer_unsend.sql refuse
   * anything but the status change, whoever asks and by whatever route.
   */
  const canUnsend = isOwner || gate.profile?.role === 'engineer';
  const [savedStatus, setSavedStatus] = useState<ProjectQuote['status'] | null>(null);
  // Sent, won and lost are all locked (lib/lifecycles PROPOSAL_LOCKED_STATES;
  // owner, 2026-11-10: "lock won and lost proposals like sent ones").
  const readOnlyForMe = isProposalLocked(savedStatus) && !isOwner;
  /** The locked status this tab holds, for the messages (SENT / ACCEPTED / REJECTED). */
  const lockedWord = (PROPOSAL_STATUS[savedStatus ?? '']?.label ?? 'Sent').toUpperCase();

  // ── Archive by hand, from inside the proposal (owner, 2026-11-17) ──────────
  // The list files a proposal by its NEWEST version (lib/proposalGroups), so
  // the mark goes there even when an older version is open here — the same
  // proposal, archived the same way from either screen. Not part of the draft
  // and never in the save's header patch: the RPC writes it, at once, and a
  // sent / won / lost proposal stays locked (migrations/epc_proposal_archive.sql).
  const canArchive = !!(gate.profile && ROLE_PERMISSIONS[gate.profile.role]?.canEditQuotes);
  const [shelf, setShelf] = useState<{ latestId: string; latestNumber: string; archivedAt: string | null; archivedBy: string | null } | null>(null);
  const [shelfBusy, setShelfBusy] = useState(false);
  const [shelfErr, setShelfErr] = useState<string | null>(null);
  const loadShelf = useCallback(async () => {
    const { data } = await supabase.from('10.0_project_quotes')
      .select('quote_id, quote_number, customer_name, status, created_at, updated_at, quote_date, location, project_description, project_type, archived_at, archived_by_email');
    const rows = (data ?? []) as (GroupableQuote & { archived_by_email?: string | null })[];
    for (const g of groupProposals(rows)) for (const f of g.families) {
      if (f.latest.quote_id !== id && !f.older.some((o) => o.quote_id === id)) continue;
      const l = f.latest as GroupableQuote & { archived_by_email?: string | null };
      setShelf({ latestId: l.quote_id, latestNumber: l.quote_number ?? '', archivedAt: l.archived_at ?? null, archivedBy: l.archived_by_email ?? null });
      return;
    }
  }, [supabase, id]);
  useEffect(() => { void loadShelf(); }, [loadShelf]);

  async function toggleShelf() {
    if (!shelf) return;
    setShelfBusy(true); setShelfErr(null);
    const archive = !shelf.archivedAt;
    const { error } = await supabase.rpc('proposal_set_archived', { p_quote_id: shelf.latestId, p_archived: archive });
    setShelfBusy(false);
    if (error) { setShelfErr(error.message); return; }
    setShelf({ ...shelf, archivedAt: archive ? new Date().toISOString() : null, archivedBy: archive ? (gate.user?.email ?? null) : null });
  }
  /** The engineer's one move on a locked proposal: send it back to draft. */
  const unsendOnly = readOnlyForMe && canUnsend;
  /**
   * Did the person actually PICK a status in this tab?
   *
   * The stale-tab guard in save() protects against un-sending a quote a
   * colleague sent while we sat open — it fires when the DB says 'sent' and
   * our header doesn't. But "owner deliberately moves sent → draft" looks
   * exactly the same, so without a record of intent the guard ate the
   * owner's own un-send: cancel the prompt and nothing saved ("Not saved —
   * quote is SENT"), accept it and the status was forced back to 'sent'.
   * Un-sending was therefore impossible for anyone (field report 2026-07-31).
   */
  const statusTouchedRef = useRef(false);
  /** Set when a save-on-back failed: the next Back tap leaves regardless. */
  const leaveAnywayRef = useRef(false);
  const [sections, setSections] = useState<DraftSection[]>([]);
  /**
   * What the proposal must not be sent without (lib/proposalChecks — first rule:
   * AC cables need an earthing conductor; owner, 2026-11-13, after the aluminium
   * R8B/R8C went out without one). Recomputed from the lines on screen.
   */
  const checks = useMemo(() => proposalChecks(sections.filter((s) => !s._deleted).flatMap((s) =>
    s.items.filter((i) => !i._deleted).map((i) => ({ description: i.description, section_title: s.title })))), [sections]);
  const [loadingQuote, setLoadingQuote] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  // The note beside Save, and whether it is good news. It used to be a bare
  // string painted green only when it read exactly 'Saved' — so "Saved · merged
  // Budi's changes", "3 costs updated" and the win message all showed in red,
  // the colour of a failed save. Each caller now says which it is; a note is
  // bad news unless it says otherwise.
  const [saveNote, setSaveNote] = useState<{ text: string; ok: boolean }>({ text: '', ok: false });
  const saveMsg = saveNote.text;
  const setSaveMsg = useCallback((text: string, ok = false) => setSaveNote({ text, ok }), []);

  // Announce presence to the EPC lobby so the proposals list shows who is live
  // on this proposal and whether they're mid-edit (unsaved changes).
  useEpcLobby({
    email: gate.profile?.email,
    name: gate.profile?.display_name || gate.profile?.email,
    proposalId: id,
    quoteNumber: quote?.quote_number || '',
    editing: dirty,
  });

  // ── A win, celebrated where it happens (owner, 2026-10-05) ────────────────
  // When the status that reached the DATABASE turns to accepted (= won) —
  // marked in this tab, or arriving from a colleague's save — burst once.
  // The first status (the load) is not a change, so opening a proposal that
  // was won last week stays quiet.
  const prevSavedStatus = useRef<ProjectQuote['status'] | null>(null);
  const [winBurst, setWinBurst] = useState(0);
  useEffect(() => {
    const prev = prevSavedStatus.current;
    prevSavedStatus.current = savedStatus;
    if (prev && prev !== 'accepted' && savedStatus === 'accepted') {
      setWinBurst((n) => n + 1);
      setSaveMsg(`🎉 ${t('Won! Well done, team.')}`, true);
    }
  }, [savedStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Live line marker (owner, 2026-10-02) ───────────────────────────────────
  // The line this user's cursor is in is shared over the proposal's presence
  // channel (never saved); colleagues' lines come back and are marked in their
  // colour, with their name, so two people don't quietly work the same line.
  const [myLine, setMyLine] = useState<string | null>(null);
  const [docPeers, setDocPeers] = useState<DocPeer[]>([]);
  const linePeers = useMemo(() => peersByFocus(docPeers), [docPeers]);
  useEffect(() => {
    const lineOf = (el: EventTarget | null) =>
      (el instanceof Element ? el.closest('[data-presence-row]')?.getAttribute('data-presence-row') : null) ?? null;
    const onIn = (e: FocusEvent) => setMyLine(lineOf(e.target));
    // Focus leaving for nothing (a click on the page) also leaves the line.
    const onOut = (e: FocusEvent) => { if (!e.relatedTarget) setMyLine(null); };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); };
  }, []);
  /** The coloured edge on a line a colleague is in. */
  const lineEdge = (itemId: string): React.CSSProperties | undefined => {
    const ps = linePeers.get(itemId);
    return ps?.length ? { boxShadow: `inset 3px 0 0 ${ps[0].color}` } : undefined;
  };
  /** Their name tag(s), pinned to the line's top edge. */
  const lineTag = (itemId: string) => {
    const ps = linePeers.get(itemId);
    if (!ps?.length) return null;
    return (
      <span className="absolute -top-2 right-1 z-10 flex gap-0.5 pointer-events-none" aria-label={ps.map((p) => p.name).join(', ')}>
        {ps.map((p) => (
          <span key={p.email} className="px-1.5 rounded text-[9px] font-bold leading-[14px] text-black/80 whitespace-nowrap" style={{ backgroundColor: p.color }}>
            {presenceFirstName(p.name, p.email)}{p.editing ? ' ✎' : ''}
          </span>
        ))}
      </span>
    );
  };

  // ── Autocomplete state ─────────────────────────────────────────────────────
  // x/y anchor the dropdown with position:fixed so the table's overflow-x-auto
  // and the section card's overflow-hidden can't clip it.
  const [acState, setAcState] = useState<{ sectionId: string; itemId: string; query: string; x: number; y: number } | null>(null);
  const acRef = useRef<HTMLDivElement>(null);

  // Highlighted row for keyboard navigation (flat index: components, then prev)
  const [acIndex, setAcIndex] = useState(0);

  function openAc(sectionId: string, itemId: string, query: string, input: HTMLInputElement) {
    const r = input.getBoundingClientRect();
    setAcState({ sectionId, itemId, query, x: r.left, y: r.bottom });
    setAcIndex(0);
  }

  // Keep the highlighted suggestion visible while arrowing through the list
  useEffect(() => {
    document.querySelector(`[data-ac-dropdown] [data-ac-idx="${acIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [acIndex]);

  // Abandon any in-progress rename when the dropdown closes
  useEffect(() => {
    if (!acState) setPrevEdit(null);
  }, [acState]);

  // ── GM% inline editing ─────────────────────────────────────────────────────
  // While a GM cell is focused, show the raw typed value instead of the value
  // re-derived from cost/sell — otherwise every keystroke gets rewritten
  // (typing "3" of "30" snaps to the recomputed margin).
  const [gmEdit, setGmEdit] = useState<{ itemId: string; value: string } | null>(null);
  // Cost/sell as they were when the cost cell got focus — the pre-edit GM%
  // that a cost edit must preserve (onChange overwrites cost_price live).

  // ── Qty formula editing (Excel-like: focus shows formula, blur shows value) ─
  const [qtyEdit, setQtyEdit] = useState<{ itemId: string; value: string } | null>(null);

  function commitQty(sid: string, iid: string, raw: string) {
    const t = raw.trim();
    if (t.startsWith('=')) {
      if (QTY_REF_RE.test(t)) {
        // Reference formula (=R3*2): resolve against the current row quantities.
        const rows = orderedRows(sections);
        const v = evalFormulaRefs(t, (n) => { const it = rows[n - 1]; return it ? (num(it.quantity) ?? 0) : null; });
        if (v != null) updateItem(sid, iid, { quantity: String(v), qty_formula: t });
        else updateItem(sid, iid, { qty_formula: t }); // keep formula; the live pass retries as rows fill in
      } else {
        const v = evalFormula(t);
        if (v != null) updateItem(sid, iid, { quantity: String(v), qty_formula: t });
        // invalid formula: leave the item untouched, the field reverts on blur
      }
    } else {
      updateItem(sid, iid, { quantity: t, qty_formula: '' });
    }
    setQtyEdit(null);
  }

  // Row numbers (1-based) for the =R<n> reference gutter.
  const rowNumById = useMemo(() => {
    const m = new Map<string, number>();
    orderedRows(sections).forEach((it, i) => m.set(it.item_id, i + 1));
    return m;
  }, [sections]);

  // Live-recompute reference formulas: when a referenced row's qty changes,
  // dependent =R<n> cells update. Cycle-safe; stops once values are stable.
  useEffect(() => {
    const hasRefs = sections.some((s) => !s._deleted && s.items.some((it) => !it.parent_item_id && !it._deleted && it.qty_formula && QTY_REF_RE.test(it.qty_formula)));
    if (!hasRefs) return;
    const vals = resolveRowValues(sections);
    let changed = false;
    const next = sections.map((s) => s._deleted ? s : ({
      ...s,
      items: s.items.map((it) => {
        if (it.parent_item_id || it._deleted || !it.qty_formula || !QTY_REF_RE.test(it.qty_formula)) return it;
        const v = vals.get(it.item_id);
        if (v != null && String(v) !== it.quantity) { changed = true; return { ...it, quantity: String(v) }; }
        return it;
      }),
    }));
    if (changed) setSections(next);
  }, [sections]);

  // Excel-style "=" formulas for the price cells (cost / sell): on blur, a
  // leading "=" is evaluated and replaced with the result. A valid formula
  // resolves to its number; anything else is left as typed.
  function evalCell(raw: string): string {
    const t = raw.trim();
    if (!t.startsWith('=')) return raw;
    const v = evalFormula(t);
    return v != null ? String(v) : raw;
  }

  // ── Engineering notes (internal only, never exported) ─────────────────────
  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());
  function toggleNote(iid: string) {
    setOpenNotes((prev) => {
      const next = new Set(prev);
      if (next.has(iid)) next.delete(iid);
      else next.add(iid);
      return next;
    });
  }

  // ── Drag & drop reordering ─────────────────────────────────────────────────
  // Native HTML5 DnD. Dropping on a target inserts before it; dropping a
  // section on a group header appends to that group; dropping a sub-item on a
  // main item re-parents it.
  // Two reorderable things, each drawing the landing seam as a LINE the way
  // every other list in the app does (components/ui/dragReorder): sections,
  // and the items inside them. An item key carries its section so the move
  // knows where the row came from. A section dropped on a GROUP header is a
  // different gesture — "put it in this group" rather than "land it here" — so
  // that target keeps a ring around the container it means.
  const [groupHint, setGroupHint] = useState<SectionGroup | null>(null);
  const itemKey = (sectionId: string, itemId: string) => `${sectionId}\u0000${itemId}`;
  const splitItemKey = (k: string) => { const [sectionId, itemId] = k.split('\u0000'); return { sectionId, itemId }; };

  const sectionDrag = useDragReorder<string>((from, to, after) => dropSectionOn(from, to, after));
  const itemDrag = useDragReorder<string>((from, to, after) => {
    const f = splitItemKey(from), t = splitItemKey(to);
    dropItemOn(f.sectionId, f.itemId, t.sectionId, t.itemId, after);
  });
  function endDrag() { sectionDrag.end(); itemDrag.end(); setGroupHint(null); }

  function dropSectionOn(draggedId: string, targetSectionId: string, after: boolean) {
    if (draggedId === targetSectionId) return;
    setSections((prev) => {
      const next = [...prev];
      const from = next.findIndex((s) => s.section_id === draggedId);
      if (from < 0) return prev;
      const [moved] = next.splice(from, 1);
      let to = next.findIndex((s) => s.section_id === targetSectionId);
      if (to < 0) return prev;
      const group = next[to].group_key;
      if (after) to += 1;
      next.splice(to, 0, { ...moved, group_key: group });
      return next;
    });
    markDirty();
  }

  function dropSectionOnGroup(group: SectionGroup) {
    const draggedId = sectionDrag.dragKey;
    if (!draggedId) return;
    setSections((prev) => {
      const from = prev.findIndex((s) => s.section_id === draggedId);
      if (from < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.push({ ...moved, group_key: group });
      return next;
    });
    markDirty();
  }

  function dropItemOn(draggedSectionId: string, draggedItemId: string, targetSectionId: string, targetItemId: string, after: boolean) {
    const drag = { sectionId: draggedSectionId, itemId: draggedItemId };
    if (drag.itemId === targetItemId) return;
    setSections((prev) => {
      const next = prev.map((s) => ({ ...s, items: [...s.items] }));
      const src = next.find((s) => s.section_id === drag.sectionId);
      const dst = next.find((s) => s.section_id === targetSectionId);
      if (!src || !dst) return prev;
      const dragged = src.items.find((i) => i.item_id === drag.itemId);
      const tgt = dst.items.find((i) => i.item_id === targetItemId);
      if (!dragged || !tgt) return prev;
      if (tgt.parent_item_id === dragged.item_id) return prev; // can't drop onto own sub

      if (!dragged.parent_item_id) {
        // Main item moves together with its sub-items, inserted before the
        // target's main item.
        const targetMainId = tgt.parent_item_id ?? tgt.item_id;
        if (targetMainId === dragged.item_id) return prev;
        const subs = src.items.filter((i) => i.parent_item_id === dragged.item_id);
        src.items = src.items.filter((i) => i.item_id !== dragged.item_id && i.parent_item_id !== dragged.item_id);
        let insertAt = dst.items.findIndex((i) => i.item_id === targetMainId);
        // Below the midline lands below the target's WHOLE block — its own
        // sub-items included, or the row would jump inside them.
        if (insertAt >= 0 && after) {
          insertAt += 1;
          while (insertAt < dst.items.length && dst.items[insertAt].parent_item_id === targetMainId) insertAt += 1;
        }
        if (insertAt < 0) dst.items.push(dragged, ...subs);
        else dst.items.splice(insertAt, 0, dragged, ...subs);
      } else {
        // Sub-item: before a fellow sub (adopting its parent), or onto a main
        // item to become its sub.
        src.items = src.items.filter((i) => i.item_id !== dragged.item_id);
        if (tgt.parent_item_id) {
          const at = dst.items.findIndex((i) => i.item_id === tgt.item_id);
          dst.items.splice(after ? at + 1 : at, 0, { ...dragged, parent_item_id: tgt.parent_item_id });
        } else {
          const tgtIdx = dst.items.findIndex((i) => i.item_id === tgt.item_id);
          dst.items.splice(tgtIdx + 1, 0, { ...dragged, parent_item_id: tgt.item_id });
        }
      }
      return next;
    });
    markDirty();
  }

  // ── Last-used prices from other project quotes ─────────────────────────────
  const [prevUsed, setPrevUsed] = useState<Map<string, CostEntry[]>>(new Map());

  // Items from other quotes (catalog-linked or free-text) — deduped by
  // description, newest usage wins. Feeds the autocomplete and, via
  // freeTextHistory, the cost-cell hover for non-catalog items.
  // Library entries (10.4) are PrevItems too: entry_id is the entry's id when
  // `lib` is set, otherwise a key for an unlinked past line. aliases/uses/
  // last_used feed lib/libraryMatch's ranking (word-any-order, most used).
  interface DescSuggestion {
    entry_id: string; lib: boolean;
    description: string; brand: string; unit: string;
    component_id: string | null;
    cost_price: number | null; sell_price: number | null;
    label: string; date: string; count: number;
    aliases: string[]; status: string | null; uses: number; last_used: string | null;
  }
  const [descSuggestions, setDescSuggestions] = useState<DescSuggestion[]>([]);
  const [freeTextHistory, setFreeTextHistory] = useState<Map<string, CostEntry[]>>(new Map());

  // Loads both suggestion sources; re-run after every Save so long-lived
  // sessions pick up items saved from other tabs/quotes.
  const loadReferenceData = useCallback(async () => {
    fetchUsedEntries(supabase, id).then(setPrevUsed);

    const [itemsRes, quotesRes, libRes, usageRes] = await Promise.all([
      supabase.from('10.2_quote_items')
        .select('description, brand, unit, component_id, cost_price, sell_price, quote_id, parent_item_id, library_entry_id')
        .neq('quote_id', id),
      // …with the deal context, so a FREE-TEXT line's price history names the
      // customer and system exactly as a catalog-linked line's does.
      supabase.from('10.0_project_quotes').select(`quote_id, quote_number, quote_date, ${QUOTE_CONTEXT_COLS}`),
      // The EPC Description Library (components/library/LibraryManager): one
      // entry per wording, merged spellings kept as aliases. Every free-text
      // line is linked to its entry by the database (trigger lib_link).
      supabase.from('10.4_description_library')
        .select('entry_id, description, brand, unit, default_cost, aliases, status')
        .is('archived_at', null).is('merged_into', null),
      supabase.from('v_epc_library_usage').select('entry_id, uses, last_used, last_cost, last_sell'),
    ]);
    const qMap = new Map((quotesRes.data ?? []).map((q) => [q.quote_id as string, q]));
    const usage = new Map((usageRes.data ?? []).map((u) => [u.entry_id as string, u]));
    const byDesc = new Map<string, DescSuggestion>();
    const byEntry = new Map<string, DescSuggestion>();
    const hist = new Map<string, CostEntry[]>();
    // Library entries first: a line linked to one shows up as the entry's
    // CURRENT wording (after a merge or rename), not the old spelling it was
    // sent with.
    for (const r of libRes.data ?? []) {
      const desc = String(r.description ?? '').trim();
      if (desc.length < 3) continue;
      const u = usage.get(r.entry_id as string);
      const lastCost = u?.last_cost != null ? Number(u.last_cost) : null;
      const p: DescSuggestion = {
        entry_id: r.entry_id as string, lib: true,
        description: desc, brand: String(r.brand ?? ''), unit: String(r.unit ?? ''),
        component_id: null,
        cost_price: lastCost ?? (r.default_cost != null ? Number(r.default_cost) : null),
        sell_price: u?.last_sell != null ? Number(u.last_sell) : null,
        label: 'Library', date: '', count: Number(u?.uses ?? 0),
        aliases: (r.aliases as string[] | null) ?? [], status: (r.status as string | null) ?? null,
        uses: Number(u?.uses ?? 0), last_used: (u?.last_used as string | null) ?? null,
      };
      byEntry.set(p.entry_id, p);
      byDesc.set(desc.toLowerCase(), p);
    }
    for (const it of itemsRes.data ?? []) {
      const desc = String(it.description ?? '').trim();
      if (it.parent_item_id || desc.length < 3) continue;
      const q = qMap.get(it.quote_id as string);
      const date = (q?.quote_date as string) ?? '';
      const label = (q?.quote_number as string) || 'Project quote';
      const key = desc.toLowerCase();
      const entry = it.library_entry_id ? byEntry.get(it.library_entry_id as string) : undefined;

      const cost = Number(it.cost_price);
      if (cost > 0) {
        const entry_cost: CostEntry = { kind: 'used', label, date, unitCost: cost, ...quoteContext(q as QuoteContextRow | undefined) };
        // Under the line's own text AND the entry's current wording, so the
        // cost hover works on either spelling
        for (const k of new Set([key, entry?.description.toLowerCase()].filter(Boolean) as string[])) {
          const arr = hist.get(k) ?? [];
          arr.push(entry_cost);
          hist.set(k, arr);
        }
      }

      if (entry) {
        // Uses and last prices come from v_epc_library_usage; the line only
        // names the newest proposal it appeared in
        if (date >= entry.date) Object.assign(entry, { label, date });
        continue;
      }
      const existing = byDesc.get(key);
      if (existing?.lib) {
        // Same text as an entry but not linked (a catalogue line, or saved
        // before the link): one suggestion, the entry's
        if (date >= existing.date) Object.assign(existing, { label, date });
        continue;
      }
      if (existing) {
        existing.count += 1;
        if (date > existing.date) {
          Object.assign(existing, {
            description: desc, brand: String(it.brand ?? ''), unit: String(it.unit ?? ''),
            component_id: (it.component_id as string | null) ?? null,
            cost_price: it.cost_price != null ? Number(it.cost_price) : null,
            sell_price: it.sell_price != null ? Number(it.sell_price) : null,
            label, date,
          });
        }
      } else {
        byDesc.set(key, {
          entry_id: `line:${key}`, lib: false,
          description: desc, brand: String(it.brand ?? ''), unit: String(it.unit ?? ''),
          component_id: (it.component_id as string | null) ?? null,
          cost_price: it.cost_price != null ? Number(it.cost_price) : null,
          sell_price: it.sell_price != null ? Number(it.sell_price) : null,
          label, date, count: 1,
          aliases: [], status: null, uses: 1, last_used: date || null,
        });
      }
    }
    for (const p of byDesc.values()) if (!p.lib) { p.uses = p.count; p.last_used = p.date || null; }
    for (const arr of hist.values()) arr.sort((a, b) => b.date.localeCompare(a.date));
    setDescSuggestions([...byDesc.values()]);
    setFreeTextHistory(hist);
  }, [id]);

  useEffect(() => { loadReferenceData(); }, [loadReferenceData]);

  // ── Inline rename of a library entry (owner) ────────────────────────────────
  // Goes through library_edit: logged and undoable in the Description
  // Library's History, and only DRAFT proposals are reworded — a sent or
  // accepted proposal keeps the wording the customer saw (owner, 2026-11-04).
  // Until 2026-11-04 this rewrote the text of every proposal ever saved.
  const [prevEdit, setPrevEdit] = useState<{ key: string; description: string; brand: string; original: DescSuggestion } | null>(null);
  const [prevEditBusy, setPrevEditBusy] = useState(false);
  const [prevEditError, setPrevEditError] = useState('');
  const prevEditInputRef = useRef<HTMLInputElement | null>(null);

  // Focus without scrolling — a scroll here would fire the dropdown's
  // scroll-close listener and instantly abort the edit
  useEffect(() => {
    if (prevEdit) prevEditInputRef.current?.focus({ preventScroll: true });
  }, [prevEdit?.key]);

  async function renameLibraryEntry() {
    if (!prevEdit) return;
    const newDesc = prevEdit.description.trim();
    const newBrand = prevEdit.brand.trim();
    if (newDesc.length < 3) { setPrevEditError('Description too short'); return; }
    if (!prevEdit.original.lib) return;
    setPrevEditBusy(true);
    setPrevEditError('');
    const { error } = await supabase.rpc('library_edit', {
      p_library: 'epc', p_entry: prevEdit.original.entry_id,
      p_fields: { description: newDesc, brand: newBrand },
    });
    if (error) {
      const k = libraryErrorKey(error.message);
      setPrevEditError(tf(k.key, k.vars));
      setPrevEditBusy(false);
      return;
    }
    // A draft's saved rows were just reworded by the server — mirror it here.
    // A sent proposal keeps its wording, on screen as in the database.
    const oldKey = prevEdit.original.description.trim().toLowerCase();
    if (quote?.status === 'draft') setSections((prev) => prev.map((s) => ({
      ...s,
      items: s.items.map((it) =>
        it.description.trim().toLowerCase() === oldKey
          ? { ...it, description: newDesc, brand: newBrand }
          : it),
    })));
    setPrevEdit(null);
    setPrevEditBusy(false);
    loadReferenceData();
  }

  // Browser tab: the menu's name for this page + which proposal is open
  usePageTitle(quote ? [quote.quote_number, quote.customer_name].filter(Boolean).join(' · ') || null : null);

  const compById = useMemo(
    () => new Map(catalog.components.map((c) => [c.component_id, c])),
    [catalog.components],
  );

  // One canonical TUC map shared with Catalog and Insights (same lib, same numbers)
  const tucMap = useMemo(
    () => computeTUCMap(catalog.pos, catalog.poItems, catalog.poCosts),
    [catalog.pos, catalog.poItems, catalog.poCosts],
  );

  /**
   * The rate this business actually pays, per currency, from settled POs.
   * A supplier quote carries no exchange rate, so without this a USD item is
   * costed at a constant baked into the code — quietly understating every
   * quote-only import and eating the Cost Basis buffer that is supposed to
   * protect the margin.
   */
  const fx = useMemo(
    () => fxFromHistory(catalog.pos, deriveExchangeRates(catalog.pos, catalog.poItems, catalog.poCosts, catalog.quotes), catalog.fxBenchmarks),
    [catalog.pos, catalog.poItems, catalog.poCosts, catalog.quotes, catalog.fxBenchmarks],
  );

  // Global Cost Basis buffer % (Settings › Defaults), per-item override on the component
  const { epcCostBufferPct: globalBufferPct, defaultPpnPct } = useSettings();

  // Everyone resolves the item's Std Cost / Hidden setting, so owner and
  // engineer work from the same recommended cost. The engineer cannot read the
  // supplier tables, so their half comes from /api/epc/costs, redacted to
  // "Std Cost only" (hooks/useEpcCostBase). Owners additionally see each
  // entry's raw value in the price-history hover (extra context only).
  const { baseFor: epcBaseFor, loading: epcLoading, error: epcError } = useEpcCostBase({
    role: gate.profile?.role, components: catalog.components, tucMap,
    quotes: catalog.quotes, quoteItems: catalog.quoteItems, fx, globalBufferPct,
  });
  const costFor = useCallback(
    (componentId: string) => pickCost(epcBaseFor(componentId), prevUsed.get(componentId) ?? []),
    [epcBaseFor, prevUsed]);

  // ── System size (Wp) ───────────────────────────────────────────────────────
  // Shared rules in lib/quoteWp.ts (also used by the quotes list): catalog
  // norm_value for pv_module components, else parsed from the description;
  // lines with unit 'Wp' keep the old behavior where qty is already total Wp.
  const itemWp = useCallback((item: DraftItem): number => {
    if (item._deleted || item.parent_item_id) return 0;
    return lineWp(catalog.components, {
      component_id: item.component_id,
      description: item.description,
      unit: item.unit,
      quantity: num(item.quantity) ?? 0,
    });
  }, [catalog.components]);

  // ── Per-group default margins ──────────────────────────────────────────────
  // A group's GM% auto-prices new lines (sell = cost / (1 - gm)) whenever a
  // cost arrives and no sell price is set yet; per-line GM stays editable.
  const groupGm = useCallback((groupKey: SectionGroup): number | null => {
    const v = quote?.group_margins?.[groupKey];
    return typeof v === 'number' && v < 100 ? v : null;
  }, [quote?.group_margins]);

  function setGroupMargin(groupKey: SectionGroup, raw: string) {
    const v = parseFloat(raw);
    setQuote((q) => {
      if (!q) return q;
      const margins = { ...(q.group_margins ?? {}) };
      if (isNaN(v)) delete margins[groupKey];
      else margins[groupKey] = v;
      return { ...q, group_margins: margins };
    });
    markDirty();
  }

  function sellFromGroupGm(groupKey: SectionGroup, cost: number | null): string | null {
    const gm = groupGm(groupKey);
    if (gm == null || !cost || cost <= 0) return null;
    return String(Math.round(cost / (1 - gm / 100)));
  }

  function applyGmToGroup(groupKey: SectionGroup) {
    const gm = groupGm(groupKey);
    if (gm == null) return;
    setSections((prev) => prev.map((s) => {
      if (s._deleted || s.group_key !== groupKey) return s;
      return {
        ...s,
        items: s.items.map((it) => {
          if (it._deleted || it.parent_item_id) return it;
          const c = num(it.cost_price);
          if (!c || c <= 0) return it;
          return { ...it, sell_price: String(Math.round(c / (1 - gm / 100))) };
        }),
      };
    }));
    markDirty();
  }

  // ── Refresh costs: preview what changes first, then apply the selection ────
  // Instead of silently rewriting every cost, the Costs button opens a preview
  // listing each item whose stored cost differs from today's recommendation
  // (old → new, delta per unit and per line, and what it does to the row's
  // GM%). The user unticks any item to leave it alone, then applies.
  //
  // Sell prices are NOT touched here. A cost movement changes what the deal
  // earns, not what the customer was quoted; the margin column is where the
  // user sees the consequence and decides whether to reprice.
  interface CostPreviewRow {
    itemId: string; description: string; qty: number;
    oldCost: number | null; newCost: number;
    sell: number | null; oldGm: number | null; newGm: number | null;
  }
  const [costPreview, setCostPreview] = useState<{ rows: CostPreviewRow[]; selected: Set<string> } | null>(null);

  function openCostPreview() {
    const rows: CostPreviewRow[] = [];
    for (const s of sections) {
      if (s._deleted) continue;
      for (const it of s.items) {
        if (it._deleted || !it.component_id || isOwnerSupplied(s, it)) continue;   // owner-supplied stays at 0
        const cc = costFor(it.component_id);
        if (!cc || !(cc.cost > 0)) continue;
        const newCost = Math.round(cc.cost);
        const oldCost = num(it.cost_price);
        if (oldCost === newCost) continue;
        const sell = num(it.sell_price);
        const gm = (c: number | null) => (sell && sell > 0 && c != null ? ((sell - c) / sell) * 100 : null);
        rows.push({
          itemId: it.item_id, description: it.description, qty: num(it.quantity) ?? 0,
          oldCost, newCost, sell, oldGm: gm(oldCost), newGm: gm(newCost),
        });
      }
    }
    if (!rows.length) {
      setSaveMsg('All costs are up to date', true);
      setTimeout(() => setSaveMsg(''), 2500);
      return;
    }
    setCostPreview({ rows, selected: new Set(rows.map((r) => r.itemId)) });
  }

  function applyCostPreview() {
    if (!costPreview) return;
    const byId = new Map(
      costPreview.rows.filter((r) => costPreview.selected.has(r.itemId)).map((r) => [r.itemId, r]));
    if (byId.size) {
      setSections((prev) => prev.map((s) => ({
        ...s,
        items: s.items.map((it) => {
          const r = byId.get(it.item_id);
          if (!r) return it;
          return { ...it, cost_price: String(r.newCost) };
        }),
      })));
      markDirty();
      setSaveMsg(`${byId.size} cost${byId.size > 1 ? 's' : ''} updated`, true);
      setTimeout(() => setSaveMsg(''), 2500);
    }
    setCostPreview(null);
  }

  // ── Activity log (written by database trigger; read-only here) ─────────────
  const [showActivity, setShowActivity] = useState(false);
  const [activity, setActivity] = useState<{ action: string; detail: string; actor_email: string; at: string }[] | null>(null);

  async function openActivity() {
    setShowActivity(true);
    setActivity(null);
    const { data } = await supabase.from('10.3_quote_activity')
      .select('action, detail, actor_email, at')
      .eq('quote_id', id)
      .order('at', { ascending: false })
      .limit(100);
    setActivity(data ?? []);
  }

  // ── Lines WAITING on someone (10.7_quote_item_flags; lib/quoteFlags.ts) ────
  // Written straight to the database, not through the draft/save cycle: a
  // flag is about the line, not its contents, and must work on a SENT
  // proposal too (same audience as the follow-up notes).
  const [flags, setFlags] = useState<QuoteFlag[]>([]);
  const [flagPeople, setFlagPeople] = useState<Person[]>([]);
  const [flagFor, setFlagFor] = useState<{ itemId: string; description: string } | null>(null);
  const [flagBusy, setFlagBusy] = useState(false);
  const [flagErr, setFlagErr] = useState<string | null>(null);
  const [pdfGuardOpen, setPdfGuardOpen] = useState(false);
  const [flashLine, setFlashLine] = useState<string | null>(null);
  const reloadFlags = useCallback(() => {
    fetchFlags(supabase, id).then(setFlags, () => {});
  }, [supabase, id]);
  useEffect(() => {
    reloadFlags();
    supabase.from('user_profiles').select('email, role').in('role', [...TAGGABLE_ROLES]).order('email')
      .then(({ data }) => setFlagPeople(((data ?? []) as { email: string }[])
        .filter((p) => p.email)
        .map((p) => ({ email: p.email, name: personName(p.email) }))));
    // Someone may clear a flag in another tab: look again when this one is back in front.
    const onFocus = () => reloadFlags();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [supabase, reloadFlags]);
  const openFlags = useMemo(() => openFlagByItem(flags), [flags]);
  const waiting = useMemo(() => waitingLines(flags, sections
    .filter((s) => !s._deleted)
    .flatMap((s) => s.items.filter((i) => !i._deleted).map((i) => ({ item_id: i.item_id, description: i.description })))),
  [flags, sections]);

  // Made from a BOM calculation (owner, 2026-12-11): the tag, and a note on
  // every line that differs from what the BOM wrote. Notes only — the
  // proposal stays free to edit and nothing waits on a sign-off.
  const [bomOrigin, setBomOrigin] = useState<BomOrigin | null>(null);
  useEffect(() => {
    let live = true;
    fetchBomOrigin(supabase, id).then((o) => { if (live) setBomOrigin(o); }, () => {});
    return () => { live = false; };
  }, [supabase, id]);
  const bomCheck = useMemo(() => bomOrigin?.link ? bomDeviations(bomOrigin.link, sections
    .filter((s) => !s._deleted)
    .flatMap((s) => s.items.filter((i) => !i._deleted)), bomOrigin.fallback) : null,
  [bomOrigin, sections]);

  async function runFlag(fn: () => Promise<void>, close = false) {
    setFlagBusy(true); setFlagErr(null);
    try {
      await fn();
      reloadFlags();
      if (close) setFlagFor(null);
    } catch (e) {
      setFlagErr(e instanceof Error ? e.message : String(e));
    } finally {
      setFlagBusy(false);
    }
  }

  // Arriving from "Waiting on you" (/proposals/<id>#line-<item>): go to that
  // line once the proposal has loaded. Once only — the hash stays in the URL.
  const hashLineDone = useRef(false);
  useEffect(() => {
    if (loadingQuote || hashLineDone.current || !sections.length) return;
    const m = /^#line-([0-9a-f-]{36})$/i.exec(window.location.hash);
    if (!m) return;
    hashLineDone.current = true;
    // Not cleared on re-render: this page re-renders constantly, and the jump must still happen.
    window.setTimeout(() => goToLine(m[1]), 300);
  }, [loadingQuote, sections.length]);

  /** Open the flag box for a line. A line not saved yet is saved first — a flag points at the stored line. */
  async function openFlagFor(itemId: string, description: string) {
    setFlagErr(null);
    const stored = baseRef.current.some((sec) => sec.items.some((i) => i.item_id === itemId));
    if (!stored && !(await save())) return;
    setFlagFor({ itemId, description });
  }

  /** Scroll to a line, flash it, and put the cursor in its cost box. */
  function goToLine(itemId: string) {
    setPdfGuardOpen(false);
    const row = document.getElementById(`line-${itemId}`);
    if (!row) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashLine(itemId);
    window.setTimeout(() => setFlashLine((cur) => (cur === itemId ? null : cur)), 2200);
    window.setTimeout(() => row.querySelector<HTMLInputElement>('input[data-nav-col="cost"]')?.focus({ preventScroll: true }), 450);
  }

  // ── Export column choices — the person's own, the same on every device they
  //    sign in on (hooks/useExportCols; shared with the print page) ──────────
  const { cols: exportCols, setCol: setExportCol } = useExportCols(supabase, gate.user?.id);
  // Anchored with position:fixed — the toolbar scrolls horizontally
  // (overflow-x-auto), which would clip an absolutely-positioned panel.
  const [showExportCols, setShowExportCols] = useState<{ right: number; top: number } | null>(null);

  // ── Per-item cost drift: stored cost vs today's recommendation ─────────────
  const DRIFT_THRESHOLD = 0.10;
  const itemDrift = useCallback((item: DraftItem): { rec: number; riseFraction: number } | null => {
    if (!item.component_id || item._deleted || item.parent_item_id) return null;
    const stored = num(item.cost_price);
    if (!stored || stored <= 0) return null;
    const cc = costFor(item.component_id);
    if (!cc || !(cc.cost > 0)) return null;
    const riseFraction = (cc.cost - stored) / stored;
    // Only cost INCREASES are a margin risk worth flagging; a price drop
    // just means the quote is conservative.
    return riseFraction > DRIFT_THRESHOLD ? { rec: cc.cost, riseFraction } : null;
  }, [costFor]);

  const driftCount = useMemo(() => {
    let n = 0;
    for (const sec of sections) {
      if (sec._deleted) continue;
      for (const it of sec.items) if (itemDrift(it)) n += 1;
    }
    return n;
  }, [sections, itemDrift]);

  // ── Cost history hover popup ───────────────────────────────────────────────
  const [costHover, setCostHover] = useState<{ sectionId: string; itemId: string; history: CostEntry[]; source: string; buffered?: boolean; linkedModel: string | null; x: number; y: number } | null>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelHoverClose() {
    if (hoverCloseTimer.current) { clearTimeout(hoverCloseTimer.current); hoverCloseTimer.current = null; }
  }
  function scheduleHoverClose() {
    cancelHoverClose();
    // Generous grace period so the mouse can travel from the cost cell onto the
    // history popover and click a previously-entered value before it closes.
    hoverCloseTimer.current = setTimeout(() => setCostHover(null), 1400);
  }

  function showCostHistory(sectionId: string, itemId: string, componentId: string | null, description: string, el: HTMLElement) {
    cancelHoverClose();
    let history: CostEntry[] = [];
    let source = 'used';
    let buffered = false;
    if (componentId) {
      const cc = costFor(componentId);
      if (cc) { history = cc.history; source = cc.source; buffered = !!cc.buffered; }
    } else {
      // Free-text items: match previous usage by description
      history = freeTextHistory.get(description.trim().toLowerCase()) ?? [];
    }
    if (!history.length) return;
    const r = el.getBoundingClientRect();
    setCostHover({
      sectionId,
      itemId,
      history: history.slice(0, 10),
      source,
      buffered,
      linkedModel: componentId ? (compName(compById.get(componentId)) || '(unknown component)') : null,
      x: r.right,
      y: r.bottom,
    });
  }

  function unlinkFromPopup() {
    if (!costHover) return;
    updateItem(costHover.sectionId, costHover.itemId, { component_id: null });
    setCostHover(null);
  }

  // ── Load quote from DB ─────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      setLoadingQuote(true);
      setLoadError('');
      const [qRes, secRes, itemRes] = await Promise.all([
        supabase.from('10.0_project_quotes').select('*').eq('quote_id', id).maybeSingle(),
        supabase.from('10.1_quote_sections').select('*').eq('quote_id', id).order('sort_order'),
        supabase.from('10.2_quote_items').select('*').eq('quote_id', id).order('sort_order'),
      ]);
      // Never bounce silently: say WHY the proposal won't open, and let the
      // user retry or go back. `.maybeSingle()` so a 0-row read isn't an error.
      if (qRes.error || !qRes.data) {
        setLoadError(
          qRes.error
            ? `Couldn't load this proposal: ${qRes.error.message}. Check your connection and retry.`
            : "This proposal no longer exists, or you don't have access to it."
        );
        setLoadingQuote(false);
        return;
      }
      setQuote(qRes.data as ProjectQuote);
      setSavedStatus((qRes.data as ProjectQuote).status);
      loadedStampRef.current = (qRes.data as ProjectQuote).updated_at ?? null;
      baseHeaderRef.current = qRes.data as ProjectQuote;

      const dbSections = (secRes.data ?? []) as QuoteSection[];
      const dbItems    = (itemRes.data ?? []) as QuoteItem[];

      const draft = dbToDraft(dbSections, dbItems);
      baseRef.current = draft; // the snapshot deltas are computed against
      setSections(draft);
      // Engineering notes default to shown in the editor (they stay off the PDF
      // unless explicitly toggled on) — open every item that already has one.
      setOpenNotes(new Set(dbItems.filter((i) => (i.eng_note ?? '').trim()).map((i) => i.item_id)));
      setLoadingQuote(false);
    }
    load();
  }, [id]);

  // ── Close autocomplete on outside click / scroll / resize ─────────────────
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (acRef.current && !acRef.current.contains(e.target as Node)) setAcState(null);
    }
    const close = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-ac-dropdown]')) return;
      setAcState(null);
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);

  // Newest supplier quote per item — the autocomplete lists the item someone
  // just priced ahead of its look-alikes (lib/catalogSearch).
  const lastQuoted = useMemo(
    () => lastQuotedDates(catalog.quotes, catalog.quoteItems),
    [catalog.quotes, catalog.quoteItems]);

  // ── Filtered autocomplete results: catalog + this quote's rows + past quotes
  const acResults = useMemo(() => {
    const none = { comps: [] as Component[], prev: [] as DescSuggestion[], compTotal: 0, near: [] as DescSuggestion[], mainKind: null as MainKind | null };
    if (!acState || acState.query.length < 2) return none;
    // Items whose cost is "Hidden" for Project Quotes are treated as not
    // part of the PV catalog — keep unrelated/sensitive lines (UPS,
    // Stabilizer, …) out of the Project Quote autocomplete entirely.
    // Same rule as Support Letters — one definition, in lib/itemVisibility.
    // Every word must match, in any order; closest and freshest-quoted first.
    const { shown: comps, total: compTotal } = catalogMatches(
      catalog.components.filter((c) => isOfferable(c)), acState.query, { limit: 12, lastQuoted });
    const compNames = new Set(comps.map((c) => libNorm(compName(c))));

    // Rows already in this quote (draft state — works before saving), except
    // the row currently being typed in
    const seen = new Set<string>();
    const local: DescSuggestion[] = [];
    for (const s of sections) {
      if (s._deleted) continue;
      for (const it of s.items) {
        if (it._deleted || it.parent_item_id || it.item_id === acState.itemId) continue;
        const d = it.description.trim();
        const k = libNorm(d);
        if (k.length < 3 || seen.has(k) || compNames.has(k)) continue;
        seen.add(k);
        local.push({
          entry_id: `here:${k}`, lib: false,
          description: d, brand: it.brand, unit: it.unit,
          component_id: it.component_id,
          cost_price: num(it.cost_price), sell_price: num(it.sell_price),
          label: 'this quote', date: '', count: 1,
          aliases: [], status: null, uses: 1, last_used: null,
        });
      }
    }
    // Same search everywhere (lib/libraryMatch): every word in any order, in
    // the wording, its brand or a merged spelling; most used first.
    const here = rankLibrary(local, acState.query, 5).shown;
    const hereKeys = new Set(here.map((p) => libNorm(p.description)));
    const others = descSuggestions.filter((p) => {
      const k = libNorm(p.description);
      return !compNames.has(k) && !hereKeys.has(k) && !seen.has(k);
    });
    const prev = [...here, ...rankLibrary(others, acState.query, 8).shown].slice(0, 8);

    // A new wording: "did you mean…?" for a near spelling of an entry
    // (Food and accomodation / accommodation), and a nudge when it reads like
    // a main component whose price should be tracked in Items.
    const typed = acState.query;
    const libOnly = descSuggestions.filter((p) => p.lib);
    const isKnown = exactEntry(libOnly, typed) != null || exactEntry(local, typed) != null;
    const shownIds = new Set(prev.map((p) => p.entry_id));
    const near = isKnown ? [] : nearEntries(libOnly, typed, 0.85, 2).map((x) => x.entry).filter((p) => !shownIds.has(p.entry_id));
    const mainKind = comps.length === 0 ? mainComponentKind(typed) : null;
    return { comps, prev: [...prev, ...near], compTotal, near, mainKind };
  }, [acState, catalog.components, descSuggestions, sections, lastQuoted]);
  const acCount = acResults.comps.length + acResults.prev.length;
  const acHint = acResults.mainKind != null;

  // ── Computed totals ────────────────────────────────────────────────────────
  const { subtotal, ppn, grandTotal, totalWp, blendedGm, missingSell } = useMemo(() => {
    let sub = 0, wp = 0, costSum = 0, sellSum = 0, missing = 0;
    for (const sec of sections) {
      if (sec._deleted) continue;
      for (const item of sec.items) {
        if (item._deleted || item.parent_item_id) continue;
        const qty = num(item.quantity) ?? 0;
        const sell = num(item.sell_price) ?? 0;
        const cost = num(item.cost_price) ?? 0;
        sub += qty * sell;
        // System size from the Solar Panels group: module qty × Wp/module
        if (sec.group_key === 'solar_panels') wp += itemWp(item);
        if (qty > 0 && sell <= 0 && !isOwnerSupplied(sec, item)) missing += 1;
        // Blended margin over lines that carry both cost and sell
        if (qty > 0 && cost > 0 && sell > 0) { costSum += qty * cost; sellSum += qty * sell; }
      }
    }
    const ppnPct = num(quote?.ppn_pct?.toString() ?? '') ?? defaultPpnPct;
    const tax = sub * ppnPct / 100;
    return {
      subtotal: sub, ppn: tax, grandTotal: sub + tax, totalWp: wp,
      blendedGm: sellSum > 0 ? (1 - costSum / sellSum) * 100 : null,
      missingSell: missing,
    };
  }, [sections, quote?.ppn_pct, itemWp]);
  // What every "per Wp" on this screen divides by: the panel lines, else the
  // typed PV Modules kWp (lib/quoteWp systemWp — the same rule as the list).
  const priceWp = useMemo(() => systemWp(totalWp, quote?.system_specs?.kwp_dc), [totalWp, quote?.system_specs?.kwp_dc]);

  /**
   * The system size the quote's OWN items describe: modules for DC, inverters
   * for AC. The capacity fields above are typed by hand and end up in the
   * project description, the PDF title and the filename — so a slip there is
   * printed on the customer's proposal. Deriving the same numbers from the
   * bill of quantities gives the page something true to offer, and gives the
   * save a value to fall back on when the field was left blank.
   *
   * Services are excluded from the AC sweep: "installation of a 100 kW system"
   * is labour, not an inverter.
   */
  const derivedSize = useCallback((secs: DraftSection[]) => {
    let wp = 0, w = 0;
    const hardware: { component_id: string | null; description: string; quantity: number }[] = [];
    for (const sec of secs) {
      if (sec._deleted) continue;
      for (const item of sec.items) {
        if (item._deleted || item.parent_item_id) continue;
        if (sec.group_key === 'solar_panels') wp += itemWp(item);
        if (sec.group_key !== 'services') {
          const line = { component_id: item.component_id, description: item.description, quantity: num(item.quantity) ?? 0 };
          w += lineAcWatts(catalog.components, line);
          hardware.push(line);
        }
      }
    }
    const round2 = (v: number) => Math.round(v / 10) / 100;   // watts → kW, 2dp
    // BESS kWh and PCS kW from the storage lines (lib/quoteStorage) — the
    // same sweep, the same exclusion of services.
    const storage = storageSize(catalog.components, hardware);
    return { kwp_dc: wp > 0 ? round2(wp) : 0, kw_ac: w > 0 ? round2(w) : 0, ...storage };
  }, [itemWp, catalog.components]);

  const derived = useMemo(() => derivedSize(sections), [derivedSize, sections]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  function markDirty() { setDirty(true); setSaveMsg(''); }

  function setQuoteField<K extends keyof ProjectQuote>(key: K, val: ProjectQuote[K]) {
    setQuote((q) => q ? { ...q, [key]: val } : q);
    markDirty();
  }

  // Structured project fields: any change re-composes the description so the
  // title, PDF, and filename always agree. Custom keeps free-text as-is.
  function updateProject(patch: { project_type?: ProjectType; location?: string; specs?: Partial<SystemSpecs> }) {
    setQuote((q) => {
      if (!q) return q;
      const type = (patch.project_type ?? (q.project_type as ProjectType)) || 'custom';
      // A type change drops the fields the new type cannot hold (on-grid: no
      // BESS, no PCS) — lib/projectSpec specsForType.
      const specs: SystemSpecs = specsForType(type, { ...(q.system_specs ?? {}), ...(patch.specs ?? {}) });
      const location = patch.location ?? (q.location ?? '');
      const description = type === 'custom'
        ? q.project_description
        : composeDescription(type, specs, location);
      return { ...q, project_type: type, system_specs: specs, location, project_description: description };
    });
    markDirty();
  }

  // Energy-economics assumptions live inside system_specs so they save with
  // the quote; description/filename composition doesn't touch them.
  function updateEcon(patch: Partial<EconAssumptions>) {
    setQuote((q) => {
      if (!q) return q;
      const specs: SystemSpecs = { ...(q.system_specs ?? {}) };
      specs.econ = { ...(specs.econ ?? {}), ...patch };
      return { ...q, system_specs: specs };
    });
    markDirty();
  }

  // Section-title autocomplete: which section's title input is focused.
  // Anchored with position:fixed (like the item autocomplete above) so the
  // section card's overflow-hidden can't clip the dropdown.
  const [titleAcFor, setTitleAcFor] = useState<{ id: string; x: number; y: number; w: number } | null>(null);

  // Customer autocomplete: previously quoted customers, newest first, one
  // entry per name carrying the latest address used for that customer.
  const [pastCustomers, setPastCustomers] = useState<{ name: string; address: string }[]>([]);
  const [crmCustomers, setCrmCustomers] = useState<{ customer_id: string; name: string; address: string }[]>([]);
  const [pastLocations, setPastLocations] = useState<string[]>([]);
  const [pastAddresses, setPastAddresses] = useState<string[]>([]);
  const [custAc, setCustAc] = useState<{ x: number; y: number; w: number } | null>(null);
  // All known customer names (CRM + past proposals) for the dup warning.
  const allCustomerNames = useMemo(
    () => [...new Set([...crmCustomers.map((c) => c.name), ...pastCustomers.map((c) => c.name)])],
    [crmCustomers, pastCustomers]);

  // Brand autocomplete: distinct brands used on past proposal line items +
  // catalog brands, so the same brand is typed the same way every time.
  const [pastBrands, setPastBrands] = useState<string[]>([]);
  useEffect(() => {
    // Paged: past the 1,000-row API cap, an unbounded read returns a partial
    // brand list and the suggestions silently lose the oldest brands.
    void fetchAllRows<{ brand: string | null }>((from, to) =>
      supabase.from('10.2_quote_items').select('brand').neq('brand', '').range(from, to)
    ).then(({ rows: data }) => {
      const set = new Set<string>();
      for (const r of (data ?? []) as { brand: string | null }[]) { const b = String(r.brand ?? '').trim(); if (b) set.add(b); }
      setPastBrands([...set]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const brandOptions = useMemo(() => {
    const set = new Set<string>(pastBrands);
    for (const c of catalog.components) { const b = String((c as { brand?: string | null }).brand ?? '').trim(); if (b) set.add(b); }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [pastBrands, catalog.components]);

  useEffect(() => {
    // CRM customers link the quote into the customer's document graph
    supabase.from('20.0_customers')
      .select('customer_id, display_name, legal_name, billing_address, is_active')
      .order('display_name')
      .then(({ data }) => {
        setCrmCustomers(((data ?? []) as { customer_id: string; display_name: string; legal_name: string; billing_address: string; is_active: boolean }[])
          .filter((c) => c.is_active !== false)
          .map((c) => ({ customer_id: c.customer_id, name: c.display_name || c.legal_name, address: c.billing_address ?? '' })));
      });
    supabase.from('10.0_project_quotes')
      .select('quote_id, customer_name, customer_address, location, updated_at')
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        const seen = new Set<string>();
        const out: { name: string; address: string }[] = [];
        // Distinct sites/addresses keep the most-recent spelling of each value.
        const locSeen = new Set<string>();
        const locs: string[] = [];
        const addrSeen = new Set<string>();
        const addrs: string[] = [];
        for (const r of data ?? []) {
          if (r.quote_id === id) continue;
          const name = String(r.customer_name ?? '').trim();
          const key = name.toLowerCase();
          if (name && !seen.has(key)) { seen.add(key); out.push({ name, address: String(r.customer_address ?? '') }); }
          const loc = String(r.location ?? '').trim();
          if (loc && !locSeen.has(loc.toLowerCase())) { locSeen.add(loc.toLowerCase()); locs.push(loc); }
          const addr = String(r.customer_address ?? '').trim();
          if (addr && !addrSeen.has(addr.toLowerCase())) { addrSeen.add(addr.toLowerCase()); addrs.push(addr); }
        }
        setPastCustomers(out);
        setPastLocations(locs);
        setPastAddresses(addrs);
      });
  }, [id]);

  function pickCustomer(c: { name: string; address: string; customer_id?: string }) {
    setQuote((q) => q ? {
      ...q,
      customer_id: c.customer_id ?? null, // CRM pick links; a past-name pick stays unlinked
      customer_name: c.name,
      customer_address: c.address || q.customer_address,
    } : q);
    markDirty();
    setCustAc(null);
  }

  function addSection(group: SectionGroup) {
    setSections((prev) => [
      ...prev,
      { section_id: uid(), group_key: group, title: '', lead_time: 'Ready', sort_order: prev.length, sbo: false, items: [] },
    ]);
    markDirty();
  }

  function updateSection(sid: string, patch: Partial<DraftSection>) {
    setSections((prev) => prev.map((s) => s.section_id === sid ? { ...s, ...patch } : s));
    markDirty();
  }

  /**
   * Supplied by owner, for a section or one line. Switching ON zeroes the cost
   * and sell price in the draft (so the change saves and every total follows)
   * and keeps the prices it replaced; switching OFF puts them back (owner,
   * 2026-10-22: "if a user accidentally clicked SBO on an item that previously
   * has prices, it should automatically revert"). A line that never had a
   * price stays at 0 — a quoted price is never invented.
   */
  const sboOn = (i: DraftItem): DraftItem =>
    ({ ...i, sboPrev: i.sboPrev ?? { cost: i.cost_price, sell: i.sell_price }, cost_price: '0', sell_price: '0' });
  const sboOff = (i: DraftItem): DraftItem => {
    const { sboPrev, ...rest } = i;
    return sboPrev ? { ...rest, cost_price: sboPrev.cost, sell_price: sboPrev.sell } : rest;
  };
  function toggleSectionSbo(sid: string) {
    setSections((prev) => prev.map((s) => {
      if (s.section_id !== sid) return s;
      const on = !s.sbo;
      // A line marked SBO on its own stays zeroed when the section is switched off.
      return { ...s, sbo: on, items: s.items.map((i) => on ? sboOn(i) : i.sbo ? i : sboOff(i)) };
    }));
    markDirty();
  }
  function toggleItemSbo(sid: string, iid: string) {
    setSections((prev) => prev.map((s) => {
      if (s.section_id !== sid) return s;
      return { ...s, items: s.items.map((i) => {
        if (i.item_id !== iid) return i;
        return i.sbo ? { ...sboOff(i), sbo: false } : { ...sboOn(i), sbo: true };
      }) };
    }));
    markDirty();
  }

  function deleteSection(sid: string) {
    setSections((prev) => prev.map((s) => s.section_id === sid ? { ...s, _deleted: true } : s));
    markDirty();
  }

  function addItem(sid: string, parentId: string | null = null) {
    setSections((prev) => prev.map((s) => {
      if (s.section_id !== sid) return s;
      const order = s.items.length;
      return { ...s, items: [...s.items, {
        item_id: uid(), parent_item_id: parentId, component_id: null,
        description: '', brand: '', quantity: '', qty_formula: '', eng_note: '',
        unit: '', cost_price: s.sbo ? '0' : '', sell_price: s.sbo ? '0' : '',
        sort_order: order, sbo: false,
      }] };
    }));
    markDirty();
  }

  function updateItem(sid: string, iid: string, patch: Partial<DraftItem>) {
    setSections((prev) => prev.map((s) => {
      if (s.section_id !== sid) return s;
      return { ...s, items: s.items.map((i) => {
        if (i.item_id !== iid) return i;
        // An owner-supplied line is priced 0 however a price arrives — typed,
        // picked from the catalog, a previous quote, or a GM% edit.
        if (!isOwnerSupplied(s, i)) return { ...i, ...patch };
        const p = { ...patch };
        if ('cost_price' in p) p.cost_price = '0';
        if ('sell_price' in p) p.sell_price = '0';
        return { ...i, ...p };
      }) };
    }));
    markDirty();
  }

  function deleteItem(sid: string, iid: string) {
    setSections((prev) => prev.map((s) => {
      if (s.section_id !== sid) return s;
      return { ...s, items: s.items.map((i) => i.item_id === iid ? { ...i, _deleted: true } : i) };
    }));
    markDirty();
  }

  // ── Autocomplete selection ─────────────────────────────────────────────────
  function selectDescSuggestion(sid: string, iid: string, p: DescSuggestion) {
    updateItem(sid, iid, {
      component_id: p.component_id ?? null,
      description: p.description,
      brand: p.brand,
      unit: p.unit,
      cost_price: p.cost_price != null ? String(Math.round(p.cost_price)) : '',
      sell_price: p.sell_price != null ? String(Math.round(p.sell_price)) : '',
    });
    setAcState(null);
  }

  function selectComponent(sid: string, iid: string, comp: Component) {
    const cc = costFor(comp.component_id);
    const costStr = cc ? Math.round(cc.cost).toString() : '';
    const sec = sections.find((s) => s.section_id === sid);
    const item = sec?.items.find((i) => i.item_id === iid);
    const patch: Partial<DraftItem> = {
      component_id: comp.component_id,
      description: compName(comp),
      brand: comp.brand ?? '',
      // Prefer the component's own catalog unit; fall back to the old default
      unit: (comp.unit?.trim()) || (comp.category === 'pv_module' ? 'modules' : 'pcs'),
      cost_price: costStr,
    };
    // Auto-price from the group's default margin when no sell price is set yet
    if (sec && item && !num(item.sell_price)) {
      const sell = sellFromGroupGm(sec.group_key, num(costStr));
      if (sell) patch.sell_price = sell;
    }
    updateItem(sid, iid, patch);
    setAcState(null);
  }

  // ── Collaborative save & sync ──────────────────────────────────────────────
  // Multiple people edit the same quote at once. Each tab keeps a BASE
  // snapshot of the last version it synced with the database. Saving writes
  // only rows that differ from base; a background poll (and every save)
  // folds colleagues' changes into rows this tab hasn't touched. Only rows
  // both sides edited are conflicts — the saver is warned and their version
  // wins for those rows only.
  const loadedStampRef = useRef<string | null>(null);
  const baseRef = useRef<DraftSection[]>([]);
  const baseHeaderRef = useRef<ProjectQuote | null>(null);
  const sectionsRef = useRef<DraftSection[]>([]);
  sectionsRef.current = sections;
  const quoteRef = useRef<ProjectQuote | null>(null);
  quoteRef.current = quote;
  const mergingRef = useRef(false);

  interface MergeResult { remoteChanged: boolean; actor: string; conflicts: number; merged: DraftSection[]; header: ProjectQuote | null }

  async function mergeRemote(): Promise<MergeResult> {
    const localHeader = quoteRef.current;
    const noop: MergeResult = { remoteChanged: false, actor: '', conflicts: 0, merged: sectionsRef.current, header: localHeader };
    if (!localHeader || mergingRef.current) return noop;
    mergingRef.current = true;
    try {
      const [qRes, secRes, itemRes] = await Promise.all([
        supabase.from('10.0_project_quotes').select('*').eq('quote_id', id).single(),
        supabase.from('10.1_quote_sections').select('*').eq('quote_id', id).order('sort_order'),
        supabase.from('10.2_quote_items').select('*').eq('quote_id', id).order('sort_order'),
      ]);
      if (!qRes.data) return noop;
      const remoteHeader = qRes.data as ProjectQuote;
      if (!(remoteHeader.updated_at && loadedStampRef.current && remoteHeader.updated_at > loadedStampRef.current)) {
        return noop; // nothing new remotely
      }

      const remote = dbToDraft((secRes.data ?? []) as QuoteSection[], (itemRes.data ?? []) as QuoteItem[]);
      const base = baseRef.current;
      const basePos = itemPositions(base);
      const remotePos = itemPositions(remote);
      const local = sectionsRef.current;
      const localById = new Map<string, DraftItem>();
      const localSecById = new Map<string, DraftSection>();
      for (const sec of local) { localSecById.set(sec.section_id, sec); for (const it of sec.items) localById.set(it.item_id, it); }
      const baseSecById = new Map(base.map((sec) => [sec.section_id, sec]));
      let conflicts = 0;

      const merged: DraftSection[] = remote.map((rs) => {
        const ls = localSecById.get(rs.section_id);
        const bs = baseSecById.get(rs.section_id);
        const secLocallyChanged = !!ls && (!bs || ls.title !== bs.title || ls.lead_time !== bs.lead_time || ls.group_key !== bs.group_key || ls.sbo !== bs.sbo || !!ls._deleted);
        const items: DraftItem[] = rs.items.map((ri) => {
          const li = localById.get(ri.item_id);
          const bp = basePos.get(ri.item_id);
          const localChanged = !!li && (!bp || !sameItem(li, bp.item) || !!li._deleted);
          if (localChanged && li) {
            if (bp && !sameItem(ri, bp.item)) conflicts += 1; // both sides edited this row
            return li;
          }
          // Keep the prices SBO replaced, so switching it off still restores them.
          return li?.sboPrev && (ri.sbo || rs.sbo) ? { ...ri, sboPrev: li.sboPrev } : ri;
        });
        if (ls) {
          for (const li of ls.items) {
            if (li._deleted || remotePos.has(li.item_id)) continue;
            const bp = basePos.get(li.item_id);
            if (!bp) items.push(li);                       // created in this tab, unsaved
            else if (!sameItem(li, bp.item)) items.push(li); // deleted remotely but edited here — keep ours
          }
        }
        return { ...(secLocallyChanged && ls ? ls : rs), items };
      });
      for (const sec of local) {
        if (!sec._deleted && !baseSecById.has(sec.section_id) && !remote.some((r) => r.section_id === sec.section_id)) merged.push(sec);
      }

      setSections(merged);
      // Header: adopt the remote header unless this tab edited header fields
      const localHeaderChanged = headerFingerprint(localHeader) !== headerFingerprint(baseHeaderRef.current);
      const effHeader = localHeaderChanged ? localHeader : remoteHeader;
      if (!localHeaderChanged) setQuote(remoteHeader);
      baseRef.current = remote;
      baseHeaderRef.current = remoteHeader;
      setSavedStatus(remoteHeader.status);   // the DB's status — the lock's only input
      loadedStampRef.current = remoteHeader.updated_at ?? loadedStampRef.current;
      return { remoteChanged: true, actor: remoteHeader.updated_by_email || 'a colleague', conflicts, merged, header: effHeader };
    } finally {
      mergingRef.current = false;
    }
  }

  // Background sync: cheap stamp check (interval + window focus + when a
  // colleague's presence shows they just saved); full merge only when the
  // remote stamp actually moved past what this tab last saw.
  const collabRef = useRef({ mergeRemote, saving });
  collabRef.current = { mergeRemote, saving };
  const syncNow = useCallback(async () => {
    const c = collabRef.current;
    if (c.saving || mergingRef.current || !loadedStampRef.current) return;
    const { data } = await supabase.from('10.0_project_quotes').select('updated_at').eq('quote_id', id).single();
    if (!data?.updated_at || !loadedStampRef.current || data.updated_at <= loadedStampRef.current) return;
    const res = await collabRef.current.mergeRemote();
    if (res.remoteChanged) {
      setSaveMsg(`↻ Merged ${res.actor}'s changes${res.conflicts ? ` — ${res.conflicts} line${res.conflicts > 1 ? 's' : ''} you both edited (yours shown)` : ''}`, true);
      setTimeout(() => setSaveMsg(''), 4000);
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setInterval(() => { void syncNow(); }, 15_000);
    const onFocus = () => { void syncNow(); };
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [syncNow]);

  /** @returns true only when the save actually reached the database. */
  async function save(): Promise<boolean> {
    if (!quoteRef.current) return false;
    // A locked tab still lets the un-send through — it is the one change an
    // engineer may make here, and the content inputs are disabled so nothing
    // else can have moved. Everything else on a SENT proposal still stops.
    if (readOnlyForMe && !(unsendOnly && statusTouchedRef.current && quoteRef.current?.status === 'draft')) {
      setSaveMsg(canUnsend
        ? `Locked: a ${lockedWord} proposal can only be moved back to draft — edit it once it is a draft again`
        : `Locked: ${lockedWord} proposals can only be edited by an Owner`);
      return false;
    }
    // Sending with a failed check asks first — the person decides, the app
    // makes sure they saw it (an earthing system priced by others is real).
    if (quoteRef.current.status === 'sent' && savedStatus !== 'sent' && checks.length > 0) {
      const list = checks.map((c) => `• ${t(c.title)} — ${t(c.detail)}`).join('\n\n');
      if (!window.confirm(`${t('Before sending, this proposal is missing:')}\n\n${list}\n\n${t('Send it anyway?')}`)) {
        setSaveMsg(t('Not sent — fix the check above, or confirm to send anyway'));
        return false;
      }
    }
    setSaving(true);
    let ok = false;
    try {
      // 0a. SENT check against the DATABASE, not this tab's memory: a quote
      // sent while this tab was open must lock here too (RLS already blocks
      // non-owners server-side; this makes it clear instead of erroring).
      const { data: liveStatus } = await supabase
        .from('10.0_project_quotes').select('status').eq('quote_id', quoteRef.current.quote_id).single();
      // Only a STALE header may be corrected back to 'sent'. A status the
      // person picked here is intent, and must reach the database.
      // Locked = sent, accepted or rejected (lib/lifecycles).
      const liveLocked = isProposalLocked(liveStatus?.status) ? (liveStatus!.status as ProjectQuote['status']) : null;
      const unSending = !!liveLocked && quoteRef.current.status !== liveLocked;
      // Deliberate intent, from someone allowed to act on it, must reach the
      // database — this is the guard that used to eat the owner's own un-send
      // (field report 2026-07-31), and it would have eaten the engineer's too.
      if (unSending && statusTouchedRef.current && !canUnsend) {
        setQuote((q) => q ? { ...q, status: liveLocked! } : q);
        setSavedStatus(liveLocked);
        setSaving(false);
        setSaveMsg('Not saved — only an Owner or a Project Engineer can move a sent, won or lost proposal back to draft.');
        return false;
      }
      if (unSending && !statusTouchedRef.current) {
        if (!isOwner) {
          setQuote((q) => q ? { ...q, status: liveLocked! } : q); // lock this tab
          setSavedStatus(liveLocked);
          setSaving(false);
          setSaveMsg(`Not saved — this quote was marked ${liveLocked!.toUpperCase()} while you had it open. It is now locked.`);
          return false;
        }
        const proceed = window.confirm(
          `This quote was marked ${liveLocked!.toUpperCase()} while you had it open — it is locked in.\n\n` +
          `As Owner you may still change it. Save your changes to the ${liveLocked!.toUpperCase()} quote?`
        );
        if (!proceed) { setSaving(false); setSaveMsg(`Not saved — quote is ${liveLocked!.toUpperCase()}`); return false; }
        setQuote((q) => q ? { ...q, status: liveLocked! } : q); // keep its status; don't change it via a stale header
        setSavedStatus(liveLocked);
      }
      // 0b. Sync: fold in whatever colleagues saved since our last sync
      const pre = await mergeRemote();
      if (pre.remoteChanged && pre.conflicts > 0) {
        const proceed = window.confirm(
          `You and ${pre.actor} both edited ${pre.conflicts} of the same line${pre.conflicts > 1 ? 's' : ''}.\n\n` +
          `Saving keeps YOUR version of those lines; all their other changes are already merged in.\n\nContinue?`
        );
        if (!proceed) { setSaving(false); setSaveMsg('Not saved'); return false; }
      }
      const live = pre.merged;                 // post-merge working state
      let quoteNow = pre.header ?? quoteRef.current;
      // A stale tab must never un-send a sent quote via its header write —
      // unless the status was deliberately changed here, which is the whole
      // point of an owner picking DRAFT on a sent quote.
      if (liveLocked && quoteNow.status !== liveLocked && !statusTouchedRef.current) {
        quoteNow = { ...quoteNow, status: liveLocked };
      }
      // A capacity left blank is filled from the items being saved with it —
      // the modules and inverters ON the quote are the system, so a forgotten
      // kWp never reaches the customer's PDF. A typed number is never touched:
      // an engineer quoting one phase of a larger array means what they typed.
      if (isSolarType(quoteNow.project_type)) {
        const size = derivedSize(live);
        const specs: SystemSpecs = { ...(quoteNow.system_specs ?? {}) };
        let filled = false;
        if (!(Number(specs.kwp_dc) > 0) && size.kwp_dc > 0) { specs.kwp_dc = size.kwp_dc; filled = true; }
        if (!(Number(specs.kw_ac) > 0) && size.kw_ac > 0) { specs.kw_ac = size.kw_ac; filled = true; }
        // Storage only where the project type has the field to show it.
        const pt = quoteNow.project_type as ProjectType;
        if (pt === 'hybrid_bess' && !(Number(specs.kw_pcs) > 0) && size.kw_pcs > 0) { specs.kw_pcs = size.kw_pcs; filled = true; }
        if (pt !== 'on_grid' && !(Number(specs.kwh_bess) > 0) && size.kwh_bess > 0) { specs.kwh_bess = size.kwh_bess; filled = true; }
        if (filled) {
          const description = composeDescription(
            quoteNow.project_type as ProjectType, specs, quoteNow.location ?? '');
          quoteNow = { ...quoteNow, system_specs: specs, project_description: description };
          setQuote((q) => q ? { ...q, system_specs: specs, project_description: description } : q);
        }
      }
      const base = baseRef.current;
      const basePos = itemPositions(base);

      // 1. Header — write only if this tab changed header fields; otherwise
      //    just touch updated_at so other tabs' sync notices this save.
      //
      //    UPDATE, never upsert. The row is created by New Proposal before this
      //    editor can open, so the INSERT half of an upsert never had anything
      //    to do — but PostgREST's `.upsert()` IS `INSERT … ON CONFLICT`, and
      //    Postgres checks the INSERT policy's WITH CHECK on the way in. That
      //    policy is `can_edit_quote()`, which is FALSE for an engineer while
      //    the quote is SENT. So the engineer's un-send was refused by a rule
      //    about a command the save was never trying to run, and the UPDATE-only
      //    un-send policy never got a look in. Verified against production by
      //    impersonation (rolled back, 2026-09-21): the identical payload as an
      //    upsert is refused, as an UPDATE it is allowed.
      const headerChanged = headerFingerprint(quoteNow) !== headerFingerprint(baseHeaderRef.current);
      const headerPatch = headerChanged ? {
        quote_number: quoteNow.quote_number,
        quote_date: quoteNow.quote_date,
        company_id: quoteNow.company_id ?? null,
        customer_id: quoteNow.customer_id ?? null,
        customer_name: quoteNow.customer_name,
        customer_address: quoteNow.customer_address,
        project_description: quoteNow.project_description,
        project_type: quoteNow.project_type ?? 'custom',
        system_specs: quoteNow.system_specs ?? {},
        location: quoteNow.location ?? '',
        ppn_pct: num(String(quoteNow.ppn_pct)) ?? 11,
        status: quoteNow.status,
        notes: quoteNow.notes,
        group_margins: quoteNow.group_margins ?? {},
        updated_at: new Date().toISOString(),
      } : { updated_at: new Date().toISOString() };
      const { data: wrote, error: qErr } = await supabase.from('10.0_project_quotes')
        .update(headerPatch).eq('quote_id', quoteNow.quote_id).select('quote_id');
      if (qErr) throw qErr;
      // An UPDATE the policy's USING clause filters out is not an error — it is
      // zero rows and a 200. Saying "Saved" to that is how a person walks away
      // believing a change landed that never did.
      if (!wrote?.length) {
        throw new Error('Not saved — the database refused this change. A sent, won or lost proposal is read-only; move it back to draft first, or ask an Owner.');
      }
      // sent_at is stamped by the DB trigger on the draft→sent transition
      if (quoteNow.status === 'sent' && !quoteNow.sent_at) {
        const { data: stamped } = await supabase
          .from('10.0_project_quotes').select('sent_at').eq('quote_id', quoteNow.quote_id).single();
        if (stamped?.sent_at) setQuote((q) => q ? { ...q, sent_at: stamped.sent_at } : q);
      }

      // 2. Deletes made in this tab
      const deletedSecIds = live.filter((sec) => sec._deleted).map((sec) => sec.section_id);
      const deletedItemIds = live.flatMap((sec) => sec.items.filter((i) => i._deleted).map((i) => i.item_id));
      if (deletedItemIds.length) {
        const { error } = await supabase.from('10.2_quote_items').delete().in('item_id', deletedItemIds);
        if (error) throw error;
      }
      if (deletedSecIds.length) {
        const { error } = await supabase.from('10.1_quote_sections').delete().in('section_id', deletedSecIds);
        if (error) throw error;
      }

      // 3. Sections — upsert only new / field-changed / re-ordered ones
      const groupOrder = SECTION_GROUPS.map((g) => g.key);
      const liveSections = live
        .filter((sec) => !sec._deleted)
        .sort((a, b) => groupOrder.indexOf(a.group_key) - groupOrder.indexOf(b.group_key));
      const baseSections = base
        .filter((sec) => !sec._deleted)
        .sort((a, b) => groupOrder.indexOf(a.group_key) - groupOrder.indexOf(b.group_key));
      const baseSecIdx = new Map(baseSections.map((sec, i) => [sec.section_id, { sec, i }]));
      const secRows = liveSections
        .map((sec, i) => ({ section_id: sec.section_id, quote_id: id, group_key: sec.group_key, title: sec.title, lead_time: sec.lead_time, sort_order: i, supplied_by_owner: sec.sbo }))
        .filter((row, i) => {
          const b = baseSecIdx.get(row.section_id);
          return !b || b.i !== i || b.sec.title !== row.title || b.sec.lead_time !== row.lead_time || b.sec.group_key !== row.group_key || b.sec.sbo !== row.supplied_by_owner;
        });
      if (secRows.length) {
        const { error } = await supabase.from('10.1_quote_sections').upsert(secRows);
        if (error) throw error;
      }

      // 4. Items — upsert only rows that differ from base (fields or position)
      const itemRows = liveSections.flatMap((sec) =>
        sec.items.filter((i) => !i._deleted).map((i, idx) => ({ draft: i, secId: sec.section_id, idx, owner: isOwnerSupplied(sec, i) })))
        .filter(({ draft, secId, idx }) => {
          const b = basePos.get(draft.item_id);
          return !b || b.secId !== secId || b.idx !== idx || !sameItem(draft, b.item);
        })
        .map(({ draft, secId, idx, owner }) => ({
          item_id: draft.item_id, section_id: secId, quote_id: id,
          parent_item_id: draft.parent_item_id,
          component_id: draft.component_id ?? null,
          description: draft.description, brand: draft.brand,
          quantity: num(draft.quantity), qty_formula: draft.qty_formula, eng_note: draft.eng_note,
          unit: draft.unit,
          // Owner-supplied: 0, whatever the draft holds — every total that reads the prices is then right.
          cost_price: owner ? 0 : num(draft.cost_price), sell_price: owner ? 0 : num(draft.sell_price),
          sort_order: idx, supplied_by_owner: draft.sbo,
        }));
      if (itemRows.length) {
        const { error } = await supabase.from('10.2_quote_items').upsert(itemRows);
        if (error) throw error;
      }

      // 5. Rebase: DB now matches this tab's live state; purge deleted rows
      const newBase = liveSections.map((sec) => ({ ...sec, _deleted: undefined, items: sec.items.filter((i) => !i._deleted).map((i) => ({ ...i, _deleted: undefined })) }));
      baseRef.current = newBase;
      baseHeaderRef.current = quoteNow;
      // The status just reached the DB — a non-owner who saved draft→sent
      // locks NOW, not a keystroke earlier. Intent is spent once saved: any
      // later stale-header correction must be free to fire again.
      setSavedStatus(quoteNow.status);
      statusTouchedRef.current = false;
      setSections((prev) => prev.filter((sec) => !sec._deleted).map((sec) => ({ ...sec, items: sec.items.filter((i) => !i._deleted) })));
      const { data: fresh } = await supabase
        .from('10.0_project_quotes').select('updated_at').eq('quote_id', quoteNow.quote_id).single();
      if (fresh?.updated_at) loadedStampRef.current = fresh.updated_at;

      setDirty(false);
      setSaveMsg(pre.remoteChanged ? `Saved · merged ${pre.actor}'s changes` : 'Saved', true);
      setTimeout(() => setSaveMsg(''), 2500);
      loadReferenceData(); // refresh autocomplete/history sources after save
      ok = true;
    } catch (e) {
      // Supabase errors are plain objects, not Error instances
      const msg = (e as { message?: string })?.message;
      setSaveMsg(msg ? `Error: ${msg}` : 'Error saving');
    }
    setSaving(false);
    return ok;
  }

  // ── Ctrl/Cmd+S saves ───────────────────────────────────────────────────────
  // Ref keeps the handler stable while always seeing the latest state.
  const saveShortcut = useRef({ save, dirty, saving });
  saveShortcut.current = { save, dirty, saving };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); // always block the browser's save-page dialog
        const cur = saveShortcut.current;
        if (cur.dirty && !cur.saving) cur.save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Undo / redo ─────────────────────────────────────────────────────────────
  // Snapshots of `sections` (edits are immutable, so keeping references is safe).
  // Rapid keystrokes within 500ms coalesce into one undo step.
  const history = useRef<{ past: DraftSection[][]; future: DraftSection[][]; present: DraftSection[]; ts: number; applying: boolean }>(
    { past: [], future: [], present: [], ts: 0, applying: false });
  const [, setHistVer] = useState(0);
  useEffect(() => {
    const h = history.current;
    if (h.applying) { h.applying = false; h.present = sections; return; }
    const now = Date.now();
    if (h.present.length > 0 && now - h.ts > 500) {
      h.past.push(h.present);
      if (h.past.length > 100) h.past.shift();
      h.future = [];
      setHistVer((v) => v + 1);
    }
    h.ts = now;
    h.present = sections;
  }, [sections]);

  function undo() {
    const h = history.current;
    if (!h.past.length || readOnlyForMe) return;
    h.future.push(h.present);
    const prev = h.past.pop()!;
    h.applying = true;
    setSections(prev);
    markDirty();
    setHistVer((v) => v + 1);
  }
  function redo() {
    const h = history.current;
    if (!h.future.length || readOnlyForMe) return;
    h.past.push(h.present);
    const next = h.future.pop()!;
    h.applying = true;
    setSections(next);
    markDirty();
    setHistVer((v) => v + 1);
  }
  const undoRedoRef = useRef({ undo, redo });
  undoRedoRef.current = { undo, redo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const z = e.key.toLowerCase() === 'z';
      if ((e.metaKey || e.ctrlKey) && z && !e.shiftKey) { e.preventDefault(); undoRedoRef.current.undo(); }
      else if ((e.metaKey || e.ctrlKey) && ((z && e.shiftKey) || e.key.toLowerCase() === 'y')) { e.preventDefault(); undoRedoRef.current.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Unsaved-changes guard + autosave ───────────────────────────────────────
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveShortcut.current.dirty) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const auto = setInterval(() => {
      const cur = saveShortcut.current;
      if (cur.dirty && !cur.saving) cur.save();
    }, 30_000);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearInterval(auto);
    };
  }, []);

  // ── Export to Excel (HTML table) ───────────────────────────────────────────
  // Client-facing layout: group bars → sub-section rows with subtotal in AMOUNT,
  // item rows show qty/unit only (no per-line prices).
  function exportExcel() {
    if (!quote) return;
    const liveSecs = sections.filter((s) => !s._deleted);
    const ppnPct = num(String(quote.ppn_pct)) ?? defaultPpnPct;
    const wpTotal = liveSecs
      .filter((s) => s.group_key === 'solar_panels')
      .flatMap((s) => s.items.filter((i) => !i._deleted && !i.parent_item_id))
      .reduce((s, i) => s + itemWp(i), 0);

    // Column choices shared with the PDF (lead time renders inline on section rows)
    const ec = exportCols;
    const colCount = 1 + (ec.brand ? 1 : 0) + (ec.qty ? 1 : 0) + (ec.unit ? 1 : 0) + (ec.amount ? 1 : 0);
    const labelSpan = Math.max(1, colCount - 1);

    let rows = '';
    for (const group of SECTION_GROUPS) {
      // Empty sections (e.g. unused seeded defaults) never reach the client export
      const groupSecs = liveSecs.filter((s) =>
        s.group_key === group.key && s.items.some((i) => !i._deleted));
      if (!groupSecs.length) continue;
      rows += `<tr style="background:#12463b;color:#fff;font-weight:bold">
        <td colspan="${colCount}">${group.label}</td>
      </tr>`;
      for (const sec of groupSecs) {
        const secTotal = sec.items.filter((i) => !i._deleted && !i.parent_item_id)
          .reduce((s, i) => s + (num(i.quantity) ?? 0) * (num(i.sell_price) ?? 0), 0);
        rows += `<tr style="background:#e8eef7;font-weight:bold;color:#12463b">
          <td colspan="${colCount - (ec.amount ? 1 : 0)}">${sec.title}${ec.lead && sec.lead_time ? ` — lead time ${sec.lead_time}` : ''}</td>
          ${ec.amount ? `<td style="text-align:right">${secTotal > 0 ? fmtIdrDoc(secTotal) : ''}</td>` : ''}
        </tr>`;
        for (const item of sec.items.filter((i) => !i._deleted)) {
          const isChild = !!item.parent_item_id;
          rows += `<tr style="${isChild ? 'font-style:italic;color:#555' : ''}">
            <td style="padding-left:${isChild ? '24' : '8'}px">${item.description}</td>
            ${ec.brand ? `<td>${item.brand}</td>` : ''}
            ${ec.qty ? `<td style="text-align:right">${item.quantity ?? ''}</td>` : ''}
            ${ec.unit ? `<td>${item.unit}</td>` : ''}
            ${ec.amount ? '<td></td>' : ''}
          </tr>`;
          if (ec.notes && (item.eng_note ?? '').trim()) {
            rows += `<tr style="color:#0369a1;font-style:italic">
              <td colspan="${colCount}" style="padding-left:${isChild ? '40' : '24'}px;white-space:pre-wrap">${item.eng_note.replace(/\n/g, '<br/>')}</td>
            </tr>`;
          }
          if (sec.group_key === 'solar_panels' && !isChild && itemWp(item) > 0 && item.unit.trim().toLowerCase() !== 'wp') {
            rows += `<tr style="font-style:italic;color:#1a7f4f">
              <td style="padding-left:24px">Total system size</td>
              ${ec.brand ? '<td></td>' : ''}
              ${ec.qty ? `<td style="text-align:right;font-weight:bold">${fmtIntDoc(itemWp(item))}</td>` : ''}
              ${ec.unit ? '<td>Wp</td>' : ''}
              ${ec.amount ? '<td></td>' : ''}
            </tr>`;
          }
        }
      }
    }

    const html = `<html><head><meta charset="utf-8"/>
    <style>table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 8px;font-size:11px}th{background:#12463b;color:#fff}</style>
    </head><body>
    <p><b>CUSTOMER:</b> ${quote.customer_name}</p>
    <p>${quote.customer_address}</p>
    <p>${quote.project_description}</p>
    <p style="text-align:right"><b>QUOTE ID:</b> ${quote.quote_number} &nbsp; ${quote.quote_date}</p>
    <table>
      <tr><th>ITEMS</th>${ec.brand ? '<th>BRAND</th>' : ''}${ec.qty ? '<th>QTY</th>' : ''}${ec.unit ? '<th>UNIT</th>' : ''}${ec.amount ? '<th>AMOUNT</th>' : ''}</tr>
      ${rows}
      <tr><td colspan="${labelSpan}" style="text-align:right;font-weight:bold">Total (excl. PPN${ppnPct}%)</td>
          <td style="text-align:right">${fmtIdrDoc(subtotal)}</td></tr>
      <tr><td colspan="${labelSpan}" style="text-align:right">PPN${ppnPct}%</td>
          <td style="text-align:right">${fmtIdrDoc(ppn)}</td></tr>
      <tr><td colspan="${labelSpan}" style="text-align:right;font-weight:bold">GRAND TOTAL</td>
          <td style="text-align:right;font-weight:bold">${fmtIdrDoc(grandTotal)}</td></tr>
      ${wpTotal > 0 ? `
      <tr><td colspan="${labelSpan}" style="text-align:right;font-weight:bold">Harga per Wp (Exc. PPN${ppnPct}%)</td>
          <td style="text-align:right;font-weight:bold">${fmtIdrDoc(subtotal / wpTotal)}</td></tr>
      <tr><td colspan="${labelSpan}" style="text-align:right;font-weight:bold">Harga per Wp (Inc. PPN${ppnPct}%)</td>
          <td style="text-align:right;font-weight:bold">${fmtIdrDoc(grandTotal / wpTotal)}</td></tr>` : ''}
    </table>
    ${quote.notes ? `
    <p style="font-weight:bold;margin-top:16px;text-transform:uppercase">Terms and Conditions</p>
    ${quote.notes.split('\n').map((l) => {
      const t = l.trim();
      if (!t) return '<p style="margin:0">&nbsp;</p>';
      if (/:$/.test(t)) return `<p style="margin:0;font-size:11px;text-decoration:underline">${l}</p>`;
      return `<p style="margin:0;font-size:11px;font-style:italic">${l}</p>`;
    }).join('')}` : ''}
    </body></html>`;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${quoteFileName(quote.quote_number, quote.customer_name, wpTotal, {
      specTag: specFileTag(quote.project_type, quote.system_specs ?? {}),
      location: quote.location ?? '',
    })}.xls`;
    a.click();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  // A failed/empty load shows WHY, with retry + a way back — never a silent
  // bounce or an endless spinner.
  if (loadError) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
        <div className="max-w-sm w-full bg-slate-900 border border-slate-700 rounded-2xl p-6 text-center">
          <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-300 text-lg">!</div>
          <h2 className="text-white font-semibold mb-1">Can&apos;t open this proposal</h2>
          <p className="text-slate-400 text-xs mb-5">{loadError}</p>
          <div className="flex gap-2 justify-center">
            <button onClick={() => router.push('/proposals')} className="px-4 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 text-sm transition-colors">{t('Back to proposals')}</button>
            <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors">{t('Retry')}</button>
          </div>
        </div>
      </div>
    );
  }

  if (!gate.ready || loadingQuote || !quote) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="w-6 h-6 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
        <span className="text-xs">Loading proposal…</span>
      </div>
    );
  }

  const liveSections = sections.filter((s) => !s._deleted);

  return (
    <div className="min-h-screen bg-canvas text-slate-200 font-sans text-sm">
      {winBurst > 0 && <Celebrate key={winBurst} />}
      {/* Shared brand suggestions for every line-item brand input (native autocomplete) */}
      <datalist id="epc-brands">
        {brandOptions.map((b) => <option key={b} value={b} />)}
      </datalist>
      {/* Hide native number spinners — rarely used and they collide with arrow-key cell navigation */}
      <style>{`
        input[type=number]::-webkit-outer-spin-button,
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        input[type=number] { -moz-appearance: textfield; appearance: textfield; }
      `}</style>

      {/* ── Sticky header ── */}
      <div className="sticky top-0 z-40 bg-canvas/95 backdrop-blur-xl border-b border-white/[0.07]">
        {/* Two rows on a phone, one from `sm` up (owner's screenshot,
            2026-08-24: "buttons clashing here"). Seven controls and the quote
            number cannot share 390px, and the toolbar's horizontal scroll hid
            the thing people actually came to press — SAVE was off-screen with
            nothing to say so. The identity, the status and Save keep the first
            row; the occasional tools drop to their own. `order` does it, so
            the desktop row is exactly the order it always was.

            The tools rejoin at `lg`, not `sm`: measured across widths, a
            single row at 640 crushed the quote number to NOTHING and at 768
            still clipped it. A 42px second row is the cheaper price. */}
        <div className="max-w-[1600px] 2xl:max-w-[2120px] mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-x-3 gap-y-2 flex-wrap">
          <div className="order-1 flex-1 flex items-center gap-3 min-w-0">
            <Link
              href="/proposals"
              title="Back to the proposals list — unsaved changes are saved first"
              /**
               * Back SAVES, then leaves. It used to ask
               * "You have unsaved changes — leave anyway?" and cancel the
               * navigation on anything but OK — but a browser that suppresses
               * repeated dialogs (this editor raises several) returns FALSE
               * from confirm() without showing anything, which the guard read
               * as "stay". Back then silently did nothing, over and over
               * (field report 2026-07-31). Saving is also what the editor
               * already does on its own every 30s, so nothing is lost either
               * way. If the save fails the reason is shown and the second tap
               * leaves regardless — no dialog can trap anyone here again.
               */
              onClick={(e) => {
                if (!dirty || saving || readOnlyForMe || leaveAnywayRef.current) return;
                e.preventDefault();
                void save().then((okSave) => {
                  if (okSave) { router.push('/proposals'); return; }
                  leaveAnywayRef.current = true;
                  setSaveMsg('Not saved — tap back again to leave anyway');
                });
              }}
              className="text-slate-500 hover:text-slate-300 transition-colors flex-shrink-0"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
            </Link>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 truncate">{quote.customer_name || 'No customer'}</p>
              <p className="font-semibold text-white truncate text-base leading-tight">{quote.quote_number}</p>
            </div>
            {/* Live presence — who else is in this proposal right now */}
            {gate.profile?.email && (
              <DocumentPresence
                channelId={`proposal:${id}`}
                email={gate.profile.email}
                name={gate.profile.display_name || gate.profile.email}
                editing={dirty}
                onPeerSaved={syncNow}
                focus={myLine}
                onPeersChange={setDocPeers}
              />
            )}
          </div>
          {/* Status stays beside the name at every width: it is what says
              whether this quote can still be edited at all. */}
          <select
            value={quote.status}
            /* Locked means the CONTENT is read-only. The status itself stays
               live for whoever may un-send, because that is the whole point of
               the permission — and the list it offers narrows to the one move
               they have, so the control cannot promise sent → accepted and
               then be refused by the database. */
            disabled={readOnlyForMe && !unsendOnly}
            title={
              unsendOnly ? `${lockedWord} — you can move this back to draft; editing it needs it to be a draft first`
              : readOnlyForMe ? `${lockedWord} — only an Owner can change the status`
              : undefined}
            onChange={(e) => { statusTouchedRef.current = true; setQuoteField('status', e.target.value as ProjectQuote['status']); }}
            /* appearance-none: the native stepper made this pill wide enough
               to squeeze the quote number off a phone header. Clamped on
               small screens, intrinsic width from sm up. */
            className={`order-2 flex-shrink-0 appearance-none text-center px-2.5 py-1 max-w-[92px] sm:max-w-none rounded-full text-[11px] font-semibold uppercase tracking-wider border-0 outline-none cursor-pointer disabled:cursor-not-allowed ${PROPOSAL_STATUS[quote.status]?.cls ?? ''}`}
          >
            {(unsendOnly && savedStatus ? [savedStatus, 'draft' as const] : STATUS_OPTS)
              .map((s) => <option key={s} value={s}>{t(PROPOSAL_STATUS[s]?.label ?? s)}</option>)}
          </select>
          {/* Archived by hand: said beside the status, which it does not change. */}
          {shelf?.archivedAt && (
            <span className="order-2 flex-shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap bg-slate-700/40 text-slate-400 tone-off"
              title={tf('Archived by {who} on {date}. A new revision, or Move back to Active, brings it back.', { who: shelf.archivedBy || '—', date: fmtDateTime(shelf.archivedAt) })}>
              {shelf.archivedBy ? tf('Archived by {who}', { who: shelf.archivedBy.split('@')[0] }) : t('Archived')}
            </span>
          )}

          {/* Save — the one thing that must never sit behind a scroll. */}
          <button onClick={save} disabled={saving || !dirty || (readOnlyForMe && !unsendOnly)}
            title={
              unsendOnly ? 'Save the revert to draft'
              : readOnlyForMe ? `${lockedWord} proposals can only be edited by an Owner`
              : 'Ctrl+S / Cmd+S'}
            className="order-3 lg:order-5 flex-shrink-0 flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-600 hover:bg-violet-500 text-white transition-all disabled:opacity-40">
            {saving ? t('Saving…') : t('Save')}
            <span className="hidden sm:inline text-white/50 text-[9px] font-normal">⌘S</span>
          </button>

          {/* The occasional tools. Their own row on a phone, and they still
              scroll there if the row runs out — but nothing essential is in
              here to be scrolled away. */}
          <div className="order-4 lg:order-3 w-full lg:w-auto flex items-center gap-2 min-w-0 overflow-x-auto scrollbar-none [&>*]:flex-shrink-0">
            {quote.sent_at && (
              <span className="text-[11px] text-blue-300/70 hidden md:inline" title="Stamped by the database when the status was set to SENT">
                sent {fmtDateTime(quote.sent_at)}
              </span>
            )}
            {saveMsg && (
              <span
                title={saveMsg}
                className={`text-[11px] max-w-[220px] truncate ${saveNote.ok ? 'text-emerald-400' : 'text-red-400'}`}
              >
                {saveMsg}
              </span>
            )}
            {dirty && !saving && <span className="text-[11px] text-amber-400">Unsaved</span>}
            {!readOnlyForMe && (
              <div className="flex items-center gap-0.5">
                <button onClick={undo} disabled={history.current.past.length === 0}
                  title="Undo (Ctrl/Cmd+Z)"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] disabled:opacity-30 disabled:hover:bg-transparent transition-all">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-1" /></svg>
                </button>
                <button onClick={redo} disabled={history.current.future.length === 0}
                  title="Redo (Ctrl/Cmd+Shift+Z)"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] disabled:opacity-30 disabled:hover:bg-transparent transition-all">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M15 14l5-5-5-5m5 5H9a5 5 0 000 10h1" /></svg>
                </button>
              </div>
            )}
            {canArchive && shelf && (
              <button onClick={toggleShelf} disabled={shelfBusy}
                title={shelfErr
                  ? tf('Could not change {number}: {error}', { number: shelf.latestNumber || '—', error: shelfErr })
                  : shelf.archivedAt
                    ? t('Move back to Active')
                    : shelf.latestId === id
                      ? t('Archive — move out of Active')
                      : tf('Archive this proposal — it is filed by its newest version, {number}', { number: shelf.latestNumber || '—' })}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium border transition-all disabled:opacity-40 ${shelfErr
                  ? 'text-red-300 border-red-500/30 hover:bg-red-500/10'
                  : 'text-slate-400 hover:text-white hover:bg-white/10 border-white/[0.06]'}`}>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={`M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z${shelf.archivedAt ? 'M12 17.25v-6m0 0l-2.5 2.5M12 11.25l2.5 2.5' : 'M10 11.25h4'}`} /></svg>
                {shelfBusy ? t('Saving…') : shelf.archivedAt ? t('Restore') : t('Archive')}
              </button>
            )}
            <div>
              <button
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setShowExportCols((v) => v ? null : { right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 8 });
                }}
                title="Choose which columns appear on the PDF and Excel exports"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] transition-all">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 4v16m6-16v16M4 4h16v16H4z" /></svg>
                {t('Columns')}
              </button>
              {showExportCols && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowExportCols(null)} />
                  <div
                    style={{ position: 'fixed', right: showExportCols.right, top: showExportCols.top }}
                    className="z-50 w-52 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 space-y-2"
                  >
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Export columns</p>
                    {EXPORT_COL_KEYS.map((k) => (
                      <label key={k} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input type="checkbox" checked={exportCols[k]} onChange={(e) => setExportCol(k, e.target.checked)} className="accent-violet-600" />
                        {EXPORT_COL_LABELS[k]}
                      </label>
                    ))}
                    <p className="text-[10px] text-slate-600 leading-snug">Saved with your account — the same on your phone and computer. Applies to PDF and Excel. Amounts off = scope-only BOM.</p>
                  </div>
                </>
              )}
            </div>
            <button onClick={openCostPreview} disabled={catalogLoading || readOnlyForMe}
              title="Preview which catalog-linked items' costs changed (old → new with delta), pick which to update — sell prices stay as quoted"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] transition-all disabled:opacity-40">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
              {t('Costs')}
            </button>
            <Link href={`/proposals/${id}/print`} target="_blank"
              onClick={(e) => { if (waiting.length) { e.preventDefault(); setPdfGuardOpen(true); } }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] transition-all">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
              PDF
            </Link>
            <button onClick={exportExcel}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] transition-all">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              Excel
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-[1600px] 2xl:max-w-[2120px] mx-auto px-3 sm:px-6 py-4 sm:py-5 pb-24 space-y-6">

        <MobileNotice variant="edit" />
        <MigrationBanner />

        {/* Written from a BOM calculation: which one, and how far the lines moved
            from it (owner, 2026-12-11: tag + a note on every changed line). */}
        {bomOrigin && <BomStrip origin={bomOrigin} check={bomCheck} onGo={goToLine} />}

        {readOnlyForMe && (
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl px-4 py-3 text-sm text-amber-300">
            🔒 This quote is <span className="font-bold">{lockedWord}</span> and read-only for your role.
            Ask an Owner to make changes, or duplicate it from the quotes list to start a new revision.
          </div>
        )}

        {checks.length > 0 && (
          <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl px-4 py-3 text-sm text-amber-200 space-y-2">
            {checks.map((c) => (
              <div key={c.id}>
                <p className="font-semibold text-amber-300">⚠ {t(c.title)}</p>
                <p className="text-[12px] text-amber-200/90 mt-0.5">{t(c.detail)}</p>
                <p className="text-[11px] text-amber-200/60 mt-1">{tf('AC cables on this proposal: {list}', { list: c.evidence.join(' · ') })}</p>
              </div>
            ))}
          </div>
        )}

        {/* ── Audit line ── */}
        {(quote.created_by_email || quote.updated_by_email) && (
          <p className="text-[11px] text-slate-600 px-1">
            {quote.created_by_email && <>Created by <span className="text-slate-400">{quote.created_by_email}</span></>}
            {quote.updated_by_email && (
              <> · Last edited by <span className="text-slate-400">{quote.updated_by_email}</span>
                {quote.updated_at && <> on {fmtDateTime(quote.updated_at)}</>}</>
            )}
            <button onClick={openActivity} className="ml-2 text-slate-500 hover:text-slate-300 transition-colors">
              {t('View history')}
            </button>
          </p>
        )}

        {/* ── Follow-up notes ──
               FIRST, above the proposal's own fields (owner, 2026-08-27: "should
               be at the top part"). It was under Energy Economics, which meant
               scrolling the whole proposal past the item groups to answer "what
               is this one waiting on?" — the question people open the page for.

               It stays compact up there because SETTLED notes fold away behind
               a count: what is still open is the state, the rest is history and
               is one click from view.

               NOT wrapped in the `locked` opacity/pointer-events the rest of
               this page uses — a SENT proposal is precisely the one you need to
               note "awaiting answer" against, and a note is never printed. */}
        <QuoteNoteThread quoteId={id} authorEmail={gate.profile?.email ?? null} />

        {/* ── Header form ── */}
        <div className={`bg-slate-900/50 border border-slate-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4 ${readOnlyForMe ? 'pointer-events-none opacity-70' : ''}`}>
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">From (Company)</label>
            <select
              value={quote.company_id ?? ''}
              onChange={(e) => setQuoteField('company_id', e.target.value || null)}
              className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm transition-colors"
            >
              <option value="" className="bg-slate-900">– Select –</option>
              {catalog.companies.map((c) => (
                <option key={c.company_id} value={c.company_id} className="bg-slate-900">{c.legal_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">
              Customer
              {quote.customer_id && (
                <span className="ml-1.5 normal-case tracking-normal px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-bold" title="Linked to a CRM customer — this quote shows on their profile. Typing a different name unlinks.">CRM ✓</span>
              )}
            </label>
            <input value={quote.customer_name}
              onChange={(e) => { setQuote((q) => q ? { ...q, customer_name: e.target.value, customer_id: null } : q); markDirty(); }}
              onFocus={(e) => {
                const r = e.target.getBoundingClientRect();
                setCustAc({ x: r.left, y: r.bottom, w: Math.max(r.width, 320) });
              }}
              onBlur={() => setCustAc(null)}
              onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'Enter') setCustAc(null); }}
              placeholder="Customer name" className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm placeholder:text-slate-600 transition-colors" />
            {custAc && (() => {
              const q = quote.customer_name.trim().toLowerCase();
              const nq = normField(quote.customer_name); // hide the exact value already typed (any casing/spacing)
              const crm = (q ? crmCustomers.filter((c) => c.name.toLowerCase().includes(q)) : crmCustomers)
                .filter((c) => normField(c.name) !== nq)
                .slice(0, 6);
              const crmNames = new Set(crm.map((c) => c.name.toLowerCase()));
              const matches = (q ? pastCustomers.filter((c) => c.name.toLowerCase().includes(q)) : pastCustomers)
                .filter((c) => !crmNames.has(c.name.toLowerCase()) && normField(c.name) !== nq)
                .slice(0, 6);
              if (!crm.length && !matches.length) return null;
              return (
                <div
                  style={{ position: 'fixed', left: custAc.x, top: custAc.y + 6, width: custAc.w }}
                  className="z-50 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-1 max-h-64 overflow-y-auto"
                >
                  {crm.length > 0 && (
                    <>
                      <p className="px-3 pt-1.5 pb-1 text-[9px] uppercase tracking-widest text-emerald-500/70">CRM customers — picking links the quote</p>
                      {crm.map((c) => (
                        <button
                          key={c.customer_id}
                          onMouseDown={(e) => { e.preventDefault(); pickCustomer(c); }}
                          className="block w-full text-left px-3 py-1.5 hover:bg-emerald-500/15 transition-colors"
                        >
                          <span className="block text-xs text-slate-200">{c.name} <span className="ml-1 px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-bold align-middle">CRM</span></span>
                          {c.address && <span className="block text-[10px] text-slate-500 truncate">{c.address}</span>}
                        </button>
                      ))}
                    </>
                  )}
                  {matches.length > 0 && (
                    <>
                      <p className={`px-3 pt-1.5 pb-1 text-[9px] uppercase tracking-widest text-slate-600 ${crm.length ? 'border-t border-slate-800 mt-1' : ''}`}>Previous customers</p>
                      {matches.map((c) => (
                        <button
                          key={c.name}
                          onMouseDown={(e) => { e.preventDefault(); pickCustomer(c); }}
                          className="block w-full text-left px-3 py-1.5 hover:bg-violet-500/20 transition-colors"
                        >
                          <span className="block text-xs text-slate-200">{c.name}</span>
                          {c.address && <span className="block text-[10px] text-slate-500 truncate">{c.address}</span>}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              );
            })()}
            {/* Did-you-mean: near-duplicate customer already exists (not an exact match) */}
            {!custAc && !quote.customer_id && (() => {
              const dup = nearestDuplicate(quote.customer_name, allCustomerNames);
              if (!dup) return null;
              return (
                <button type="button"
                  onMouseDown={(e) => { e.preventDefault(); pickCustomer({ name: dup, address: quote.customer_address }); }}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] text-amber-300/90 hover:text-amber-200 transition-colors"
                  title="A similar customer already exists — reuse that spelling to keep the list clean">
                  ⚠ {t('Similar exists:')} <span className="font-semibold underline">{dup}</span> — {t('use it')}
                </button>
              );
            })()}
          </div>
          <ProposalFieldInput
            label="Address"
            value={quote.customer_address}
            onChange={(v) => setQuoteField('customer_address', v)}
            suggestions={pastAddresses}
            placeholder="Customer address"
          />
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">Project Type</label>
            <select
              value={(quote.project_type as ProjectType) ?? 'custom'}
              onChange={(e) => updateProject({ project_type: e.target.value as ProjectType })}
              className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm transition-colors"
            >
              {PROJECT_TYPES.map((t) => (
                <option key={t.key} value={t.key} className="bg-slate-900">{t.label}</option>
              ))}
            </select>
          </div>
          <ProposalFieldInput
            label="Location / Site"
            value={quote.location ?? ''}
            onChange={(v) => updateProject({ location: v })}
            suggestions={pastLocations}
            placeholder="e.g. RIVERSIDE PV FARM, Kota Tangerang"
          />
          {isSolarType(quote.project_type) && (
            <div className="md:col-span-2 flex flex-wrap gap-6">
              <SpecInput label="PV Modules" unit="kWp DC" value={quote.system_specs?.kwp_dc}
                derived={derived.kwp_dc} derivedNote="Total Wp of the Solar Panels lines"
                onChange={(v) => updateProject({ specs: { kwp_dc: v } })} />
              <SpecInput label="Inverters" unit="kW AC" value={quote.system_specs?.kw_ac}
                derived={derived.kw_ac} derivedNote="Total AC power of the inverter lines"
                onChange={(v) => updateProject({ specs: { kw_ac: v } })} />
              {(quote.project_type as ProjectType) === 'hybrid_bess' && (
                <SpecInput label="PCS" unit="kW" value={quote.system_specs?.kw_pcs}
                  derived={derived.kw_pcs} derivedNote="kW of the PCS lines, or of storage cabinets that state their own kW"
                  onChange={(v) => updateProject({ specs: { kw_pcs: v } })} />
              )}
              {(quote.project_type as ProjectType) !== 'on_grid' && (
                <SpecInput label="BESS" unit="kWh" value={quote.system_specs?.kwh_bess}
                  derived={derived.kwh_bess} derivedNote="Total kWh of the battery lines"
                  onChange={(v) => updateProject({ specs: { kwh_bess: v } })} />
              )}
              {/* Price per Wp, beside the sizes it is measured against (owner,
                  2026-11-26) — read-only, it follows the lines as you price. */}
              <div className="w-40">
                <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">{t('Price / Wp')}</label>
                <div className="flex items-baseline justify-end gap-1.5 border-b border-transparent py-1"
                  title={priceWp.wp > 0 ? `${fmtIdr(subtotal)} ÷ ${priceWp.wp.toLocaleString('en-US')} Wp${priceWp.fromSpecs ? ' (PV Modules kWp DC — no panel lines to count)' : ''}` : undefined}>
                  <span className="text-sm font-semibold text-amber-300 tabular-nums">{priceWp.wp > 0 && subtotal > 0 ? fmtIdr(subtotal / priceWp.wp) : '—'}</span>
                  <span className="text-[10px] text-slate-500 whitespace-nowrap">{t('excl. PPN')}</span>
                </div>
                {priceWp.fromSpecs && subtotal > 0 && <p className="mt-0.5 text-[10px] text-slate-500 text-right">{t('from the kWp typed above')}</p>}
              </div>
            </div>
          )}
          {(quote.project_type as ProjectType) === 'evcs' && (
            <div className="md:col-span-2 flex flex-wrap gap-6">
              <SpecInput label="EV Charger" unit="kW" value={quote.system_specs?.kw_evcs}
                onChange={(v) => updateProject({ specs: { kw_evcs: v } })} />
              <div className="w-40">
                <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">Phase</label>
                <select
                  value={quote.system_specs?.phase ?? ''}
                  onChange={(e) => updateProject({ specs: { phase: (e.target.value || null) as Phase | null } })}
                  className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm transition-colors"
                >
                  <option value="" className="bg-slate-900">— select —</option>
                  <option value="single" className="bg-slate-900">Single-Phase</option>
                  <option value="triple" className="bg-slate-900">Three-Phase</option>
                </select>
              </div>
            </div>
          )}
          <div className="md:col-span-2">
            <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">
              Project Description
              {((quote.project_type as ProjectType) ?? 'custom') !== 'custom' && (
                <span className="ml-2 normal-case tracking-normal text-emerald-500/80">auto-generated from the fields above</span>
              )}
            </label>
            {((quote.project_type as ProjectType) ?? 'custom') === 'custom' ? (
              <input value={quote.project_description} onChange={(e) => setQuoteField('project_description', e.target.value)}
                placeholder="e.g. EPC for solar On Grid 2.2 kWp DC / 2 kW AC, at Kota Tangerang" className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm placeholder:text-slate-600 transition-colors" />
            ) : (
              <p className="text-slate-200 text-sm py-1 border-b border-slate-800 min-h-[1.9rem]">
                {quote.project_description || <span className="text-slate-600">Fill in the capacities above…</span>}
              </p>
            )}
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">Quote Number</label>
            <input value={quote.quote_number} onChange={(e) => setQuoteField('quote_number', e.target.value)}
              placeholder="e.g. 082-0126_RUMAHIBUDIANA" className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm placeholder:text-slate-600 transition-colors" />
          </div>
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">Date</label>
              <input type="date" value={quote.quote_date} onChange={(e) => setQuoteField('quote_date', e.target.value)}
                className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm transition-colors" />
            </div>
            <div className="w-24">
              <label className="block text-[10px] uppercase tracking-widest text-slate-500 mb-1">PPN %</label>
              <input type="number" value={quote.ppn_pct} onChange={(e) => setQuoteField('ppn_pct', parseFloat(e.target.value) || 11)}
                className="w-full bg-transparent border-b border-slate-700 focus:border-violet-500 outline-none text-white py-1 text-sm transition-colors" />
            </div>
          </div>
        </div>

        {/* ── Lines waiting on someone — outside the locked wrapper on purpose ── */}
        <WaitingStrip lines={waiting} onGo={(itemId) => {
          goToLine(itemId);
          // On a SENT proposal the lines cannot be clicked; open the flag here instead.
          if (readOnlyForMe) { const w = waiting.find((x) => x.itemId === itemId); setFlagFor({ itemId, description: w?.description ?? '' }); }
        }} />

        {/* ── Groups & sub-sections ── */}
        <div className={`space-y-8 ${readOnlyForMe ? 'pointer-events-none opacity-70' : ''}`} ref={acRef}>
          {SECTION_GROUPS.map((group) => {
            const groupSections = liveSections.filter((s) => s.group_key === group.key);
            const groupTotal = groupSections.reduce((gs, s) =>
              gs + s.items.filter((i) => !i._deleted && !i.parent_item_id)
                .reduce((ss, i) => ss + (num(i.quantity) ?? 0) * (num(i.sell_price) ?? 0), 0), 0);
            return (
              <div key={group.key}>
                {/* Group header — also a drop zone: sections dropped here go to the end of this group */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-3 px-3 sm:px-4 py-2.5 rounded-xl transition-colors ${groupHint === group.key ? 'bg-emerald-600/25 ring-2 ring-emerald-500' : 'bg-moss hover:bg-moss2'}`}
                  onDragOver={(e) => { if (sectionDrag.isDragging) { e.preventDefault(); setGroupHint(group.key); } }}
                  onDragLeave={() => setGroupHint((h) => (h === group.key ? null : h))}
                  onDrop={(e) => { e.preventDefault(); dropSectionOnGroup(group.key); endDrag(); }}
                >
                  <h2 className="text-sm font-extrabold uppercase tracking-widest text-white">
                    {group.label}
                    <span className="ml-2 text-sky-200/50 font-normal normal-case tracking-normal text-xs">
                      {groupSections.length || 'no'} sub-section{groupSections.length !== 1 ? 's' : ''}
                    </span>
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <div className="flex items-center gap-1.5" title="Default margin for new line items in this group; each line's GM% can still be overridden">
                      <span className="text-[10px] uppercase tracking-wider text-sky-200/60">GM%</span>
                      <input
                        type="number"
                        value={quote.group_margins?.[group.key] ?? ''}
                        onChange={(e) => setGroupMargin(group.key, e.target.value)}
                        placeholder="—"
                        className="w-14 bg-black/25 border border-white/15 focus:border-emerald-400 rounded-lg px-2 py-0.5 text-xs text-right text-emerald-300 outline-none transition-colors placeholder:text-sky-200/40"
                      />
                      {groupGm(group.key) != null && (
                        <button
                          onClick={() => applyGmToGroup(group.key)}
                          className="text-[10px] text-sky-200/60 hover:text-emerald-300 transition-colors whitespace-nowrap"
                          title="Re-price every line in this group with this margin (overwrites per-line margins)"
                        >
                          {t('Apply to all')}
                        </button>
                      )}
                    </div>
                    {groupTotal > 0 && <span className="text-sm font-bold text-white tabular-nums">{fmtIdr(groupTotal)}</span>}
                  </div>
                </div>
                <div className="space-y-3">
                  {groupSections.map((sec) => {
            const liveItems = sec.items.filter((i) => !i._deleted);
            const mainItems = liveItems.filter((i) => !i.parent_item_id);
            const secSubtotal = mainItems.reduce((s, i) => s + (num(i.quantity) ?? 0) * (num(i.sell_price) ?? 0), 0);

            return (
              <div
                key={sec.section_id}
                className={`bg-slate-900/50 hover:bg-slate-900/80 border rounded-2xl overflow-hidden ${sec.sbo ? 'border-amber-500/40 hover:border-amber-400/60' : 'border-slate-800 hover:border-slate-600'} ${REORDER_ROW} ${
                  sectionDrag.lineAt(sec.section_id)} ${sectionDrag.dragKey === sec.section_id ? DRAGGING_ROW : ''}`}
                {...sectionDrag.rowProps(sec.section_id)}
              >
                {/* Section header.
                    WRAPS, and the title field has a FLOOR below sm. It used to
                    be one nowrap line whose title was `flex-1 min-w-0`: on a
                    phone the lead-time select and the nowrap subtotal took
                    more room than the row had, so the title collapsed to
                    literally 0px — the pencil ended up overlapping the select
                    by 2px and the section name could not be seen or tapped at
                    all, while the row's overflow scrolled the whole page
                    sideways (owner screenshot, 2026-08-27; measured at 360,
                    390, 402 and 430).
                    9rem is the largest floor that still keeps it to two rows
                    at 360 — 10rem pushes the select onto its own line and
                    makes three. `sm:min-w-0` hands the old behaviour back at
                    640 and up, where the row already fitted. Same
                    flex-wrap/gap-x/gap-y shape the GROUP header above already
                    uses. */}
                <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 border-b transition-colors ${sec.sbo
                  ? 'bg-amber-500/10 hover:bg-amber-500/15 border-amber-500/30'
                  : 'bg-moss/25 hover:bg-moss/45 border-moss/50'}`}>
                  <span
                    {...sectionDrag.handleProps(sec.section_id)}
                    className="cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-300 flex-shrink-0 -ml-1"
                    title="Drag to reorder / move to another group"
                  >
                    {GRIP}
                  </span>
                  <div className="flex-1 flex items-center gap-2 group/title min-w-[9rem] sm:min-w-0 relative">
                    <svg className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    <input
                      value={sec.title}
                      onChange={(e) => updateSection(sec.section_id, { title: e.target.value })}
                      onFocus={(e) => {
                        e.target.select();
                        const r = e.target.getBoundingClientRect();
                        setTitleAcFor({ id: sec.section_id, x: r.left, y: r.bottom, w: Math.max(r.width, 320) });
                      }}
                      onBlur={() => setTitleAcFor((v) => (v?.id === sec.section_id ? null : v))}
                      onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'Enter') setTitleAcFor(null); }}
                      className="flex-1 min-w-0 bg-transparent outline-none font-semibold text-white placeholder:text-slate-500 border-b border-dashed border-slate-600 group-hover/title:border-slate-400 focus:border-solid focus:border-violet-500 transition-colors py-0.5"
                      placeholder="Click to name this section…"
                      title="Click to rename section"
                    />
                    {titleAcFor?.id === sec.section_id && (() => {
                      // Suggest the house-style titles for this group, hiding ones
                      // already used by another section; typing narrows the list
                      const used = new Set(sections
                        .filter((s) => !s._deleted && s.group_key === sec.group_key && s.section_id !== sec.section_id)
                        .map((s) => s.title.trim().toLowerCase()));
                      const all = STANDARD_SECTIONS[sec.group_key].filter((t) => !used.has(t.toLowerCase()));
                      const q = sec.title.trim().toLowerCase();
                      const filtered = q ? all.filter((t) => t.toLowerCase().includes(q)) : all;
                      const shown = filtered.length ? filtered : all;
                      if (!shown.length) return null;
                      return (
                        <div
                          style={{ position: 'fixed', left: titleAcFor.x, top: titleAcFor.y + 6, width: titleAcFor.w }}
                          className="z-50 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-1 max-h-64 overflow-y-auto"
                        >
                          {shown.map((t) => (
                            <button
                              key={t}
                              onMouseDown={(e) => { e.preventDefault(); updateSection(sec.section_id, { title: t }); setTitleAcFor(null); }}
                              className="block w-full text-left px-3 py-1.5 text-xs text-slate-300 hover:bg-violet-500/20 hover:text-white transition-colors"
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  {/* Supplied by owner — one click for the whole sub-section. */}
                  <button type="button" onClick={() => toggleSectionSbo(sec.section_id)} aria-pressed={sec.sbo}
                    title={sec.sbo ? t('Supplied by owner — click to price these lines again') : t('Mark every line here as supplied by the owner: cost and price 0')}
                    className={`px-2 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${sec.sbo
                      ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/50 hover:bg-amber-500/30'
                      : 'border border-slate-700 text-slate-400 hover:text-amber-200 hover:border-amber-500/50'}`}>
                    {sec.sbo ? `✓ ${t('Supplied by owner')}` : 'SBO'}
                  </button>
                  {LEAD_TIMES.includes(sec.lead_time) && sec.lead_time !== 'Custom' ? (
                    <select
                      value={sec.lead_time}
                      onChange={(e) => updateSection(sec.section_id, { lead_time: e.target.value === 'Custom' ? '' : e.target.value })}
                      className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 outline-none"
                    >
                      {LEAD_TIMES.map((l) => <option key={l}>{l}</option>)}
                    </select>
                  ) : (
                    <div className="flex items-center gap-1">
                      <input
                        value={sec.lead_time === 'Custom' ? '' : sec.lead_time}
                        onChange={(e) => updateSection(sec.section_id, { lead_time: e.target.value })}
                        placeholder="e.g. 4 bulan"
                        className="w-24 bg-slate-800 border border-slate-700 focus:border-violet-500 rounded-lg px-2 py-1 text-xs text-slate-300 outline-none transition-colors"
                      />
                      <button
                        onClick={() => updateSection(sec.section_id, { lead_time: 'Ready' })}
                        className="text-slate-600 hover:text-slate-300 transition-colors text-xs px-1"
                        title="Back to preset list"
                      >
                        ↺
                      </button>
                    </div>
                  )}
                  {secSubtotal > 0 && (
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {fmtIdr(secSubtotal)}
                      {subtotal > 0 && (
                        <span className="ml-1.5 text-amber-400/90 font-semibold" title="Share of total before PPN">
                          {((secSubtotal / subtotal) * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%
                        </span>
                      )}
                      {priceWp.wp > 0 && (
                        <span className="ml-1.5 text-emerald-400/90 font-semibold" title="This section's contribution to price per Wp (excl. PPN)">
                          {fmtIdr(secSubtotal / priceWp.wp)}/Wp
                        </span>
                      )}
                    </span>
                  )}
                  <button onClick={() => deleteSection(sec.section_id)} className="text-slate-600 hover:text-red-400 transition-colors p-1">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                </div>

                {/* Items table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="w-6" />
                        <th className="text-left px-2 py-2 min-w-[260px]">Description</th>
                        <th className="text-left px-2 py-2 w-28">Brand</th>
                        <th className="text-right px-2 py-2 w-20">Qty</th>
                        <th className="text-left px-2 py-2 w-24">Unit</th>
                        <th className="text-right px-2 py-2 w-32 bg-violet-500/[0.07] text-violet-300/80" title="Internal — never shown on client exports">{t('TUC / Cost')} ({moneyUnit()}) 🔒</th>
                        <th className="text-right px-2 py-2 w-32">{t('Sell / Unit')} ({moneyUnit()})</th>
                        <th className="text-right px-2 py-2 w-16 bg-violet-500/[0.07] text-violet-300/80" title="Internal — never shown on client exports">GM %</th>
                        <th className="text-right px-2 py-2 w-28">{t('Total')} ({moneyUnit()})</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {mainItems.map((item, itemIdx) => {
                        const subItems = liveItems.filter((i) => i.parent_item_id === item.item_id);
                        const total = (num(item.quantity) ?? 0) * (num(item.sell_price) ?? 0);
                        const gm = gmFromPrices(item.cost_price, item.sell_price);
                        const owner = isOwnerSupplied(sec, item);
                        const flag = openFlags.get(item.item_id) ?? null;
                        const isAcOpen = acState?.itemId === item.item_id;
                        const drift = itemDrift(item);

                        return (
                          <React.Fragment key={item.item_id}>
                            {/* Main item row */}
                            <tr
                              id={`line-${item.item_id}`}
                              className={`transition-colors duration-500 hover:bg-white/[0.06] ${flashLine === item.item_id ? 'bg-sky-500/25' : flag ? 'bg-sky-500/[0.08]' : item.sbo && !sec.sbo ? 'bg-amber-500/[0.06]' : itemIdx % 2 === 1 ? 'bg-white/[0.015]' : ''} ${
                                itemDrag.lineAt(itemKey(sec.section_id, item.item_id), { table: true })} ${
                                itemDrag.dragKey === itemKey(sec.section_id, item.item_id) ? DRAGGING_ROW : ''}`}
                              {...itemDrag.rowProps(itemKey(sec.section_id, item.item_id), { stopPropagation: true })}
                              data-presence-row={item.item_id}
                              style={lineEdge(item.item_id)}
                            >
                              <td className="pl-2 py-2">
                                <span
                                  {...itemDrag.handleProps(itemKey(sec.section_id, item.item_id))}
                                  className="cursor-grab active:cursor-grabbing text-slate-700 hover:text-slate-400 inline-block"
                                  title="Drag to reorder or move to another section"
                                >
                                  {GRIP}
                                </span>
                              </td>
                              <td className="px-2 py-2 relative">
                                {lineTag(item.item_id)}
                                <input
                                  value={item.description}
                                  onChange={(e) => {
                                    // Manual typing makes this a free-text item: break any catalog
                                    // link so costs/history can't come from the wrong component.
                                    // Picking from the dropdown re-links.
                                    updateItem(sec.section_id, item.item_id, { description: e.target.value, component_id: null });
                                    openAc(sec.section_id, item.item_id, e.target.value, e.target);
                                  }}
                                  onFocus={(e) => item.description && openAc(sec.section_id, item.item_id, item.description, e.target)}
                                  onKeyDown={(e) => {
                                    if (isAcOpen && acCount > 0) {
                                      if (e.key === 'ArrowDown') { e.preventDefault(); setAcIndex((i) => (i + 1) % acCount); }
                                      else if (e.key === 'ArrowUp') { e.preventDefault(); setAcIndex((i) => (i - 1 + acCount) % acCount); }
                                      else if (e.key === 'Escape') { setAcState(null); }
                                      else if (e.key === 'Enter' || e.key === 'Tab') {
                                        // Enter picks and stays; Tab picks and moves on to Brand
                                        if (e.key === 'Enter') e.preventDefault();
                                        if (acIndex < acResults.comps.length) {
                                          selectComponent(sec.section_id, item.item_id, acResults.comps[acIndex]);
                                        } else {
                                          const p = acResults.prev[acIndex - acResults.comps.length];
                                          if (p) selectDescSuggestion(sec.section_id, item.item_id, p);
                                        }
                                      }
                                      return;
                                    }
                                    navCell(e, item.item_id, 'desc');
                                  }}
                                  data-nav-row={item.item_id}
                                  data-nav-col="desc"
                                  placeholder="Type to search catalog & past quotes…"
                                  className={`w-full bg-transparent outline-none text-slate-100 placeholder:text-slate-600 border-b border-slate-800 hover:border-slate-600 focus:border-violet-500 transition-colors ${item.component_id ? 'pr-5' : ''}`}
                                />
                                {item.component_id && (
                                  <span
                                    className="absolute right-1 top-1/2 -translate-y-1/2 text-emerald-400/70"
                                    title={`Linked to catalog: ${compName(compById.get(item.component_id)) || 'unknown component'} — costs and history come from this link; typing in the description unlinks`}
                                  >
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 010 5.656l-3 3a4 4 0 01-5.656-5.656l1.5-1.5m7.156-7.156a4 4 0 015.656 5.656l-1.5 1.5" /></svg>
                                  </span>
                                )}
                                {/* Autocomplete dropdown — fixed so table overflow can't clip it */}
                                {isAcOpen && acState && (acCount > 0 || acHint) && (
                                  <div
                                    data-ac-dropdown
                                    className="fixed z-50 w-[420px] max-w-[calc(100vw-32px)] max-h-80 overflow-y-auto bg-slate-900 border border-slate-700 rounded-xl shadow-2xl"
                                    style={{ left: Math.min(acState.x, Math.max(16, window.innerWidth - 436)), top: acState.y + 4 }}
                                  >
                                    {acResults.comps.map((comp, ci) => {
                                      const cc = catalogLoading || epcLoading ? null : costFor(comp.component_id);
                                      return (
                                        <button
                                          key={comp.component_id}
                                          data-ac-idx={ci}
                                          onMouseDown={(e) => { e.preventDefault(); selectComponent(sec.section_id, item.item_id, comp); }}
                                          onMouseEnter={() => setAcIndex(ci)}
                                          className={`w-full text-left px-4 py-2.5 transition-colors flex items-center justify-between gap-3 ${acIndex === ci ? 'bg-slate-800' : ''}`}
                                        >
                                          <div className="min-w-0">
                                            <p className="text-slate-200 font-medium truncate">{compName(comp)}</p>
                                            <p className="text-[10px] text-slate-500">{[comp.brand, comp.category].filter(Boolean).join(' · ')}</p>
                                          </div>
                                          <div className="text-right flex-shrink-0">
                                            {cc ? <p className={`font-semibold text-xs ${cc.buffered ? SOURCE_TEXT.tuc : SOURCE_TEXT[cc.source]}`}>{fmtIdr(cc.cost)}</p>
                                                : <p className="text-slate-600 text-[10px]" title={epcError ?? undefined}>
                                                    {epcError ? t('costs unavailable') : catalogLoading || epcLoading ? '…' : t('no price data')}
                                                  </p>}
                                            {cc && (
                                              priceAgeDays(cc.asOf) > AGED_PRICE_DAYS ? (
                                                <p className="text-[10px] text-amber-400 font-semibold" title={`Price is from ${cc.asOf || 'an unknown date'} — consider re-checking with the supplier`}>
                                                  ⚠ aged · {srcLabel(cc)}
                                                </p>
                                              ) : (
                                                <p className="text-[10px] text-slate-600">{srcLabel(cc)}</p>
                                              )
                                            )}
                                          </div>
                                        </button>
                                      );
                                    })}
                                    {acResults.compTotal > acResults.comps.length && (
                                      <p className="px-4 py-1.5 text-[10px] text-slate-500 border-t border-slate-800">
                                        {tf('+{n} more catalogue items match — keep typing to narrow', { n: acResults.compTotal - acResults.comps.length })}
                                      </p>
                                    )}
                                    {acResults.mainKind && (
                                      // A rated panel / inverter / battery typed as free text: its price
                                      // then goes unmonitored (owner, 2026-11-04). Free text still works.
                                      <div className="px-4 py-2.5 border-b border-slate-800 bg-sky-500/[0.06]">
                                        <p className="text-[11px] text-sky-300 font-semibold">
                                          {t(acResults.mainKind === 'panel' ? 'Looks like a solar panel — not in the Item Editor yet'
                                            : acResults.mainKind === 'inverter' ? 'Looks like an inverter — not in the Item Editor yet'
                                            : 'Looks like a battery — not in the Item Editor yet')}
                                        </p>
                                        <p className="text-[10px] text-slate-400 mt-0.5">
                                          {t('Main components belong in the Item Editor, so their supplier prices are tracked. Typing it here as free text is fine for this proposal.')}
                                          {canEditCatalog && (
                                            <> <a href="/purchasing?tab=catalog" target="_blank" rel="noreferrer" onMouseDown={(e) => e.preventDefault()}
                                              className="text-sky-400 hover:text-sky-300 underline">{t('Open the Item Editor')}</a></>
                                          )}
                                        </p>
                                      </div>
                                    )}
                                    {acResults.prev.length > acResults.near.length && (
                                      <p className="px-4 pt-2 pb-1 text-[9px] uppercase tracking-wider text-slate-600 border-t border-slate-800">
                                        {t('Description Library & previous proposals')}
                                      </p>
                                    )}
                                    {acResults.prev.map((p, pi) => {
                                      const rowKey = `prev-${p.entry_id}`;
                                      const nearHeader = acResults.near.length > 0 && pi === acResults.prev.length - acResults.near.length;
                                      if (prevEdit?.key === rowKey) {
                                        return (
                                          <div key={rowKey} className="px-4 py-2.5 bg-slate-800/70 space-y-1.5 border-y border-slate-700">
                                            <p className="text-[10px] text-slate-400">
                                              {tf('Rename the library entry — used {n}×; draft proposals follow, sent ones keep their wording', { n: p.uses })}
                                            </p>
                                            <input
                                              value={prevEdit.description}
                                              onChange={(e) => setPrevEdit({ ...prevEdit, description: e.target.value })}
                                              onKeyDown={(e) => { if (e.key === 'Enter') renameLibraryEntry(); if (e.key === 'Escape') setPrevEdit(null); }}
                                              ref={prevEditInputRef}
                                              className="w-full bg-slate-900 border border-slate-600 focus:border-violet-500 rounded-lg px-2 py-1 text-xs text-white outline-none transition-colors"
                                            />
                                            <div className="flex items-center gap-1.5">
                                              <input
                                                value={prevEdit.brand}
                                                onChange={(e) => setPrevEdit({ ...prevEdit, brand: e.target.value })}
                                                onKeyDown={(e) => { if (e.key === 'Enter') renameLibraryEntry(); if (e.key === 'Escape') setPrevEdit(null); }}
                                                placeholder="Brand" list="epc-brands"
                                                className="flex-1 min-w-0 bg-slate-900 border border-slate-600 focus:border-violet-500 rounded-lg px-2 py-1 text-xs text-slate-200 outline-none transition-colors"
                                              />
                                              <button onClick={renameLibraryEntry} disabled={prevEditBusy}
                                                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-semibold transition-colors disabled:opacity-50">
                                                {prevEditBusy ? t('Renaming…') : t('Rename')}
                                              </button>
                                              <button onClick={() => setPrevEdit(null)} disabled={prevEditBusy}
                                                className="px-2 py-1 text-slate-400 hover:text-white text-[10px] transition-colors">
                                                {t('Cancel')}
                                              </button>
                                            </div>
                                            {prevEditError && <p className="text-[10px] text-red-400">{prevEditError}</p>}
                                          </div>
                                        );
                                      }
                                      return (
                                        <React.Fragment key={rowKey}>
                                        {nearHeader && (
                                          <p className="px-4 pt-2 pb-1 text-[9px] uppercase tracking-wider text-amber-500/80 border-t border-slate-800">
                                            {t('Did you mean…?')}
                                          </p>
                                        )}
                                        <div className="relative group/prev">
                                          <button
                                            data-ac-idx={acResults.comps.length + pi}
                                            onMouseDown={(e) => { e.preventDefault(); selectDescSuggestion(sec.section_id, item.item_id, p); }}
                                            onMouseEnter={() => setAcIndex(acResults.comps.length + pi)}
                                            className={`w-full text-left px-4 py-2.5 pr-11 transition-colors flex items-center justify-between gap-3 ${acIndex === acResults.comps.length + pi ? 'bg-slate-800' : ''}`}
                                          >
                                            <div className="min-w-0">
                                              <p className="text-slate-200 font-medium truncate">
                                                {p.lib
                                                  ? <span className="mr-1.5 px-1 py-0.5 rounded text-[9px] font-bold bg-violet-500/20 text-violet-300 align-middle">LIB</span>
                                                  : <span className="mr-1.5 px-1 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 align-middle">PREV</span>}
                                                {p.status === 'proposed' && <span className="mr-1.5 px-1 py-0.5 rounded text-[9px] font-bold bg-slate-700 text-slate-300 align-middle" title={t('Added by the team, not yet reviewed by the owner')}>{t('PROPOSED')}</span>}
                                                {p.description}
                                              </p>
                                              <p className="text-[10px] text-slate-500 truncate">
                                                {[p.brand, p.date ? `${p.label} · ${p.date}` : p.label, p.count > 1 ? tf('Used {n}×', { n: p.count }) : null].filter(Boolean).join(' · ')}
                                              </p>
                                              {(() => {
                                                // Surface hidden catalog links that don't match the description —
                                                // picking this entry copies the link, so a wrong one must be visible
                                                if (!p.component_id) return null;
                                                const linked = compName(compById.get(p.component_id)) || 'unknown component';
                                                if (p.description.toLowerCase().includes(linked.toLowerCase())) return null;
                                                return (
                                                  <p className="text-[10px] text-amber-400/90 truncate" title="This past entry carries a catalog link to a DIFFERENT item — picking it copies that link. Unlink after picking (link icon → Unlink) if it's wrong.">
                                                    ⚠ {tf('Linked to: {name}', { name: linked })}
                                                  </p>
                                                );
                                              })()}
                                            </div>
                                            <div className="text-right flex-shrink-0">
                                              {p.cost_price != null
                                                ? <p className="font-semibold text-xs text-amber-400">{fmtIdr(p.cost_price)}</p>
                                                : <p className="text-slate-600 text-[10px]">{t('no cost')}</p>}
                                              {p.date && priceAgeDays(p.date) > AGED_PRICE_DAYS
                                                ? <p className="text-[10px] text-amber-400 font-semibold" title={`Last used ${p.date} — consider re-checking`}>⚠ aged</p>
                                                : <p className="text-[10px] text-slate-600">{p.date ? t('last used') : t('library')}</p>}
                                            </div>
                                          </button>
                                          {/* Sibling overlay so the select button's mousedown can't swallow it.
                                              Owner only, library entries only: catalogue items are renamed in the Item Editor. */}
                                          {isOwner && p.lib && <button
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setPrevEditError('');
                                              setPrevEdit({ key: rowKey, description: p.description, brand: p.brand, original: p });
                                            }}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg opacity-0 group-hover/prev:opacity-100 hover:bg-white/10 text-slate-500 hover:text-white transition-all"
                                            title={t('Rename this library entry — draft proposals follow, sent ones keep their wording')}
                                          >
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                          </button>}
                                        </div>
                                        </React.Fragment>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-2">
                                <input value={item.brand} onChange={(e) => updateItem(sec.section_id, item.item_id, { brand: e.target.value })}
                                  onKeyDown={(e) => navCell(e, item.item_id, 'brand')}
                                  data-nav-row={item.item_id} data-nav-col="brand" list="epc-brands"
                                  placeholder="Brand" className="w-full bg-transparent outline-none text-slate-200 placeholder:text-slate-600 border-b border-slate-800 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                              </td>
                              <td className="px-2 py-2 relative" title={item.qty_formula ? `Formula: ${item.qty_formula}` : `Row ${rowNumById.get(item.item_id) ?? ''} — type =2520*720, or =R3*2 to reference another row's qty`}>
                                {rowNumById.has(item.item_id) && (
                                  <span className="absolute -top-0.5 left-0.5 text-[8px] font-semibold text-slate-600 tabular-nums pointer-events-none select-none" title={`This is row R${rowNumById.get(item.item_id)} — reference it elsewhere as =R${rowNumById.get(item.item_id)}`}>R{rowNumById.get(item.item_id)}</span>
                                )}
                                {item.qty_formula && qtyEdit?.itemId !== item.item_id && (
                                  <span className="absolute left-1 top-1/2 -translate-y-1/2 text-[9px] font-bold text-sky-500/80 italic pointer-events-none">ƒ</span>
                                )}
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={qtyEdit?.itemId === item.item_id ? qtyEdit.value : item.quantity}
                                  onFocus={(e) => { setQtyEdit({ itemId: item.item_id, value: item.qty_formula || item.quantity }); e.target.select(); }}
                                  onChange={(e) => setQtyEdit({ itemId: item.item_id, value: e.target.value })}
                                  onBlur={(e) => commitQty(sec.section_id, item.item_id, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); return; }
                                    navCell(e, item.item_id, 'qty');
                                  }}
                                  data-nav-row={item.item_id} data-nav-col="qty"
                                  placeholder="0"
                                  className="w-full bg-transparent outline-none text-right text-slate-100 placeholder:text-slate-600 border-b border-slate-800 hover:border-slate-600 focus:border-violet-500 transition-colors"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input list={`units-${item.item_id}`} value={item.unit}
                                  onChange={(e) => updateItem(sec.section_id, item.item_id, { unit: e.target.value })}
                                  onKeyDown={(e) => navCell(e, item.item_id, 'unit')}
                                  data-nav-row={item.item_id} data-nav-col="unit"
                                  placeholder="unit" className="w-full bg-transparent outline-none text-slate-200 placeholder:text-slate-600 border-b border-slate-800 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                                <datalist id={`units-${item.item_id}`}>{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                              </td>
                              <td
                                className="px-2 py-2 bg-violet-500/[0.04]"
                                onMouseEnter={(e) => showCostHistory(sec.section_id, item.item_id, item.component_id, item.description, e.currentTarget)}
                                onMouseLeave={scheduleHoverClose}
                              >
                                {owner ? <span className="block text-right text-[11px] font-semibold text-amber-300" title={t('Supplied by owner')}>SBO</span> : (
                                <input type="text" inputMode="text" value={item.cost_price}
                                  onChange={(e) => updateItem(sec.section_id, item.item_id, { cost_price: e.target.value })}
                                  onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); return; } navCell(e, item.item_id, 'cost'); }}
                                  data-nav-row={item.item_id} data-nav-col="cost"
                                  onBlur={() => {
                                    const val = evalCell(item.cost_price);
                                    const patch: Partial<DraftItem> = {};
                                    if (val !== item.cost_price) patch.cost_price = val;
                                    // A cost edit NEVER moves an existing sell price — the quoted
                                    // price is what the customer was told, and only the user
                                    // changes it. The GM% shown alongside absorbs the difference.
                                    // An empty sell is not a price, so it still seeds from the
                                    // section's group GM.
                                    if (!num(item.sell_price)) {
                                      const sell = sellFromGroupGm(sec.group_key, num(val) ?? 0);
                                      if (sell) patch.sell_price = sell;
                                    }
                                    if (Object.keys(patch).length) updateItem(sec.section_id, item.item_id, patch);
                                  }}
                                  placeholder="0"
                                  title={drift ? `Outdated: today's cost is ${fmtIdr(drift.rec)} (${drift.riseFraction > 0 ? '+' : ''}${(drift.riseFraction * 100).toFixed(1)}%). The Costs button refreshes all items; sell prices stay as quoted.` : 'Type a number, or =800000+180000 to calculate'}
                                  className={`w-full bg-transparent outline-none text-right placeholder:text-slate-700 border-b transition-colors focus:border-violet-500 ${drift ? 'text-amber-300 border-amber-500/70 hover:border-amber-400' : 'text-slate-400 border-slate-800 hover:border-slate-600'} ${item.component_id || freeTextHistory.has(item.description.trim().toLowerCase()) ? 'cursor-help' : ''}`} />
                                )}
                                {drift && (
                                  <p className="text-right text-[10px] text-amber-400/90 leading-tight" title="Today's recommended cost">
                                    now {fmtMoneyCell(drift.rec)}
                                  </p>
                                )}
                                {costHover?.itemId === item.item_id && (
                                  <div
                                    // 34rem: a PI label carries a supplier, a channel and a
                                    // timestamp, and truncating it to "I…" tells you nothing.
                                    className="fixed z-50 w-[34rem] max-w-[calc(100vw-2rem)] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3"
                                    style={{ left: Math.max(16, costHover.x - 544), top: costHover.y + 4 }}
                                    onMouseEnter={cancelHoverClose}
                                    onMouseLeave={scheduleHoverClose}
                                  >
                                    {costHover.linkedModel && (
                                      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-800">
                                        <p className="text-[10px] text-slate-500 truncate">
                                          Linked to <span className="text-emerald-300 font-medium">{costHover.linkedModel}</span>
                                        </p>
                                        <button
                                          onClick={unlinkFromPopup}
                                          title="Wrong item? Unlink — the row keeps its current cost but stops following this catalog component"
                                          className="text-[10px] text-red-400/80 hover:text-red-300 flex-shrink-0 transition-colors"
                                        >
                                          {t('Unlink')}
                                        </button>
                                      </div>
                                    )}
                                    <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-2"
                                      title={costHover.buffered ? 'Standard cost — recent landed cost plus a safety buffer set by management' : undefined}>
                                      Price history · using {costHover.buffered ? 'Std Cost' : costHover.source === 'tuc' ? 'weighted TUC' : SOURCE_LABEL[costHover.source]}
                                    </p>
                                    <div className="space-y-1">
                                      {costHover.history.map((h, i) => (
                                        <div key={i} className="text-[11px]">
                                        <div className="flex items-center justify-between gap-2">
                                          {/* Badge follows the calculation, not the source: any value carrying
                                              the safety buffer reads STD (the label still names the PO / PI) */}
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex-shrink-0 ${h.buffered ? SOURCE_BADGE.tuc : SOURCE_BADGE[h.kind]}`}
                                            title={h.buffered ? `Std Cost — ${h.kind === 'quote' ? 'supplier quote' : 'landed cost'} plus safety buffer` : undefined}
                                          >
                                            {h.buffered ? 'STD' : h.kind === 'tuc' ? 'TUC' : h.kind === 'quote' ? 'QUOTE' : 'USED'}
                                          </span>
                                          <span className="text-slate-400 truncate flex-1 min-w-0" title={h.label}>{h.label}</span>
                                          <span className="text-slate-500 flex-shrink-0">{h.date}</span>
                                          {/* Owner-only context: the raw pre-buffer number behind an STD value.
                                              Click either figure to use it as this row's cost. */}
                                          {isOwner && h.buffered && h.rawUnitCost != null && (
                                            <button
                                              onClick={() => {
                                                if (readOnlyForMe) return;
                                                updateItem(costHover.sectionId, costHover.itemId, { cost_price: String(Math.round(h.rawUnitCost!)) });
                                              }}
                                              title={`Raw ${h.kind === 'quote' ? 'supplier quote' : 'TUC'} before buffer — click to use it as the cost (sell price unchanged)`}
                                              className="text-slate-500 tabular-nums flex-shrink-0 hover:text-slate-300 transition-colors"
                                            >
                                              {tf('Raw {amount}', { amount: fmtIdr(h.rawUnitCost) })}
                                            </button>
                                          )}
                                          <button
                                            onClick={() => {
                                              if (readOnlyForMe) return;
                                              updateItem(costHover.sectionId, costHover.itemId, { cost_price: String(Math.round(h.unitCost)) });
                                            }}
                                            title="Click to use this cost for the row (sell price unchanged)"
                                            className="text-slate-200 font-medium tabular-nums flex-shrink-0 hover:text-emerald-300 transition-colors"
                                          >
                                            {fmtIdr(h.unitCost)}
                                          </button>
                                        </div>
                                        {/* Which DEAL a previously-used price came from. A quote
                                            number alone can't tell you whether the cost is
                                            comparable; the customer and the system size can. */}
                                        {(h.customer || h.system) && (
                                          <p className="text-[10px] mt-0.5 pl-[3.1rem] truncate"
                                            title={[h.customer, h.system].filter(Boolean).join(' — ')}>
                                            {h.customer && <span className="text-slate-400">{h.customer}</span>}
                                            {h.customer && h.system && <span className="text-slate-600"> · </span>}
                                            {h.system && <span className="text-slate-500">{h.system}</span>}
                                          </p>
                                        )}
                                        {/* The conversion on its own line — a foreign cost nobody can
                                            audit is how a stale rate hides for months, but it must not
                                            crowd out the document it came from. */}
                                        {h.fxNote && (
                                          <p
                                            className={`text-[10px] tabular-nums mt-0.5 pl-[3.1rem] ${h.fxStale ? 'text-amber-400/90' : 'text-sky-300/60'}`}
                                            title={`Converted at the newest rate this business has committed to or paid — ${h.fxSource}${h.fxStale ? '. Older than 90 days: check it against today\u2019s rate before quoting.' : ''}`}
                                          >
                                            {h.fxNote}
                                            <span className="text-slate-600"> · {h.fxSource}</span>
                                            {h.fxStale && <span className="ml-1">⚠</span>}
                                          </p>
                                        )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-2">
                                {owner ? <span className="block text-right text-[11px] font-semibold text-amber-300" title={t('Supplied by owner')}>SBO</span> : (
                                <input type="text" inputMode="text" value={item.sell_price}
                                  onChange={(e) => updateItem(sec.section_id, item.item_id, { sell_price: e.target.value })}
                                  onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); return; } navCell(e, item.item_id, 'sell'); }}
                                  data-nav-row={item.item_id} data-nav-col="sell"
                                  onBlur={() => {
                                    const val = evalCell(item.sell_price);
                                    if (val !== item.sell_price) updateItem(sec.section_id, item.item_id, { sell_price: val });
                                  }}
                                  placeholder="0"
                                  title={(num(item.quantity) ?? 0) > 0 && !num(item.sell_price) ? 'This line has a quantity but no sell price' : 'Type a number, or =3800000*2 to calculate'}
                                  className={`w-full bg-transparent outline-none text-right text-slate-100 placeholder:text-slate-600 border-b transition-colors focus:border-violet-500 ${(num(item.quantity) ?? 0) > 0 && !num(item.sell_price) ? 'border-amber-500/60 hover:border-amber-400' : 'border-slate-800 hover:border-slate-600'}`} />
                                )}
                              </td>
                              <td className="px-2 py-2 text-right bg-violet-500/[0.04]">
                                {num(item.cost_price) ? (
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={gmEdit?.itemId === item.item_id ? gmEdit.value : gm}
                                    placeholder="%"
                                    onKeyDown={(e) => navCell(e, item.item_id, 'gm')}
                                    data-nav-row={item.item_id} data-nav-col="gm"
                                    onFocus={(e) => { setGmEdit({ itemId: item.item_id, value: gm }); e.target.select(); }}
                                    onBlur={() => setGmEdit(null)}
                                    onChange={(e) => {
                                      setGmEdit({ itemId: item.item_id, value: e.target.value });
                                      const s = sellFromGm(item.cost_price, e.target.value);
                                      if (s) updateItem(sec.section_id, item.item_id, { sell_price: s });
                                    }}
                                    className={`w-full bg-transparent outline-none text-right placeholder:text-slate-600 border-b border-dashed focus:border-solid transition-colors ${(num(gm) ?? 0) < 0 ? 'text-red-400 border-red-500/40 focus:border-red-400' : 'text-emerald-400 border-emerald-500/30 focus:border-emerald-400'}`}
                                  />
                                ) : <span className="text-slate-700">—</span>}
                              </td>
                              <td className="px-2 py-2 text-right text-slate-100 font-semibold whitespace-nowrap tabular-nums">
                                {owner ? <span className="text-[11px] font-semibold text-amber-300/80">{t('By owner')}</span>
                                  : total > 0 ? fmtMoneyCell(total) : <span className="text-slate-600 font-normal">—</span>}
                              </td>
                              <td className="pr-3 py-2">
                                <div className="flex items-center gap-1.5">
                                  {/* Differs from the BOM it was made from, or added by hand (notes only). */}
                                  <BomLineMark itemId={item.item_id} check={bomCheck} />
                                  {/* Waiting on someone: a price or a technical answer (lib/quoteFlags.ts). */}
                                  <button type="button" onClick={() => openFlagFor(item.item_id, item.description)}
                                    aria-pressed={!!flag}
                                    title={flag
                                      ? `${flag.kind === 'price' ? t('Waiting for price') : t('Waiting for a technical answer')} · ${personName(flag.assignee_email)}${flag.note ? ` · ${flag.note}` : ''}`
                                      : t('Flag: waiting for a price or a technical answer')}
                                    className={`text-[10px] leading-none rounded transition-colors whitespace-nowrap ${flag
                                      ? 'px-1 py-0.5 bg-sky-500/20 text-sky-200 font-semibold'
                                      : 'text-slate-600 hover:text-sky-200'}`}>
                                    <FlagIcon className="w-3 h-3" />{flag ? ` ${personName(flag.assignee_email)}` : ''}
                                  </button>
                                  {/* One line supplied by the owner. Inside an SBO section every line already is. */}
                                  <button type="button" onClick={() => toggleItemSbo(sec.section_id, item.item_id)} disabled={sec.sbo}
                                    aria-pressed={owner}
                                    title={sec.sbo ? t('The whole section is supplied by the owner') : item.sbo ? t('Supplied by owner — click to price this line again') : t('Mark this line as supplied by the owner: cost and price 0')}
                                    className={`text-[9px] font-bold leading-none px-1 py-0.5 rounded transition-colors disabled:cursor-default ${owner
                                      ? 'bg-amber-500/20 text-amber-200'
                                      : 'text-slate-600 hover:text-amber-200'}`}>
                                    SBO
                                  </button>
                                  <button
                                    onClick={() => toggleNote(item.item_id)}
                                    className={`transition-colors ${item.eng_note ? 'text-sky-400 hover:text-sky-300' : 'text-slate-700 hover:text-slate-400'}`}
                                    title={item.eng_note ? 'Engineering note (internal only)' : 'Add engineering note (internal only)'}
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                  </button>
                                  <button onClick={() => deleteItem(sec.section_id, item.item_id)} className="text-slate-700 hover:text-red-400 transition-colors">
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {/* Engineering note row — internal only, never exported */}
                            {openNotes.has(item.item_id) && (
                              <tr className="bg-sky-500/[0.03]">
                                <td />
                                <td colSpan={9} className="px-2 py-2.5">
                                  <div className="flex items-center gap-1.5 mb-1.5">
                                    <svg className="w-3 h-3 text-sky-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                    <span className="text-[10px] uppercase tracking-widest text-sky-300/60">Engineering note</span>
                                    <span className="text-[10px] text-slate-600 normal-case tracking-normal">shown here by default — off the PDF / Excel unless you tick “Eng. notes” in Export columns</span>
                                  </div>
                                  <textarea
                                    ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                                    value={item.eng_note}
                                    onChange={(e) => {
                                      updateItem(sec.section_id, item.item_id, { eng_note: e.target.value });
                                      e.currentTarget.style.height = 'auto';
                                      e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                                    }}
                                    rows={1}
                                    placeholder={"Internal reference only.\nOne calc or note per line — e.g. Pondasi K250 0.64cbm x Rp1,250,000 = Rp800,000"}
                                    className="w-full min-h-[2.5rem] bg-slate-950/40 border border-slate-800 focus:border-sky-600 rounded-lg px-3 py-2.5 text-xs leading-relaxed text-sky-200/90 outline-none transition-colors resize-y placeholder:text-slate-700 font-mono overflow-hidden"
                                  />
                                </td>
                              </tr>
                            )}
                            {/* Sub-items */}
                            {subItems.map((sub) => (
                              <tr
                                key={sub.item_id}
                                className={`transition-colors hover:bg-white/[0.05] bg-slate-900/20 ${
                                  itemDrag.lineAt(itemKey(sec.section_id, sub.item_id), { table: true })} ${
                                  itemDrag.dragKey === itemKey(sec.section_id, sub.item_id) ? DRAGGING_ROW : ''}`}
                                {...itemDrag.rowProps(itemKey(sec.section_id, sub.item_id), { stopPropagation: true })}
                                data-presence-row={sub.item_id}
                                style={lineEdge(sub.item_id)}
                              >
                                <td className="pl-2 py-1.5">
                                  <span
                                    {...itemDrag.handleProps(itemKey(sec.section_id, sub.item_id))}
                                    className="cursor-grab active:cursor-grabbing text-slate-700 hover:text-slate-400 inline-block"
                                    title="Drag to reorder or move under another item"
                                  >
                                    {GRIP}
                                  </span>
                                </td>
                                <td className="pl-6 pr-4 py-1.5 flex items-center gap-2 relative">
                                  {lineTag(sub.item_id)}
                                  <span className="text-slate-600 flex-shrink-0">↳</span>
                                  <input value={sub.description} onChange={(e) => updateItem(sec.section_id, sub.item_id, { description: e.target.value })}
                                    onKeyDown={(e) => navCell(e, sub.item_id, 'desc')}
                                    data-nav-row={sub.item_id} data-nav-col="desc"
                                    placeholder="Sub-item description" className="flex-1 bg-transparent outline-none text-slate-300 italic placeholder:text-slate-600 text-xs border-b border-slate-800/70 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                                </td>
                                <td className="px-2 py-1.5">
                                  <input value={sub.brand} onChange={(e) => updateItem(sec.section_id, sub.item_id, { brand: e.target.value })}
                                    onKeyDown={(e) => navCell(e, sub.item_id, 'brand')}
                                    data-nav-row={sub.item_id} data-nav-col="brand" list="epc-brands"
                                    className="w-full bg-transparent outline-none text-slate-400 text-xs border-b border-slate-800/70 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                                </td>
                                <td className="px-2 py-1.5">
                                  <input type="text" inputMode="decimal" value={sub.quantity} onChange={(e) => updateItem(sec.section_id, sub.item_id, { quantity: e.target.value })}
                                    onKeyDown={(e) => navCell(e, sub.item_id, 'qty')}
                                    data-nav-row={sub.item_id} data-nav-col="qty"
                                    placeholder="0" className="w-full bg-transparent outline-none text-right text-slate-300 text-xs border-b border-slate-800/70 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                                </td>
                                <td className="px-2 py-1.5">
                                  <input list={`units-${sub.item_id}`} value={sub.unit} onChange={(e) => updateItem(sec.section_id, sub.item_id, { unit: e.target.value })}
                                    onKeyDown={(e) => navCell(e, sub.item_id, 'unit')}
                                    data-nav-row={sub.item_id} data-nav-col="unit"
                                    className="w-full bg-transparent outline-none text-slate-400 text-xs border-b border-slate-800/70 hover:border-slate-600 focus:border-violet-500 transition-colors" />
                                  <datalist id={`units-${sub.item_id}`}>{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                                </td>
                                <td /><td /><td /><td />
                                <td className="pr-3 py-1.5">
                                  <button onClick={() => deleteItem(sec.section_id, sub.item_id)} className="text-slate-700 hover:text-red-400 transition-colors">
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {/* Auto system-size line: module qty × Wp/module */}
                            {sec.group_key === 'solar_panels' && itemWp(item) > 0 && item.unit.trim().toLowerCase() !== 'wp' && (
                              <tr className="bg-emerald-500/[0.04]">
                                <td />
                                <td colSpan={2} className="px-2 py-1.5 text-[11px] italic text-emerald-400/90">Total system size (auto)</td>
                                <td className="px-2 py-1.5 text-right text-[11px] font-semibold text-emerald-400 tabular-nums">{itemWp(item).toLocaleString('en-US')}</td>
                                <td className="px-2 py-1.5 text-[11px] text-emerald-500/80">Wp</td>
                                <td colSpan={5} className="px-2 py-1.5 text-[11px] text-slate-600">
                                  {(num(item.quantity) ?? 0).toLocaleString('en-US')} × {wpPerModule(catalog.components, item.component_id, item.description).toLocaleString('en-US')} Wp/module
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Section footer: add item / add sub-item buttons */}
                <div className="px-4 py-2 border-t border-slate-800/50 flex items-center gap-3">
                  <button onClick={() => addItem(sec.section_id)}
                    className="flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-violet-400 transition-colors">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
                    {t('Add item')}
                  </button>
                  {mainItems.length > 0 && (
                    <button onClick={() => addItem(sec.section_id, mainItems[mainItems.length - 1].item_id)}
                      className="flex items-center gap-1.5 text-[11px] text-slate-600 hover:text-slate-400 transition-colors">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
                      {t('Add sub-item to last')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

                  {/* Add sub-section to this group */}
                  <button onClick={() => addSection(group.key)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl border border-dashed border-slate-700 hover:border-violet-500 text-slate-600 hover:text-violet-400 transition-all text-xs">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
                    {t('Add sub-section')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Price source legend ── */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-[10px] text-slate-500">
          <span className="uppercase tracking-wider">Price sources</span>
          <span className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-500/20 text-violet-300">TUC</span>
            weighted true unit cost from settled POs
          </span>
          <span className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-500/20 text-violet-300">STD</span>
            standard cost — recent landed cost incl. safety buffer
          </span>
          <span className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/20 text-sky-300">QUOTE</span>
            supplier price quote
          </span>
          <span className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300">USED</span>
            last used in a project quote
          </span>
          <span className="ml-auto text-slate-600">🔒 violet-tinted columns are internal — never on client exports</span>
        </div>

        {/* ── Totals ── */}
        {subtotal > 0 && (
          <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-5 ml-auto max-w-sm space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Subtotal (excl. PPN)</span>
              <span className="font-semibold text-white tabular-nums">{fmtIdr(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">PPN {quote.ppn_pct}%</span>
              <span className="text-slate-300 tabular-nums">{fmtIdr(ppn)}</span>
            </div>
            <div className="flex justify-between text-base font-bold border-t border-slate-700 pt-2 mt-2">
              <span className="text-white">Grand Total</span>
              <span className="text-white tabular-nums">{fmtIdr(grandTotal)}</span>
            </div>
            {priceWp.wp > 0 && (
              <div className="border-t border-slate-800 pt-2 mt-2 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Harga per Wp (Exc. PPN{quote.ppn_pct}%)</span>
                  <span className="text-amber-300 font-semibold tabular-nums">{fmtIdr(subtotal / priceWp.wp)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Harga per Wp (Inc. PPN{quote.ppn_pct}%)</span>
                  <span className="text-slate-200 font-semibold tabular-nums">{fmtIdr(grandTotal / priceWp.wp)}</span>
                </div>
                <p className="text-right text-[10px] text-slate-600">
                  system size {priceWp.wp.toLocaleString('en-US')} Wp{priceWp.fromSpecs ? ' (PV Modules kWp DC — no panel lines to count)' : ''}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── Energy Economics (LCOE / NPV / IRR) — on-grid & hybrid ── */}
        {(quote.project_type === 'on_grid' || quote.project_type === 'hybrid_bess') && (
          <EnergyEconomicsCard
            econ={quote.system_specs?.econ}
            onChange={updateEcon}
            capexIdr={subtotal}
            dcKwp={totalWp > 0 ? totalWp / 1000 : (quote.system_specs?.kwp_dc ?? 0)}
            hybrid={quote.project_type === 'hybrid_bess'}
            locked={readOnlyForMe}
          />
        )}

        {/* ── Terms & Conditions ── */}
        <div className={`bg-slate-900/50 border border-slate-800 rounded-2xl p-5 ${readOnlyForMe ? 'pointer-events-none opacity-70' : ''}`}>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-[10px] uppercase tracking-widest text-slate-500">
              Terms &amp; Conditions
              <span className="ml-2 normal-case tracking-normal text-slate-600">shown at the end of the client quote</span>
            </label>
            {!quote.notes && (
              <button
                onClick={() => setQuoteField('notes', TC_TEMPLATE)}
                className="text-[11px] text-violet-400 hover:text-violet-300 transition-colors"
              >
                {t('Insert template')}
              </button>
            )}
          </div>
          <textarea
            value={quote.notes ?? ''}
            onChange={(e) => setQuoteField('notes', e.target.value)}
            rows={10}
            placeholder={'Warranty, pricing, payment and delivery terms…\nLines ending with ":" become underlined headers on the PDF.'}
            className="w-full bg-transparent border border-slate-800 focus:border-violet-500 rounded-xl outline-none text-slate-300 p-3 text-xs leading-relaxed placeholder:text-slate-700 transition-colors resize-y"
          />
        </div>
      </main>

      {/* ── Waiting flag on one line ── */}
      {flagFor && (
        <FlagDialog
          description={flagFor.description}
          flags={flags}
          itemId={flagFor.itemId}
          people={flagPeople}
          busy={flagBusy}
          error={flagErr}
          onRaise={(kind: FlagKind, who, note) => runFlag(() => raiseFlag(supabase, { quote_id: id, item_id: flagFor.itemId, kind, assignee_email: who, note }), true)}
          onReassign={(flagId, who) => runFlag(() => reassignFlag(supabase, flagId, who))}
          onClear={(flagId) => runFlag(() => clearFlag(supabase, flagId), true)}
          onClose={() => setFlagFor(null)}
        />
      )}

      {/* ── PDF while lines still wait ── */}
      {pdfGuardOpen && (
        <PdfGuard
          lines={waiting}
          onGo={goToLine}
          onCancel={() => setPdfGuardOpen(false)}
          onAnyway={() => {
            setPdfGuardOpen(false);
            window.open(`/proposals/${id}/print`, '_blank');
            // On the record: the database names the lines that were still waiting.
            void supabase.rpc('log_quote_pdf_with_flags', { p_quote_id: id }).then(() => {}, () => {});
          }}
        />
      )}

      {/* ── Activity history modal ── */}
      {showActivity && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowActivity(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-lg w-full max-h-[70vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-white">History — {quote.quote_number}</h3>
              <button onClick={() => setShowActivity(false)} className="text-slate-500 hover:text-white transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="overflow-y-auto space-y-1.5 pr-1">
              {activity === null && <p className="text-slate-500 text-sm">Loading…</p>}
              {activity?.length === 0 && (
                <p className="text-slate-500 text-sm">
                  No history yet. Entries appear once the audit migration has been run and the quote is saved.
                </p>
              )}
              {activity?.map((a, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-2 bg-slate-800/40 rounded-xl text-xs">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase flex-shrink-0 ${ACTIVITY_BADGE[a.action] ?? ACTIVITY_BADGE.edited}`}>
                    {a.action}
                  </span>
                  {a.detail && <span className="text-sky-300 flex-shrink-0">{a.detail}</span>}
                  <span className="text-slate-400 truncate">{a.actor_email}</span>
                  <span className="text-slate-600 ml-auto flex-shrink-0 tabular-nums">{fmtDateTime(a.at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Cost refresh preview modal ── */}
      {costPreview && (() => {
        const allSelected = costPreview.rows.every((r) => costPreview.selected.has(r.itemId));
        const totalDelta = costPreview.rows
          .filter((r) => costPreview.selected.has(r.itemId))
          .reduce((s, r) => s + (r.qty || 1) * (r.newCost - (r.oldCost ?? 0)), 0);
        const toggleRow = (id: string) => setCostPreview((p) => {
          if (!p) return p;
          const sel = new Set(p.selected);
          if (sel.has(id)) sel.delete(id); else sel.add(id);
          return { ...p, selected: sel };
        });
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setCostPreview(null)} />
            <div className="relative w-full max-w-3xl max-h-[85vh] flex flex-col bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
              <div className="px-5 pt-4 pb-3 border-b border-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-white">Update costs — preview</h3>
                  <button onClick={() => setCostPreview(null)} className="text-slate-500 hover:text-slate-300 transition-colors">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {costPreview.rows.length} item{costPreview.rows.length > 1 ? 's' : ''} where today&rsquo;s recommended cost differs from the stored cost.
                  Untick any row to leave it unchanged. Sell prices are not touched — the GM% moves instead.
                </p>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                      <th className="text-left py-2 pr-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() => setCostPreview((p) => p ? {
                            ...p,
                            selected: allSelected ? new Set() : new Set(p.rows.map((r) => r.itemId)),
                          } : p)}
                          className="accent-violet-600 align-middle"
                        />
                      </th>
                      <th className="text-left py-2 px-2 font-semibold">Item</th>
                      <th className="text-right py-2 px-2 font-semibold">Qty</th>
                      <th className="text-right py-2 px-2 font-semibold">{t('Current cost')} ({moneyUnit()})</th>
                      <th className="text-right py-2 px-2 font-semibold">{t('New cost')} ({moneyUnit()})</th>
                      <th className="text-right py-2 px-2 font-semibold">{t('Δ / unit')} ({moneyUnit()})</th>
                      <th className="text-right py-2 pl-2 font-semibold">{t('Δ line')} ({moneyUnit()})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {costPreview.rows.map((r) => {
                      const delta = r.newCost - (r.oldCost ?? 0);
                      const lineDelta = (r.qty || 1) * delta;
                      const pct = r.oldCost ? (delta / r.oldCost) * 100 : null;
                      const on = costPreview.selected.has(r.itemId);
                      return (
                        <tr
                          key={r.itemId}
                          onClick={() => toggleRow(r.itemId)}
                          className={`border-b border-slate-800/50 cursor-pointer transition-colors ${on ? 'hover:bg-white/[0.04]' : 'opacity-45 hover:opacity-70'}`}
                        >
                          <td className="py-2 pr-2">
                            <input type="checkbox" checked={on} onChange={() => toggleRow(r.itemId)} onClick={(e) => e.stopPropagation()} className="accent-violet-600" />
                          </td>
                          <td className="py-2 px-2 max-w-[16rem]">
                            <p className="text-slate-200 truncate">{r.description || '(no description)'}</p>
                            {r.oldGm != null && r.newGm != null && (
                              <p className="text-[10px] text-slate-600">
                                sell {fmtIdr(r.sell ?? 0)} unchanged · GM{' '}
                                <span className="tabular-nums">{r.oldGm.toFixed(1)}%</span> →{' '}
                                <span className={`tabular-nums font-semibold ${r.newGm < r.oldGm ? 'text-red-400/90' : 'text-emerald-400/90'}`}>
                                  {r.newGm.toFixed(1)}%
                                </span>
                              </p>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-400 tabular-nums">{r.qty.toLocaleString('en-US')}</td>
                          <td className="py-2 px-2 text-right text-slate-400 tabular-nums">{r.oldCost != null ? fmtMoneyCell(r.oldCost) : '—'}</td>
                          <td className="py-2 px-2 text-right text-slate-200 font-semibold tabular-nums">{fmtMoneyCell(r.newCost)}</td>
                          <td className={`py-2 px-2 text-right font-semibold tabular-nums ${delta > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                            {delta > 0 ? '+' : '−'}{fmtMoneyCell(Math.abs(delta))}
                            {pct != null && <span className="ml-1 text-[10px] font-normal opacity-80">({pct > 0 ? '+' : ''}{pct.toFixed(1)}%)</span>}
                          </td>
                          <td className={`py-2 pl-2 text-right tabular-nums ${lineDelta > 0 ? 'text-red-400/90' : 'text-emerald-400/90'}`}>
                            {lineDelta > 0 ? '+' : '−'}{fmtMoneyCell(Math.abs(lineDelta))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 border-t border-slate-800 flex items-center gap-3">
                <p className="text-[11px] text-slate-500">
                  Total cost impact of selection:{' '}
                  <span className={`font-bold tabular-nums ${totalDelta > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {totalDelta > 0 ? '+' : totalDelta < 0 ? '−' : ''}{fmtIdr(Math.abs(totalDelta))}
                  </span>
                </p>
                <div className="ml-auto flex items-center gap-2">
                  <button onClick={() => setCostPreview(null)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/10 border border-white/[0.06] transition-all">
                    {t('Cancel')}
                  </button>
                  <button
                    onClick={applyCostPreview}
                    disabled={costPreview.selected.size === 0}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white transition-colors disabled:opacity-40">
                    {costPreview.selected.size === 1
                      ? tf('Update {n} cost', { n: costPreview.selected.size })
                      : tf('Update {n} costs', { n: costPreview.selected.size })}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Sticky totals bar ── */}
      {subtotal > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-canvas/95 backdrop-blur-xl border-t border-white/[0.07]">
          <div className="max-w-[1600px] 2xl:max-w-[2120px] mx-auto px-3 sm:px-6 py-2.5 flex items-center gap-4 sm:gap-5 text-xs overflow-x-auto whitespace-nowrap scrollbar-none">
            <span className="text-slate-500">Subtotal <span className="ml-1 text-slate-200 font-semibold tabular-nums">{fmtIdr(subtotal)}</span></span>
            <span className="text-slate-500">Grand Total <span className="ml-1 text-white font-bold tabular-nums">{fmtIdr(grandTotal)}</span></span>
            {priceWp.wp > 0 && (
              <span className="text-slate-500">per Wp <span className="ml-1 text-amber-300 font-semibold tabular-nums">{fmtIdr(subtotal / priceWp.wp)}</span></span>
            )}
            {quote.system_specs?.kwp_dc && (
              <span className="text-slate-500">DC <span className="ml-1 text-slate-200 font-semibold tabular-nums">{quote.system_specs.kwp_dc} kWp</span></span>
            )}
            {quote.system_specs?.kw_ac && (
              <span className="text-slate-500">AC <span className="ml-1 text-slate-200 font-semibold tabular-nums">{quote.system_specs.kw_ac} kW</span></span>
            )}
            {blendedGm != null && (
              <span className="text-slate-500">Blended GM
                <span className={`ml-1 font-semibold tabular-nums ${blendedGm < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {blendedGm.toFixed(1)}%
                </span>
              </span>
            )}
            {missingSell > 0 && (
              <span className="text-amber-400 font-medium">⚠ {missingSell} line{missingSell > 1 ? 's' : ''} missing sell price</span>
            )}
            {driftCount > 0 && (
              <span className="text-amber-400 font-medium" title="Stored costs differ >10% from today's — press Costs to refresh; sell prices stay as quoted">
                ⚠ {driftCount} outdated cost{driftCount > 1 ? 's' : ''}
              </span>
            )}
            <span className="ml-auto flex-shrink-0">
              {dirty
                ? <span className="text-amber-400">Unsaved changes</span>
                : <span className="text-slate-600">All changes saved</span>}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
