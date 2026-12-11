'use client';
/**
 * Review a draft next to its source file — ONE page for every document the
 * Inbox reads (owner, 2026-12-10: one upload box, one review page; first built
 * the same day for MIRA's drafts). Left: the document (PDF, picture, or the
 * text). Right: the draft, every field editable, supplier and items matched to
 * ICAPROC, unmatched or unsure fields marked, totals checked. The type is the
 * reader's guess and can be changed here: Quote, PO, or Payment.
 * Nothing is saved until Save (app/api/inbox/[id]/save): a quote (Open), a PO
 * (Draft) under an Accepted quote, or a payment on its PO (6.0_po_costs) —
 * linked to this Inbox row. Owner and buy admins only — never sales.
 * Duplicates (owner, 2026-12-11): the check runs LIVE on the draft as it is
 * edited, says when the match was entered and by whom, and each line says
 * whether this supplier quoted it before. If the database still refuses a
 * duplicate, the person can save it anyway with a reason, or raise the PO on
 * the quote that is already there.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/hooks/useT';
import { usePageTitle } from '@/hooks/usePageTitle';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { canOpenPath } from '@/constants/navigation';
import { createSupabaseClient } from '@/lib/supabase';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON, BAR_BTN_ON_SKY, BAR_BOX, BAR_INPUT, BAR_SELECT, ROW_BTN } from '@/constants/controls';
import BrandMenu from '@/components/ui/BrandMenu';
import { fetchAllRows, fetchAllComponents, type PageResult } from '@/lib/fetchAllRows';
import { canImport } from '@/lib/importAccess';
import { reviewFlags, blocking, checkTotals, computedLineTotal, draftFromImport, STORED_CURRENCIES, type ImportDraft, type DraftLine, type ImportFlag } from '@/lib/importChecks';
import { importDocFromRead, type ImportDoc } from '@/lib/importSchema';
import type { InboxProposal, ReadDocument } from '@/lib/inboxMatch';
import { dealsFrom, findDuplicates, dupLines, inboxDupView, enteredDay, DEAL_QUOTE_COLS, DEAL_PO_COLS, INBOX_DUP_COLS, type DupHit } from '@/lib/inboxDuplicates';
import { lineHistory, type PastLine } from '@/lib/lineHistory';
import { paymentDraftFrom, paymentFlags, type PaymentDraft, type PaymentLookups } from '@/lib/paymentImport';
import { PRINCIPAL_CATS } from '@/constants/costCategories';
import { fetchBankAccounts, fetchAccountCompanies, type BankAccount } from '@/lib/banks';
import PaymentReview from '@/components/inbox/PaymentReview';
import NumInput from '@/components/inbox/NumInput';

interface Row {
  item_id: string; file_path: string; file_name: string; mime_type: string; status: string; error: string | null;
  reader: string | null; source: string | null; doc_type_requested: string | null; text_method: string | null; source_text: string | null;
  extracted: (ReadDocument & { draft?: ImportDraft; payment_draft?: PaymentDraft; mira?: ImportDoc; mira_raw?: string[]; mira_errors?: string[] }) | null;
  proposal: InboxProposal | null; quote_id: string | null; po_id: string | null; file_cleared_at: string | null;
}
type Mode = 'quote' | 'po' | 'payment';

/** What the page opens on: the draft that is there, else the reader's guess. */
function firstMode(r: Row): Mode {
  if (r.extracted?.payment_draft || r.proposal?.action === 'record_payment' || r.doc_type_requested === 'payment') return 'payment';
  if (r.extracted?.draft) return r.extracted.draft.doc_type;
  return r.proposal?.withPo || r.doc_type_requested === 'po' ? 'po' : 'quote';
}
interface Comp { component_id: string; supplier_model: string | null; internal_description: string | null; brand: string | null }

const CELL = `h-8 px-2 ${BAR_BOX} text-white text-base sm:text-[12.5px] w-full`;
const mark = (lvl?: 'block' | 'warn') => (lvl === 'block' ? ' !border-red-500/70' : lvl === 'warn' ? ' !border-amber-500/70' : '');
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('id-ID', { maximumFractionDigits: 2 }));
const METHOD: Record<string, string> = { pdf_text: 'Text from the PDF', ocr: 'Text by OCR (scan or photo)', excel: 'Rows from the Excel file', csv: 'Rows from the CSV file', paste: 'Pasted text' };

function ItemPicker({ comps, value, onPick, flag }: { comps: Comp[]; value: string | null; onPick: (id: string | null) => void; flag?: 'block' | 'warn' }) {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const current = value ? comps.find((c) => String(c.component_id) === value) : null;
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return comps.filter((c) => { const h = `${c.supplier_model ?? ''} ${c.internal_description ?? ''} ${c.brand ?? ''}`.toLowerCase(); return words.every((w) => h.includes(w)); }).slice(0, 8);
  }, [q, comps]);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ROW_BTN} px-2 w-full justify-start ${BAR_BTN_OFF}${mark(flag)} ${current ? '!text-emerald-300' : '!text-amber-300'}`}>
        <span className="truncate">{current ? `✓ ${current.supplier_model || current.internal_description}` : value ? `✓ ${t('Archived item')}` : t('Pick item')}</span>
      </button>
    );
  }
  return (
    <div className="relative">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search the catalogue')} className={CELL}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} />
      <div className="absolute z-20 mt-1 w-72 max-w-[80vw] rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
        {hits.map((c) => (
          <button key={c.component_id} type="button" onClick={() => { onPick(String(c.component_id)); setOpen(false); setQ(''); }}
            className="block w-full text-left px-3 py-1.5 text-[12px] hover:bg-slate-800">
            <span className="text-slate-100">{c.supplier_model || '—'}</span> <span className="text-slate-400">{c.internal_description}</span>
          </button>
        ))}
        {q && !hits.length && <p className="px-3 py-1.5 text-[12px] text-slate-500">{t('No catalogue item found.')}</p>}
        <div className="flex border-t border-slate-800">
          {value && <button type="button" onClick={() => { onPick(null); setOpen(false); }} className="px-3 py-1.5 text-[12px] text-slate-400 hover:text-white">{t('Clear')}</button>}
          <button type="button" onClick={() => setOpen(false)} className="ml-auto px-3 py-1.5 text-[12px] text-slate-400 hover:text-white">{t('Close')}</button>
        </div>
      </div>
    </div>
  );
}

export default function InboxReviewPage() {
  const { t, tf } = useT();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const supabase = createSupabaseClient();
  const { user, profile, loading: authLoading } = useAuth();

  useEffect(() => { if (!authLoading && !user) router.replace(`/login?next=/inbox/${id}`); }, [authLoading, user, router, id]);
  // The Inbox's own gate (buy side), and the import gate on top: owner and buy_admin only.
  useEffect(() => {
    if (profile && (!canOpenPath(ROLE_PERMISSIONS[profile.role], '/inbox') || !canImport(profile.role))) router.replace('/unauthorized');
  }, [profile, router]);

  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [suppliers, setSuppliers] = useState<{ supplier_id: string; supplier_name: string | null }[]>([]);
  const [companies, setCompanies] = useState<{ company_id: string; legal_name: string | null }[]>([]);
  const [comps, setComps] = useState<Comp[]>([]);
  const [fx, setFx] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [mode, setMode] = useState<Mode>('quote');
  const [pay, setPay] = useState<PaymentDraft | null>(null);
  const [payDb, setPayDb] = useState<PaymentLookups | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountCompanies, setAccountCompanies] = useState<Map<string, string>>(new Map());
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  // The live duplicate check: deals and other Inbox documents as they are now.
  const [quoteRows, setQuoteRows] = useState<Parameters<typeof dealsFrom>[0]>([]);
  const [poRows, setPoRows] = useState<Parameters<typeof dealsFrom>[1]>([]);
  const [inboxRows, setInboxRows] = useState<Parameters<typeof inboxDupView>[0][]>([]);
  const [pastLines, setPastLines] = useState<PastLine[]>([]);
  // The database refused a likely duplicate: what it said, and the way on.
  const [dupStop, setDupStop] = useState<{ text: string; quoteId: string | null } | null>(null);
  const [dupReason, setDupReason] = useState('');
  usePageTitle(row?.file_name ?? null, [row?.file_name]);

  const load = useCallback(async () => {
    const all = <T,>(table: string, cols: string) => fetchAllRows<T>((f, to) =>
      supabase.from(table).select(cols).range(f, to) as unknown as PromiseLike<PageResult<T>>).then((r) => r.rows);
    const [{ data }, sup, com, cs, rates, qs, ps, ins] = await Promise.all([
      supabase.from('43.0_inbox_items').select('*').eq('item_id', id).maybeSingle(),
      all<{ supplier_id: string; supplier_name: string | null }>('2.0_suppliers', 'supplier_id, supplier_name'),
      all<{ company_id: string; legal_name: string | null }>('1.0_companies', 'company_id, legal_name'),
      // Only live items are offered for a new quote or PO.
      fetchAllComponents<Comp>(supabase, 'component_id, supplier_model, internal_description, brand', { activeOnly: true }),
      supabase.from('9.1_fx_benchmark_rates').select('currency, rate, set_at').order('set_at', { ascending: false }),
      all<Parameters<typeof dealsFrom>[0][number]>('4.0_price_quotes', DEAL_QUOTE_COLS),
      all<Parameters<typeof dealsFrom>[1][number]>('5.0_purchases', DEAL_PO_COLS),
      all<Parameters<typeof inboxDupView>[0]>('43.0_inbox_items', INBOX_DUP_COLS),
    ]);
    setQuoteRows(qs); setPoRows(ps); setInboxRows(ins);
    const r = (data ?? null) as Row | null;
    setRow(r);
    setSuppliers([...sup].sort((a, b) => String(a.supplier_name).localeCompare(String(b.supplier_name))));
    setCompanies(com);
    setComps(cs);
    const latest: Record<string, number> = {};
    for (const x of (rates.data ?? []) as { currency: string; rate: number }[]) if (!(x.currency in latest)) latest[x.currency] = Number(x.rate);
    setFx(latest);
    const d0 = r?.extracted?.draft;
    setDraft(d0 ? { ...d0, exchange_rate: d0.exchange_rate ?? (d0.currency && d0.currency !== 'IDR' ? latest[d0.currency] ?? null : null) } : null);
    setPay(r?.extracted?.payment_draft ?? null);
    if (r) setMode(firstMode(r));
    if (r && !r.file_cleared_at && r.file_path) {
      const { data: s } = await supabase.storage.from('inbox').createSignedUrl(r.file_path, 3600);
      setFileUrl(s?.signedUrl ?? null);
      // A text file (a CSV, or the chat MIRA's draft came from) is shown as text.
      if (s?.signedUrl && /^text\//.test(r.mime_type) && !r.source_text) {
        setFileText(await fetch(s.signedUrl).then((x) => (x.ok ? x.text() : null)).catch(() => null));
      }
    }
  }, [supabase, id]);

  // The payment side: POs, what is paid on them, the accounts — loaded when a payment is on screen.
  const loadPayments = useCallback(async () => {
    const all = <T,>(table: string, cols: string, cats?: string[]) => fetchAllRows<T>((f, to) => {
      const q = supabase.from(table).select(cols);
      return (cats ? q.in('cost_category', cats) : q).range(f, to) as unknown as PromiseLike<PageResult<T>>;
    }).then((x) => x.rows);
    const [pos, costs, acc, accCo] = await Promise.all([
      all<PaymentLookups['pos'][number]>('5.0_purchases', 'po_id, po_number, pi_number, supplier_id, company_id, currency, total_value, exchange_rate, status'),
      all<PaymentLookups['costs'][number]>('6.0_po_costs', 'cost_id, po_id, cost_category, amount, currency, exchange_rate, payment_date, notes', [...PRINCIPAL_CATS]),
      fetchBankAccounts(supabase),
      fetchAccountCompanies(supabase),
    ]);
    setAccounts(acc);
    setAccountCompanies(accCo);
    setPayDb({ pos, costs, suppliers, accounts: acc });
  }, [supabase, suppliers]);
  useEffect(() => {
    if (mode === 'payment' && !payDb && suppliers.length) void loadPayments();
  }, [mode, payDb, suppliers.length, loadPayments]);

  /** Change the type: keep what was edited, build a first draft from the read when there is none. */
  function pickMode(m: Mode) {
    setMode(m);
    if (!row?.extracted) return;
    if (m === 'payment') return;
    if (draft) { set('doc_type', m); return; }
    const doc = row.extracted.mira ? { ...row.extracted.mira, doc_type: m } : importDocFromRead(row.extracted, m === 'po');
    const d = draftFromImport({ ...doc, doc_type: m }, { suppliers, companies, components: comps });
    setDraft({ ...d, ...(m === 'po' ? { po_number: (row.extracted.po_number ?? '').trim() } : {}),
      exchange_rate: d.currency && d.currency !== 'IDR' ? fx[d.currency] ?? null : null });
  }
  // A payment draft, built once the POs are in, when the row has none.
  const payNeeded = mode === 'payment' && !pay && !!payDb && !!row?.extracted;
  if (payNeeded) setPay(paymentDraftFrom(row!.extracted!, payDb!));
  useEffect(() => { if (user && profile && canImport(profile.role)) void load(); }, [user, profile, load]);

  const uncertain = useMemo(() => row?.extracted?.mira?.uncertain_fields ?? [], [row]);
  const flags = useMemo(() => (draft ? reviewFlags(draft, uncertain) : []), [draft, uncertain]);
  const payFlags = useMemo(() => (pay && payDb ? paymentFlags(pay, payDb) : []), [pay, payDb]);
  const blocks = blocking(mode === 'payment' ? payFlags : flags);
  const levelOf = (field: string): 'block' | 'warn' | undefined => {
    const f = flags.filter((x) => x.field === field);
    return f.some((x) => x.level === 'block') ? 'block' : f.length ? 'warn' : undefined;
  };
  const checks = useMemo(() => (draft ? checkTotals(draft) : []), [draft]);

  // This supplier's past quote lines, for the badge on each line.
  const supplierId = draft?.supplier_id ?? null;
  useEffect(() => {
    if (!supplierId) { setPastLines([]); return; }
    const ids = quoteRows.filter((q) => String(q.supplier_id) === String(supplierId)).map((q) => String(q.quote_id));
    if (!ids.length) { setPastLines([]); return; }
    let live = true;
    void (async () => {
      const out: PastLine[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await supabase.from('4.1_price_quote_line_items')
          .select('quote_id, component_id, supplier_description, unit_price, currency').in('quote_id', ids.slice(i, i + 100));
        out.push(...((data ?? []) as PastLine[]));
      }
      if (live) setPastLines(out);
    })();
    return () => { live = false; };
  }, [supabase, supplierId, quoteRows]);
  const history = useMemo(() => (draft && mode !== 'payment'
    ? lineHistory(draft.items, { supplier_id: draft.supplier_id, currency: draft.currency || null }, quoteRows.map((q) => ({ ...q, quote_id: String(q.quote_id), supplier_id: q.supplier_id ? String(q.supplier_id) : null, currency: q.currency ?? null, quote_date: q.quote_date ?? null })), pastLines)
    : []), [draft, mode, quoteRows, pastLines]);

  // Live: the draft as edited now, against the deals and the other documents in the Inbox.
  const liveDups: DupHit[] = useMemo(() => {
    if (!draft || mode === 'payment' || row?.status !== 'proposed') return [];
    const linesSum = draft.items.reduce((a, l) => a + (l.line_total ?? 0), 0);
    return findDuplicates({
      item_id: id, supplier_id: draft.supplier_id,
      numbers: [draft.doc_number || null, mode === 'po' ? draft.po_number || null : null],
      total: draft.total ?? (linesSum || null), currency: draft.currency || null, date: draft.doc_date || null,
    }, dealsFrom(quoteRows, poRows), inboxRows.map(inboxDupView));
  }, [draft, mode, row?.status, id, quoteRows, poRows, inboxRows]);
  // A quote already in ICAPROC with no PO yet: a PO document can go on it.
  const existingQuote = mode === 'po' ? liveDups.find((h) => h.where === 'deal' && h.quote_id && !h.po_id && h.kind !== 'revision') ?? null : null;
  const say = (f: ImportFlag) => (f.vars ? tf(f.text, f.vars) : t(f.text));

  const set = <K extends keyof ImportDraft>(k: K, v: ImportDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setLine = (i: number, patch: Partial<DraftLine>) => setDraft((d) => (d ? { ...d, items: d.items.map((l, j) => (j === i ? { ...l, ...patch } : l)) } : d));
  const addLine = () => setDraft((d) => (d ? { ...d, items: [...d.items, { description: '', part_number: '', brand: '', qty: null, unit: '', unit_price: null, discount: null, line_total: null, component_id: null }] } : d));
  const dropLine = (i: number) => setDraft((d) => (d ? { ...d, items: d.items.filter((_, j) => j !== i) } : d));

  const token = async () => (await supabase.auth.getSession()).data.session?.access_token ?? '';

  async function save(opts: { dup_reason?: string; use_quote_id?: string } = {}) {
    const base = mode === 'payment' ? (pay ? { payment: pay } : null) : (draft ? { draft: { ...draft, doc_type: mode } } : null);
    if (!base || blocks.length) return;
    setSaving(true); setMsg(null); setDupStop(null);
    try {
      const res = await fetch(`/api/inbox/${id}/save`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...base, ...opts }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 && j.duplicate) { setDupStop({ text: j.error, quoteId: j.existing_quote_id ?? null }); return; }
      if (!res.ok) { setMsg({ kind: 'error', text: j.error || `HTTP ${res.status}` }); return; }
      setDupReason('');
      setMsg({ kind: 'ok', text: j.warning || (mode === 'payment' ? t('Saved: the payment is recorded on its PO.') : opts.use_quote_id ? t('Saved: the PO is a Draft, on the quote that was already in ICAPROC.') : mode === 'po' ? t('Saved: the PO is a Draft, under an Accepted quote.') : t('Saved: the quote is Open.')) });
      await load();
    } finally { setSaving(false); }
  }

  async function readAgain() {
    setReading(true); setMsg(null);
    try {
      const res = await fetch(`/api/inbox/${id}/read`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}` } });
      if (!res.ok) { const j = await res.json().catch(() => ({})); setMsg({ kind: 'error', text: j.error || `HTTP ${res.status}` }); }
      await load();
    } finally { setReading(false); }
  }

  const isPdf = row?.mime_type === 'application/pdf';
  const isImage = !!row?.mime_type?.startsWith('image/');
  const raw = row?.extracted?.mira_raw ?? [];
  const byMira = row?.reader === 'mira';
  const isShipping = row?.proposal?.action === 'track_shipment';
  const shownText = row?.source_text || fileText;
  const dupSay = (h: DupHit) => dupLines(h).map((m) => tf(m.text, m.vars)).join(' ');

  return (
    <div className="min-h-screen bg-chrome text-slate-200 font-sans text-sm">
      <div className="border-b border-slate-800/60 bg-chrome/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1760px] mx-auto px-3 sm:px-4 md:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
          <BrandMenu wordmarkClass="text-xl md:text-2xl font-extrabold" subtitle={t('Check the draft, then save')} />
          <Link href="/inbox" className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('← Back to the Inbox')}</Link>
        </div>
      </div>

      <main className="max-w-[1760px] mx-auto px-3 sm:px-4 md:px-6 py-4 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {row === undefined ? <p className="text-slate-500">{t('Loading…')}</p> : row === null ? (
          <p className="text-slate-400">{t('This document is not in the Inbox, or your role cannot see it.')}</p>
        ) : isShipping ? (
          <p className="text-slate-400">{t('This is a shipping document (BL or AWB). Track it from the Inbox.')}</p>
        ) : (
          <>
            {/* The source */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-3 space-y-2 lg:sticky lg:top-20 lg:self-start">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-100 truncate">{row.file_name}</span>
                {row.text_method && <span className="text-[11px] text-slate-500">{t(METHOD[row.text_method] ?? row.text_method)}</span>}
                {row.source === 'chat' && <span className="text-[11px] text-sky-300">{t('From the Ask MIRA chat')}</span>}
                <div className="ml-auto flex gap-1.5">
                  {(isPdf || isImage) && row.source_text && (
                    <button type="button" onClick={() => setShowText((s) => !s)} className={`${ROW_BTN} px-2 ${showText ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>{t('Text sent to MIRA')}</button>
                  )}
                  {fileUrl && <a href={fileUrl} target="_blank" rel="noopener" className={`${ROW_BTN} px-2 ${BAR_BTN_OFF}`}>{t('Open file')} ↗</a>}
                </div>
              </div>
              {!showText && isPdf && fileUrl ? <iframe src={fileUrl} title={row.file_name} className="w-full h-[75vh] rounded-lg bg-white" />
                : !showText && isImage && fileUrl ? <img src={fileUrl} alt={row.file_name} className="w-full rounded-lg" /> // eslint-disable-line @next/next/no-img-element
                  : <pre className="max-h-[75vh] overflow-auto whitespace-pre-wrap text-[12px] text-slate-300 bg-slate-950/60 rounded-lg p-3 font-mono">{shownText || t('No text to show. Open the file.')}</pre>}
            </section>

            {/* The draft */}
            <section className="space-y-3">
              {row.status === 'failed' && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 space-y-2">
                  <p className="text-red-200 font-semibold">{row.error || (byMira ? t('MIRA could not read this document.') : t('This document could not be read.'))}</p>
                  {!!row.extracted?.mira_errors?.length && (
                    <ul className="text-[12px] text-red-200/80 list-disc pl-5">{row.extracted.mira_errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                  )}
                  <button type="button" disabled={reading} onClick={() => void readAgain()} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>{reading ? t('Reading…') : t('Read again')}</button>
                </div>
              )}
              {row.status === 'done' && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-wrap items-center gap-3">
                  <span className="text-emerald-200 font-semibold">{t('Saved. This document is Done in the Inbox, linked to the deal.')}</span>
                  {row.po_id
                    ? <Link href={`/purchasing?tab=lookup&po=${row.po_id}`} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('Open the deal')}</Link>
                    : draft?.doc_number && <Link href={`/purchasing?tab=lookup&q=${encodeURIComponent(draft.doc_number)}`} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('Open the deal')}</Link>}
                </div>
              )}
              {msg && <p className={`text-[13px] ${msg.kind === 'error' ? 'text-red-300' : 'text-emerald-300'}`}>{msg.text}</p>}
              {dupStop && row.status === 'proposed' && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2" role="alert">
                  <p className="text-amber-200 font-semibold">{t('Not saved: this looks like a duplicate.')}</p>
                  <p className="text-[13px] text-amber-100">{dupStop.text}</p>
                  {mode === 'po' && (dupStop.quoteId || existingQuote?.quote_id) && (
                    <button type="button" disabled={saving} onClick={() => void save({ use_quote_id: (dupStop.quoteId || existingQuote?.quote_id) as string })} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>
                      {t('Raise the PO on the quote already in ICAPROC')}
                    </button>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={dupReason} onChange={(e) => setDupReason(e.target.value)} maxLength={500} placeholder={t('Why it is not a duplicate')} aria-label={t('Why it is not a duplicate')} className={`${BAR_INPUT} flex-1 min-w-[220px]`} />
                    <button type="button" disabled={saving || !dupReason.trim()} onClick={() => void save({ dup_reason: dupReason.trim() })} className={`${BAR_BTN} px-4 ${BAR_BTN_OFF} disabled:opacity-50`}>
                      {t('Save anyway')}
                    </button>
                  </div>
                </div>
              )}

              {row.status === 'proposed' && row.extracted && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Document type')}>
                  {(['quote', 'po', 'payment'] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={mode === m} onClick={() => pickMode(m)} className={`${BAR_BTN} px-3 ${mode === m ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>
                      {m === 'quote' ? t('Quote / PI') : m === 'po' ? t('PO') : t('Payment')}
                    </button>
                  ))}
                  <span className="text-[12px] text-slate-500">
                    {mode === 'payment' ? t('Records the payment on its PO.') : mode === 'po' ? t('Saves a PO as Draft, under an Accepted quote.') : t('Saves a quote as Open.')}
                  </span>
                </div>
              )}

              {mode === 'payment' && row.status === 'proposed' && (
                !pay || !payDb ? <p className="text-slate-500">{t('Loading…')}</p> : (
                  <>
                    <PaymentReview draft={pay} setDraft={setPay} db={payDb} suppliers={suppliers} accounts={accounts} accountCompanies={accountCompanies} flags={payFlags} />
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
                      <p className="text-slate-100 font-semibold">{t('Checks')}</p>
                      <ul className="space-y-0.5 text-[12px]">
                        {payFlags.length === 0 && <li className="text-emerald-300">✓ {t('All checks pass.')}</li>}
                        {payFlags.map((f, i) => (
                          <li key={i} className={f.level === 'block' ? 'text-red-300' : 'text-amber-300'}>{f.level === 'block' ? '✕' : '⚠'} {say(f)}</li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button type="button" disabled={saving || blocks.length > 0} onClick={() => void save()} className={`${BAR_BTN} px-5 ${BAR_BTN_ON} disabled:opacity-50`}>
                          {saving ? t('Saving…') : t('Save the payment')}
                        </button>
                        {blocks.length > 0 && <span className="text-[12px] text-red-300">{tf('Fix {n} marked fields to save.', { n: blocks.length })}</span>}
                      </div>
                    </div>
                  </>
                )
              )}

              {mode !== 'payment' && draft && row.status === 'proposed' && (
                <>
                  {/* Header */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">{t('Supplier')}</span>
                      <select value={draft.supplier_id ?? ''} onChange={(e) => set('supplier_id', e.target.value || null)} className={`${BAR_SELECT} w-full${mark(levelOf('supplier_id'))}`}>
                        <option value="">{draft.supplier_name ? tf('Not matched: {name}', { name: draft.supplier_name }) : t('Pick a supplier')}</option>
                        {suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">{t('Our company')}</span>
                      <select value={draft.company_id ?? ''} onChange={(e) => set('company_id', e.target.value || null)} className={`${BAR_SELECT} w-full${mark(levelOf('company_id'))}`}>
                        <option value="">{t('Pick a company')}</option>
                        {companies.map((c) => <option key={c.company_id} value={c.company_id}>{c.legal_name}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">{t('Quote / PI number')}</span>
                      <input value={draft.doc_number} onChange={(e) => set('doc_number', e.target.value)} className={`${BAR_INPUT} w-full font-mono${mark(levelOf('doc_number'))}`} />
                    </label>
                    {mode === 'po' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">{t('PO number (empty: the PI number)')}</span>
                        <input value={draft.po_number ?? ''} onChange={(e) => set('po_number', e.target.value)} className={`${BAR_INPUT} w-full font-mono`} />
                      </label>
                    )}
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">{t('Date')}</span>
                      <input type="date" value={draft.doc_date} onChange={(e) => set('doc_date', e.target.value)} className={`${BAR_INPUT} w-full${mark(levelOf('doc_date'))}`} />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500">{t('Currency')}</span>
                      <select value={draft.currency} onChange={(e) => { const c = e.target.value; setDraft((d) => (d ? { ...d, currency: c, exchange_rate: c === 'IDR' ? null : d.exchange_rate ?? fx[c] ?? null } : d)); }}
                        className={`${BAR_SELECT} w-full${mark(levelOf('currency'))}`}>
                        {!(STORED_CURRENCIES as readonly string[]).includes(draft.currency) && <option value={draft.currency}>{draft.currency || '—'}</option>}
                        {STORED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                    {mode === 'po' && draft.currency && draft.currency !== 'IDR' && (
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500">{tf('Exchange rate, IDR per {currency}', { currency: draft.currency })}</span>
                        <NumInput label={t('Exchange rate')} value={draft.exchange_rate} onChange={(n) => set('exchange_rate', n)} className={`${BAR_INPUT} w-full${mark(levelOf('exchange_rate'))}`} />
                      </label>
                    )}
                  </div>

                  {/* Lines */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-3 overflow-x-auto">
                    <table className="w-full min-w-[900px] text-[12px]">
                      <thead className="text-slate-500 text-left">
                        <tr>
                          <th className="p-1 w-6">#</th><th className="p-1">{t('Description')}</th><th className="p-1 w-32">{t('Part number')}</th>
                          <th className="p-1 w-44">{t('Catalogue item')}</th><th className="p-1 w-16">{t('Qty')}</th><th className="p-1 w-14">{t('Unit')}</th>
                          <th className="p-1 w-24">{t('Unit price')}</th><th className="p-1 w-20">{t('Discount')}</th><th className="p-1 w-28">{t('Line total')}</th><th className="p-1 w-6" />
                        </tr>
                      </thead>
                      <tbody>
                        {draft.items.map((l, i) => {
                          const p = `items[${i}]`;
                          const calc = computedLineTotal(l);
                          return (
                            <tr key={i} className="align-top">
                              <td className="p-1 pt-2 text-slate-500">{i + 1}</td>
                              <td className="p-1">
                                <input aria-label={t('Description')} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} className={`${CELL}${mark(levelOf(`${p}.description`))}`} />
                                {history[i] && (
                                  <span className={`block text-[10.5px] mt-0.5 ${history[i]!.kind === 'same' ? 'text-amber-300' : history[i]!.kind === 'changed' ? 'text-sky-300' : 'text-slate-500'}`}>
                                    {history[i]!.kind === 'new' ? t('New from this supplier')
                                      : history[i]!.kind === 'same' ? tf('Same price already quoted on {date} ({label})', { date: history[i]!.date ? enteredDay(history[i]!.date as string) : '?', label: history[i]!.label || '—' })
                                        : tf('Quoted at {price} on {date} ({label})', { price: fmt(history[i]!.price), date: history[i]!.date ? enteredDay(history[i]!.date as string) : '?', label: history[i]!.label || '—' })}
                                  </span>
                                )}
                              </td>
                              <td className="p-1"><input aria-label={t('Part number')} value={l.part_number} onChange={(e) => setLine(i, { part_number: e.target.value })} className={`${CELL} font-mono${mark(levelOf(`${p}.part_number`))}`} /></td>
                              <td className="p-1"><ItemPicker comps={comps} value={l.component_id} onPick={(cid) => setLine(i, { component_id: cid })} flag={levelOf(`${p}.component_id`)} /></td>
                              <td className="p-1"><NumInput label={t('Qty')} value={l.qty} onChange={(n) => setLine(i, { qty: n })} className={`${CELL}${mark(levelOf(`${p}.qty`))}`} /></td>
                              <td className="p-1"><input aria-label={t('Unit')} value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} className={CELL} /></td>
                              <td className="p-1"><NumInput label={t('Unit price')} value={l.unit_price} onChange={(n) => setLine(i, { unit_price: n })} className={`${CELL}${mark(levelOf(`${p}.unit_price`))}`} /></td>
                              <td className="p-1"><NumInput label={t('Discount')} value={l.discount} onChange={(n) => setLine(i, { discount: n })} className={`${CELL}${mark(levelOf(`${p}.discount`))}`} /></td>
                              <td className="p-1">
                                <NumInput label={t('Line total')} value={l.line_total} onChange={(n) => setLine(i, { line_total: n })} className={`${CELL}${mark(levelOf(`${p}.line_total`))}`} />
                                {calc != null && l.line_total != null && levelOf(`${p}.line_total`) && <span className="block text-[10px] text-amber-300 text-right">= {fmt(calc)}</span>}
                              </td>
                              <td className="p-1 pt-2"><button type="button" onClick={() => dropLine(i)} aria-label={t('Remove line')} className="text-slate-500 hover:text-red-300">✕</button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <button type="button" onClick={addLine} className={`${ROW_BTN} px-3 mt-2 ${BAR_BTN_OFF}`}>{t('+ Add line')}</button>
                  </div>

                  {/* Totals and terms */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {([['subtotal', 'Subtotal'], ['tax', 'Tax'], ['freight', 'Freight'], ['total', 'Total']] as const).map(([k, label]) => (
                      <label key={k} className="space-y-1">
                        <span className="text-[11px] text-slate-500">{t(label)}</span>
                        <NumInput label={t(label)} value={draft[k]} onChange={(n) => set(k, n)} className={`${BAR_INPUT} w-full${mark(levelOf(k))}`} />
                      </label>
                    ))}
                    {([['payment_terms', 'Payment terms'], ['delivery_terms', 'Delivery terms'], ['validity', 'Validity'], ['notes', 'Notes']] as const).map(([k, label]) => (
                      <label key={k} className="space-y-1 sm:col-span-2">
                        <span className="text-[11px] text-slate-500">{t(label)}</span>
                        <input value={draft[k]} onChange={(e) => set(k, e.target.value)} className={`${BAR_INPUT} w-full${mark(levelOf(k))}`} />
                      </label>
                    ))}
                  </div>

                  {/* Checks */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
                    <p className="text-slate-100 font-semibold">{t('Checks')}</p>
                    <ul className="space-y-0.5 text-[12px]">
                      {checks.filter((c) => c.kind !== 'line').map((c) => (
                        <li key={c.kind} className={c.ok ? 'text-emerald-300' : 'text-amber-300'}>
                          {c.ok ? '✓' : '⚠'} {c.kind === 'subtotal'
                            ? tf('Lines {expected} · subtotal {stated}', { expected: fmt(c.expected), stated: fmt(c.stated) })
                            : tf('Subtotal + tax + freight {expected} · total {stated}', { expected: fmt(c.expected), stated: fmt(c.stated) })}
                        </li>
                      ))}
                      {checks.some((c) => c.kind === 'line') && (
                        <li className={checks.every((c) => c.kind !== 'line' || c.ok) ? 'text-emerald-300' : 'text-amber-300'}>
                          {checks.every((c) => c.kind !== 'line' || c.ok) ? `✓ ${t('Every line total equals qty × price − discount.')}` : `⚠ ${t('Some line totals do not equal qty × price − discount.')}`}
                        </li>
                      )}
                      {liveDups.length === 0 && draft.supplier_id && <li className="text-emerald-300">✓ {t('Not in ICAPROC yet.')}</li>}
                      {liveDups.map((h, i) => <li key={`d${i}`} className="text-amber-300">⚠ {dupSay(h)}</li>)}
                      {flags.filter((f) => !f.field.endsWith('line_total') && f.field !== 'subtotal' && f.field !== 'total').map((f, i) => (
                        <li key={`f${i}`} className={f.level === 'block' ? 'text-red-300' : 'text-amber-300'}>{f.level === 'block' ? '✕' : '⚠'} {say(f)}</li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button type="button" disabled={saving || blocks.length > 0} onClick={() => void save()} className={`${BAR_BTN} px-5 ${BAR_BTN_ON} disabled:opacity-50`}>
                        {saving ? t('Saving…') : mode === 'po' ? t('Save as draft PO') : t('Save as quote')}
                      </button>
                      {existingQuote?.quote_id && (
                        <button type="button" disabled={saving || blocks.length > 0} onClick={() => void save({ use_quote_id: existingQuote.quote_id as string })} className={`${BAR_BTN} px-4 ${BAR_BTN_OFF} disabled:opacity-50`}>
                          {tf('Raise the PO on {label}', { label: existingQuote.label || t('the quote already in ICAPROC') })}
                        </button>
                      )}
                      {blocks.length > 0 && <span className="text-[12px] text-red-300">{tf('Fix {n} marked fields to save.', { n: blocks.length })}</span>}
                      <button type="button" disabled={reading} onClick={() => void readAgain()} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} ml-auto disabled:opacity-50`}>{reading ? t('Reading…') : t('Read again')}</button>
                    </div>
                  </div>
                </>
              )}

              {raw.length > 0 && (
                <details className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4" open={row.status === 'failed'}>
                  <summary className="cursor-pointer text-slate-300">{t('MIRA’s raw answer')}</summary>
                  <pre className="mt-2 max-h-[50vh] overflow-auto whitespace-pre-wrap text-[11.5px] text-slate-400 font-mono">{raw.join('\n\n— — —\n\n')}</pre>
                </details>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
