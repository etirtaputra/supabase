/**
 * Supply Chain Data Entry
 * Top-nav layout with URL-param tab sync, optimized for desktop & mobile
 */
'use client';
import { useState, useMemo, Suspense, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { createSupabaseClient } from '@/lib/supabase';
// Components
import SimpleForm from '@/components/forms/SimpleForm';
import BatchLineItemsForm from '@/components/forms/BatchLineItemsForm';
import NewDealForm, { blankDealLine, type DealLine } from '@/components/forms/NewDealForm';
import ComponentEditor from '@/components/ui/ComponentEditor';
import { useT } from '@/hooks/useT';
import BrandMenu from '@/components/ui/BrandMenu';
import MobileNotice from '@/components/ui/MobileNotice';
import CompetitorPriceForm from '@/components/forms/CompetitorPriceForm';
import MultiPaymentForm from '@/components/forms/MultiPaymentForm';
import DealLookupTab from '@/components/ui/DealLookupTab';
import ProgressBoard, { type ProgressPoRow } from '@/components/ui/ProgressBoard';
import DealLink from '@/components/ui/DealLink';
import { ToastContainer } from '@/components/ui/Toast';
import { ToastProvider } from '@/hooks/useToast';
import { FormSkeleton } from '@/components/ui/LoadingSkeleton';
// Hooks
import { useSupabaseData } from '@/hooks/useSupabaseData';
import { useSuggestions } from '@/hooks/useSuggestions';
import { useToast } from '@/hooks/useToast';
import { useAuth } from '@/hooks/useAuth';
// Constants & Types
import { ENUMS } from '@/constants/enums';
import { deriveExchangeRates } from '@/lib/exchangeRates';
import { estimatePoRate } from '@/lib/poRate';
import { currentBenchmarks, type FxBenchmark } from '@/lib/fxBenchmark';
import { useFxBenchmarks } from '@/hooks/useFxBenchmarks';
import { fetchLiveFx } from '@/lib/liveFx';
import { autoPostTrueUp, autoPostMessage, drainTrueUpQueue, drainMessage } from '@/lib/landedAutoPostClient';
import { sendToInbox } from '@/lib/inboxClient';
import { matchByName, matchComponent } from '@/lib/docMatch';
import type { ReadDocument } from '@/lib/inboxMatch';
import { PRINCIPAL_CATS } from '@/constants/costCategories';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { fmtIdr, fmtInt } from '@/lib/formatters';
import type { NewLinkRow } from '@/lib/itemLinks';
import { useSettings } from '@/hooks/useSettings';
import type { Tab, MenuItem } from '@/types/forms';
import { usePageTitle } from '@/hooks/usePageTitle';
import { SOURCE_CHANNELS, sourceFieldsFromForm, sourceLabel, isoToLocalInput, lineContextFields, type LineContext } from '@/lib/dealContext';
import type { ReasonTarget } from '@/components/forms/NewDealForm';
import { inGroup } from '@/lib/lifecycles';
import { useShipments } from '@/hooks/useShipments';

const MENU_ITEMS: MenuItem[] = [
  { id: 'catalog', label: 'Item Editor', icon: '🗂️',
    color: 'text-slate-400 hover:text-sky-300 hover:bg-slate-800/50',
    activeColor: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30' },
  { id: 'quoting', label: 'New Deal', icon: '📝',
    color: 'text-slate-400 hover:text-blue-300 hover:bg-slate-800/50',
    activeColor: 'bg-blue-500/15 text-blue-300 ring-1 ring-blue-500/30' },
  { id: 'progress', label: 'Progress', icon: '📋',
    color: 'text-slate-400 hover:text-violet-300 hover:bg-slate-800/50',
    activeColor: 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30' },
  { id: 'financials', label: 'Payments', icon: '💰',
    color: 'text-slate-400 hover:text-rose-300 hover:bg-slate-800/50',
    activeColor: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30' },
  { id: 'lookup', label: 'Deal Lookup', icon: '🔍',
    color: 'text-slate-400 hover:text-sky-300 hover:bg-slate-800/50',
    activeColor: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30' },
  { id: 'market-intel', label: 'Market Intel', icon: '📊',
    color: 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/50',
    activeColor: 'bg-slate-700/60 text-slate-200 ring-1 ring-slate-500/30' },
];

/** A tab that was folded into another: where its old links land. */
function retiredTab(raw: string): Tab {
  if (raw === 'ordering') return 'quoting';
  if (raw === 'shipments') return 'lookup';
  return raw as Tab;
}

function MasterInsertPage() {
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = (searchParams.get('tab') as string) || 'catalog';
  // Retired tabs: old links follow. Purchase Orders went into New Deal
  // (2026-08-04); Shipments into Deal Lookup (2026-12-07) — the shipment is
  // part of its deal.
  const initialTab = retiredTab(rawTab);
  const shipParam = searchParams.get('po');
  const blParam = searchParams.get('bl');
  // ?ship=1 (or an old ?tab=shipments link) opens Deal Lookup on "On the way".
  const initialShipping = searchParams.get('ship') === '1' || (rawTab === 'shipments' && !shipParam && !blParam);
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);

  // The tab's menu name (Deal Lookup, New Deal…) — re-titled on every tab
  // switch, which moves only the query.
  usePageTitle(null, [activeTab, searchParams]);

  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfData, setPdfData] = useState<any>(null);
  // Zero-entry hand-off (2026-11-22): /purchasing?tab=quoting&inbox=<id> opens
  // New Deal pre-filled from what the Inbox read (43.0_inbox_items.extracted —
  // the same shape the PDF button fills pdfData with, so one pre-fill engine).
  // Saving marks the inbox item Done and links the quote / PO it became.
  const inboxParam = searchParams.get('inbox');
  const [inboxItem, setInboxItem] = useState<{ item_id: string; file_name: string; status: string; summary: string | null; notes?: { text: string; vars?: Record<string, string | number> }[] } | null>(null);
  const [inboxDone, setInboxDone] = useState(false);
  const savedIdsRef = useRef<{ quote_id?: string | null; po_id?: string | null }>({});
  const [paymentMode, setPaymentMode] = useState<'single' | 'batch'>('single');
  const [singlePoId, setSinglePoId] = useState('');
  // Default to showing every PO — the PO picker has its own search, so
  // nothing should be hidden behind the "settled" filter by default.
  const [hideSettledPos, setHideSettledPos] = useState(false);
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  // The company exchange rates (Settings › Exchange rates) — what an empty
  // Exch Rate on a new PO is saved with, and what its placeholder says.
  const { rows: benchmarks } = useFxBenchmarks();
  const [lastSaved, setLastSaved] = useState<{ message: string; cta: string; nextTab: Tab; quoteId?: string; poId?: string } | null>(null);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [dupWarning, setDupWarning] = useState<string | null>(null);

  const { user, profile, loading: authLoading } = useAuth();
  const settings = useSettings();
  const { data, loading: dataLoading, refetch } = useSupabaseData();
  const suggestions = useSuggestions(data);
  const { showToast } = useToast();
  // Import shipments (5.5): inside each deal in Deal Lookup, and the line on each Progress card.
  const { shipments, reload: reloadShipments } = useShipments(activeTab === 'lookup' || activeTab === 'progress');
  // ?po=<po_id> (a shipment link from Progress or the Inbox) opens that PO's deal.
  const poForLookup = shipParam ? data.pos.find((p) => String(p.po_id) === shipParam) : undefined;
  const initialLookupQ = searchParams.get('q') ?? (poForLookup ? (poForLookup.pi_number || poForLookup.po_number || '') : '');

  const perms = profile ? ROLE_PERMISSIONS[profile.role] : null;

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);
  // Buy-side module: roles with no buy-side access and no visible catalog tab
  // (e.g. sell-side sales) don't belong here at all.
  useEffect(() => {
    if (perms && !perms.buySide && !Object.values(perms.tabs).some(Boolean)) router.replace('/unauthorized');
  }, [perms, router]);

  // Filter menu items to only tabs the user's role can see
  const visibleMenuItems = MENU_ITEMS.filter(
    (item) => !perms || perms.tabs[item.id as keyof typeof perms.tabs]
  );

  // Nav links (BrandMenu's Buy menu) change ?tab= directly — adopt it
  useEffect(() => {
    const t = retiredTab((searchParams.get('tab') as string) || 'catalog');
    setActiveTab((cur) => (cur === t ? cur : t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    if (!inboxParam || !user) return;
    let alive = true;
    supabase.from('43.0_inbox_items').select('item_id, file_name, status, extracted, proposal').eq('item_id', inboxParam).maybeSingle()
      .then(({ data: row }) => {
        if (!alive || !row) return;
        const r = row as { item_id: string; file_name: string; status: string; extracted: ReadDocument | null; proposal: { withPo?: boolean } | null };
        setInboxItem({ item_id: r.item_id, file_name: r.file_name, status: r.status, summary: r.extracted?.summary ?? null, notes: (r.proposal as { notes?: { text: string; vars?: Record<string, string | number> }[] } | null)?.notes });
        setInboxDone(r.status === 'done');
        if (r.status === 'done' || !r.extracted) return;
        setPdfData(r.extracted);
        // This deal only — not remembered as the browser's mode (setQuoteMode does that).
        setWithPo(!!r.proposal?.withPo);
      });
    return () => { alive = false; };
  }, [inboxParam, user]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** New Deal's save, plus: an Inbox document that became this deal is marked Done and linked. */
  const submitDealAndFile = async (d: Parameters<typeof submitDeal>[0], items: DealLine[]): Promise<boolean> => {
    savedIdsRef.current = {};
    const ok = await submitDeal(d, items);
    if (ok && inboxItem && !inboxDone) {
      const { error } = await supabase.from('43.0_inbox_items').update({
        status: 'done', done_at: new Date().toISOString(), done_by_email: profile?.email ?? user?.email ?? null,
        quote_id: savedIdsRef.current.quote_id ?? null, po_id: savedIdsRef.current.po_id ?? null,
      }).eq('item_id', inboxItem.item_id);
      if (error) showToast(`Deal saved, but the Inbox item could not be marked done: ${error.message}`, 'error');
      else setInboxDone(true);
    }
    return ok;
  };

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    setLastSaved(null);
    setDupWarning(null);
    // Shallow update: keeps the URL shareable without a server round-trip —
    // which would also re-apply the static route title over the tab title.
    window.history.replaceState(null, '', `/purchasing?tab=${tab}`);
  };

  /**
   * Let the stock ledger catch up with the bills just entered.
   *
   * Entering a payment moves `6.0_po_costs` and says nothing to
   * `30.0_stock_movements` — there is no trigger between them, by design, since
   * the allocation rules live in TypeScript beside `computeTUC` rather than in
   * SQL. This is the bridge. It never blocks the save: the payment is already
   * committed, and a true-up that has to wait for a human is a thing to
   * mention, not a failure to report.
   */
  // Clear anything the trigger queued from a path that is not this screen —
  // an agent writing 6.0_po_costs over PostgREST, or a hand-run INSERT. Once
  // per visit, silent unless something actually posted.
  const drainedRef = useRef(false);
  useEffect(() => {
    if (drainedRef.current || !profile || !ROLE_PERMISSIONS[profile.role].canManageStock) return;
    drainedRef.current = true;
    void drainTrueUpQueue().then((r) => {
      const msg = drainMessage(r);
      if (msg) showToast(msg, 'success');
    });
  }, [profile]);   // eslint-disable-line react-hooks/exhaustive-deps

  const trueUpAfterPayment = async (poIds: (string | number)[]) => {
    for (const poId of Array.from(new Set(poIds.map(String)))) {
      const msg = autoPostMessage(await autoPostTrueUp(poId));
      if (msg) showToast(msg.text, msg.tone);
    }
  };

  const handleMarkFullyPaid = async (poId: string, amount: number, currency: string) => {
    const po = data.pos.find((p) => String(p.po_id) === poId);
    const row: Record<string, unknown> = {
      po_id: poId,
      cost_category: 'additional_balance_payment',
      amount,
      currency,
      notes: 'Final payment — marked as fully paid',
    };
    // For non-IDR gap closures, use PO exchange rate — system-derived, no user input needed
    if (currency !== 'IDR' && po?.exchange_rate) row.exchange_rate = po.exchange_rate;
    const { error } = await supabase.from('6.0_po_costs').insert(row);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Marked as fully paid', 'success');
    refetch();
    // Paying a PO off is exactly the moment its landed cost goes final — so the
    // stock ledger catches up here rather than waiting for someone to remember
    // the reconcile screen. Held POs stay on that board; nothing is lost.
    void trueUpAfterPayment([poId]);
  };

  const handleStatusChange = async (poId: string, status: string) => {
    const { error } = await supabase.from('5.0_purchases').update({ status }).eq('po_id', poId);
    if (error) { showToast(`Error updating status: ${error.message}`, 'error'); throw error; }
    showToast(`Status updated to ${status}`, 'success');
    refetch();
  };

  // ── Progress board ────────────────────────────────────────────────────────
  // Only the two milestones nothing else in ICAPROC knows are written here.
  // The other five are derived at read time (lib/poProgress.ts) precisely so
  // there is no second copy of the truth to keep in sync.
  const handleToggleMilestone = async (
    poId: string | number,
    field: 'docs_checked_at' | 'hard_copy_received_at',
    on: boolean,
  ) => {
    const { error } = await supabase.from('5.0_purchases')
      .update({ [field]: on ? new Date().toISOString() : null }).eq('po_id', poId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    const what = field === 'docs_checked_at' ? 'Docs checked' : 'Hard copy received';
    showToast(on ? `${what}.` : `${what} undone.`, 'success');
    refetch();
  };

  // Off the board, not deleted — the deal and every payment on it stay exactly
  // where they are. This only stops the card being shown.
  const handleUntrackPo = async (poId: string | number) => {
    const { error } = await supabase.from('5.0_purchases')
      .update({ track_progress: false }).eq('po_id', poId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Taken off the Progress board.', 'success');
    refetch();
  };

  const handleUpdatePo = async (poId: string, changes: Record<string, any>) => {
    // PO number is UNIQUE — catch a clash with a friendly message before Postgres does.
    if (changes.po_number != null) {
      const taken = data.pos.some((p) => String(p.po_id) !== String(poId) && (p.po_number ?? '').trim() === String(changes.po_number).trim());
      if (taken) { showToast(`PO number "${changes.po_number}" is already used by another PO.`, 'error'); throw new Error('duplicate po_number'); }
    }
    const { error } = await supabase.from('5.0_purchases').update(changes).eq('po_id', poId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    if (changes.po_number != null) showToast(`Renamed to ${changes.po_number}.`, 'success');
    refetch();
  };

  // Quote header edits from Deal Lookup. Renaming the PI cascades to the deal's
  // POs (they carry a denormalized pi_number, and the deal groups by it, so they
  // must move together). Linking a replacement also marks the old quote Replaced.
  const handleUpdateQuote = async (quoteId: string, changes: Record<string, any>) => {
    if ('replaces_quote_id' in changes) {
      const target = changes.replaces_quote_id || null;
      if (target && String(target) === String(quoteId)) { showToast('A quote cannot replace itself.', 'error'); throw new Error('self-replace'); }
      const { error } = await supabase.from('4.0_price_quotes').update({ replaces_quote_id: target }).eq('quote_id', quoteId);
      if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
      if (target) {
        await supabase.from('4.0_price_quotes').update({ status: 'Replaced' }).eq('quote_id', target);
        const oldPi = data.quotes.find((q) => String(q.quote_id) === String(target))?.pi_number;
        showToast(oldPi ? `Linked — ${oldPi} marked Replaced.` : 'Replacement linked.', 'success');
      } else {
        showToast('Replacement link cleared.', 'success');
      }
      refetch();
      return;
    }
    if ('pi_number' in changes) {
      const pi = changes.pi_number || null;
      const { error } = await supabase.from('4.0_price_quotes').update({ pi_number: pi }).eq('quote_id', quoteId);
      if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
      // Keep the deal coherent: the POs raised from this quote carry the same PI.
      await supabase.from('5.0_purchases').update({ pi_number: pi }).eq('quote_id', quoteId);
      showToast(pi ? `PI renamed to ${pi}.` : 'PI reference cleared.', 'success');
      refetch();
      return;
    }
    const { error } = await supabase.from('4.0_price_quotes').update(changes).eq('quote_id', quoteId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    // A date edit is silent otherwise, and a supplier reissuing under the same
    // PI number is exactly the case where you want to see it landed.
    if ('quote_date' in changes) showToast(`Quote date set to ${changes.quote_date}.`, 'success');
    refetch();
  };

  const handleQuoteStatusChange = async (quoteId: string, status: string) => {
    const { error } = await supabase.from('4.0_price_quotes').update({ status }).eq('quote_id', quoteId);
    if (error) { showToast(`Error updating quote status: ${error.message}`, 'error'); throw error; }
    showToast(`Quote status updated to ${status}`, 'success');
    refetch();
  };

  // ── Hard-delete (owner asked to clear redundant/historical deals) ──────────
  // Only records with no payments and no goods received may go — the money and
  // stock ledger must stay auditable, so paid/received POs steer to Cancel. The
  // guard is RE-CHECKED here against live data, never trusted from the UI.
  // FKs cascade (5.1/6.0/9.0 for a PO, 4.1 for a quote), so we only delete the
  // header — but replaces_* is a self-ref CASCADE, so inbound links are severed
  // first or deleting an original would drag its successor down with it.
  const poDeleteBlocker = async (poId: string): Promise<string | null> => {
    const po = data.pos.find((p) => String(p.po_id) === String(poId));
    if (po && inGroup('purchase_order', 'received', po.status))
      return `${po.po_number || 'This PO'} has received goods — cancel it instead of deleting.`;
    const { count } = await supabase.from('6.0_po_costs').select('cost_id', { count: 'exact', head: true }).eq('po_id', poId);
    if ((count ?? 0) > 0) return `${po?.po_number || 'This PO'} has payments recorded — cancel it instead of deleting.`;
    return null;
  };
  const deletePoRow = async (poId: string): Promise<boolean> => {
    await supabase.from('5.0_purchases').update({ replaces_po_id: null }).eq('replaces_po_id', poId);
    const { error } = await supabase.from('5.0_purchases').delete().eq('po_id', poId);
    if (error) { showToast(`Error deleting PO: ${error.message}`, 'error'); return false; }
    return true;
  };
  const handleDeletePo = async (poId: string) => {
    const blocked = await poDeleteBlocker(poId);
    if (blocked) { showToast(blocked, 'error'); return; }
    const po = data.pos.find((p) => String(p.po_id) === String(poId));
    if (await deletePoRow(poId)) { showToast(`PO ${po?.po_number || ''} deleted.`.trim(), 'success'); refetch(); }
  };
  const handleDeleteDeal = async (quoteIds: string[], poIds: string[]) => {
    // Re-verify every PO before destroying anything — one blocker stops it all
    for (const poId of poIds) {
      const blocked = await poDeleteBlocker(poId);
      if (blocked) { showToast(blocked.replace('cancel it instead of deleting', 'cancel the deal instead'), 'error'); return; }
    }
    for (const poId of poIds) { if (!(await deletePoRow(poId))) return; }
    for (const qId of quoteIds) {
      await supabase.from('4.0_price_quotes').update({ replaces_quote_id: null }).eq('replaces_quote_id', qId);
      const { error } = await supabase.from('4.0_price_quotes').delete().eq('quote_id', qId);
      if (error) { showToast(`Error deleting quote: ${error.message}`, 'error'); return; }
    }
    showToast('Deal deleted.', 'success');
    refetch();
  };

  const options = useMemo(
    () => ({
      companies: data.companies.map((c) => ({ val: c.company_id, txt: c.legal_name })),
      quotes: data.quotes.map((q) => {
        const supplier = data.suppliers.find((s) => s.supplier_id === q.supplier_id);
        const code = supplier?.supplier_code ? `[${supplier.supplier_code}] ` : '';
        return { val: q.quote_id, txt: `${code}${q.pi_number || 'No Ref'} | ${q.currency} ${q.total_value}` };
      }),
      pis: data.pis.map((p) => ({ val: p.pi_id, txt: `${p.pi_number} (${p.pi_date})` })),
      pos: data.pos.map((p) => {
        const quote    = p.quote_id ? data.quotes.find((q) => String(q.quote_id) === String(p.quote_id)) : null;
        const supplier = quote ? data.suppliers.find((s) => s.supplier_id === quote.supplier_id) : null;
        const code     = supplier?.supplier_code ? `[${supplier.supplier_code}] ` : '';
        const value    = p.total_value ? ` | ${p.currency || 'IDR'} ${Number(p.total_value).toLocaleString()}` : '';
        const piPart   = p.pi_number ? `${p.pi_number} · ` : '';
        return { val: p.po_id, txt: `${code}${piPart}${p.po_number} - ${p.po_date}${value}` };
      }),
      // Searchable list for "this quote supersedes an earlier one". The plain
      // <select> it replaces held every quote on file in one flat, unsearchable
      // menu — the deal you want is found by scrolling, or not at all. Same
      // shape as posReplace: the PI/deal ref is the label, and everything a
      // person might search by — vendor, date, value — goes in the sub-label,
      // because RichDropdown searches label + sub.
      quotesReplace: [...data.quotes]
        .sort((a, b) =>
          String(b.quote_date || '').localeCompare(String(a.quote_date || '')) ||
          Number(b.quote_id) - Number(a.quote_id))
        .map((q) => {
          const supplier = data.suppliers.find((sp) => sp.supplier_id === q.supplier_id);
          const vendor = supplier?.supplier_name || '';
          const code = supplier?.supplier_code ? `[${supplier.supplier_code}]` : '';
          const value = q.total_value != null
            ? `${q.currency || 'IDR'} ${Number(q.total_value).toLocaleString()}` : '';
          // Status earns a tag only when it changes what picking this means:
          // an Open quote is the normal case and says nothing.
          const tag = q.status && q.status !== 'Open' ? ` · ${String(q.status).toLowerCase()}` : '';
          return {
            quote_id: q.quote_id,
            supplier_id: q.supplier_id ?? '',
            _label: `${q.pi_number || '(no ref)'}${tag}`,
            _sub: [vendor, q.quote_date, value, code].filter(Boolean).join(' · '),
          };
        }),
      // Searchable source list for "revise a stored PO" — real orders only
      // (drafts/cancelled excluded, replaced kept so a split's 2nd leg can find
      // its origin), newest first. Most POs carry no supplier_id of their own
      // (the vendor lives on the linked quote), so resolve it the way the deal
      // pickers do. Everything a person might search by — vendor, PI/deal ref,
      // value — goes in the sub-label, because RichDropdown searches label + sub.
      posReplace: [...data.pos]
        .filter((p) => p.status !== 'Draft' && p.status !== 'Cancelled')
        .sort((a, b) =>
          String(b.po_date || '').localeCompare(String(a.po_date || '')) ||
          String(b.po_number || '').localeCompare(String(a.po_number || '')))
        .map((p) => {
          const quote    = p.quote_id ? data.quotes.find((q) => String(q.quote_id) === String(p.quote_id)) : null;
          const supplier = (p.supplier_id && data.suppliers.find((s) => s.supplier_id === p.supplier_id))
                        || (quote && data.suppliers.find((s) => s.supplier_id === quote.supplier_id)) || null;
          const vendor   = supplier?.supplier_name || '';
          const value    = p.total_value ? `${p.currency || 'IDR'} ${Number(p.total_value).toLocaleString()}` : '';
          const tag      = p.status === 'Replaced' ? ' · replaced' : p.status === 'Fully Received' ? ' · received' : '';
          return {
            po_id: p.po_id,
            // Most POs carry no supplier of their own — the vendor resolved
            // above (theirs, else the linked quote's) is the one to scope by.
            supplier_id: supplier?.supplier_id ?? '',
            _label: `${p.po_number || '(no number)'}${tag}`,
            // vendor · date · value first (what shows once truncated), the PI/deal
            // ref last so it stays searchable without dominating the line.
            _sub: [vendor, p.po_date, value, p.pi_number].filter(Boolean).join(' · '),
          };
        }),
    }),
    [data]
  );

  const paymentPosOptions = useMemo(() => {
    // Build a Map<poId, totalPaidIdr>
    const paidByPo = new Map<string, number>();
    data.poCosts.filter(c => PRINCIPAL_CATS.has(c.cost_category)).forEach(c => {
      const po = data.pos.find(p => String(p.po_id) === String(c.po_id));
      const rate = Number(c.exchange_rate) || Number(po?.exchange_rate) || 1;
      const idr = c.currency === 'IDR' ? Number(c.amount) : Number(c.amount) * rate;
      const id = String(c.po_id);
      paidByPo.set(id, (paidByPo.get(id) || 0) + idr);
    });

    return data.pos
      .filter(p => {
        if (p.status === 'Cancelled') return false;
        if (!hideSettledPos) return true;
        const totalIdr = p.currency === 'IDR'
          ? Number(p.total_value)
          : Number(p.total_value) * (Number(p.exchange_rate) || 1);
        const paid = paidByPo.get(String(p.po_id)) || 0;
        const outstanding = Math.max(0, totalIdr - paid);
        return outstanding > 1 || !totalIdr;
      })
      .map(p => {
        const quote    = p.quote_id ? data.quotes.find(q => String(q.quote_id) === String(p.quote_id)) : null;
        const supplier = quote ? data.suppliers.find(s => s.supplier_id === quote.supplier_id) : null;
        const code     = supplier?.supplier_code ? `[${supplier.supplier_code}] ` : '';
        const value    = p.total_value ? ` | ${p.currency || 'IDR'} ${Number(p.total_value).toLocaleString()}` : '';
        const piPart   = p.pi_number ? `${p.pi_number} · ` : '';
        return { val: p.po_id, txt: `${code}${piPart}${p.po_number} - ${p.po_date}${value}` };
      });
  }, [data.pos, data.poCosts, data.quotes, data.suppliers, hideSettledPos]);

  const pdfDefaults = useMemo(() => {
    if (!pdfData) return {};
    const defaults: any = {};
    // One matcher for the pre-fill and the Inbox's proposal (lib/docMatch).
    const matchedSupplier = matchByName(pdfData.supplier_name, data.suppliers as any[], (s) => s.supplier_name);
    if (matchedSupplier) defaults.supplier_id = matchedSupplier.supplier_id;
    const matchedCompany = matchByName(pdfData.company_name, data.companies as any[], (c) => c.legal_name);
    if (matchedCompany) defaults.company_id = matchedCompany.company_id;
    return defaults;
  }, [pdfData, data.suppliers, data.companies]);

  const handleInsert = async (table: string, insertData: any): Promise<any[] | null> => {
    setSaving(true);
    const payload = Array.isArray(insertData) ? insertData : [insertData];
    const cleanPayload = payload.map((item) =>
      Object.fromEntries(
        Object.entries(item).map(([k, v]) => {
          if (v === '') return [k, null];
          if (k === 'specifications' && typeof v === 'string') {
            try { return [k, JSON.parse(v)]; } catch { return [k, v]; }
          }
          return [k, v];
        })
      )
    );
    const { data: insertedRows, error } = await supabase.from(table).insert(cleanPayload).select();
    setSaving(false);
    if (error) {
      showToast(`Error: ${error.message}`, 'error');
      return null;
    }
    showToast(`✅ Added ${cleanPayload.length} record(s)!`, 'success');
    refetch();
    // Any cost row can be the one that settles a PO — a balance payment, or the
    // freight invoice that arrives after it. Fire on all of them: the route
    // recomputes from the ledger, so a PO with nothing owing is a no-op.
    if (table === '6.0_po_costs') {
      void trueUpAfterPayment(cleanPayload.map((r) => r.po_id).filter(Boolean) as (string | number)[]);
    }
    if (table === '4.0_price_quotes' && insertedRows?.[0]) {
      const qId = String(insertedRows[0].quote_id);
      setLastSaved({ message: 'Quote saved!', cta: 'Raise its PO →', nextTab: 'quoting', quoteId: qId });
    } else if (table === '5.0_purchases' && insertedRows?.[0]) {
      const pId = String(insertedRows[0].po_id);
      setLastSaved({ message: 'PO saved!', cta: 'Log payment →', nextTab: 'financials', poId: pId });
    }
    return insertedRows ?? [];
  };

  // ── Fill-once: Quote + PO in one save ─────────────────────────────────────
  // The PI and the PO carry the same supplier, company, date, currency and
  // items — with the toggle on, the quote form grows three PO fields and one
  // save writes both documents, linked. Step 2's items then feed both too.
  // Preselected mode, remembered per browser — someone who always books
  // quote + PO together never has to flip the switch again.
  const [withPo, setWithPo] = useState(false);

  // What a deal line can be "for": EPC proposals (newest version per number)
  // and sales orders. Read only when New Deal is open; a role whose RLS hides
  // either simply gets an empty picker — the reason and note still save.
  const [reasonProjects, setReasonProjects] = useState<ReasonTarget[]>([]);
  const [reasonOrders, setReasonOrders] = useState<ReasonTarget[]>([]);
  useEffect(() => {
    // New Deal offers them; Deal Lookup and the Item Editor name them on lines.
    if (!['quoting', 'lookup', 'catalog'].includes(activeTab)) return;
    if (reasonProjects.length || reasonOrders.length) return;
    let alive = true;
    Promise.all([
      supabase.from('10.0_project_quotes').select('quote_id, quote_number, customer_name, location, quote_date').order('quote_date', { ascending: false }).limit(400),
      supabase.from('22.0_sales_quotes').select('quote_id, quote_number, order_number, customer_id, status, quote_date').not('order_number', 'is', null).order('quote_date', { ascending: false }).limit(400),
      supabase.from('20.0_customers').select('customer_id, display_name, legal_name'),
    ]).then(([pq, so, cu]) => {
      if (!alive) return;
      setReasonProjects(((pq.data ?? []) as { quote_id: string; quote_number: string; customer_name: string | null; location: string | null }[])
        .map((q) => ({ id: q.quote_id, label: [q.customer_name, q.location].filter(Boolean).join(' — ') || q.quote_number, sub: q.quote_number })));
      const cust = new Map(((cu.data ?? []) as { customer_id: string; display_name: string | null; legal_name: string | null }[]).map((c) => [c.customer_id, c.display_name || c.legal_name || '']));
      setReasonOrders(((so.data ?? []) as { quote_id: string; order_number: string; customer_id: string | null }[])
        .map((o) => ({ id: o.quote_id, label: o.order_number, sub: (o.customer_id && cust.get(o.customer_id)) || undefined })));
    });
    return () => { alive = false; };
  }, [activeTab]);   // eslint-disable-line react-hooks/exhaustive-deps

  const reasonNames = useMemo(() => new Map<string, string>([
    ...reasonProjects.map((p) => [p.id, p.label] as [string, string]),
    ...reasonOrders.map((o) => [o.id, [o.label, o.sub].filter(Boolean).join(' · ')] as [string, string]),
  ]), [reasonProjects, reasonOrders]);

  // For the project-only default reason on New Deal lines (lib/dealContext.ts).
  const supplierCodes = useMemo(() => Object.fromEntries(
    (data.suppliers as { supplier_id: string; supplier_code?: string | null }[])
      .filter((s) => s.supplier_code).map((s) => [String(s.supplier_id), String(s.supplier_code)])), [data.suppliers]);

  // People already named on quotes — "From" suggests them, "Received by" too.
  const contactSuggestions = useMemo(
    () => [...new Set((data.quotes as { source_contact?: string | null }[]).map((q) => q.source_contact).filter((x): x is string => !!x))].sort(),
    [data.quotes]);
  const receiverSuggestions = useMemo(
    () => [...new Set([profile?.display_name?.split(' ')[0], ...(data.quotes as { received_by?: string | null }[]).map((q) => q.received_by)].filter((x): x is string => !!x))].sort(),
    [data.quotes, profile?.display_name]);
  // Does this deal go on the Progress board? On by default whenever a PO is
  // being raised — issuing a PO IS the decision to process it — so the common
  // case needs no thought. Quote-only deals never go on the board: 66 of the
  // 132 quotes on file have no PO and are recorded for future reference.
  const [trackProgress, setTrackProgress] = useState(true);
  useEffect(() => {
    try { setWithPo(localStorage.getItem('purchasing:quote-mode') === 'combo'); } catch {}
  }, []);
  const setQuoteMode = (combo: boolean) => {
    setWithPo(combo);
    // Revising a PO only exists in Quote + PO mode — leaving it drops the context
    // so a quote-only deal never seeds from (or tries to replace) a PO.
    if (!combo) { setStoredPoSel(''); setPoNumberChanged(false); setNewPoMode('split'); }
    try { localStorage.setItem('purchasing:quote-mode', combo ? 'combo' : 'quote'); } catch {}
  };
  // Mirrors the form's Stored Quote selection so the page can seed the line
  // editor with the items that will carry onto the PO.
  const [storedQuoteSel, setStoredQuoteSel] = useState('');
  // Mirrors the form's Stored PO selection (revise an existing PO). When set,
  // the line editor is seeded from that PO's items and Save revises it instead
  // of raising a fresh one. `poNumberChanged` toggles the amend-vs-new-PO copy;
  // `newPoMode` decides what happens to the original when the number changes.
  const [storedPoSel, setStoredPoSel] = useState('');
  const [poNumberChanged, setPoNumberChanged] = useState(false);
  const [newPoMode, setNewPoMode] = useState<'split' | 'supersede'>('split');
  // Set by "Raise its PO →" / Deal Lookup's "+ Create PO": preselects the
  // stored quote in the form and prefills the shared header via defaults.
  const [pendingStoredQuote, setPendingStoredQuote] = useState('');
  // Set by Deal Lookup's "Revise →": preselects the stored PO in the form and
  // prefills the whole header via defaults, exactly like the stored-quote path.
  const [pendingStoredPo, setPendingStoredPo] = useState('');
  const startPoForQuote = (quoteId: string) => {
    if (activeTab !== 'quoting') handleTabChange('quoting');   // clears banners first
    setQuoteMode(true);
    setPendingStoredQuote(quoteId);
    setStoredQuoteSel(quoteId);
    setPendingStoredPo(''); setStoredPoSel(''); setPoNumberChanged(false);   // quote ≠ PO revise
    setLastSaved(null);
    const existingPO = data.pos.find((p) => p.quote_id && String(p.quote_id) === String(quoteId));
    setDupWarning(existingPO
      ? `⚠️ This quote is already linked to PO ${existingPO.po_number}${existingPO.pi_number ? ` / ${existingPO.pi_number}` : ''} (${existingPO.po_date}). Creating another PO may be a duplicate.`
      : null);
  };
  const startRevisionForPo = (poId: string) => {
    if (activeTab !== 'quoting') handleTabChange('quoting');
    setQuoteMode(true);
    setPendingStoredPo(poId);
    setStoredPoSel(poId);
    setPoNumberChanged(false);
    setNewPoMode('split');
    setPendingStoredQuote(''); setStoredQuoteSel('');   // PO revise ≠ raise-from-quote
    setDupWarning(null);
    setLastSaved(null);
  };

  // A stored quote's lines become SEED rows for the form's own line editor —
  // so raising its PO shows the full editor (component picker with the
  // supplier model SKU, editable description, add/remove rows), not a
  // read-only list. The PO gets whatever the editor shows on save; the stored
  // quote's own line items are never rewritten.
  // A stored line's reason travels with it into the editor (quote → PO).
  const reasonSeed = (x: LineContext): Partial<DealLine> => ({
    reason: x.reason ?? '', reason_note: x.reason_note ?? '',
    reason_project_quote_id: x.reason_project_quote_id ?? '', reason_sales_quote_id: x.reason_sales_quote_id ?? '',
    reason_replaces_component_id: x.reason_replaces_component_id ?? '',
  });
  const storedQuoteLineSeeds = useMemo<DealLine[] | null>(() => {
    if (!storedQuoteSel) return null;
    const its = data.quoteItems.filter((qi) => String(qi.quote_id) === String(storedQuoteSel));
    if (!its.length) return null;
    return its.map((qi) => ({
      ...blankDealLine(qi.currency || ''),
      component_id: qi.component_id ?? null,
      supplier_description: qi.supplier_description ?? '',
      quantity: String(qi.quantity ?? ''),
      unit_price: String(qi.unit_price ?? ''),
      currency: qi.currency ?? '',
      ...reasonSeed(qi),
    }));
  }, [storedQuoteSel, data.quoteItems]);

  // A stored PO's own 5.1 lines seed the editor when revising it — same shape,
  // reading unit_cost (the PO's cost) into the editor's unit_price cell.
  const storedPoLineSeeds = useMemo<DealLine[] | null>(() => {
    if (!storedPoSel) return null;
    const its = data.poItems.filter((pi) => String(pi.po_id) === String(storedPoSel));
    if (!its.length) return null;
    return its.map((pi) => ({
      ...blankDealLine(pi.currency || ''),
      component_id: pi.component_id ?? null,
      supplier_description: pi.supplier_description ?? '',
      quantity: String(pi.quantity ?? ''),
      unit_price: String(pi.unit_cost ?? ''),
      currency: pi.currency ?? '',
      ...reasonSeed(pi),
    }));
  }, [storedPoSel, data.poItems]);

  // Shared header values of the pending stored quote — SimpleForm fills them
  // into empty fields as defaults, so the whole header arrives pre-typed.
  const storedDefaults = useMemo(() => {
    if (!pendingStoredQuote) return null;
    const q = data.quotes.find((x) => String(x.quote_id) === String(pendingStoredQuote));
    if (!q) return null;
    return {
      supplier_id: q.supplier_id, company_id: q.company_id, quote_date: q.quote_date,
      pi_number: q.pi_number, currency: q.currency, total_value: q.total_value,
      // Bring forward everything the stored quote already knows, so raising its
      // PO re-enters nothing: freight, lead time and the document folder too.
      freight_charges_intl: (q as any).freight_charges_intl ?? undefined,
      estimated_lead_time_days: (q as any).estimated_lead_time_days ?? undefined,
      document_url: q.document_url ?? undefined,
      po_date: new Date().toISOString().split('T')[0],
    };
  }, [pendingStoredQuote, data.quotes]);

  // Same idea for "Revise →" from Deal Lookup: the stored PO's whole header fills
  // the empty fields. total_value is deliberately omitted so the edited lines
  // recompute it; po_number defaults to the source so keeping it means amend.
  const storedPoDefaults = useMemo(() => {
    if (!pendingStoredPo) return null;
    const p = data.pos.find((x) => String(x.po_id) === String(pendingStoredPo));
    if (!p) return null;
    return {
      supplier_id: p.supplier_id ?? undefined, company_id: p.company_id ?? undefined,
      currency: p.currency ?? undefined, quote_date: p.pi_date ?? undefined,
      pi_number: p.pi_number ?? undefined, po_number: p.po_number ?? undefined,
      po_date: p.po_date ?? undefined, exchange_rate: (p as any).exchange_rate ?? undefined,
      incoterms: p.incoterms ?? undefined, method_of_shipment: p.method_of_shipment ?? undefined,
      payment_terms: (p as any).payment_terms ?? undefined,
      freight_charges_intl: (p as any).freight_charges_intl ?? undefined,
      document_url: p.document_url ?? undefined,
    };
  }, [pendingStoredPo, data.pos]);

  // ── The single-form save: header + items together, one click ─────────────
  // Quote-only writes 4.0 + 4.1. Quote + PO also writes 5.0 + 5.1 with the
  // same lines (quote price → PO cost). The stored-quote path accepts the old
  // quote and copies the carried-items panel onto the new PO, as before.
  // Returns false on a failed insert so the form KEEPS the typed draft.
  const submitDeal = async (d: any, items: DealLine[]): Promise<boolean> => {
    /**
     * The PO's stated total is written LAST — after its line items exist.
     *
     * `5.1_purchase_line_items` carries a database trigger,
     * `recalculate_po_total()`, which keeps `5.0_purchases.total_value` in step
     * with the lines while PRESERVING whatever the total exceeds them by — the
     * freight the supplier bills on top. It measures that delta against the
     * lines present at the time:
     *
     *     delta = total_value - (items sum before this row)
     *     total_value = (items sum after this row) + delta
     *
     * Write the total onto a PO that has no lines yet and the delta is computed
     * against ZERO — so the whole stated total is read as freight, and the first
     * line insert then stacks the goods on top of it. The total lands at exactly
     * twice the goods. That is how PO-149-MBS-08-2026 came to say IDR 1.619.460
     * over IDR 809.730 of line items, and EB.42277 / EB.42324 the same
     * (owner, 2026-08-24; reproduced against the live trigger before this fix).
     *
     * Lines first, total last, and the trigger's assumption holds: the delta is
     * then measured against the real goods and freight survives every later
     * edit, which is what it was written for.
     */
    const stampPoTotal = async (poId: string, total: unknown) => {
      const n = total === '' || total == null ? null : Number(total);
      // No stated total: the trigger already set it to the line items, which is
      // the right answer — don't overwrite it with a guess.
      if (n === null || !Number.isFinite(n)) return;
      const { error } = await supabase.from('5.0_purchases').update({ total_value: n }).eq('po_id', poId);
      if (error) showToast(`PO saved, but its total could not be set: ${error.message}`, 'error');
    };
    // An empty Exch Rate is estimated by the same rule agents get from
    // /api/agent/purchasing/rate (lib/poRate.ts) — the company rate first; the
    // database refuses a non-IDR PO without one, so null here means "ask the user".
    // The benchmark is read fresh at save: a rate the owner set a minute ago counts.
    const poRateEstimate = async (supplierId: unknown, currency: unknown): Promise<number | null> => {
      const { data: bm } = await supabase.from('9.1_fx_benchmark_rates').select('benchmark_id, currency, rate, set_at')
        .eq('currency', String(currency ?? ''));
      const rows = (bm ?? benchmarks) as FxBenchmark[];
      const history = deriveExchangeRates(data.pos, data.poItems, data.poCosts, data.quotes);
      const own = estimatePoRate(history, String(supplierId ?? ''), String(currency ?? ''), null, rows);
      if (own) return own.rate;
      const live = await fetchLiveFx();
      return estimatePoRate(history, String(supplierId ?? ''), String(currency ?? ''), live?.rates, rows)?.rate ?? null;
    };
    // PO-only keys may linger in the shared draft after a mode switch — a
    // quote-only save must never try to write them into 4.0.
    const { po_number, po_date, exchange_rate, existing_quote_id, existing_po_id, replaces_po_id,
            incoterms, method_of_shipment, freight_charges_intl, payment_terms: poTerms,
            ...quote } = d;
    // Freight is shared: it stays ON the quote (4.0 now has the column) and is
    // also written to the PO when one is raised. Normalise to a number or null.
    const freightVal = freight_charges_intl === '' || freight_charges_intl == null ? null : Number(freight_charges_intl);
    quote.freight_charges_intl = freightVal;
    // Where it came from (lib/dealContext.ts): clean columns, and when there is
    // no document number the reference is written from them — "WhatsApp ·
    // Jasmine · 2026-09-15 15:34" — so Deal Lookup and every link still have a name.
    const source = sourceFieldsFromForm(quote);
    Object.assign(quote, source);
    if (!String(quote.pi_number ?? '').trim()) quote.pi_number = sourceLabel(source) || null;
    const lineRows = items.map((l) => ({
      component_id: l.component_id, supplier_description: l.supplier_description || null,
      quantity: Number(l.quantity), unit_price: Number(l.unit_price) || 0,
      currency: l.currency || quote.currency,
      ...lineContextFields(l, 'quote'),
    }));
    // The same lines as ordered: a PO line never carries "price check only".
    const poContext = (l: DealLine) => lineContextFields(l, 'po');
    // Replacement lines can record the hand-off in the catalogue (old → new),
    // once — so Products and the Item Editor show the old model as superseded.
    const recordSuccessors = async (ref: string) => {
      const pairs = items
        .filter((l) => l.reason === 'replacement' && l.make_successor !== false && l.component_id && l.reason_replaces_component_id && l.reason_replaces_component_id !== l.component_id)
        .map((l) => [l.reason_replaces_component_id as string, l.component_id as string] as const);
      const fresh = pairs.filter(([a, b], i) => pairs.findIndex(([x, y]) => x === a && y === b) === i)
        .filter(([a, b]) => !data.componentLinks.some((k) => k.link_type === 'successor' && k.component_id_a === a && k.component_id_b === b));
      if (!fresh.length) return;
      const { error } = await supabase.from('8.0_component_links').insert(fresh.map(([a, b]) => ({
        component_id_a: a, component_id_b: b, link_type: 'successor', notes: `Replaces the old model — recorded on ${ref || 'a supplier quote'}`,
      })));
      if (error) showToast(`Saved, but the successor link could not be recorded: ${error.message}`, 'error');
    };
    if (!withPo) {
      const qRows = await handleInsert('4.0_price_quotes', quote);
      const q0 = qRows?.[0];
      if (!q0) return false;
      if (lineRows.length) await handleInsert('4.1_price_quote_line_items', lineRows.map((r) => ({ ...r, quote_id: q0.quote_id })));
      await recordSuccessors(quote.pi_number);
      savedIdsRef.current = { quote_id: String(q0.quote_id) };
      return true;
    }

    // ── Revise a stored PO ────────────────────────────────────────────────────
    // Loaded from the Stored PO picker: keep the number to AMEND in place (the
    // po_number UNIQUE constraint means a same-number revision cannot be a new
    // row); change the number to create a new PO, either SPLITting lines off
    // (the original survives, both share the PI) or SUPERSEDING it (the original
    // is marked Replaced and linked). No quote is created — the PO keeps the
    // source's quote link, so the deal stays in one group.
    if (existing_po_id) {
      const src = data.pos.find((p) => String(p.po_id) === String(existing_po_id));
      if (!src) { showToast('Source PO not found — refresh and retry.', 'error'); return false; }
      const poLineRows = items
        .filter((l) => Number(l.quantity) > 0)
        .map((l) => ({
          component_id: l.component_id, supplier_description: l.supplier_description || null,
          quantity: Number(l.quantity), unit_cost: Number(l.unit_price) || 0,
          currency: l.currency || quote.currency,
          ...poContext(l),
        }));
      // Blank total = compute it: the edited lines + supplier-billed freight
      // (falling back to the source PO's freight when the field wasn't touched).
      const freightForTotal = freightVal ?? Number((src as any).freight_charges_intl) ?? 0;
      const totalVal = quote.total_value === '' || quote.total_value == null
        ? poLineRows.reduce((s, r) => s + r.quantity * r.unit_cost, 0) + (freightForTotal || 0)
        : Number(quote.total_value);
      const rate = quote.currency === 'IDR' ? null
        : (Number(exchange_rate) || Number((src as any).exchange_rate) || await poRateEstimate(quote.supplier_id, quote.currency));
      if (quote.currency !== 'IDR' && !rate) { showToast(`Exch Rate needed — no ${quote.currency} rate on record to estimate from.`, 'error'); return false; }
      const header = {
        currency: quote.currency, exchange_rate: rate, total_value: totalVal,
        po_date: po_date || src.po_date, incoterms: incoterms || null,
        method_of_shipment: method_of_shipment || null, freight_charges_intl: freightVal,
        payment_terms: poTerms || null, document_url: quote.document_url || null,
      };
      const sameNumber = String(po_number).trim() === String(src.po_number).trim();

      if (sameNumber) {
        // Amend in place: replace the line items wholesale, THEN the header —
        // the total goes on last, for the reason above (every delete and insert
        // below moves total_value through the trigger, so a total written first
        // would be shuffled by them).
        setSaving(true);
        await supabase.from('5.1_purchase_line_items').delete().eq('po_id', src.po_id);
        if (poLineRows.length) {
          const { error: liErr } = await supabase.from('5.1_purchase_line_items')
            .insert(poLineRows.map((r) => ({ ...r, po_id: src.po_id })));
          if (liErr) { setSaving(false); showToast(`Error: ${liErr.message}`, 'error'); return false; }
        }
        const { error: upErr } = await supabase.from('5.0_purchases').update(header).eq('po_id', src.po_id);
        if (upErr) { setSaving(false); showToast(`Error: ${upErr.message}`, 'error'); return false; }
        setSaving(false);
        refetch();
        setStoredPoSel(''); setPendingStoredPo(''); setPoNumberChanged(false);
        savedIdsRef.current = { quote_id: src.quote_id ? String(src.quote_id) : null, po_id: String(src.po_id) };
        setLastSaved({ message: `${src.po_number} amended — ${poLineRows.length} item${poLineRows.length !== 1 ? 's' : ''} now on the PO.`, cta: 'Open in Deal Lookup →', nextTab: 'lookup', poId: String(src.po_id) });
        return true;
      }

      // New number → a new PO. Split keeps the original; supersede replaces it.
      const supersede = newPoMode === 'supersede';
      const poRows = await handleInsert('5.0_purchases', {
        quote_id: src.quote_id,
        supplier_id: quote.supplier_id ?? src.supplier_id, company_id: quote.company_id ?? src.company_id,
        pi_number: quote.pi_number ?? src.pi_number, pi_date: quote.quote_date ?? src.pi_date, pi_status: 'Accepted',
        po_number, status: 'Confirmed', ...header, total_value: null,
        payment_terms: poTerms || settings.defaultPoPaymentTerms || null,
        replaces_po_id: supersede ? src.po_id : null,
        track_progress: trackProgress,
        source_channel: source.source_channel ?? src.source_channel ?? null,
        source_at: source.source_at ?? src.source_at ?? null,
        source_contact: source.source_contact ?? src.source_contact ?? null,
        received_by: source.received_by ?? src.received_by ?? null,
      });
      if (!poRows?.[0]) return false;
      const newPoId = String(poRows[0].po_id);
      if (poLineRows.length) {
        await handleInsert('5.1_purchase_line_items', poLineRows.map((r) => ({ ...r, po_id: newPoId })));
      }
      await stampPoTotal(newPoId, totalVal);
      if (supersede) {
        await supabase.from('5.0_purchases').update({ status: 'Replaced' }).eq('po_id', src.po_id);
        refetch();
      }
      setStoredPoSel(''); setPendingStoredPo(''); setPoNumberChanged(false); setNewPoMode('split');
      savedIdsRef.current = { quote_id: src.quote_id ? String(src.quote_id) : null, po_id: newPoId };
      setLastSaved({
        message: supersede
          ? `${po_number} created — ${src.po_number} marked Replaced and linked.`
          : `${po_number} created under the same PI — ${src.po_number} left unchanged.`,
        cta: 'Log payment →', nextTab: 'financials', poId: newPoId,
      });
      return true;
    }
    // Straight from PI to PO: ordering against the quote IS accepting it
    quote.status = 'Accepted';
    let q: any = null;
    let copiedItems: any[] = [];
    if (existing_quote_id) {
      // Quote entered earlier, PO processed today — the stored quote IS the
      // header. No re-entry: accept it and raise the PO with whatever the line
      // editor now shows (seeded from the quote, freely edited). Only the
      // stored quote's OWN 4.1 rows are left untouched — it stays history.
      q = data.quotes.find((x) => String(x.quote_id) === String(existing_quote_id));
      if (!q) { showToast('Stored quote not found — refresh and retry.', 'error'); return false; }
      await supabase.from('4.0_price_quotes').update({ status: 'Accepted' }).eq('quote_id', q.quote_id);
      copiedItems = lineRows.filter((r) => Number(r.quantity) > 0);
    } else {
      const qRows = await handleInsert('4.0_price_quotes', quote);
      q = qRows?.[0];
      if (!q) return false;
      if (lineRows.length) await handleInsert('4.1_price_quote_line_items', lineRows.map((r) => ({ ...r, quote_id: q.quote_id })));
      copiedItems = lineRows;   // the same lines land on the PO, price → cost
    }
    // Estimated rate: what payments on this supplier's past POs actually imply
    const rate = quote.currency === 'IDR' ? null
      : (Number(exchange_rate) || await poRateEstimate(quote.supplier_id, quote.currency));
    if (quote.currency !== 'IDR' && !rate) { showToast(`Exch Rate needed — no ${quote.currency} rate on record to estimate from.`, 'error'); return false; }
    const poRows = await handleInsert('5.0_purchases', {
      quote_id: q.quote_id, supplier_id: quote.supplier_id, company_id: quote.company_id,
      pi_number: quote.pi_number, pi_date: quote.quote_date, pi_status: 'Accepted',
      po_number, po_date: po_date || quote.quote_date,
      currency: quote.currency, exchange_rate: rate,
      // Stated last, once the lines exist — see stampPoTotal above.
      total_value: null, status: 'Confirmed',
      incoterms: incoterms || null,
      method_of_shipment: method_of_shipment || null,
      freight_charges_intl: freightVal,
      payment_terms: poTerms || settings.defaultPoPaymentTerms || null,
      document_url: quote.document_url || null,
      // "Replaces PO" field: this fresh PO supersedes an older one.
      replaces_po_id: replaces_po_id || null,
      track_progress: trackProgress,
      // Where the deal came from — the stored quote's own source when raised from one.
      source_channel: source.source_channel ?? q.source_channel ?? null,
      source_at: source.source_at ?? q.source_at ?? null,
      source_contact: source.source_contact ?? q.source_contact ?? null,
      received_by: source.received_by ?? q.received_by ?? null,
    });
    if (!poRows?.[0]) return false;
    const poId = String(poRows[0].po_id);
    if (copiedItems.length) {
      await handleInsert('5.1_purchase_line_items', copiedItems.map((qi: any) => ({
        po_id: poId, component_id: qi.component_id, supplier_description: qi.supplier_description ?? null,
        quantity: qi.quantity, unit_cost: qi.unit_price, currency: qi.currency,
        ...lineContextFields(qi, 'po'),
      })));
    }
    await recordSuccessors(quote.pi_number);
    await stampPoTotal(poId, quote.total_value);
    // Marking the superseded PO Replaced is what makes the link a real hand-off,
    // not just a note — Deal Lookup then shows the lineage on both cards.
    let replacedNote = '';
    if (replaces_po_id) {
      const old = data.pos.find((p) => String(p.po_id) === String(replaces_po_id));
      await supabase.from('5.0_purchases').update({ status: 'Replaced' }).eq('po_id', replaces_po_id);
      refetch();
      if (old?.po_number) replacedNote = ` — ${old.po_number} marked Replaced`;
    }
    setStoredQuoteSel('');
    setPendingStoredQuote('');
    savedIdsRef.current = { quote_id: String(q.quote_id), po_id: poId };
    setLastSaved(existing_quote_id
      ? { message: `PO ${po_number} raised from the stored quote — ${copiedItems.length} item${copiedItems.length !== 1 ? 's' : ''} carried across${replacedNote}.`, cta: 'Log payment →', nextTab: 'financials', poId }
      : { message: `Quote + PO ${po_number} saved — the ${copiedItems.length ? `${copiedItems.length} item${copiedItems.length !== 1 ? 's' : ''} went` : 'items go'} onto both documents${replacedNote}.`, cta: 'Log payment →', nextTab: 'financials', poId });
    return true;
  };

  // PDF line items → prefilled deal lines, with the same component matching
  // the old items form did (SKU exact → SKU fuzzy → brand+description →
  // description). Unmatched lines keep the extracted text as a custom entry.
  const pdfLineSeeds = useMemo(() => {
    const lineItems = pdfData?.line_items;
    if (!lineItems?.length) return null;
    const comps = data.components as any[];
    return lineItems.map((item: any): DealLine => {
      const m: any = matchComponent(item, comps);
      return {
        ...blankDealLine(pdfData.currency || ''),
        component_id: m ? String(m.component_id) : null,
        supplier_description: m
          ? (m.internal_description || m.supplier_model || '')
          : (item.description || item.supplier_description || ''),
        quantity: String(item.quantity ?? ''),
        unit_price: String(item.unit_price ?? item.unit_cost ?? ''),
      };
    });
  }, [pdfData, data.components]);

  const handleRelinkQuoteLine = async (quoteLineId: number, componentId: string) => {
    const { error } = await supabase.from('4.1_price_quote_line_items').update({ component_id: componentId }).eq('quote_line_id', quoteLineId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Component re-assigned on quote line.', 'success');
    refetch();
  };

  const handleRelinkPoLine = async (poItemId: number, componentId: string) => {
    const { error } = await supabase.from('5.1_purchase_line_items').update({ component_id: componentId }).eq('po_line_item_id', poItemId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Component re-assigned on PO line.', 'success');
    refetch();
  };

  const handleUpdateQuoteLineItem = async (id: number, updates: { component_id?: string; quantity?: number; unit_price?: number }) => {
    const { error } = await supabase.from('4.1_price_quote_line_items').update(updates).eq('quote_line_id', id);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Quote line updated.', 'success');
    refetch();
  };

  const handleUpdatePoLineItem = async (id: number, updates: { component_id?: string; quantity?: number; unit_cost?: number }) => {
    const { error } = await supabase.from('5.1_purchase_line_items').update(updates).eq('po_line_item_id', id);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('PO line updated.', 'success');
    refetch();
  };

  const handleAddPoLineItem = async (poId: number, d: { component_id?: string; quantity: number; unit_cost: number; currency: string }) => {
    const { error } = await supabase.from('5.1_purchase_line_items').insert({ po_id: poId, ...d });
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('PO line added.', 'success');
    refetch();
  };

  const handleAddQuoteLineItem = async (quoteId: number, d: { component_id?: string; quantity: number; unit_price: number; currency: string }) => {
    const { error } = await supabase.from('4.1_price_quote_line_items').insert({ quote_id: quoteId, ...d });
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Quote line added.', 'success');
    refetch();
  };

  const handleDeletePoLineItem = async (poLineItemId: number) => {
    const { error } = await supabase.from('5.1_purchase_line_items').delete().eq('po_line_item_id', poLineItemId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('PO line deleted.', 'success');
    refetch();
  };

  // Persist a hand-dragged line order. `orderedIds` is every line of the one
  // document, so writing 1..n leaves no gaps and no other document is touched.
  // No toast — a drag that lands is its own confirmation, and the card already
  // shows "Saving order…" while these are in flight.
  const writeSortOrder = async (
    table: '4.1_price_quote_line_items' | '5.1_purchase_line_items',
    idCol: 'quote_line_id' | 'po_line_item_id',
    orderedIds: string[],
  ) => {
    const results = await Promise.all(orderedIds.map((id, i) =>
      supabase.from(table).update({ sort_order: i + 1 }).eq(idCol, id)));
    const failed = results.find((r) => r.error);
    if (failed?.error) { showToast(`Could not save the order: ${failed.error.message}`, 'error'); throw failed.error; }
    refetch();
  };

  const handleReorderQuoteLineItems = (_quoteId: string, orderedIds: string[]) =>
    writeSortOrder('4.1_price_quote_line_items', 'quote_line_id', orderedIds);

  const handleReorderPoLineItems = (_poId: string, orderedIds: string[]) =>
    writeSortOrder('5.1_purchase_line_items', 'po_line_item_id', orderedIds);

  const handleDeleteQuoteLine = async (quoteLineId: number) => {
    const { error } = await supabase.from('4.1_price_quote_line_items').delete().eq('quote_line_id', quoteLineId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Quote line deleted.', 'success');
    refetch();
  };

  const handleComponentDelete = async (component_id: string) => {
    const { error } = await supabase.from('3.0_components').delete().eq('component_id', component_id);
    if (error) { showToast(`Error deleting component: ${error.message}`, 'error'); throw error; }
    showToast('Component deleted.', 'success');
    refetch();
  };

  const handleSaveQuoteLine = async (item: Record<string, any>) => {
    const { quote_line_id, ...fields } = item;
    if (quote_line_id) {
      const { error } = await supabase.from('4.1_price_quote_line_items').update(fields).eq('quote_line_id', quote_line_id);
      if (error) { showToast(`Error updating line item: ${error.message}`, 'error'); throw error; }
      showToast('Line item updated.', 'success');
    } else {
      const { error } = await supabase.from('4.1_price_quote_line_items').insert(fields);
      if (error) { showToast(`Error adding line item: ${error.message}`, 'error'); throw error; }
      showToast('Line item added.', 'success');
    }
    refetch();
  };

  const handleDeleteCompetitorPrice = async (id: string) => {
    const { error } = await supabase.from('7.0_competitor_prices').delete().eq('competitor_price_id', id);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Market intel entry deleted.', 'success');
    refetch();
  };

  const handleUpdateCompetitorPrice = async (id: string, changes: Record<string, any>) => {
    const { error } = await supabase.from('7.0_competitor_prices').update(changes).eq('competitor_price_id', id);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Market intel entry updated.', 'success');
    refetch();
  };

  const handleAddComponentLink = async (link: Record<string, any>) => {
    // Preserve order as-is: component_id_a is always the component the user was viewing when they added the link
    const { error } = await supabase.from('8.0_component_links').insert(link);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Component link added.', 'success');
    refetch();
  };

  // The bulk picker: one insert, one toast, one reload — not one per item.
  const handleAddComponentLinks = async (links: NewLinkRow[]) => {
    if (!links.length) return;
    const { error } = await supabase.from('8.0_component_links').insert(links);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast(links.length === 1 ? 'Component link added.' : `${links.length} component links added.`, 'success');
    refetch();
  };

  const handleDeleteComponentLink = async (linkId: string) => {
    const { error } = await supabase.from('8.0_component_links').delete().eq('link_id', linkId);
    if (error) { showToast(`Error: ${error.message}`, 'error'); throw error; }
    showToast('Link removed.', 'success');
    refetch();
  };

  const handleComponentUpdates = async (updates: { component_id: string; changes: Record<string, any> }[]) => {
    const errors: string[] = [];
    let saved = 0;
    const historyEntries: { component_id: string; field_name: string; old_value: string | null; new_value: string | null }[] = [];
    for (const { component_id, changes } of updates) {
      if (!component_id || !changes || Object.keys(changes).length === 0) continue;
      const { data: updated, error } = await supabase.from('3.0_components').update(changes).eq('component_id', component_id).select();
      if (error) errors.push(`${component_id}: ${error.message}`);
      else if (!updated || updated.length === 0) errors.push(`${component_id}: no rows matched`);
      else {
        saved++;
        const old = data.components.find((c) => c.component_id === component_id);
        Object.entries(changes).forEach(([field, newVal]) => {
          historyEntries.push({
            component_id,
            field_name: field,
            old_value: old && (old as any)[field] != null ? String((old as any)[field]) : null,
            new_value: newVal != null ? String(newVal) : null,
          });
        });
      }
    }
    if (errors.length > 0) { showToast(`Error(s): ${errors.join(' | ')}`, 'error'); throw new Error('One or more updates failed'); }
    if (historyEntries.length > 0) {
      await supabase.from('component_history').insert(historyEntries);
    }
    showToast(`Updated ${saved} component(s)!`, 'success');
    refetch();
  };

  // New Deal's "Upload Quote/PI" goes through the Inbox (owner, 2026-11-23:
  // one reader, not two): the form fills at once, AND the file is kept,
  // duplicate-checked, linked to the deal on save and filed to Drive by MIRA.
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPdfUploading(true);
    try {
      const { item } = await sendToInbox(file);
      if (item.status === 'done') {
        showToast(`This exact file is already a deal (${item.proposal?.docNumber ?? item.file_name}) — open it in Deal Lookup.`, 'error');
        return;
      }
      if (!item.extracted) { showToast(item.error || 'The document could not be read — try a clearer copy.', 'error'); return; }
      setPdfData(item.extracted);
      setInboxItem({ item_id: item.item_id, file_name: item.file_name, status: item.status, summary: item.extracted.summary ?? null, notes: item.proposal?.notes });
      setInboxDone(false);
      const n = item.extracted.line_items?.length || 0;
      showToast(`✅ Read ${n} item${n === 1 ? '' : 's'}${item.extracted.supplier_name ? ` from ${item.extracted.supplier_name}` : ''} — check the form, then save.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The document could not be read.', 'error');
    } finally {
      setPdfUploading(false);
    }
  };


  // PDF-extraction entry point, rendered inside the Step-1 form's title row —
  // mirrors the items form's Upload PDF button so the two headers match.
  const pdfHeaderAction = (label: string, description: string) => (
    <span className="flex items-center gap-2 flex-shrink-0">
      {pdfData && (
        <>
          <span className="text-emerald-400 text-[11px] font-semibold"
            title={`${pdfData.line_items?.length || 0} items extracted${pdfData.supplier_name ? ` from ${pdfData.supplier_name}` : ''}`}>
            ✓ {pdfData.line_items?.length || 0} items
          </span>
          <button type="button" onClick={() => setPdfData(null)}
            className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors">
            {t('Clear')}
          </button>
        </>
      )}
      <label className="cursor-pointer" title={description}>
        <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={handlePdfUpload} disabled={pdfUploading} className="hidden" />
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 text-[11px] font-semibold transition-colors ${pdfUploading ? 'opacity-70 cursor-not-allowed' : ''}`}>
          {pdfUploading && <span className="w-3 h-3 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin" />}
          {pdfUploading ? 'Extracting…' : label}
        </span>
      </label>
    </span>
  );

  // ── Tab SVG icons ───────────────────────────────────────────────────────────
  const TAB_ICONS: Record<string, React.ReactNode> = {
    catalog: (
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
    quoting: (
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    financials: (
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    ),
    lookup: (
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    ),
    'market-intel': (
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
      </svg>
    ),
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-sky-500/30 border-t-sky-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-slate-200 font-sans text-sm selection:bg-white/20">
      {/* ── Sticky top header + tab bar ── */}
      <div className="sticky top-0 z-50 bg-canvas/90 backdrop-blur-xl border-b border-white/[0.07]">
        <header className="px-3 sm:px-4 md:px-6 xl:px-8 pt-4 xl:pt-5 pb-2 max-w-[1800px] 2xl:max-w-[2460px] mx-auto flex flex-col sm:flex-row sm:items-end justify-between sm:flex-wrap gap-1">
          <BrandMenu wordmarkClass="text-lg md:text-xl xl:text-2xl font-bold" />
          {/* User badge + sign out — desktop only; mobile signs out via the ICAPROC menu */}
          {/* Account + Sign out live in the ICAPROC menu — headers stay clean. */}
          {/* sm:self-center, not the header's items-end plus a pb nudge: this
              cluster has to share a centre line with the online pill, which
              BrandMenu centres in its own row. Bottom-aligning it left the two
              boxes 2px apart once they were the same height (2026-08-27). */}
          {profile && perms?.canManageUsers && (
            <div className="hidden sm:flex items-center gap-2 sm:self-center">
              <Link href="/admin" className="hidden sm:inline-flex items-center h-7 px-2 border border-slate-700 rounded-lg text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors">
                Manage users
              </Link>
            </div>
          )}
        </header>
        {/* Tab bar — text-only underline tabs: the shared bottom rail groups
            them as one control; the sky underline (buy-side accent) marks the
            active workspace. */}
        <nav className="px-3 sm:px-4 md:px-6 xl:px-8 scroll-px-3 sm:scroll-px-4 md:scroll-px-6 xl:scroll-px-8 max-w-[1800px] 2xl:max-w-[2460px] mx-auto flex overflow-x-auto gap-4 xl:gap-6 scrollbar-none snap-x snap-mandatory">
          {visibleMenuItems.map((item) => (
            <Link
              key={item.id}
              href={`/purchasing?tab=${item.id}`}
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; e.preventDefault(); handleTabChange(item.id); }}
              className={`snap-start pt-1 pb-2.5 xl:pb-3 text-xs xl:text-sm whitespace-nowrap transition-colors flex-shrink-0 border-b-2 ${
                activeTab === item.id
                  ? 'border-sky-400 text-white font-semibold tracking-tight'
                  : 'border-transparent text-slate-500 hover:text-slate-300 font-normal tracking-wide'
              }`}
            >
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </div>

      {/* ── Main content ── */}
      <main className={`max-w-[1800px] 2xl:max-w-[2460px] mx-auto animate-in fade-in duration-300 ${
        activeTab === 'catalog' ? 'p-3 md:p-4 xl:p-5' : 'p-4 md:p-6 xl:p-8 2xl:p-10'
      }`}>
        <div className="pb-8 md:pb-4">
          <MobileNotice variant="edit" />
          {dataLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 xl:gap-8 2xl:gap-10">
              <FormSkeleton />
              <FormSkeleton />
            </div>
          ) : (
            <>
              {/* Catalog Tab */}
              {activeTab === 'catalog' && (
                <div className="space-y-4">
                  {/* Add New Supplier — hidden by default */}
                  {showSupplierForm ? (
                    <div className="relative">
                      <SimpleForm
                        title="Add New Supplier"
                        fields={[
                          { name: 'supplier_name', label: 'Supplier Name', type: 'text', req: true, suggestions: suggestions.supplierNames },
                          { name: 'supplier_code', label: 'Supplier Code', type: 'text', placeholder: 'SUP-001' },
                          { name: 'location', label: 'Location', type: 'text', suggestions: suggestions.locations },
                          { name: 'primary_contact_email', label: 'Email', type: 'email' },
                          { name: 'payment_terms_default', label: 'Pay Terms', type: 'text', suggestions: suggestions.paymentTerms },
                          { name: 'supplier_bank_details', label: 'Bank Details', type: 'textarea' },
                        ]}
                        onSubmit={async (d) => { await handleInsert('2.0_suppliers', d); setShowSupplierForm(false); }}
                        loading={saving}
                      />
                      <button
                        onClick={() => setShowSupplierForm(false)}
                        className="absolute top-5 right-5 text-slate-500 hover:text-slate-300 transition-colors"
                        title="Hide"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ) : null}
                  <ComponentEditor
                    initialSearch={initialLookupQ}
                    components={data.components}
                    brandSuggestions={suggestions.brands}
                    quoteItems={data.quoteItems}
                    quotes={data.quotes}
                    pos={data.pos}
                    poItems={data.poItems}
                    suppliers={data.suppliers}
                    poCosts={data.poCosts}
                    componentHistory={data.componentHistory}
                    competitorPrices={data.competitorPrices}
                    onDeleteCompetitorPrice={handleDeleteCompetitorPrice}
                    onUpdateCompetitorPrice={handleUpdateCompetitorPrice}
                    componentLinks={data.componentLinks}
                    onAddComponentLink={handleAddComponentLink}
                    onAddComponentLinks={handleAddComponentLinks}
                    onDeleteComponentLink={handleDeleteComponentLink}
                    onSave={handleComponentUpdates}
                    onAdd={async (fields) => { const rows = await handleInsert('3.0_components', [fields]); return (rows?.[0] as { component_id?: string } | undefined)?.component_id; }}
                    onAddSupplier={() => setShowSupplierForm(true)}
                    onDelete={handleComponentDelete}
                    onSaveQuoteLine={handleSaveQuoteLine}
                    onDeleteQuoteLine={handleDeleteQuoteLine}
                  />
                </div>
              )}

              {/* Quoting Tab */}
              {activeTab === 'quoting' && (
                <>
                  {/* Came from the Inbox: say so, and after the save, offer the next document */}
                  {inboxItem && (
                    <div className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 rounded-xl border ${inboxDone ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-sky-500/10 border-sky-500/25'}`}>
                      <span className={`text-sm font-semibold ${inboxDone ? 'text-emerald-300' : 'text-sky-200'}`}>
                        {inboxDone ? t('Filed: this document is Done in the Inbox, linked to the deal.') : t('Pre-filled from the Inbox. Check it, then save.')}
                      </span>
                      <span className="text-[12px] text-slate-400 truncate">{inboxItem.summary || inboxItem.file_name}</span>
                      {!inboxDone && !!inboxItem.notes?.length && (
                        <ul className="basis-full space-y-0.5 text-[12px] text-amber-300/90">
                          {inboxItem.notes.map((n, i) => <li key={i}>⚠ {n.vars ? tf(n.text, n.vars) : t(n.text)}</li>)}
                        </ul>
                      )}
                      <Link href="/inbox" className="ml-auto text-[12px] font-semibold text-sky-300 hover:text-sky-200">
                        {inboxDone ? t('Next document →') : t('← Back to the Inbox')}
                      </Link>
                    </div>
                  )}
                  {/* What's next banner — any save made on this tab */}
                  {lastSaved && (
                    <div className="mb-4 flex items-center gap-3 px-4 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                      <span className="text-emerald-400 text-sm font-semibold">{lastSaved.message}</span>
                      <button onClick={() => { if (lastSaved.quoteId) { startPoForQuote(lastSaved.quoteId); } else { if (lastSaved.poId) setSinglePoId(lastSaved.poId); handleTabChange(lastSaved.nextTab); } }} className="ml-auto px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors">{lastSaved.cta}</button>
                      <button onClick={() => setLastSaved(null)} className="text-slate-500 hover:text-slate-300 text-sm leading-none">✕</button>
                    </div>
                  )}
                  {/* What are we recording? — the choice up front, remembered.
                      Violet marks everything PO throughout the form below. */}
                  <div className="mb-4 flex flex-wrap items-center gap-1.5">
                    {([[false, 'Quote only'], [true, 'Quote + PO']] as const).map(([combo, label]) => (
                      <button key={label} type="button" onClick={() => setQuoteMode(combo)}
                        title={combo ? 'One save records the supplier quote AND its purchase order — shared fields filled once, items land on both' : 'Record the supplier quote only'}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-colors ${
                          withPo === combo
                            ? combo ? 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/40'
                                    : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                            : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/60'}`}>
                        {label}
                      </button>
                    ))}
                    {/* Caption takes its own line on a phone instead of squeezing the buttons */}
                    {withPo && (
                      <label className="flex items-center gap-2 ml-auto cursor-pointer select-none group" title="Show this PO on the Progress board so the team can see what stage it is at">
                        <input type="checkbox" checked={trackProgress} onChange={(e) => setTrackProgress(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-800 text-violet-500 focus:ring-1 focus:ring-violet-500/50" />
                        <span className="text-[11px] text-slate-400 group-hover:text-slate-300">Track on Progress board</span>
                      </label>
                    )}
                    {withPo && <span className="text-[11px] text-slate-600 basis-full sm:basis-auto sm:ml-2">Violet fields belong to the PO — everything else is shared.</span>}
                  </div>
                  {dupWarning && (
                    <div className="mb-4 flex items-start gap-3 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                      <span className="text-amber-400 text-sm flex-shrink-0 mt-0.5">⚠️</span>
                      <span className="text-amber-300 text-xs leading-relaxed">{dupWarning.replace('⚠️ ', '')}</span>
                      <button onClick={() => setDupWarning(null)} className="ml-auto text-slate-500 hover:text-slate-300 text-sm leading-none flex-shrink-0">✕</button>
                    </div>
                  )}
                  <div className="max-w-[1150px] space-y-4">
                    {withPo && storedPoSel && (() => {
                      const src = data.pos.find((p) => String(p.po_id) === String(storedPoSel));
                      if (!src) return null;
                      const sup = src.supplier_id ? data.suppliers.find((s) => s.supplier_id === src.supplier_id) : null;
                      const worth = src.total_value ? ` · ${src.currency || 'IDR'} ${Number(src.total_value).toLocaleString()}` : '';
                      return (
                        <div className="px-4 py-3 bg-violet-500/[0.07] border border-violet-500/30 rounded-xl space-y-2.5">
                          <div className="flex items-start gap-2 text-xs">
                            <span className="text-violet-300 flex-shrink-0 mt-0.5">✎</span>
                            <span className="text-slate-300 leading-relaxed">
                              Revising <span className="font-semibold text-violet-200">{src.po_number}</span>
                              <span className="text-slate-500">{sup?.supplier_name ? ` · ${sup.supplier_name}` : ''}{worth}</span>
                              {' '}— its {data.poItems.filter((pi) => String(pi.po_id) === String(src.po_id)).length} line item{data.poItems.filter((pi) => String(pi.po_id) === String(src.po_id)).length !== 1 ? 's are' : ' is'} loaded below.
                              <button type="button" onClick={() => { setStoredPoSel(''); setPoNumberChanged(false); }}
                                className="ml-2 text-slate-500 hover:text-slate-300 underline underline-offset-2">{t('Clear')}</button>
                            </span>
                          </div>
                          {!poNumberChanged ? (
                            <p className="text-[11px] text-slate-500 pl-5">
                              Keeping the number — <span className="text-slate-300">Save amends {src.po_number} in place</span>, replacing its line items. Its payments and goods receipts stay attached. Change the PO # below to move items into a new PO instead.
                            </p>
                          ) : (
                            <div className="pl-5 space-y-1.5">
                              <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden text-[11px] font-semibold">
                                {(['split', 'supersede'] as const).map((m) => (
                                  <button key={m} type="button" onClick={() => setNewPoMode(m)}
                                    className={`px-3 py-1.5 transition-colors ${newPoMode === m ? 'bg-violet-600 text-white' : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'}`}>
                                    {m === 'split' ? t('Split off') : t('Supersede')}
                                  </button>
                                ))}
                              </div>
                              <p className="text-[11px] text-slate-500">
                                {newPoMode === 'split'
                                  ? <>New PO under the same PI — <span className="text-slate-300">{src.po_number} is left as-is</span> (use this to peel some lines into a fresh PO).</>
                                  : <>Full reissue — <span className="text-amber-300">{src.po_number} is marked Replaced</span> and linked to the new PO.</>}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <NewDealForm
                      title={withPo ? 'New Deal — Quote + PO' : 'New Deal — Supplier Quote'}
                      withPo={withPo}
                      components={data.components}
                      currencies={ENUMS.currency}
                      seedLines={storedPoSel ? storedPoLineSeeds : storedQuoteSel ? storedQuoteLineSeeds : pdfLineSeeds}
                      sourceKey={pendingStoredPo ? `po:${pendingStoredPo}` : pendingStoredQuote ? `q:${pendingStoredQuote}` : null}
                      headerAction={pdfHeaderAction(t('Upload Quote/PI'), t('PDF or photo. Fills the whole form (header and lines, items matched) and keeps the file in the Inbox, checked for duplicates.'))}
                      onFieldChange={(name, value) => {
                        const o: Record<string, any> = {};
                        // Stored quote picked → the whole shared header arrives
                        // prefilled; PO date jumps to today (the processing date);
                        // only PO # is left to type. Items copy across at save.
                        if (name === 'existing_quote_id') {
                          setStoredQuoteSel(value ? String(value) : '');
                          if (value) {
                            // Quote and PO sources are mutually exclusive — picking a
                            // stored quote clears any revise-a-PO context.
                            setStoredPoSel(''); setPendingStoredPo(''); setPoNumberChanged(false);
                            o.existing_po_id = '';
                            const src = data.quotes.find((x) => String(x.quote_id) === String(value));
                            if (src) {
                              o.supplier_id = src.supplier_id;
                              o.company_id = src.company_id;
                              o.quote_date = src.quote_date;
                              o.pi_number = src.pi_number;
                              o.currency = src.currency;
                              // The stored quote's own source — the PO inherits where the deal came from.
                              o.source_channel = src.source_channel ?? '';
                              o.source_at = isoToLocalInput(src.source_at);
                              o.source_contact = src.source_contact ?? '';
                              o.received_by = src.received_by ?? '';
                              // total_value is NOT carried: the PO totals from the editor's
                              // lines + freight, so a partial PO never inherits the full
                              // quote total.
                              o.po_date = new Date().toISOString().split('T')[0];
                            }
                            const existingPO = data.pos.find((p) => p.quote_id && String(p.quote_id) === String(value));
                            setDupWarning(existingPO
                              ? `⚠️ This quote is already linked to PO ${existingPO.po_number}${existingPO.pi_number ? ` / ${existingPO.pi_number}` : ''} (${existingPO.po_date}). Creating another PO may be a duplicate.`
                              : null);
                          } else {
                            setDupWarning(null);
                          }
                        }
                        // Revise a stored PO: load its whole header + lines. Keep the
                        // number to amend in place; change it to split/supersede.
                        if (name === 'existing_po_id') {
                          setStoredPoSel(value ? String(value) : '');
                          setPoNumberChanged(false);
                          setNewPoMode('split');
                          if (!value) setPendingStoredPo('');   // cleared the picker
                          if (value) {
                            setStoredQuoteSel(''); setPendingStoredQuote('');
                            o.existing_quote_id = '';
                            o.replaces_po_id = '';   // Split/Supersede toggle handles this instead
                            const src = data.pos.find((p) => String(p.po_id) === String(value));
                            if (src) {
                              o.supplier_id = src.supplier_id;
                              o.company_id = src.company_id;
                              o.currency = src.currency;
                              o.quote_date = src.pi_date || undefined;
                              o.pi_number = src.pi_number || '';
                              o.total_value = '';                 // recomputed from the edited lines
                              o.po_number = src.po_number || '';
                              o.po_date = src.po_date || '';
                              o.exchange_rate = src.exchange_rate ?? '';
                              o.incoterms = src.incoterms ?? '';
                              o.method_of_shipment = src.method_of_shipment ?? '';
                              o.payment_terms = src.payment_terms ?? '';
                              o.freight_charges_intl = src.freight_charges_intl ?? '';
                              o.document_url = src.document_url ?? '';
                            }
                            setDupWarning(null);
                          }
                        }
                        // Track whether the PO number now differs from the source —
                        // drives the amend-vs-new-PO copy and the Split/Supersede pick.
                        if (name === 'po_number' && storedPoSel) {
                          const src = data.pos.find((p) => String(p.po_id) === String(storedPoSel));
                          setPoNumberChanged(!!src && String(value).trim() !== String(src.po_number).trim());
                        }
                        return o;
                      }}
                      headerFields={[
                        // Quote + PO only: process the PO for a quote stored earlier —
                        // no separate PO form, no re-entry.
                        ...(withPo ? [
                          { name: 'existing_quote_id', label: 'Stored Quote', hint: 'Raise the PO for a quote saved earlier — empty = a brand-new PI', type: 'select' as const, options: options.quotes, default: pendingStoredQuote || undefined },
                          { name: 'existing_po_id', label: 'Stored PO', hint: 'Revise an existing PO — loads its items; keep the number to amend in place, change it to split/supersede', type: 'rich-select' as const, options: options.posReplace, config: { labelKey: '_label', valueKey: 'po_id', subLabelKey: '_sub' }, browseScope: { fieldName: 'supplier_id', optionKey: 'supplier_id', label: 'this supplier' }, default: pendingStoredPo || undefined },
                        ] : []),
                        { name: 'supplier_id', label: 'Supplier', type: 'rich-select', options: data.suppliers, config: { labelKey: 'supplier_name', valueKey: 'supplier_id', subLabelKey: 'location' }, req: true, default: storedPoDefaults?.supplier_id ?? storedDefaults?.supplier_id ?? pdfDefaults.supplier_id },
                        { name: 'company_id', label: 'Addressed To', type: 'select', options: options.companies, req: true, default: storedPoDefaults?.company_id ?? storedDefaults?.company_id ?? pdfDefaults.company_id },
                        { name: 'quote_date', label: 'Date', type: 'date', req: true, default: storedPoDefaults?.quote_date || storedDefaults?.quote_date || pdfData?.quote_date || pdfData?.pi_date || new Date().toISOString().split('T')[0] },
                        { name: 'pi_number', label: t('Document No.'), hint: t('The supplier’s PI or quote number. Leave it empty for a chat, call or meeting — the reference is written from the source below.'), type: 'text', suggestions: suggestions.quoteNumbers, default: storedPoDefaults?.pi_number || storedDefaults?.pi_number || pdfData?.quote_number || pdfData?.pi_number },
                        // Where the quote came from (lib/dealContext.ts) — the place
                        // and time a later negotiation will want to point back to.
                        { name: 'source_channel', label: t('Source'), hint: t('Where the quote arrived — WhatsApp, WeChat, email, a call…'), type: 'select', options: SOURCE_CHANNELS.map((c) => ({ val: c.value, txt: t(c.label) })), default: pdfData ? 'email' : undefined },
                        { name: 'source_at', label: t('Date & time received'), hint: t('When the message or document arrived — date and time'), type: 'datetime', default: isoToLocalInput(new Date().toISOString()) },
                        { name: 'source_contact', label: t('Supplier contact'), hint: t('The supplier’s person who sent it'), type: 'text', suggestions: contactSuggestions },
                        { name: 'received_by', label: t('Our contact'), hint: t('Our person who received it'), type: 'text', suggestions: receiverSuggestions, default: profile?.display_name?.split(' ')[0] || undefined },
                        // Total Value is NOT typed anymore (owner, 2026-08-14): the deal's
                        // total is items + supplier-billed freight, computed at save. A
                        // discount is a negative-price line, so it shows as a line.
                        { name: 'currency', label: 'Currency', type: 'select', options: ENUMS.currency, req: true, default: storedPoDefaults?.currency ?? storedDefaults?.currency ?? pdfData?.currency },
                        // Freight is SHARED (owner, 2026-08-10): the supplier quotes it
                        // and the PO pays it, so it belongs to a Quote-only PI as much as
                        // to a Quote + PO. Stored on 4.0; carried onto the PO when raised.
                        { name: 'freight_charges_intl', label: 'Freight Cost', type: 'number', formula: true, hint: 'Supplier-quoted freight — accepts = formulas; carried onto the PO', default: storedPoDefaults?.freight_charges_intl ?? (pdfData as any)?.freight_charges_intl },
                        // Quote-only stores an OPEN price quote; Quote + PO goes
                        // straight from PI to PO, so the quote lands as Accepted
                        // automatically and the Status field disappears entirely.
                        ...(withPo ? [] : [
                          { name: 'status', label: 'Status', type: 'select' as const, options: ENUMS.price_quotes_status, default: 'Open' },
                        ]),
                        { name: 'estimated_lead_time_days', label: 'Lead Time', type: 'select', options: settings.leadTimeOptions, default: pdfData?.lead_time_days },
                        // Opening the menu offers the CHOSEN SUPPLIER's quotes — a reissue is
                        // almost always theirs. Typing still searches every quote on file.
                        { name: 'replaces_quote_id', label: 'Replaces Quote', hint: 'This quote supersedes an earlier one — the menu lists this supplier’s quotes; type a ref or amount to search them all', type: 'rich-select' as const, options: options.quotesReplace, config: { labelKey: '_label', valueKey: 'quote_id', subLabelKey: '_sub' }, browseScope: { fieldName: 'supplier_id', optionKey: 'supplier_id', label: 'this supplier' } },
                        { name: 'document_url', label: 'Document Folder', hint: 'Link to the deal’s document folder (e.g. Google Drive)', type: 'text', placeholder: 'https://drive.google.com/…', default: storedPoDefaults?.document_url },
                        // Quote + PO mode — the PO's OWN fields, kept together as
                        // one violet block at the END so the form reads "the deal,
                        // then what the PO adds". Violet border = belongs to the PO.
                        ...(withPo ? [
                          { name: 'po_number', label: 'PO #', type: 'text' as const, req: true, suggestions: suggestions.poNumbers, default: storedPoDefaults?.po_number ?? pdfData?.po_number, accent: true },
                          { name: 'po_date', label: 'PO Date', hint: 'Empty = same as the PI date', type: 'date' as const, default: storedPoDefaults?.po_date ?? storedDefaults?.po_date, accent: true },
                          { name: 'exchange_rate', label: 'Exch Rate', hint: t('Empty = the company rate for the PO currency (Settings › Exchange rates), else payment history. IDR ignores it.'), type: 'number' as const, formula: true, default: storedPoDefaults?.exchange_rate, accent: true,
                            placeholder: [...currentBenchmarks(benchmarks).values()].map((b) => `${b.currency} ${fmtInt(Number(b.rate))}`).join(' · ') || undefined },
                          // Incoterms input hidden (owner, 2026-08-14) — the column and
                          // Deal Lookup's display of historical values stay.
                          { name: 'method_of_shipment', label: 'Ship Via', type: 'select' as const, options: ENUMS.method_of_shipment, default: storedPoDefaults?.method_of_shipment, accent: true },
                          { name: 'payment_terms', label: 'PO Terms', type: 'text' as const, suggestions: suggestions.paymentTerms, default: storedPoDefaults?.payment_terms ?? settings.defaultPoPaymentTerms, accent: true },
                          // The PO's own replacement link — supersede an older PO
                          // without loading it (Stored PO above does load-and-edit).
                          { name: 'replaces_po_id', label: 'Replaces PO', hint: 'This PO supersedes an older one — the menu lists this supplier’s POs; type a number to search them all. The old PO is marked Replaced and linked. (Use Stored PO above to also load its items.)', type: 'rich-select' as const, options: options.posReplace, config: { labelKey: '_label', valueKey: 'po_id', subLabelKey: '_sub' }, browseScope: { fieldName: 'supplier_id', optionKey: 'supplier_id', label: 'this supplier' }, accent: true },
                        ] : []),
                      ]}
                      onSubmit={submitDealAndFile}
                      loading={saving}
                      projects={reasonProjects}
                      salesOrders={reasonOrders}
                      supplierCodes={supplierCodes}
                    />
                    {withPo && storedQuoteSel && (
                      <p className="text-[11px] text-violet-300/70">
                        These lines are seeded from the stored quote — edit qty / cost, change or add items, remove what you don’t want. The PO gets exactly what the editor shows on save; the stored quote itself is never changed.
                      </p>
                    )}
                    {withPo && storedPoSel && (
                      <p className="text-[11px] text-violet-300/70">
                        These lines are the stored PO’s own items — edit, remove or add. On save the PO gets exactly what the editor shows: amended in place if you keep the number, or moved onto the new PO number if you change it.
                      </p>
                    )}
                    <p className="text-[11px] text-slate-600">
                      Need to change lines on a document that is already saved? Amend them in{' '}
                      <a href="/purchasing?tab=lookup" className="text-sky-400 hover:text-sky-300 underline underline-offset-2">Deal Lookup</a>.
                    </p>
                  </div>
                </>
              )}

              {/* Financials Tab */}
              {activeTab === 'financials' && (
                <div className="max-w-4xl">
                  {/* Single / Batch toggle — labels never wrap inside their
                      buttons; on phones the description drops to its own line
                      instead of squeezing the toggle. */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-6">
                    <div className="flex rounded-xl overflow-hidden border border-slate-700 text-xs font-semibold flex-shrink-0">
                      <button
                        onClick={() => setPaymentMode('single')}
                        className={`px-4 py-2 whitespace-nowrap transition-colors ${paymentMode === 'single' ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800/60 text-slate-400 hover:text-slate-300'}`}
                      >{t('Single PO')}</button>
                      <button
                        onClick={() => setPaymentMode('batch')}
                        className={`px-4 py-2 whitespace-nowrap transition-colors ${paymentMode === 'batch' ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800/60 text-slate-400 hover:text-slate-300'}`}
                      >{t('Multi-PO batch')}</button>
                    </div>
                    <p className="text-xs text-slate-500 basis-full sm:basis-auto sm:flex-1 min-w-0">
                      {paymentMode === 'batch'
                        ? 'One bank transfer covering multiple POs — amounts split proportionally.'
                        : 'Log payments, bank fees, or landed costs for a single PO.'}
                    </p>
                  </div>

                  {paymentMode === 'single' && (() => {
                    const selPo = singlePoId ? data.pos.find((p) => String(p.po_id) === singlePoId) : null;
                    const selCosts = singlePoId ? data.poCosts.filter((c) => String(c.po_id) === singlePoId) : [];
                    const totalIdr = selPo ? (selPo.currency === 'IDR' ? Number(selPo.total_value) : Number(selPo.total_value) * (Number(selPo.exchange_rate) || 1)) : 0;
                    // Each payment at its OWN rate, else the PO's — the same as the PO picker
                    // and the recent-payments list (until 2026-11-16 this used the PO's
                    // booked rate for every payment, so the two could disagree).
                    const paidIdr  = selCosts.filter((c) => PRINCIPAL_CATS.has(c.cost_category)).reduce((s, c) => s + (c.currency === 'IDR' ? Number(c.amount) : Number(c.amount) * (Number(c.exchange_rate) || Number(selPo?.exchange_rate) || 1)), 0);
                    const outIdr   = Math.max(0, totalIdr - paidIdr);
                    const pct      = totalIdr > 0 ? Math.min(100, (paidIdr / totalIdr) * 100) : 0;
                    return (<>
                    <div className="flex items-center gap-2 mb-3">
                      <p className="text-[11px] text-slate-500">
                        {hideSettledPos ? `${paymentPosOptions.length} open PO${paymentPosOptions.length !== 1 ? 's' : ''}` : 'All POs'}
                      </p>
                      <button
                        onClick={() => setHideSettledPos(v => !v)}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 underline underline-offset-2 transition-colors"
                      >
                        {hideSettledPos ? t('Show all') : t('Hide settled')}
                      </button>
                    </div>
                    <BatchLineItemsForm
                      title="PO Costs (Payments, Bank Fees & Landed Costs)"
                      defaultParentId={singlePoId}
                      onParentChange={(id) => {
                        setSinglePoId(id);
                        setShowCostBreakdown(false);
                      }}
                      parentField={{ name: 'po_id', label: 'Select PO', options: paymentPosOptions }}
                      // No default rate (owner, 2026-10-23: "in payments, we will input the
                      // rate to whatever is dealt with the bank and written on bank slips").
                      // Copying the PO's rate here made every payment look paid AT the
                      // company rate, and the comparison against it meaningless. The PO's
                      // rate is shown as the placeholder, for reference only.
                      itemFields={[
                        { name: 'cost_category', label: 'Cost Category', type: 'select', options: ENUMS.po_cost_category, req: true },
                        { name: 'amount', label: 'Amount', type: 'number', req: true },
                        { name: 'currency', label: 'Currency', type: 'select', options: ENUMS.currency, req: true },
                        { name: 'exchange_rate', label: t('Bank rate (from the slip)'), type: 'number', placeholder: selPo?.exchange_rate ? tf('PO rate {rate}', { rate: fmtInt(Number(selPo.exchange_rate)) }) : undefined },
                        { name: 'payment_date', label: 'Date', type: 'date' },
                        { name: 'notes', label: 'Notes', type: 'text' },
                      ]}
                      stickyFields={['currency', 'payment_date']}
                      onSubmit={(items) => handleInsert('6.0_po_costs', items)}
                      loading={saving}
                    />
                    {selPo && totalIdr > 0 && (
                      <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl ring-1 ring-white/5 p-4 mt-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Payment Status — <DealLink number={selPo.po_number} className="text-slate-300 hover:text-sky-300" /></p>
                        <div className="flex items-center gap-3 mb-2">
                          <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full transition-all ${pct >= 100 ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className={`text-xs font-bold flex-shrink-0 ${pct >= 100 ? 'text-emerald-400' : 'text-amber-300'}`}>{pct.toFixed(1)}%</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="bg-slate-800/40 rounded-lg p-2.5">
                            <p className="text-[10px] text-slate-500 mb-0.5">PO Total</p>
                            <p className="font-bold text-white">{fmtIdr(totalIdr)}</p>
                          </div>
                          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5">
                            <p className="text-[10px] text-slate-500 mb-0.5">Paid</p>
                            <p className="font-bold text-emerald-300">{fmtIdr(paidIdr)}</p>
                          </div>
                          <div className={`rounded-lg p-2.5 ${outIdr > 0 ? 'bg-amber-500/10 border border-amber-500/20' : 'bg-slate-800/40'}`}>
                            <p className="text-[10px] text-slate-500 mb-0.5">Outstanding</p>
                            <p className={`font-bold ${outIdr > 0 ? 'text-amber-300' : 'text-slate-400'}`}>{fmtIdr(outIdr)}</p>
                          </div>
                        </div>
                        {selCosts.length > 0 && (
                          <div className="mt-2 border-t border-slate-800/40 pt-2">
                            <button
                              onClick={() => setShowCostBreakdown(v => !v)}
                              className="flex items-center gap-1.5 text-[10px] text-slate-500 hover:text-slate-300 transition-colors w-full"
                            >
                              <svg className={`w-2.5 h-2.5 transition-transform ${showCostBreakdown ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                              </svg>
                              {selCosts.length === 1 ? t('1 cost entry logged') : tf('{n} cost entries logged', { n: selCosts.length })}
                            </button>
                            {showCostBreakdown && (
                              <div className="mt-2 rounded-lg overflow-hidden border border-slate-800/60">
                                <table className="w-full text-[10px]">
                                  <thead>
                                    <tr className="bg-slate-800/50">
                                      <th className="px-2.5 py-1.5 text-left text-slate-500 font-semibold">Date</th>
                                      <th className="px-2.5 py-1.5 text-left text-slate-500 font-semibold">Category</th>
                                      <th className="px-2.5 py-1.5 text-right text-slate-500 font-semibold">Amount</th>
                                      <th className="px-2.5 py-1.5 text-left text-slate-500 font-semibold hidden sm:table-cell">Notes</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/40">
                                    {[...selCosts].sort((a, b) => (a.payment_date || '').localeCompare(b.payment_date || '')).map((c, idx) => (
                                      <tr key={idx} className="hover:bg-slate-800/20">
                                        <td className="px-2.5 py-1.5 text-slate-500 tabular-nums whitespace-nowrap">{c.payment_date || '—'}</td>
                                        <td className="px-2.5 py-1.5 text-slate-300">{c.cost_category.replace(/_/g, ' ')}</td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-200 whitespace-nowrap font-mono">{c.currency} {Number(c.amount).toLocaleString()}</td>
                                        <td className="px-2.5 py-1.5 text-slate-600 hidden sm:table-cell truncate max-w-[120px]">{c.notes || ''}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    </>);
                  })()}

                  {paymentMode === 'batch' && (
                    <MultiPaymentForm
                      pos={data.pos}
                      suppliers={data.suppliers}
                      quotes={data.quotes}
                      poCosts={data.poCosts}
                      onSuccess={() => { showToast('✅ Batch payment saved!', 'success'); refetch(); }}
                      onError={(msg) => showToast(`Error: ${msg}`, 'error')}
                    />
                  )}

                  {/* ── Recent Payment Activity ── */}
                  {(() => {
                    // Collect unique po_ids in order of most-recent payment_date
                    const poLatestDate = new Map<string, string>();
                    data.poCosts.forEach(c => {
                      const id = String(c.po_id);
                      const cur = poLatestDate.get(id) || '';
                      if ((c.payment_date || '') > cur) poLatestDate.set(id, c.payment_date || '');
                    });
                    const recentPoIds = [...poLatestDate.entries()]
                      .sort((a, b) => b[1].localeCompare(a[1]))
                      .slice(0, 8)
                      .map(([id]) => id);
                    if (recentPoIds.length === 0) return null;

                    return (
                      <div className="mt-8">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">Recent Payment Activity</p>
                        <div className="space-y-2">
                          {recentPoIds.map((poId) => {
                            const po = data.pos.find((p) => String(p.po_id) === poId);
                            if (!po) return null;
                            const costs   = data.poCosts.filter((c) => String(c.po_id) === poId);
                            const tIdr    = po.currency === 'IDR' ? Number(po.total_value) : Number(po.total_value) * (Number(po.exchange_rate) || 1);
                            const paid    = costs.filter((c) => PRINCIPAL_CATS.has(c.cost_category)).reduce((s, c) => {
                              const rate = Number(c.exchange_rate) || Number(po.exchange_rate) || 1;
                              return s + (c.currency === 'IDR' ? Number(c.amount) : Number(c.amount) * rate);
                            }, 0);
                            const out     = Math.max(0, tIdr - paid);
                            const pct     = tIdr > 0 ? Math.min(100, (paid / tIdr) * 100) : 0;
                            const latest  = costs.reduce<string>((d, c) => (c.payment_date && c.payment_date > d ? c.payment_date : d), '');

                            // Resolve supplier via linked quote
                            const quote    = po.quote_id ? data.quotes.find((q) => String(q.quote_id) === String(po.quote_id)) : null;
                            const supplier = quote ? data.suppliers.find((s) => s.supplier_id === quote.supplier_id) : null;

                            const isSelected = singlePoId === poId;
                            return (
                              <div
                                key={poId}
                                role="button"
                                tabIndex={0}
                                onClick={() => { setPaymentMode('single'); setSinglePoId(poId); }}
                                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-rose-500/15 border-rose-500/30'
                                    : 'bg-slate-800/30 border-slate-700/30 hover:bg-slate-800/60 hover:border-slate-600/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0 flex items-center gap-2">
                                    {supplier?.supplier_code && (
                                      <span className="inline-block px-1.5 py-0.5 bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold rounded leading-none flex-shrink-0">
                                        {supplier.supplier_code}
                                      </span>
                                    )}
                                    <span className="text-xs font-semibold text-slate-200 truncate">
                                      {po.pi_number ? `${po.pi_number} · ` : ''}{po.po_number}
                                    </span>
                                    <span className={`inline-block px-1 py-0.5 text-[10px] font-bold rounded leading-none flex-shrink-0 ${
                                      po.status === 'Fully Received' ? 'bg-emerald-500/20 text-emerald-300' :
                                      po.status === 'Partially Received' ? 'bg-amber-500/20 text-amber-300' :
                                      po.status === 'Confirmed' ? 'bg-indigo-500/20 text-indigo-300' :
                                      'bg-slate-700 text-slate-400'
                                    }`}>{t(po.status ?? '')}</span>
                                  </div>
                                  <div className="text-right flex-shrink-0">
                                    {out > 0
                                      ? <span className="text-[11px] font-bold text-amber-300 tabular-nums">{fmtIdr(out)} out</span>
                                      : <span className="text-[11px] font-bold text-emerald-400">✓ Settled</span>
                                    }
                                    {latest && <p className="text-[10px] text-slate-600 tabular-nums">{latest}</p>}
                                  </div>
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <div className="flex-1 h-1 bg-slate-700/80 rounded-full overflow-hidden">
                                    <div className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="text-[10px] text-slate-600 flex-shrink-0 tabular-nums">{pct.toFixed(0)}%</span>
                                  <span className="text-[10px] text-slate-600 tabular-nums">{fmtIdr(tIdr)}</span>
                                  {/* Jump to this deal's full picture — set received status there */}
                                  <a
                                    href={`/purchasing?tab=lookup&q=${encodeURIComponent(po.pi_number || po.po_number || '')}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex-shrink-0 px-1.5 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-semibold text-sky-300 hover:text-white hover:border-slate-500 transition-colors"
                                    title="Open this deal in Deal Lookup — mark goods received there"
                                  >
                                    Deal Lookup ↗
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Market Intel Tab */}
              {activeTab === 'market-intel' && (
                <CompetitorPriceForm
                  components={data.components}
                  suppliers={data.suppliers}
                  poItems={data.poItems}
                  pos={data.pos}
                  quoteItems={data.quoteItems}
                  quotes={data.quotes}
                  competitorPrices={data.competitorPrices}
                  onSubmit={(d) => handleInsert('7.0_competitor_prices', d)}
                  loading={saving}
                />
              )}

              {/* Deal Lookup Tab */}
              {activeTab === 'progress' && (
                <ProgressBoard
                  pos={data.pos as ProgressPoRow[]}
                  costs={data.poCosts}
                  suppliers={data.suppliers}
                  canEdit={Boolean(perms?.canEdit)}
                  onToggleMilestone={handleToggleMilestone}
                  onUntrack={handleUntrackPo}
                  onAction={(tab, poId) => {
                    // Take the PO with you: Payments opens with it selected, so
                    // the next step is where the person already is.
                    if (tab === 'financials') { setPaymentMode('single'); setSinglePoId(String(poId)); }
                    handleTabChange(tab as Tab);
                  }}
                  onOpenDeal={(po) => {
                    const q = po.pi_number || po.po_number || '';
                    router.push(`/purchasing?tab=lookup&q=${encodeURIComponent(q)}`);
                  }}
                  shipments={shipments ?? []}
                  onOpenShipment={(poId) => router.push(`/purchasing?tab=lookup&po=${encodeURIComponent(String(poId))}`)}
                />
              )}

              {activeTab === 'lookup' && (
                <DealLookupTab
                  key={initialLookupQ || 'lookup'}
                  initialSearch={initialLookupQ}
                  shipments={shipments}
                  onShipmentsChanged={async () => { await reloadShipments(); }}
                  canEditShipments={Boolean(perms?.canEdit)}
                  initialShipping={initialShipping}
                  openPoId={shipParam}
                  blItemId={blParam}
                  notify={(msg, kind) => showToast(msg, kind ?? 'success')}
                  onPayments={(poId) => { setPaymentMode('single'); setSinglePoId(String(poId)); handleTabChange('financials'); }}
                  quotes={data.quotes}
                  quoteItems={data.quoteItems}
                  pos={data.pos}
                  poItems={data.poItems}
                  poCosts={data.poCosts}
                  suppliers={data.suppliers}
                  companies={data.companies}
                  components={data.components}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onPoStatusChange={handleStatusChange}
                  onUpdatePo={handleUpdatePo}
                  onUpdateQuote={handleUpdateQuote}
                  reasonNames={reasonNames}
                  onMarkFullyPaid={handleMarkFullyPaid}
                  onCreatePO={(quoteId) => startPoForQuote(quoteId)}
                  onRevisePo={(poId) => startRevisionForPo(poId)}
                  onDeletePo={perms?.buySide ? handleDeletePo : undefined}
                  onDeleteDeal={perms?.buySide ? handleDeleteDeal : undefined}
                  onRelinkQuoteLine={handleRelinkQuoteLine}
                  onRelinkPoLine={handleRelinkPoLine}
                  onReorderQuoteLineItems={handleReorderQuoteLineItems}
                  onReorderPoLineItems={handleReorderPoLineItems}
                  onUpdateQuoteLineItem={handleUpdateQuoteLineItem}
                  onUpdatePoLineItem={handleUpdatePoLineItem}
                  onAddPoLineItem={handleAddPoLineItem}
                  onAddQuoteLineItem={handleAddQuoteLineItem}
                  onDeletePoLineItem={handleDeletePoLineItem}
                  onDeleteQuoteLineItem={handleDeleteQuoteLine}
                />
              )}
            </>
          )}
        </div>
      </main>
      <ToastContainer />
    </div>
  );
}

export default function Page() {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <MasterInsertPage />
      </Suspense>
    </ToastProvider>
  );
}
