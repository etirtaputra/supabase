'use client';
/**
 * Tech Specs — where a datasheet becomes data.
 *
 * Spec entry used to live inside the Item Editor as a raw JSON textarea on an
 * expanded row. That asked everyone to be a JSON author to record a number a
 * datasheet states in plain sight, and it buried the job inside a screen about
 * prices and suppliers. It lives here now, on its own, in two modes:
 *
 *   FORM  — one labelled input per declared field, grouped the way a datasheet
 *           reads. The default, because most people entering specs are copying
 *           a PDF, not composing a document.
 *   JSON  — the same object, raw, for whoever would rather paste. Both write
 *           through `conformSpecs`, so neither can produce a shape the other
 *           could not.
 *
 * And COMPARE, which is why the field sets are declared at all: pick two to
 * four items in one category and read them side by side, with the rows that
 * actually differ marked. A comparison is only honest when every column
 * answers the same questions — that is what a per-category field set buys.
 *
 * MARKET INTEL (owner, 2026-12-16: "build an internal tech spec against the
 * competitors and prices … emulate EloShapes's style comparison to rate how
 * similar it is to a certain model"). Competitors' models live in
 * 7.1_market_products with the same declared field set, so they sit in the
 * same list, the same form and the same comparison as our own items, tagged
 * "Competitor". Prices seen for them are 7.0_competitor_prices rows linked by
 * market_product_id. FIND SIMILAR ranks every item in the category by
 * lib/specSimilarity against one chosen model, with how many specs the score
 * rests on. "Fill with MIRA" reads a Tokopedia/Shopee link or pasted page
 * text into the form; a person reviews and saves.
 */
import { Fragment, useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createSupabaseClient } from '@/lib/supabase';
import { fetchAllComponents, fetchAllRows } from '@/lib/fetchAllRows';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/hooks/useT';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { canOpenPath } from '@/constants/navigation';
import BrandMenu from '@/components/ui/BrandMenu';
import { formatCategory as humanize } from '@/lib/formatCategory';
import { fmtInt } from '@/lib/formatters';
import { usePageTitle } from '@/hooks/usePageTitle';
import {
  CATEGORY_SPEC_FIELDS, conformSpecs, specGaps, type Specs,
} from '@/lib/specSchema';
import {
  fieldMeta, fieldsInGroup, groupsFor, isAnswered, displaySpecValue,
} from '@/lib/specFields';
import { buildSpecPrompt } from '@/lib/specPrompt';
import { copyOnly } from '@/lib/whatsappQuote';
import {
  similarityDims, rankSimilar, similarity, dimValue, MIN_COVERAGE,
} from '@/lib/specSimilarity';
import {
  rowState, rowBars, deltaVsRef, cellVsRef, fmtDelta, matchTone, partTone, type RowState,
} from '@/lib/specCompare';
import { MARKET_SOURCES, sourceOfUrl } from '@/lib/marketExtract';

/**
 * One row of the list: our catalogue item, or a competitor's model. Both carry
 * the same fields the screen reads; `kind` says which table saves it.
 * component_id is the row's id either way (3.0 component_id, or 7.1
 * market_product_id), so pickers and the comparison need no second key.
 */
interface Comp {
  component_id: string;
  kind: 'ours' | 'market';
  supplier_model: string;
  internal_description: string | null;
  brand: string | null;
  category: string | null;
  specifications: Specs | null;
  selling_price_idr?: number | null;
  series?: string | null;
  product_url?: string | null;
  datasheet_url?: string | null;
  notes?: string | null;
}

interface MarketRow {
  market_product_id: string; category: string; brand: string; model: string; series: string | null;
  description: string | null; specifications: Specs | null; datasheet_url: string | null;
  product_url: string | null; notes: string | null;
}

interface MPrice {
  competitor_price_id: string;
  market_product_id: string | null;
  unit_price: number;
  currency: string;
  source_type: string | null;
  source_name: string | null;
  source_url: string | null;
  observed_at: string;
}

const descOf = (c: Comp) => c.kind === 'market'
  ? [c.brand, c.supplier_model].filter(Boolean).join(' ')
  : c.internal_description?.trim() || c.supplier_model;

const fromMarket = (m: MarketRow): Comp => ({
  component_id: m.market_product_id, kind: 'market', supplier_model: m.model, internal_description: m.description,
  brand: m.brand, category: m.category, specifications: m.specifications, series: m.series,
  product_url: m.product_url, datasheet_url: m.datasheet_url, notes: m.notes,
});

/** Same fold as the database's market_model_key: case, spaces, - _ . / ignored. */
const modelKey = (brand: string, model: string) =>
  `${brand}|${model}`.toLowerCase().replace(/[\s\-_./]/g, '');

const fmtPrice = (n: number, cur: string) =>
  cur === 'IDR' ? `Rp ${fmtInt(n)}` : `${cur} ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** Marks a competitor's model wherever it sits beside ours. */
function KindTag() {
  return (
    <span className="mr-1.5 align-middle inline-block px-1.5 py-px rounded border border-sky-500/40 bg-sky-500/10 text-sky-300 text-[9.5px] font-semibold uppercase tracking-wide">
      Competitor
    </span>
  );
}

/** One colour language for "how close", in Compare and Find similar alike. */
const TONE_TEXT = { high: 'text-emerald-300', mid: 'text-amber-200', low: 'text-slate-400' } as const;
const TONE_BADGE = {
  high: 'bg-emerald-500/15 text-emerald-300', mid: 'bg-amber-500/15 text-amber-200', low: 'bg-slate-700/60 text-slate-300',
} as const;
const TONE_CHIP = {
  high: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  mid: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  low: 'border-red-500/30 bg-red-500/10 text-red-200',
} as const;

const NEW_ID = 'new';
const today = () => new Date().toISOString().slice(0, 10);

/** The header fields of a competitor model, as the form holds them. */
interface ModelHead { brand: string; model: string; series: string; description: string; product_url: string; datasheet_url: string; notes: string }
const EMPTY_HEAD: ModelHead = { brand: '', model: '', series: '', description: '', product_url: '', datasheet_url: '', notes: '' };

/** A price to add: typed, or read by MIRA from the listing. */
interface PriceDraft { price: string; currency: string; source_type: string; source_name: string; source_url: string; observed: string }
const EMPTY_PRICE = (): PriceDraft => ({ price: '', currency: 'IDR', source_type: 'tokopedia', source_name: '', source_url: '', observed: today() });

/** Categories that have a declared field set — the only ones this page serves. */
const DECLARED = Object.keys(CATEGORY_SPEC_FIELDS);

type Tab = 'entry' | 'compare' | 'similar';
type Scope = 'all' | 'ours' | 'market';

export default function TechSpecsPage() {
  const { t, tf } = useT();
  const supabase = useMemo(() => createSupabaseClient(), []);
  const { user, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const perms = profile ? ROLE_PERMISSIONS[profile.role] : null;
  const canEdit = !!perms?.canEdit;

  const [comps, setComps] = useState<Comp[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2600); };

  const [tab, setTab] = useState<Tab>('entry');
  const [category, setCategory] = useState<string>(DECLARED[0] ?? '');
  const [search, setSearch] = useState('');

  usePageTitle();
  // ?tab=similar|compare and ?category=ups, so other screens can link straight in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tb = q.get('tab');
    if (tb === 'compare' || tb === 'similar' || tb === 'entry') setTab(tb);
    const cat = q.get('category');
    if (cat && DECLARED.includes(cat)) setCategory(cat);
  }, []);
  const [scope, setScope] = useState<Scope>('all');
  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.replace(`/login?next=${encodeURIComponent('/specs')}`); return; }
    if (profile && !canOpenPath(ROLE_PERMISSIONS[profile.role], '/specs')) router.replace('/unauthorized');
  }, [authLoading, user, profile, router]);

  /** Read once; the page edits one item at a time and patches in place. */
  const [prices, setPrices] = useState<MPrice[]>([]);
  const load = useCallback(async () => {
    const [rows, market, seen] = await Promise.all([
      fetchAllComponents<Omit<Comp, 'kind'>>(
        supabase, 'component_id, supplier_model, internal_description, brand, category, specifications, selling_price_idr',
        { activeOnly: true }),
      fetchAllRows<MarketRow>((from, to) => supabase.from('7.1_market_products')
        .select('market_product_id, category, brand, model, series, description, specifications, datasheet_url, product_url, notes')
        .is('archived_at', null).order('created_at').range(from, to)),
      fetchAllRows<MPrice>((from, to) => supabase.from('7.0_competitor_prices')
        .select('competitor_price_id, market_product_id, unit_price, currency, source_type, source_name, source_url, observed_at')
        .not('market_product_id', 'is', null).order('observed_at', { ascending: false }).range(from, to)),
    ]);
    const ours: Comp[] = (rows ?? []).map((r) => ({ ...r, kind: 'ours' as const }));
    const theirs: Comp[] = market.rows.map(fromMarket);
    return () => {
      setComps([...ours, ...theirs]);
      setPrices(seen.rows);
      setLoading(false);
    };
  }, [supabase]);
  useEffect(() => {
    let live = true;
    void load().then((apply) => { if (live) apply(); });
    return () => { live = false; };
  }, [load]);

  const fields = useMemo(
    () => (CATEGORY_SPEC_FIELDS[category as keyof typeof CATEGORY_SPEC_FIELDS] ?? []) as readonly string[],
    [category]);

  const inCategory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return comps
      .filter((c) => (c.category ?? '') === category)
      .filter((c) => scope === 'all' || c.kind === scope)
      .filter((c) => !q || descOf(c).toLowerCase().includes(q) || (c.brand ?? '').toLowerCase().includes(q)
        || (c.series ?? '').toLowerCase().includes(q))
      .sort((a, b) => descOf(a).localeCompare(descOf(b)));
  }, [comps, category, search, scope]);

  /** Specs as the form and table read them: old spellings folded in. */
  const viewOf = useCallback((c: Comp): Specs => conformSpecs(c.category, c.specifications ?? {}), []);

  /** The newest price seen for a competitor model; our selling price for ours. */
  const latestPrice = useCallback((c: Comp): { n: number; cur: string; where: string | null } | null => {
    if (c.kind === 'ours') return c.selling_price_idr ? { n: Number(c.selling_price_idr), cur: 'IDR', where: 'our price' } : null;
    const p = prices.find((x) => x.market_product_id === c.component_id);
    return p ? { n: Number(p.unit_price), cur: p.currency, where: p.source_name || p.source_type } : null;
  }, [prices]);

  /** How many declared fields each item answers — the list's whole ranking. */
  const answeredCount = useCallback(
    (c: Comp) => fields.length - specGaps(c.category, conformSpecs(c.category, c.specifications ?? {})).length,
    [fields]);

  // ── Entry ─────────────────────────────────────────────────────────────────
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<'form' | 'json'>('form');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [json, setJson] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [saving, setSaving] = useState(false);
  /** Brand, model, series and links of a competitor model (not used for ours). */
  const [head, setHead] = useState<ModelHead>(EMPTY_HEAD);
  /** A price waiting to be saved with the model, or added to it. */
  const [priceDraft, setPriceDraft] = useState<PriceDraft>(EMPTY_PRICE());
  /** The model the database said this one duplicates, to open instead. */
  const [dupOf, setDupOf] = useState<string | null>(null);

  const editing = useMemo<Comp | null>(() => {
    if (editingId === NEW_ID) {
      return { component_id: NEW_ID, kind: 'market', supplier_model: head.model, internal_description: null,
        brand: head.brand, category, specifications: {} };
    }
    return comps.find((c) => c.component_id === editingId) ?? null;
  }, [comps, editingId, head.model, head.brand, category]);

  const fillDraft = (category_: string | null, specs_: Specs) => {
    const specs = conformSpecs(category_, specs_);
    const d: Record<string, string> = {};
    for (const [k, v] of Object.entries(specs)) {
      d[k] = Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : String(v);
    }
    setDraft(d);
    setJson(JSON.stringify(specs, null, 2));
    setJsonError('');
  };

  const openItem = useCallback((c: Comp) => {
    fillDraft(c.category, c.specifications ?? {});
    setHead(c.kind === 'market' ? {
      brand: c.brand ?? '', model: c.supplier_model, series: c.series ?? '', description: c.internal_description ?? '',
      product_url: c.product_url ?? '', datasheet_url: c.datasheet_url ?? '', notes: c.notes ?? '',
    } : EMPTY_HEAD);
    setPriceDraft(EMPTY_PRICE());
    setDupOf(null);
    setExtractNote('');
    setEditingId(c.component_id);
    setTab('entry');
  }, []);

  const newCompetitor = () => {
    fillDraft(category, {});
    setHead(EMPTY_HEAD);
    setPriceDraft(EMPTY_PRICE());
    setDupOf(null);
    setExtractNote('');
    setFastUrl(''); setFastText('');
    setMode('form');
    setEditingId(NEW_ID);
  };

  /** Already entered? The database refuses it anyway; this says so while typing. */
  const sameModel = useMemo(() => {
    if (!head.brand.trim() || !head.model.trim()) return null;
    const k = modelKey(head.brand, head.model);
    return comps.find((c) => c.kind === 'market' && c.category === category && c.component_id !== editingId
      && modelKey(c.brand ?? '', c.supplier_model) === k) ?? null;
  }, [head.brand, head.model, comps, category, editingId]);

  /** One draft string back to the value its declared kind calls for. */
  const parseField = (key: string, raw: string): unknown => {
    const s = raw.trim();
    if (s === '') return null;
    const kind = fieldMeta(key).kind;
    if (kind === 'number') { const n = Number(s.replace(/,/g, '')); return Number.isFinite(n) ? n : s; }
    if (kind === 'boolean') return /^(yes|true|y|1)$/i.test(s);
    // Datasheets list certifications with commas or semicolons; both separate.
    if (kind === 'list') return s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    return s;
  };

  /** Save the waiting price against a competitor model. False when refused. */
  const savePrice = async (marketId: string, quiet = false): Promise<boolean> => {
    const n = Number(priceDraft.price.replace(/[^\d.]/g, ''));
    if (!priceDraft.price.trim()) return true;
    if (!Number.isFinite(n) || n <= 0) { flash(t('Enter the price as a number.')); return false; }
    const url = priceDraft.source_url.trim() || null;
    // The same listing at the same price is the same observation.
    const twin = prices.find((p) => p.market_product_id === marketId && Number(p.unit_price) === n
      && (p.source_url ?? null) === url && p.observed_at.slice(0, 10) === priceDraft.observed);
    if (twin) { flash(t('That price is already entered for this model.')); return false; }
    const m = comps.find((c) => c.component_id === marketId);
    const { data, error } = await supabase.from('7.0_competitor_prices').insert({
      market_product_id: marketId,
      competitor_brand: m?.brand ?? head.brand ?? null,
      competitor_model: m?.supplier_model ?? head.model ?? null,
      category,
      unit_price: n,
      currency: priceDraft.currency,
      price_type: 'listed',
      source_type: priceDraft.source_type,
      source_name: priceDraft.source_name.trim() || null,
      source_url: url,
      observed_at: new Date(`${priceDraft.observed}T12:00:00`).toISOString(),
      entered_by: profile?.email ?? null,
    }).select('competitor_price_id, market_product_id, unit_price, currency, source_type, source_name, source_url, observed_at').single();
    if (error) { flash(`${t('Could not save the price')}: ${error.message}`); return false; }
    setPrices((prev) => [data as MPrice, ...prev].sort((a, b) => b.observed_at.localeCompare(a.observed_at)));
    setPriceDraft(EMPTY_PRICE());
    if (!quiet) flash(t('Price added'));
    return true;
  };

  const saveEntry = async () => {
    if (!editing || !canEdit) return;
    let next: Specs;
    if (mode === 'json') {
      try {
        const parsed = JSON.parse(json);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        next = parsed as Specs;
      } catch {
        setJsonError('Specs must be a JSON object: {"key": value, …}');
        return;
      }
    } else {
      next = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, parseField(k, v)]));
    }
    // Both modes land here: whatever was typed, what is STORED is the
    // category's declared shape.
    const conformed = conformSpecs(editing.category, next);
    const answered = Object.values(conformed).filter(isAnswered).length;

    if (editing.kind === 'ours') {
      setSaving(true);
      const { error } = await supabase.from('3.0_components')
        .update({ specifications: conformed }).eq('component_id', editing.component_id);
      setSaving(false);
      if (error) { flash(`Could not save: ${error.message}`); return; }
      setComps((prev) => prev.map((c) => (c.component_id === editing.component_id
        ? { ...c, specifications: conformed } : c)));
      setJson(JSON.stringify(conformed, null, 2));
      setJsonError('');
      flash(`Saved — ${answered} of ${fields.length} fields answered`);
      return;
    }

    // A competitor model: header + specs in 7.1; the database refuses a model
    // already entered (same brand and model, spacing and case aside).
    if (!head.brand.trim() || !head.model.trim()) { flash(t('Enter the brand and the model.')); return; }
    const row = {
      category: editing.category ?? category,
      brand: head.brand.trim(), model: head.model.trim(),
      series: head.series.trim() || null, description: head.description.trim() || null,
      product_url: head.product_url.trim() || null, datasheet_url: head.datasheet_url.trim() || null,
      notes: head.notes.trim() || null, specifications: conformed,
    };
    setSaving(true);
    const isNew = editing.component_id === NEW_ID;
    const res = isNew
      ? await supabase.from('7.1_market_products').insert({ ...row, entered_by: profile?.email ?? null })
        .select('market_product_id, category, brand, model, series, description, specifications, datasheet_url, product_url, notes').single()
      : await supabase.from('7.1_market_products').update(row).eq('market_product_id', editing.component_id)
        .select('market_product_id, category, brand, model, series, description, specifications, datasheet_url, product_url, notes').single();
    if (res.error) {
      setSaving(false);
      if (res.error.message.startsWith('DUPLICATE:')) {
        setDupOf(res.error.details || null);
        flash(res.error.message.replace(/^DUPLICATE:\s*/, ''));
      } else flash(`Could not save: ${res.error.message}`);
      return;
    }
    const saved = fromMarket(res.data as MarketRow);
    setComps((prev) => isNew ? [...prev, saved] : prev.map((c) => (c.component_id === saved.component_id ? saved : c)));
    setEditingId(saved.component_id);
    setJson(JSON.stringify(conformed, null, 2));
    setJsonError('');
    setDupOf(null);
    const priced = priceDraft.price.trim() ? await savePrice(saved.component_id, true) : false;
    setSaving(false);
    flash(`Saved ${saved.brand} ${saved.supplier_model} — ${answered} of ${fields.length} fields${priced ? ', and its price' : ''}`);
  };

  /** Archive a competitor model: gone from lists, prices kept. */
  const archiveModel = async () => {
    if (!editing || editing.kind !== 'market' || editing.component_id === NEW_ID) return;
    if (!window.confirm(`Archive ${descOf(editing)}? It leaves the lists; its prices stay on file.`)) return;
    const { error } = await supabase.from('7.1_market_products')
      .update({ archived_at: new Date().toISOString(), archived_by_email: profile?.email ?? null })
      .eq('market_product_id', editing.component_id);
    if (error) { flash(`Could not archive: ${error.message}`); return; }
    setComps((prev) => prev.filter((c) => c.component_id !== editing.component_id));
    setEditingId(null);
    flash(t('Archived'));
  };

  // ── Fill with MIRA ────────────────────────────────────────────────────────
  const [fastUrl, setFastUrl] = useState('');
  const [fastText, setFastText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractNote, setExtractNote] = useState('');

  const fillWithMira = async () => {
    if (!fastUrl.trim() && !fastText.trim()) { setExtractNote(t('Paste a Tokopedia or Shopee link, or the page text.')); return; }
    setExtracting(true);
    setExtractNote(t('MIRA is reading the listing…'));
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token ?? '';
      const r = await fetch('/api/specs/market-extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ category, url: fastUrl.trim() || null, text: fastText.trim() || null }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) { setExtractNote(out.error ?? t('MIRA could not read it.')); return; }
      const d = out.draft as {
        brand: string | null; model: string | null; series: string | null; description: string | null;
        price: number | null; currency: string | null; seller: string | null; specifications: Specs;
      };
      // Fill blanks; never overwrite what the person already typed.
      setHead((h) => ({
        ...h,
        brand: h.brand || d.brand || '', model: h.model || d.model || '', series: h.series || d.series || '',
        description: h.description || d.description || '', product_url: h.product_url || fastUrl.trim(),
      }));
      setDraft((cur) => {
        const merged = { ...cur };
        for (const [k, v] of Object.entries(d.specifications ?? {})) {
          if (!(merged[k] ?? '').trim()) merged[k] = Array.isArray(v) ? v.join(', ') : String(v);
        }
        return merged;
      });
      setMode('form');
      if (d.price) {
        setPriceDraft((p) => ({
          ...p, price: String(d.price), currency: d.currency ?? p.currency,
          source_type: sourceOfUrl(fastUrl) ?? p.source_type, source_name: d.seller ?? '',
          source_url: fastUrl.trim(),
        }));
      }
      const n = Object.keys(d.specifications ?? {}).length;
      setExtractNote([
        out.note,
        `${t('Filled')}: ${[d.brand, d.model].filter(Boolean).join(' ') || t('no model found')}, ${n} ${t('specs')}${d.price ? `, ${t('price')} ${fmtPrice(d.price, d.currency ?? 'IDR')}` : ''}. ${t('Check it, then save.')}`,
      ].filter(Boolean).join(' '));
    } catch {
      setExtractNote(t('MIRA could not be reached. Try again.'));
    } finally {
      setExtracting(false);
    }
  };

  /**
   * The datasheet prompt for this item (lib/specPrompt): copied for ChatGPT or
   * Claude, and the JSON box opened, which is where the answer is pasted.
   */
  const copyPrompt = async () => {
    if (!editing) return;
    const how = await copyOnly(buildSpecPrompt(editing));
    if (how !== 'copied') { flash(t('Could not copy. Allow clipboard access and try again.')); return; }
    setMode('json');
    flash(t('Prompt copied. Paste it into ChatGPT or Claude with the datasheet, then replace the JSON here with the answer and save.'));
  };

  // ── Compare ───────────────────────────────────────────────────────────────
  const [picked, setPicked] = useState<string[]>([]);
  /** The picker is a drawer, not a wall: open while you are choosing, shut
      once there is a table, so the comparison itself owns the screen. */
  const [pickerOpen, setPickerOpen] = useState(true);
  const togglePick = (id: string) => setPicked((p) =>
    p.includes(id) ? p.filter((x) => x !== id) : p.length >= 4 ? p : [...p, id]);
  useEffect(() => { setPicked([]); setPickerOpen(true); }, [category]);

  const pickedComps = useMemo(
    () => picked.map((id) => comps.find((c) => c.component_id === id)).filter((c): c is Comp => !!c),
    [picked, comps]);

  const [onlyDifferences, setOnlyDifferences] = useState(false);
  /** Most datasheets answer a third of the fields: rows nobody answered are noise. */
  const [hideEmpty, setHideEmpty] = useState(true);

  /** Put two (or more) items side by side, from Find similar or the form. */
  const compareWith = (ids: string[]) => {
    setPicked(ids.slice(0, 4));
    setPickerOpen(false);
    setTab('compare');
  };

  // ── Find similar ──────────────────────────────────────────────────────────
  const [baseId, setBaseId] = useState<string | null>(null);
  const [simScope, setSimScope] = useState<Scope>('all');
  /** Specs the person switched off ("don't count weight"). */
  const [off, setOff] = useState<Set<string>>(new Set());
  /** Up to three results ticked to open in Compare beside the model. */
  const [simPicked, setSimPicked] = useState<string[]>([]);
  useEffect(() => { setBaseId(null); setOff(new Set()); }, [category]);
  useEffect(() => { setSimPicked([]); }, [baseId, category]);
  const base = useMemo(() => comps.find((c) => c.component_id === baseId) ?? null, [comps, baseId]);
  const dims = useMemo(() => similarityDims(category), [category]);

  const ranked = useMemo(() => {
    if (!base) return [];
    const pool = comps.filter((c) => c.category === category && c.component_id !== base.component_id
      && (simScope === 'all' || c.kind === simScope));
    return rankSimilar(category, base.specifications, pool, (c) => c.specifications, off);
  }, [base, comps, category, simScope, off]);

  const findSimilar = (c: Comp) => { setBaseId(c.component_id); setTab('similar'); };

  if (authLoading || !profile) {
    return <div className="min-h-screen bg-chrome flex items-center justify-center"><div className="w-6 h-6 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" /></div>;
  }

  return (
    <div className="min-h-screen bg-chrome text-slate-200 font-sans text-sm">
      <div className="border-b border-slate-800/60 bg-chrome/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1200px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-4 md:px-6 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <BrandMenu wordmarkClass="text-xl md:text-2xl font-extrabold" subtitle="Enter and compare" />
          <Link href="/items/specs"
            title="The backfill workbench: proposes a value for every blank a calculator needs, from the item's own name"
            className="text-xs text-slate-400 hover:text-white px-3 py-1.5 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap">
            Spec readiness →
          </Link>
        </div>
      </div>

      <main className="max-w-[1200px] 2xl:max-w-[1760px] mx-auto px-3 sm:px-4 md:px-6 py-4 sm:py-5 space-y-4">
        <div className="flex items-center gap-5 border-b border-slate-800/80">
          {([['entry', 'Enter Specs'], ['compare', `Compare${picked.length ? ` (${picked.length})` : ''}`], ['similar', 'Find similar']] as [Tab, string][]).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`pb-2.5 -mb-px text-[13px] transition-colors border-b-2 ${tab === k ? 'border-emerald-400 text-white font-bold' : 'border-transparent text-slate-500 hover:text-slate-300 font-medium'}`}>
              {label}
            </button>
          ))}
        </div>

        {/* Category is the frame for BOTH tabs: a field set belongs to a
            category, so entering and comparing are always within one. */}
        <div className="flex flex-wrap items-center gap-2">
          <select value={category} onChange={(e) => { setCategory(e.target.value); setEditingId(null); }}
            className="h-9 px-2.5 bg-slate-800 border border-slate-700 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500/40 text-slate-200 text-[12.5px]">
            {DECLARED.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </select>
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search model or brand…"
            className="w-full sm:w-72 h-9 px-3 bg-slate-800 border border-slate-700 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500/40 text-white text-[13px] placeholder:text-slate-500" />
          {/* Ours, competitors', or both — one list, two sources. */}
          <div className="flex rounded-lg border border-slate-700 overflow-hidden">
            {([['all', 'All'], ['ours', 'Ours'], ['market', 'Competitors']] as [Scope, string][]).map(([k, label]) => (
              <button key={k} onClick={() => setScope(k)}
                className={`h-9 px-2.5 text-[12px] font-medium transition-colors ${scope === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {fmtInt(inCategory.length)} items · {fields.length} fields
          </span>
          {canEdit && (
            <button onClick={() => { newCompetitor(); setTab('entry'); }}
              title="Enter a competitor's model: brand, model, specs and the price you saw. Paste a Tokopedia or Shopee link and MIRA fills it in."
              className="h-9 px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 text-[12.5px] font-semibold whitespace-nowrap">
              {t('+ Competitor model')}
            </button>
          )}
          {!canEdit && (
            <span className="text-[12px] text-amber-300/80 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1">
              Read-only
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-2">{[...Array(4)].map((_, i) => <div key={i} className="h-16 bg-slate-800/40 rounded-xl animate-pulse" />)}</div>
        ) : tab === 'entry' ? (
          <div className="grid grid-cols-1 lg:grid-cols-[22rem_1fr] gap-4 items-start">
            {/* The list, ranked by how much is still missing — the work queue */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 divide-y divide-slate-800/60 max-h-[70vh] overflow-y-auto">
              {inCategory.map((c) => {
                const n = answeredCount(c);
                return (
                  <button key={c.component_id} onClick={() => openItem(c)}
                    className={`w-full text-left px-3 py-2 transition-colors ${editingId === c.component_id ? 'bg-emerald-500/10' : 'hover:bg-white/[0.03]'}`}>
                    <p className="text-[12.5px] text-slate-200 truncate">
                      {c.kind === 'market' && <KindTag />}
                      {descOf(c)}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {tf('{count} answered', { count: `${n} / ${fields.length}` })}
                      {n === 0 && <span className="text-amber-400/80"> · {t('nothing entered')}</span>}
                      {c.kind === 'market' && (() => { const p = latestPrice(c); return p ? <span className="text-slate-400"> · {fmtPrice(p.n, p.cur)}</span> : null; })()}
                    </p>
                  </button>
                );
              })}
              {inCategory.length === 0 && <p className="px-3 py-4 text-xs text-slate-600">No items in this category.</p>}
            </div>

            {!editing ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-500">
                Pick an item to enter its specifications.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-white truncate">
                      {editing.kind === 'market' && <KindTag />}
                      {editing.component_id === NEW_ID ? (descOf(editing) || 'New competitor model') : descOf(editing)}
                    </p>
                    <p className="text-[11px] text-slate-500">{humanize(editing.category ?? '')}</p>
                  </div>
                  {editing.component_id !== NEW_ID && (
                    <button onClick={() => findSimilar(editing)}
                      title="Rank every item in this category by how close its specs are to this one"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white text-[12px] font-medium">
                      {t('Find similar')}
                    </button>
                  )}
                  {canEdit && editing.kind === 'market' && editing.component_id !== NEW_ID && (
                    <button onClick={archiveModel}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-400 hover:text-red-300 text-[12px] font-medium">
                      {t('Archive')}
                    </button>
                  )}
                  {/* Two doors to one room. The form is the default because
                      most entry is copying a PDF; JSON is for a paste. */}
                  <div className="flex rounded-lg border border-slate-700 overflow-hidden">
                    {(['form', 'json'] as const).map((m) => (
                      <button key={m} onClick={() => setMode(m)}
                        className={`px-2.5 py-1.5 text-[12px] font-medium transition-colors ${mode === m ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                        {m === 'form' ? t('Form') : 'JSON'}
                      </button>
                    ))}
                  </div>
                  {canEdit && (
                    <button onClick={copyPrompt}
                      title={t('Copies a prompt for ChatGPT or Claude with the fields of this category, their units and the current values. Paste it with the datasheet PDF.')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white text-[12px] font-medium">
                      {t('Copy AI prompt')}
                    </button>
                  )}
                  <button onClick={saveEntry} disabled={saving || !canEdit}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold disabled:opacity-40">
                    {saving ? t('Saving…') : t('Save')}
                  </button>
                </div>

                {editing.kind === 'market' && (
                  <div className="space-y-3">
                    {/* Fast entry: a listing in, a filled form out. MIRA writes nothing. */}
                    {canEdit && (
                      <div className="rounded-lg border border-sky-500/25 bg-sky-500/[0.04] p-3 space-y-2">
                        <p className="text-[11px] font-semibold text-sky-300">Fill with MIRA from a listing</p>
                        <input value={fastUrl} onChange={(e) => setFastUrl(e.target.value)}
                          placeholder="Tokopedia or Shopee link"
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-sky-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-600" />
                        <textarea value={fastText} onChange={(e) => setFastText(e.target.value)} rows={3}
                          placeholder="Or paste the page text (open the listing, Ctrl+A, Ctrl+C). Marketplaces often block servers, so the text always works."
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-sky-500/50 outline-none text-[12px] text-white placeholder:text-slate-600" />
                        <div className="flex flex-wrap items-center gap-2">
                          <button onClick={fillWithMira} disabled={extracting}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-bold disabled:opacity-40">
                            {extracting ? t('Reading…') : t('Fill with MIRA')}
                          </button>
                          {extractNote && <p className="text-[11px] text-slate-400 flex-1 min-w-[12rem]">{extractNote}</p>}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-3 gap-y-2">
                      {([
                        ['brand', 'Brand', 'APC'], ['model', 'Model', 'SMT1500I'], ['series', 'Series', 'Smart-UPS'],
                        ['description', 'Description', ''], ['product_url', 'Product link', 'https://'], ['datasheet_url', 'Datasheet link', 'https://'],
                      ] as [keyof ModelHead, string, string][]).map(([k, label, ph]) => (
                        <label key={k} className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">{label}{(k === 'brand' || k === 'model') && <span className="text-red-400"> *</span>}</span>
                          <input value={head[k]} onChange={(e) => { setHead((h) => ({ ...h, [k]: e.target.value })); setDupOf(null); }}
                            disabled={!canEdit} placeholder={ph}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-700 disabled:opacity-60" />
                        </label>
                      ))}
                    </div>
                    {(sameModel || dupOf) && (
                      <p className="text-[12px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                        {sameModel ? `${descOf(sameModel)} is already entered.` : 'This model is already entered.'}{' '}
                        <button onClick={() => { const c = sameModel ?? comps.find((x) => x.component_id === dupOf); if (c) openItem(c); }}
                          className="underline hover:text-white">{t('Open it and add the price there')}</button>
                      </p>
                    )}
                  </div>
                )}


                {mode === 'json' ? (
                  <div>
                    <textarea value={json} onChange={(e) => { setJson(e.target.value); setJsonError(''); }}
                      spellCheck={false} rows={26}
                      className="w-full font-mono text-[11.5px] leading-relaxed rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none p-3 text-slate-200" />
                    {jsonError && <p className="mt-1 text-[11px] text-red-400">{jsonError}</p>}
                    <p className="mt-1 text-[11px] text-slate-600">
                      Saved through the same conform as the form: keys the category does not
                      declare are kept, declared keys you leave out come back as null.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupsFor(fields).map((group) => (
                      <div key={group}>
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 mb-1.5">{group}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-3 gap-y-2">
                          {fieldsInGroup(fields, group).map((key) => {
                            const meta = fieldMeta(key);
                            return (
                              <label key={key} className="block">
                                <span className="block text-[11px] text-slate-400 mb-0.5">
                                  {meta.label}
                                  {meta.unit && <span className="text-slate-600"> ({meta.unit})</span>}
                                </span>
                                <input
                                  value={draft[key] ?? ''}
                                  onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                                  disabled={!canEdit}
                                  inputMode={meta.kind === 'number' ? 'decimal' : undefined}
                                  placeholder={meta.hint ?? (meta.kind === 'boolean' ? 'Yes / No' : meta.kind === 'list' ? 'comma, separated' : '')}
                                  title={key}
                                  className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-700 disabled:opacity-60" />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {editing.kind === 'market' && (
                  <div className="space-y-2 border-t border-slate-800/60 pt-3">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Prices seen</p>
                    {editing.component_id !== NEW_ID && (
                      <div className="divide-y divide-slate-800/60 rounded-lg border border-slate-800">
                        {prices.filter((p) => p.market_product_id === editing.component_id).map((p) => (
                          <div key={p.competitor_price_id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2.5 py-1.5 text-[12px]">
                            <span className="font-semibold text-white tabular-nums">{fmtPrice(Number(p.unit_price), p.currency)}</span>
                            <span className="text-slate-400">{[p.source_type, p.source_name].filter(Boolean).join(' · ')}</span>
                            <span className="text-slate-600 tabular-nums">{p.observed_at.slice(0, 10)}</span>
                            {p.source_url && /^https:\/\//.test(p.source_url) && (
                              <a href={p.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-400 hover:text-sky-300">listing ↗</a>
                            )}
                          </div>
                        ))}
                        {!prices.some((p) => p.market_product_id === editing.component_id) && (
                          <p className="px-2.5 py-2 text-[11px] text-slate-600">No price entered yet.</p>
                        )}
                      </div>
                    )}
                    {canEdit && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 items-end">
                        <label className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Price</span>
                          <input value={priceDraft.price} inputMode="decimal" placeholder="1250000"
                            onChange={(e) => setPriceDraft((p) => ({ ...p, price: e.target.value }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-700" />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Currency</span>
                          <select value={priceDraft.currency} onChange={(e) => setPriceDraft((p) => ({ ...p, currency: e.target.value }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 outline-none text-[12.5px] text-white">
                            {['IDR', 'USD', 'CNY'].map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </label>
                        <label className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Seen on</span>
                          <select value={priceDraft.source_type} onChange={(e) => setPriceDraft((p) => ({ ...p, source_type: e.target.value }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 outline-none text-[12.5px] text-white">
                            {MARKET_SOURCES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
                          </select>
                        </label>
                        <label className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Seller</span>
                          <input value={priceDraft.source_name} placeholder="Shop name"
                            onChange={(e) => setPriceDraft((p) => ({ ...p, source_name: e.target.value }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-700" />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Date seen</span>
                          <input type="date" value={priceDraft.observed}
                            onChange={(e) => setPriceDraft((p) => ({ ...p, observed: e.target.value }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 outline-none text-[12.5px] text-white" />
                        </label>
                        {editing.component_id !== NEW_ID ? (
                          <button onClick={() => void savePrice(editing.component_id)} disabled={!priceDraft.price.trim()}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold disabled:opacity-40">
                            {t('Add price')}
                          </button>
                        ) : (
                          <p className="text-[11px] text-slate-500">Saved with the model.</p>
                        )}
                        <label className="block col-span-2 sm:col-span-3 xl:col-span-6">
                          <span className="block text-[11px] text-slate-400 mb-0.5">Listing link</span>
                          <input value={priceDraft.source_url} placeholder="https://"
                            onChange={(e) => setPriceDraft((p) => ({ ...p, source_url: e.target.value, source_type: sourceOfUrl(e.target.value) ?? p.source_type }))}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 outline-none text-[12.5px] text-white placeholder:text-slate-700" />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : tab === 'compare' ? (
          <div className="space-y-3">
            {/* The four slots ARE the table's columns, shown before there is a
                table to show them in — so choosing reads as filling a
                comparison, not as picking from a list of everything. */}
            {(pickedComps.length < 2 || pickerOpen) && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((i) => {
                const c = pickedComps[i];
                if (!c) {
                  return (
                    <button key={`slot-${i}`} onClick={() => setPickerOpen(true)}
                      className="h-14 rounded-xl border border-dashed border-slate-700 text-slate-500 text-[12px] hover:border-emerald-500/50 hover:text-emerald-300 transition-colors">
                      + {t('Add item')}
                    </button>
                  );
                }
                const n = answeredCount(c);
                return (
                  <div key={c.component_id}
                    className="h-14 rounded-xl border border-slate-800 bg-slate-900/60 pl-3 pr-1.5 py-2 flex items-start gap-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-white leading-tight line-clamp-2" title={descOf(c)}>{c.kind === 'market' && <KindTag />}{descOf(c)}</p>
                      <p className="text-[10px] text-slate-500 truncate tabular-nums">
                        {c.brand || '—'} · {n}/{fields.length}
                      </p>
                    </div>
                    <button onClick={() => togglePick(c.component_id)} title="Remove from comparison"
                      className="shrink-0 w-5 h-5 rounded-md text-slate-500 hover:text-white hover:bg-slate-700/70 leading-none text-[13px] transition-colors">
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            )}

            {/* Candidates: one scrollable panel, not the whole category laid
                out as buttons. The category select and search above drive it. */}
            {pickerOpen ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40">
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/60">
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {picked.length} of 4 chosen · {fmtInt(inCategory.length)} to choose from
                    {search.trim() && ' (filtered)'}
                  </p>
                  <div className="flex items-center gap-2">
                    {picked.length > 0 && (
                      <button onClick={() => setPicked([])}
                        className="text-[11px] text-slate-500 hover:text-white transition-colors">{t('Clear')}</button>
                    )}
                    <button onClick={() => setPickerOpen(false)} disabled={picked.length < 2}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11.5px] font-bold disabled:opacity-30 disabled:hover:bg-emerald-600 transition-colors">
                      {t('Compare')}
                    </button>
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto p-1.5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1">
                  {inCategory.map((c) => {
                    const on = picked.includes(c.component_id);
                    const full = !on && picked.length >= 4;
                    return (
                      <button key={c.component_id} disabled={full}
                        onClick={() => {
                          togglePick(c.component_id);
                          // Fourth pick fills the last slot — nothing left to choose.
                          if (!on && picked.length === 3) setPickerOpen(false);
                        }}
                        className={`flex items-center gap-2 text-left px-2 py-1.5 rounded-lg border transition-colors disabled:opacity-30 ${
                          on ? 'bg-emerald-500/10 border-emerald-500/40'
                             : 'bg-transparent border-transparent hover:bg-white/[0.04]'}`}>
                        <span className={`shrink-0 w-3.5 h-3.5 rounded border grid place-items-center text-[9px] leading-none ${
                          on ? 'bg-emerald-500 border-emerald-500 text-slate-900 font-black' : 'border-slate-600'}`}>
                          {on ? '✓' : ''}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-[12px] truncate ${on ? 'text-emerald-200' : 'text-slate-300'}`}>
                            {c.kind === 'market' && <KindTag />}{descOf(c)}
                          </span>
                          <span className="block text-[10px] text-slate-600 tabular-nums">
                            {tf('{count} answered', { count: `${answeredCount(c)}/${fields.length}` })}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                  {inCategory.length === 0 && (
                    <p className="col-span-full px-2 py-4 text-xs text-slate-600">No items match this search.</p>
                  )}
                </div>
              </div>
            ) : pickedComps.length < 2 ? (
              <button onClick={() => setPickerOpen(true)}
                className="text-[12px] text-slate-400 hover:text-white px-2.5 py-1 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors">
                {t('Change items')}
              </button>
            ) : null}

            {pickedComps.length < 2 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-500">
                Pick at least two items above to see them side by side.
              </p>
            ) : (() => {
              const ref = pickedComps[0];
              const refView = viewOf(ref);
              const refPrice = latestPrice(ref);
              const groups = groupsFor(fields).map((group) => {
                const rows = fieldsInGroup(fields, group).map((key) => {
                  const vals = pickedComps.map((c) => viewOf(c)[key]);
                  return { key, vals, state: rowState(vals), bars: rowBars(vals) };
                });
                return { group, rows };
              });
              const all = groups.flatMap((g) => g.rows);
              const nDiff = all.filter((r) => r.state === 'differs').length;
              const nSame = all.filter((r) => r.state === 'same').length;
              const nEmpty = all.filter((r) => r.state === 'empty').length;
              const show = (s: RowState) => (s !== 'empty' || !hideEmpty) && (s === 'differs' || !onlyDifferences);
              const cols = pickedComps.length;
              return (
                <>
                  {/* One line of totals, then the view switches. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <p className="text-[12px] text-slate-400 tabular-nums">
                      <span className="text-amber-200 font-semibold">{nDiff}</span> differ
                      <span className="text-slate-600"> · </span>
                      <span className="text-slate-300 font-semibold">{nSame}</span> the same
                      <span className="text-slate-600"> · </span>
                      <span className="text-slate-500">{nEmpty} empty for all</span>
                    </p>
                    <div className="flex rounded-lg border border-slate-700 overflow-hidden">
                      {([[false, 'All specs'], [true, 'Only differences']] as [boolean, string][]).map(([k, label]) => (
                        <button key={label} onClick={() => setOnlyDifferences(k)}
                          className={`h-8 px-2.5 text-[12px] font-medium transition-colors ${onlyDifferences === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                          {t(label)}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex items-center gap-2 text-[12px] text-slate-400">
                      <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)}
                        className="accent-emerald-500" />
                      {t('Hide empty rows')}
                    </label>
                    <button onClick={() => setPickerOpen(true)}
                      className="ml-auto text-[12px] text-slate-400 hover:text-white px-2.5 py-1 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors">
                      {t('Change items')}
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-xs border-collapse table-fixed" style={{ minWidth: `${11 + cols * 13}rem` }}>
                      <colgroup>
                        <col style={{ width: '11rem' }} />
                        {pickedComps.map((c) => <col key={c.component_id} />)}
                      </colgroup>
                      <thead>
                        {/* Each column is a card: what it is, what it costs, how close it is to the first. */}
                        <tr className="bg-slate-900 align-top">
                          <th className="sticky left-0 z-10 bg-slate-900 text-left px-3 py-3 font-normal">
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{humanize(category)}</p>
                            <p className="mt-1 text-[10.5px] leading-snug text-slate-500">First column is the reference. The others show the change against it.</p>
                          </th>
                          {pickedComps.map((c, i) => {
                            const p = latestPrice(c);
                            const gap = i > 0 && p && refPrice && p.cur === refPrice.cur && refPrice.n > 0 ? (p.n - refPrice.n) / refPrice.n : null;
                            const sim = i > 0 && dims.length ? similarity(category, ref.specifications, c.specifications) : null;
                            const pct = sim && sim.used ? Math.round(sim.score) : null;
                            return (
                              <th key={c.component_id} className={`text-left px-3 py-3 font-normal border-l border-slate-800 ${i === 0 ? 'bg-emerald-500/[0.06]' : ''}`}>
                                <div className="flex items-start gap-1">
                                  <span className={`text-[9.5px] font-semibold uppercase tracking-wide ${i === 0 ? 'text-emerald-300' : 'text-slate-500'}`}>
                                    {i === 0 ? t('Reference') : c.kind === 'market' ? t('Competitor') : t('Ours')}
                                    {i === 0 && c.kind === 'market' && ` · ${t('Competitor')}`}
                                  </span>
                                  <button onClick={() => togglePick(c.component_id)} title={t('Remove from comparison')}
                                    className="ml-auto -mt-1 w-5 h-5 rounded-md text-slate-500 hover:text-white hover:bg-slate-700/70 leading-none text-[13px]">×</button>
                                </div>
                                <button onClick={() => openItem(c)} title={descOf(c)}
                                  className="mt-0.5 block text-left text-[12.5px] font-semibold text-white leading-snug line-clamp-2 hover:underline">
                                  {descOf(c)}
                                </button>
                                <p className="mt-1.5 text-[14px] font-bold text-white tabular-nums">
                                  {p ? fmtPrice(p.n, p.cur) : <span className="text-[11px] font-normal text-slate-600">{t('no price')}</span>}
                                </p>
                                {p?.where && <p className="text-[10px] text-slate-500 truncate">{p.where}</p>}
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-h-[1.25rem]">
                                  {pct !== null && (
                                    <span className={`px-1.5 py-px rounded-md text-[11px] font-bold tabular-nums ${TONE_BADGE[matchTone(pct)]}`}
                                      title={tf('Based on {count} specs', { count: `${sim!.used}/${sim!.of}` })}>
                                      {pct}% {t('match')}
                                    </span>
                                  )}
                                  {gap !== null && (
                                    <span className={`text-[10.5px] tabular-nums ${gap > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                                      {fmtDelta(gap)} {t('price')}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-2 flex gap-1.5">
                                  {i > 0 && (
                                    <button onClick={() => setPicked((ids) => [c.component_id, ...ids.filter((x) => x !== c.component_id)])}
                                      className="px-2 py-0.5 rounded-md border border-slate-700 text-[10.5px] text-slate-400 hover:text-white hover:bg-slate-800">
                                      {t('Make reference')}
                                    </button>
                                  )}
                                  <button onClick={() => findSimilar(c)}
                                    className="px-2 py-0.5 rounded-md border border-slate-700 text-[10.5px] text-slate-400 hover:text-white hover:bg-slate-800">
                                    {t('Find similar')}
                                  </button>
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {groups.map(({ group, rows }) => {
                          const shown = rows.filter((r) => show(r.state));
                          if (shown.length === 0) return null;
                          const differ = rows.filter((r) => r.state === 'differs').length;
                          return (
                            <Fragment key={group}>
                              <tr className="bg-slate-900/70 border-t border-slate-800">
                                <td className="sticky left-0 z-10 bg-slate-900 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                                  {group}
                                </td>
                                <td colSpan={cols} className="px-3 py-1.5 text-[10px] text-slate-500 tabular-nums">
                                  {differ > 0 ? tf('{count} differ', { count: differ }) : t('all the same')}
                                </td>
                              </tr>
                              {shown.map(({ key, vals, state, bars }) => {
                                const meta = fieldMeta(key);
                                return (
                                  <tr key={key} className="border-t border-slate-800/50 hover:bg-white/[0.02]">
                                    <td className="sticky left-0 z-10 bg-chrome px-3 py-1.5 text-slate-400 align-top">
                                      {meta.label}
                                      {meta.unit && <span className="text-slate-600"> ({meta.unit})</span>}
                                    </td>
                                    {vals.map((v, i) => {
                                      const how = cellVsRef(i === 0, refView[key], v);
                                      const d = how === 'other' ? deltaVsRef(refView[key], v) : null;
                                      return (
                                        <td key={pickedComps[i].component_id}
                                          className={`px-3 py-1.5 align-top tabular-nums border-l border-slate-800/60 ${i === 0 ? 'bg-emerald-500/[0.04]' : ''}`}>
                                          <span className={
                                            how === 'blank' || !isAnswered(v) ? 'text-slate-700'
                                              : how === 'same' ? 'text-slate-500'
                                              : how === 'ref' ? (state === 'differs' ? 'text-white font-semibold' : 'text-slate-300')
                                              : 'text-amber-200 font-semibold'}>
                                            {displaySpecValue(v)}
                                          </span>
                                          {d !== null && Math.abs(d) >= 0.005 && (
                                            <span className="ml-1.5 text-[10px] text-sky-300 font-semibold">{fmtDelta(d)}</span>
                                          )}
                                          {bars[i] !== null && (
                                            <span className="mt-1 block h-1 rounded-full bg-slate-800 overflow-hidden">
                                              <span className={`block h-full rounded-full ${i === 0 ? 'bg-emerald-500/70' : 'bg-slate-500/70'}`}
                                                style={{ width: `${Math.max(4, bars[i]! * 100)}%` }} />
                                            </span>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[10.5px] text-slate-600">
                    Amber: not the same as the reference. Blue %: more or less than the reference. Grey: the same. Bars compare plain numbers in one row.
                  </p>
                </>
              );
            })()}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Pick the model to measure against: the search box above filters this list. */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-slate-400">Similar to</span>
                <select value={baseId ?? ''} onChange={(e) => setBaseId(e.target.value || null)}
                  className="h-9 px-2.5 bg-slate-800 border border-slate-700 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500/40 text-slate-200 text-[12.5px] max-w-full sm:max-w-md">
                  <option value="">Pick a model…</option>
                  {inCategory.map((c) => (
                    <option key={c.component_id} value={c.component_id}>
                      {c.kind === 'market' ? 'Competitor · ' : ''}{descOf(c)}
                    </option>
                  ))}
                </select>
                <span className="text-[12px] text-slate-400 ml-2">Rank</span>
                <div className="flex rounded-lg border border-slate-700 overflow-hidden">
                  {([['all', 'All'], ['ours', 'Ours'], ['market', 'Competitors']] as [Scope, string][]).map(([k, label]) => (
                    <button key={k} onClick={() => setSimScope(k)}
                      className={`h-9 px-2.5 text-[12px] font-medium transition-colors ${simScope === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {dims.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 mr-1">What counts (tap to switch off):</span>
                  {dims.map((d) => {
                    const on = !off.has(d.key);
                    return (
                      <button key={d.key} onClick={() => setOff((s) => { const n = new Set(s); if (n.has(d.key)) n.delete(d.key); else n.add(d.key); return n; })}
                        title={`Weight ${d.weight}`}
                        className={`px-2 py-0.5 rounded-full border text-[11px] transition-colors ${on ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 text-slate-600 line-through'}`}>
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[12px] text-slate-500">This category has no similarity rules yet.</p>
              )}
            </div>

            {!base ? (
              <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-500">
                Pick a model to see which items are closest to it, ours and competitors&apos;.
              </p>
            ) : (
              <>
                {/* The model everything is measured against, with the specs that count. */}
                {(() => {
                  const bp = latestPrice(base);
                  const bv = viewOf(base);
                  return (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.05] p-3 sm:p-4">
                      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
                            {t('Measured against')}{base.kind === 'market' && ` · ${t('Competitor')}`}
                          </p>
                          <button onClick={() => openItem(base)} className="text-left text-[15px] font-bold text-white hover:underline">
                            {descOf(base)}
                          </button>
                        </div>
                        <p className="text-[15px] font-bold text-white tabular-nums">
                          {bp ? fmtPrice(bp.n, bp.cur) : <span className="text-[12px] font-normal text-slate-500">{t('no price')}</span>}
                        </p>
                      </div>
                      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-2">
                        {dims.filter((d) => !off.has(d.key)).map((d) => {
                          const raw = dimValue(bv, d);
                          const v = (d.norm && d.norm(raw)) || raw;
                          return (
                            <div key={d.key} className="min-w-0">
                              <p className="text-[10px] text-slate-500 truncate">{d.label}</p>
                              <p className={`text-[12px] truncate tabular-nums ${isAnswered(v) ? 'text-slate-200' : 'text-slate-700'}`} title={displaySpecValue(v)}>
                                {displaySpecValue(v)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {ranked.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-500">Nothing else in this category to compare with.</p>
                ) : (
                  <div className="space-y-2">
                    {simPicked.length > 0 && (
                      <div className="sticky top-[4.5rem] z-20 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-slate-900/95 backdrop-blur px-3 py-2">
                        <p className="text-[12px] text-slate-300 tabular-nums">{tf('{count} picked', { count: simPicked.length })}</p>
                        <button onClick={() => setSimPicked([])} className="text-[11px] text-slate-500 hover:text-white">{t('Clear')}</button>
                        <button onClick={() => { compareWith([base.component_id, ...simPicked]); setSimPicked([]); }}
                          className="ml-auto px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold">
                          {t('Compare with this model')}
                        </button>
                      </div>
                    )}
                    {ranked.map(({ item: c, sim }, i) => {
                      const thin = sim.coverage < MIN_COVERAGE;
                      const firstThin = thin && (i === 0 || ranked[i - 1].sim.coverage >= MIN_COVERAGE);
                      const pct = Math.round(sim.score);
                      const p = latestPrice(c);
                      const bp = latestPrice(base);
                      const gap = p && bp && p.cur === bp.cur && bp.n > 0 ? (p.n - bp.n) / bp.n : null;
                      const scored = new Map(sim.parts.map((x) => [x.key, x]));
                      const on = simPicked.includes(c.component_id);
                      return (
                        <Fragment key={c.component_id}>
                          {firstThin && (
                            <p className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                              Too few specs entered to judge
                            </p>
                          )}
                          <div className={`rounded-xl border bg-slate-900/40 p-3 flex gap-3 ${on ? 'border-emerald-500/50' : 'border-slate-800'} ${thin ? 'opacity-60' : ''}`}>
                            {/* The score is the headline, so it gets the left edge to itself. */}
                            <div className="w-16 shrink-0 text-center">
                              <p className={`text-[22px] leading-none font-extrabold tabular-nums ${TONE_TEXT[matchTone(pct)]}`}>
                                {sim.used ? `${pct}%` : '—'}
                              </p>
                              <p className="mt-1 text-[9.5px] text-slate-500 uppercase tracking-wide">{t('match')}</p>
                              <p className="mt-0.5 text-[9.5px] text-slate-600 tabular-nums">{sim.used}/{sim.of} {t('specs')}</p>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                                <button onClick={() => openItem(c)} className="min-w-0 flex-1 text-left text-[13px] font-semibold text-white hover:underline">
                                  {c.kind === 'market' && <KindTag />}{descOf(c)}
                                </button>
                                <div className="text-right shrink-0">
                                  {p ? (
                                    <p className="text-[13px] font-semibold text-slate-100 tabular-nums">
                                      {fmtPrice(p.n, p.cur)}
                                      {gap !== null && (
                                        <span className={`ml-1.5 text-[11px] ${gap > 0 ? 'text-red-300' : 'text-emerald-300'}`}>{fmtDelta(gap)}</span>
                                      )}
                                    </p>
                                  ) : <p className="text-[11px] text-slate-600">{t('no price')}</p>}
                                </div>
                              </div>
                              {/* Every spec that counts, coloured by how close it is to the model above. */}
                              <div className="mt-2 flex flex-wrap gap-1">
                                {dims.filter((d) => !off.has(d.key)).map((d) => {
                                  const part = scored.get(d.key);
                                  if (!part) {
                                    return (
                                      <span key={d.key} className="px-1.5 py-0.5 rounded-md border border-slate-800 text-[10.5px] text-slate-600">
                                        {d.label} —
                                      </span>
                                    );
                                  }
                                  return (
                                    <span key={d.key}
                                      title={`${d.label}: ${displaySpecValue(part.b)} (this model: ${displaySpecValue(part.a)}) · ${Math.round(part.score * 100)}%`}
                                      className={`px-1.5 py-0.5 rounded-md border text-[10.5px] tabular-nums ${TONE_CHIP[partTone(part.score)]}`}>
                                      <span className="opacity-70">{d.label}</span> {displaySpecValue(part.b)}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="shrink-0 flex flex-col items-end gap-1.5">
                              <button onClick={() => compareWith([base.component_id, c.component_id])}
                                className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white text-[11.5px] font-medium">
                                {t('Compare')}
                              </button>
                              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-500 cursor-pointer">
                                <input type="checkbox" checked={on} disabled={!on && simPicked.length >= 3}
                                  onChange={() => setSimPicked((s) => on ? s.filter((x) => x !== c.component_id) : [...s, c.component_id])}
                                  className="accent-emerald-500" />
                                {t('Pick')}
                              </label>
                            </div>
                          </div>
                        </Fragment>
                      );
                    })}
                    <p className="text-[10.5px] text-slate-600">
                      Green: same or very close. Amber: close. Red: far apart. Grey: not entered on one side.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>


      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
