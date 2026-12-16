'use client';
/**
 * BOM Calculator (beta) — one calculation.
 *
 * Every input lives in one document (lib/bomCalc BomCalcDoc); every quantity,
 * price, total and check is recomputed from it on each keystroke. The tabs
 * follow the workbook the engineers know — strings, DC cable, AC cable, the
 * priced BOM — but nothing is linked by hand: a BOM row that reads "PV cable
 * 6 mm²" reads the calculation, not a cell someone remembered to point at.
 *
 * Saves to 10.6_bom_calcs. The EPC proposals are written only by Create /
 * Update proposal (components/bomCalc/ProposalButton), after the user has
 * seen what will change.
 */
import React, { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createSupabaseClient } from '@/lib/supabase';
import { selectAll } from '@/lib/fetchAllRows';
import { useProposalsGate } from '@/hooks/useProposalsGate';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useT } from '@/hooks/useT';
import { useSupabaseData } from '@/hooks/useSupabaseData';
import { useSettings } from '@/hooks/useSettings';
import { fmtRp } from '@/lib/formatters';
import { isOfferable } from '@/lib/itemVisibility';
import { computeTUCMap, pickCost, fxFromHistory } from '@/lib/computeTUC';
import { useEpcCostBase } from '@/hooks/useEpcCostBase';
import { deriveExchangeRates } from '@/lib/exchangeRates';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON } from '@/constants/controls';
import { computeBomCalc, linkOptions, type BomCalcDoc, type BomRow, type AcSegment, type RoofRun, type InverterGroup } from '@/lib/bomCalc';
import { moduleFromSpecs, inverterFromSpecs, cableFromSpecs, cableAmpacity, type CableCatalogue, type Laying } from '@/lib/bomCalc/specs';
import { sameValue, catalogueChanges, refreshFromCatalogue, MODULE_FIELDS, INVERTER_FIELDS } from '@/lib/bomCalc/catalogue';
import { cableTypeFromName } from '@/lib/bomCalc/cables';
import { segmentCatalogue, segmentR20 } from '@/lib/bomCalc/ac';
import { pvR20, pvAmpacity, type ModuleSpec, type InverterSpec, type PvSize } from '@/lib/bomCalc/dc';
import { CatNum, StringsPerMpptField, CatalogueSelect, Readiness, CatalogueChanged, SourceTag, type CatRef } from '@/components/bomCalc/CatalogueBits';
import { CABLE_TYPES, AC_SIZES_MM2, type CableType } from '@/lib/bomCalc/cables';
import { bomExportHtml } from '@/lib/bomCalc/exportHtml';
import { explainKey, usageByKey } from '@/lib/bomCalc/links';
import { STEPS, SECTION_STEP, placeChecks, stepStates, issueKey, issueSpot, type Issue, type Section, type StepId, type StepLink } from '@/lib/bomCalc/steps';
import { suggestFixes, fixTarget, type Fix, type FixTarget } from '@/lib/bomCalc/fixes';
import { NumField, TextField, Labeled, Card, CELL, SMALL_BTN, DEL_BTN, GRID_TABLE, AtField, DupBtn, COL_NUM, COL_SHORT, COL_PICK, COL_NAME, COL_TEXT, COL_ACT, GRID_HEAD, GRID_ROW, FORM_ROW, Caps } from '@/components/bomCalc/Fields';
import { dupAfter } from '@/lib/bomCalc/duplicate';
import { TAB_LABEL, fmtN, UsedBy, LinkLines } from '@/components/bomCalc/LinkBits';
import { RacewayTab } from '@/components/bomCalc/RacewayTab';
import { CivilTab } from '@/components/bomCalc/CivilTab';
import { MountingTab } from '@/components/bomCalc/MountingTab';
import { WorksTab } from '@/components/bomCalc/WorksTab';
import { DeleteCalc } from '@/components/bomCalc/DeleteCalc';
import { ProposalButton } from '@/components/bomCalc/ProposalButton';
import { StepRail } from '@/components/bomCalc/StepRail';
import { IssuesPanel, IssuesDrawer, ToFixButton } from '@/components/bomCalc/IssuesPanel';
import { SingleLine, toneOf, DOT } from '@/components/bomCalc/SingleLine';
import { FixChips, FixPreview } from '@/components/bomCalc/FixChip';
import { ReviewStep } from '@/components/bomCalc/ReviewStep';
import { BomTable } from '@/components/bomCalc/BomTable';
import { SuggestContext } from '@/components/bomCalc/Suggest';
import { useBomSuggestions } from '@/hooks/useBomSuggestions';
import DocumentPresence from '@/components/ui/DocumentPresence';
import type { ProposalLink } from '@/lib/bomCalc/proposal';
import { ParamsTab } from '@/components/bomCalc/ParamsTab';
import { PvsystTab } from '@/components/bomCalc/PvsystTab';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { catLabel } from '@/lib/bomCalc/scenarios';
import { applyIssueMarks, worstLevel, type IssueMarkLevel } from '@/lib/bomCalc/issueMarks';
import { PvsystImport } from '@/components/ui/PvsystImport';
import type { Component } from '@/types/database';

interface SpecItem { component_id: string; supplier_model: string; internal_description: string | null; category: string; specifications: Record<string, unknown> | null }

/** Results that must land in a BOM row (the same list unusedKeys checks). */
const MUST_USE = /^(pv\.modules|dc\.(cable|connectors)\.\d+|ac\.seg\.[^.]+\.(phase|pe)|rw\.(tray\.m|conduit|glands|labels|ties|clips)|civil\.(walkway\.m|lifeline\.m|pipe\.m|pump|pits)|om\.[^.]+\.perYear|works\.[^.]+\.cost)$/;

let uid = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

/** The edge on a field with an open problem (data-issue-level, set by the page). A table row gets a tint instead. */
const ISSUE_EDGES = [
  '[&_[data-issue-level=error]:not(tr)]:ring-1 [&_[data-issue-level=error]:not(tr)]:ring-red-500/70',
  '[&_[data-issue-level=warn]:not(tr)]:ring-1 [&_[data-issue-level=warn]:not(tr)]:ring-amber-400/60',
  '[&_tr[data-issue-level=error]>td]:shadow-[inset_0_0_0_999px_rgba(239,68,68,0.07)] [&_tr[data-issue-level=warn]>td]:shadow-[inset_0_0_0_999px_rgba(245,158,11,0.06)]',
  // The row or small box that holds it gets a light tint of the same colour, never the
  // whole card (owner, 2026-12-15: "just focus on the specific row"; lib/bomCalc/issueMarks.ts).
  // A row's cells take the tint as an inset shade, so a sticky first cell keeps its own background.
  '[&_tr[data-issue-box-level=error]>td]:shadow-[inset_0_0_0_999px_rgba(239,68,68,0.07)]',
  '[&_tr[data-issue-box-level=warn]>td]:shadow-[inset_0_0_0_999px_rgba(245,158,11,0.06)]',
  '[&_[data-issue-box-level=error]:not(tr)]:bg-red-500/[0.05] [&_[data-issue-box-level=error]:not(tr)]:border-red-500/30',
  '[&_[data-issue-box-level=warn]:not(tr)]:bg-amber-500/[0.05] [&_[data-issue-box-level=warn]:not(tr)]:border-amber-400/30',
].join(' ');

const RING = ['ring-2', 'ring-sky-400', 'ring-offset-2', 'ring-offset-slate-950', 'rounded-md'];
/** Scroll to one line of the calculator and light up the field to check in it: a ring for a
 *  few seconds and the focus in its input, so the engineer sees where to type. Without a
 *  matching field the whole line lights up. */
function lightUp(anchor: string, field?: string) {
  const el = spotElement(anchor, field);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add(...RING);
  setTimeout(() => el.classList.remove(...RING), 2600);
  const input = el.matches('input, select, textarea') ? el : el.querySelector<HTMLElement>('input, select, textarea');
  input?.focus({ preventScroll: true });
}

/** The element of one line of the calculator, or of the field to check inside it. */
function spotElement(anchor: string, field?: string): HTMLElement | null {
  const box = document.getElementById(anchor);
  const sel = field ? `[data-field="${CSS.escape(field)}"]` : null;
  return (sel && (box?.querySelector<HTMLElement>(sel) ?? document.querySelector<HTMLElement>(sel))) || box;
}

/** The input a check's edge goes on: the field's own input when it has one, else the field or the line.
 *  Section anchors are empty markers, so a check that only names its section gets no edge. */
function markElement(anchor: string | undefined, field?: string): HTMLElement | null {
  if (!anchor) return null;
  const el = spotElement(anchor, field);
  if (!el || (el.id === anchor && anchor.startsWith('sec-'))) return null;
  if (el.matches('input, select, textarea, tr')) return el;
  return el.querySelector<HTMLElement>('input, select, textarea') ?? el;
}

/** The To fix drawer leaves the page beside it from this width; below it the drawer covers the page. */
const WIDE = '(min-width: 1024px)';
const isWide = () => typeof window !== 'undefined' && window.matchMedia(WIDE).matches;

export default function BomCalcEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { ready, user, profile } = useProposalsGate('/proposals/bom');
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const router = useRouter();

  const [title, setTitle] = useState('');
  usePageTitle(title || undefined);
  const [doc, setDoc] = useState<BomCalcDoc | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // The six steps (lib/bomCalc/steps). Each shows its sections one under the other.
  const [step, setStep] = useState<StepId>('project');
  const show = (sec: Section) => SECTION_STEP[sec] === step;
  const [flash, setFlash] = useState<string | null>(null);
  /** Open the step that holds a section and bring it, or one line in it, into view.
   *  With `field`, the input to check inside that line gets a ring and the focus. */
  const goSection = (sec: Section, anchor?: string, field?: string) => {
    setStep(SECTION_STEP[sec]);
    setFlash(anchor ?? null);
    setTimeout(() => {
      if (anchor) { lightUp(anchor, field); return; }
      document.getElementById(`sec-${sec}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  // ── Load ──
  useEffect(() => {
    if (!ready || !id) return;
    let alive = true;
    supabase.from('10.6_bom_calcs').select('title, doc, updated_at').eq('calc_id', id).maybeSingle()
      .then(({ data, error: e }) => {
        if (!alive) return;
        if (e) { setError(e.message); return; }
        if (!data) { setNotFound(true); return; }
        setTitle(data.title ?? ''); setDoc(data.doc as BomCalcDoc); setSavedAt(data.updated_at);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, id]);

  // Catalogue modules, inverters and cables with their specs (model first: the pick fills the parameters).
  const [specItems, setSpecItems] = useState<SpecItem[]>([]);
  useEffect(() => {
    if (!ready) return;
    selectAll<SpecItem>((f, to) => supabase.from('3.0_components')
      .select('component_id, supplier_model, internal_description, category, specifications')
      .in('category', ['pv_module', 'on_grid_inverter', 'pv_cable', 'ac_cable']).is('archived_at', null).order('component_id').range(f, to))
      .then(({ data }) => setSpecItems(data ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Catalogue + cost history for pricing rows — the same cost rule as the EPC proposals.
  const { data: catalog } = useSupabaseData();
  const { epcCostBufferPct, bomDefaults, bomMountingSets } = useSettings();
  const tucMap = useMemo(() => computeTUCMap(catalog.pos, catalog.poItems, catalog.poCosts), [catalog.pos, catalog.poItems, catalog.poCosts]);
  const fx = useMemo(() => fxFromHistory(catalog.pos, deriveExchangeRates(catalog.pos, catalog.poItems, catalog.poCosts, catalog.quotes), catalog.fxBenchmarks),
    [catalog.pos, catalog.poItems, catalog.poCosts, catalog.quotes, catalog.fxBenchmarks]);
  const offerable = useMemo(() => (catalog.components as Component[]).filter(isOfferable), [catalog.components]);
  // The engineer's half comes from /api/epc/costs, redacted to Std Cost (hooks/useEpcCostBase).
  const { baseFor: epcBaseFor } = useEpcCostBase({
    role: profile?.role, components: catalog.components, tucMap,
    quotes: catalog.quotes, quoteItems: catalog.quoteItems, fx, globalBufferPct: epcCostBufferPct,
  });
  const costFor = useCallback((componentId: string) => pickCost(epcBaseFor(componentId)), [epcBaseFor]);

  const res = useMemo(() => (doc ? computeBomCalc(doc) : null), [doc]);
  const links = useMemo(() => (doc && res ? linkOptions(doc, res) : []), [doc, res]);
  // Both directions of every link: a key's explanation, and the BOM rows that read it.
  const usage = useMemo(() => usageByKey(doc?.rows ?? []), [doc]);
  const explain = useCallback((key: string) => (doc && res ? explainKey(doc, res.values, res.dc, res.ac, key, res.raceway, res.civil, res.works, res.mounting) : null), [doc, res]);
  // Where each open check belongs, and the changes that would clear it or
  // save money (lib/bomCalc/steps, lib/bomCalc/fixes). The fixes try every
  // candidate size through the whole calculation, so they run on a deferred
  // copy and never slow the typing.
  const issues = useMemo(() => (doc && res ? placeChecks(doc, res) : []), [doc, res]);
  // What was typed before, offered under every free-text field (lib/bomCalc/suggest).
  const suggestions = useBomSuggestions(ready, profile?.role, id ?? null, doc);
  const states = useMemo(() => stepStates(issues), [issues]);
  const rowProblems = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of issues) if (i.rowId && !m.has(i.rowId)) m.set(i.rowId, i.message);
    return m;
  }, [issues]);
  const acCables = useMemo(() => specItems.filter((s) => s.category === 'ac_cable').map((s) => cableFromSpecs(s.component_id, s.supplier_model, s.specifications)), [specItems]);
  // Catalogue inverters a string fix may offer in place of one that does not fit (lib/bomCalc/fixes).
  const invCatalogue = useMemo(() => specItems.filter((s) => s.category === 'on_grid_inverter')
    .map((s) => ({ componentId: s.component_id, model: s.supplier_model, spec: inverterFromSpecs(s.supplier_model, s.specifications) }))
    .filter((x) => x.spec.acKw > 0), [specItems]);
  const lazyDoc = useDeferredValue(doc);
  const fixes = useMemo(() => {
    if (!lazyDoc) return [];
    try { return suggestFixes(lazyDoc, computeBomCalc(lazyDoc), { acCables, inverters: invCatalogue }); } catch { return []; }
  }, [lazyDoc, acCables, invCatalogue]);
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const goToRow = (rowId: string) => {
    setStep('bom'); setFocusRow(rowId);
    setTimeout(() => lightUp(`row-${rowId}`), 80);
  };
  // The To fix drawer, the resize chip whose preview is open, and the roof lit
  // up between the single line and the string-cable table.
  const [drawer, setDrawer] = useState(false);
  // The frozen summary strip: its height goes to --sum-h on the page wrapper, so the
  // sticky step menu and every scroll-mt jump target stop below it.
  const [sumEl, sumRef] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const host = sumEl?.parentElement;
    if (!sumEl || !host) return;
    const set = () => host.style.setProperty('--sum-h', `${Math.ceil(sumEl.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(sumEl);
    return () => { ro.disconnect(); host.style.removeProperty('--sum-h'); };
  }, [sumEl]);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const [openFix, setOpenFix] = useState<string | null>(null);
  const [hotRoof, setHotRoof] = useState<string | null>(null);
  /** Fixes and resize ideas that change one roof, segment or tray. */
  const fixesOn = (kind: FixTarget['kind'], partId: string) =>
    fixes.filter((f) => { const tg = fixTarget(f); return tg?.kind === kind && tg.id === partId; });
  /** Go to the row a fix sits on and open its preview there. */
  const goFix = (f: Fix) => {
    const tg = fixTarget(f);
    if (!tg) return;
    if (!isWide()) setDrawer(false);
    setOpenFix(f.id);
    if (tg.kind === 'roof') goSection('dc', `roof-${tg.id}`);
    else if (tg.kind === 'seg') goSection('ac', `seg-${tg.id}`);
    else goSection('raceway', `tray-${tg.id}`);
  };
  /** BOM rows that take a segment's cable, directly or through the per-cable total. */
  const segUsage = (segId: string, part: 'phase' | 'pe', cable: string | null) =>
    [...(usage.get(`ac.seg.${segId}.${part}`) ?? []), ...(cable ? usage.get(`ac.cable.${cable}`) ?? [] : [])];

  // ── Edit helpers ──
  // Every change goes through edit(), so every change can be undone. Typing
  // in one field within a second is one step, not one per key.
  const docRef = useRef(doc);
  docRef.current = doc;
  const [hist, setHist] = useState<{ past: BomCalcDoc[]; future: BomCalcDoc[] }>({ past: [], future: [] });
  const lastEdit = useRef(0);
  const edit = (fn: (d: BomCalcDoc) => BomCalcDoc, checkpoint = false) => {
    const d = docRef.current;
    if (!d) return;
    const next = fn(d);
    const now = Date.now();
    if (checkpoint || now - lastEdit.current > 1000) setHist((h) => ({ past: [...h.past.slice(-99), d], future: [] }));
    else setHist((h) => (h.future.length ? { ...h, future: [] } : h));
    lastEdit.current = checkpoint ? 0 : now;
    docRef.current = next;
    setDoc(next); setDirty(true);
  };
  const undo = () => {
    const d = docRef.current;
    if (!d || !hist.past.length) return;
    const prev = hist.past[hist.past.length - 1];
    setHist({ past: hist.past.slice(0, -1), future: [d, ...hist.future] });
    lastEdit.current = 0; docRef.current = prev; setDoc(prev); setDirty(true);
  };
  const redo = () => {
    const d = docRef.current;
    if (!d || !hist.future.length) return;
    const [nx, ...rest] = hist.future;
    setHist({ past: [...hist.past, d], future: rest });
    lastEdit.current = 0; docRef.current = nx; setDoc(nx); setDirty(true);
  };
  const undoRef = useRef(undo); undoRef.current = undo;
  const redoRef = useRef(redo); redoRef.current = redo;
  const applyFix = (f: Fix) => edit((d) => f.apply(d), true);
  const setProject = (p: Partial<BomCalcDoc['project']>) => edit((d) => ({ ...d, project: { ...d.project, ...p } }));
  const setModule = (m: Partial<BomCalcDoc['module']>) => edit((d) => ({ ...d, module: { ...d.module, ...m } }));
  const setGroup = (gid: string, p: Partial<BomCalcDoc['inverterGroups'][number]>) =>
    edit((d) => ({ ...d, inverterGroups: d.inverterGroups.map((g) => (g.id === gid ? { ...g, ...p } : g)) }));
  const setInv = (gid: string, p: Partial<InverterGroup['inverter']>) =>
    edit((d) => ({ ...d, inverterGroups: d.inverterGroups.map((g) => (g.id === gid ? { ...g, inverter: { ...g.inverter, ...p } } : g)) }));
  const setRoof = (rid: string, p: Partial<RoofRun>) => edit((d) => ({ ...d, roofs: d.roofs.map((r) => (r.id === rid ? { ...r, ...p } : r)) }));
  const setSeg = (sid: string, p: Partial<AcSegment>) => edit((d) => ({ ...d, acSegments: d.acSegments.map((s) => (s.id === sid ? { ...s, ...p } : s)) }));
  const setRow = (rid: string, p: Partial<BomRow>) => edit((d) => ({ ...d, rows: d.rows.map((r) => (r.id === rid ? { ...r, ...p } : r)) }));

  // A colleague saved this calculation while it is open here (components/ui/DocumentPresence).
  const [peerSaved, setPeerSaved] = useState(false);
  const loadTheirs = async () => {
    const { data, error: e } = await supabase.from('10.6_bom_calcs').select('title, doc, updated_at').eq('calc_id', id).maybeSingle();
    if (e || !data) { setError(e?.message ?? t('This calculation does not exist or was deleted.')); return; }
    setTitle(data.title ?? ''); setDoc(data.doc as BomCalcDoc); setSavedAt(data.updated_at);
    setDirty(false); setPeerSaved(false); setHist({ past: [], future: [] });
  };

  // ── Save ──
  const save = useCallback(async () => {
    if (!doc || saving) return;
    setSaving(true); setError(null);
    const now = new Date().toISOString();
    const { error: e } = await supabase.from('10.6_bom_calcs')
      .update({ title, doc, updated_at: now, updated_by_email: user?.email ?? null }).eq('calc_id', id);
    setSaving(false);
    if (e) { setError(e.message); return; }
    setSavedAt(now); setDirty(false);
  }, [doc, saving, supabase, title, user, id]);

  /**
   * Remember the proposal this calculation wrote, and save — the link and any
   * unsaved edits go together, so the calculation on file is the one the
   * proposal was written from.
   */
  const linkProposal = useCallback(async (link: ProposalLink) => {
    if (!doc) return false;
    const next = { ...doc, proposal: link };
    const now = new Date().toISOString();
    const { error: e } = await supabase.from('10.6_bom_calcs')
      .update({ title, doc: next, project_quote_id: link.quoteId, updated_at: now, updated_by_email: user?.email ?? null }).eq('calc_id', id);
    if (e) { setError(e.message); return false; }
    setDoc(next); setSavedAt(now); setDirty(false);
    return true;
  }, [doc, supabase, title, user, id]);

  const saveRef = useRef(save);
  saveRef.current = save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 's') { e.preventDefault(); saveRef.current(); return; }
      // Undo / redo of the calculation — not inside a field, where the browser undoes the typing.
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undoRef.current(); }
      else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); redoRef.current(); }
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onUnload); };
  }, []);

  const exportXls = () => {
    if (!doc || !res) return;
    const blob = new Blob([bomExportHtml(doc, res, title)], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BOM ${(doc.project.customer || title || 'calculation').replace(/[\\/:*?"<>|]/g, '')} ${fmtN(res.plantWp / 1000, 1)}kWp.xls`;
    a.click();
  };

  /** Go to where an open problem is: its BOM row, its roof or segment, or its section.
   *  On a wide screen the drawer stays open beside the page, with the problem marked. */
  const [selIssue, setSelIssue] = useState<{ key: string; n: number } | null>(null);
  const pick = (i: Issue) => setSelIssue((p) => ({ key: issueKey(i), n: (p?.n ?? 0) + 1 }));
  const goIssue = (i: Issue) => {
    pick(i);
    if (!isWide()) setDrawer(false);
    if (!doc) { goSection(i.section); return; }
    const sp = issueSpot(doc, i);
    if (sp.rowId) { goToRow(sp.rowId); return; }
    goSection(sp.section, sp.anchor, sp.field);
  };
  /** Jump from the step menu to one part of a step. */
  const goLink = (l: StepLink & { step: StepId }) => {
    setStep(l.step);
    setTimeout(() => document.getElementById(l.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  // ── The other way: a field with a problem carries an edge, and clicking
  // into it shows a chip that opens its problem in the drawer. The edge is an
  // attribute on the element (styled on the page wrapper), so React's own
  // markup is never changed. Rows waiting for a price get no edge: the BOM
  // table already shows them, and a fresh calculation would be all edges.
  const marks = useRef(new Map<HTMLElement, Issue[]>());
  const boxMarks = useRef(new Set<HTMLElement>());
  useEffect(() => {
    const next = new Map<HTMLElement, Issue[]>();
    if (doc) for (const i of issues) {
      if (i.tag === 'unpriced') continue;
      const sp = issueSpot(doc, i);
      const el = markElement(sp.anchor, sp.field);
      if (el) next.set(el, [...(next.get(el) ?? []), i]);
    }
    // Marks follow the figures: a fixed problem loses its edge and its card tint, a
    // changed level changes colour, and red wins in a box (lib/bomCalc/issueMarks).
    const levels = new Map<HTMLElement, IssueMarkLevel>();
    for (const [el, list] of next) levels.set(el, worstLevel(list.map((i) => i.level === 'error' ? 'error' : 'warn')));
    const done = applyIssueMarks<HTMLElement>(levels, { fields: marks.current.keys(), boxes: boxMarks.current });
    marks.current = next;
    boxMarks.current = done.boxes;
  });
  // From a field back to its problem (owner, 2026-12-12: "just highlight the
  // list"): clicking into a field with a problem opens the To fix list and
  // lights that problem there, as Go does the other way. No note is drawn
  // over or under the field; its red or amber edge stays. On a narrow screen
  // the list would cover the page, so there the edge and the To fix button
  // are the way in.
  const lastBox = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const at = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (el?.closest('[data-issue-drawer]')) return;
      const box = el?.closest<HTMLElement>('[data-issue-level]') ?? null;
      const list = box ? marks.current.get(box) : undefined;
      if (!box || !list || list.length === 0) { lastBox.current = null; return; }
      if (box === lastBox.current) return;
      lastBox.current = box;
      if (!isWide()) return;
      setDrawer(true);
      pick(list.find((i) => i.level === 'error') ?? list[0]);
    };
    const onFocus = (e: FocusEvent) => at(e.target);
    const onDown = (e: PointerEvent) => at(e.target);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  if (!ready) return null;
  if (notFound) return <div className="max-w-3xl mx-auto px-4 py-10 text-sm text-slate-400">{t('This calculation does not exist or was deleted.')} <Link href="/proposals/bom" className="text-emerald-300">{t('Back to the list')}</Link></div>;
  if (!doc || !res) return <div className="max-w-3xl mx-auto px-4 py-10 text-xs text-slate-500">{error ?? t('Loading…')}</div>;

  const errors = res.checks.filter((c) => c.level === 'error').length;
  const unpriced = res.checks.filter((c) => c.tag === 'unpriced').length;
  const warns = res.checks.filter((c) => c.level === 'warn' && !c.tag).length;
  const modules = specItems.filter((s) => s.category === 'pv_module');
  const inverters = specItems.filter((s) => s.category === 'on_grid_inverter');
  const pvCableItems = specItems.filter((s) => s.category === 'pv_cable');
  const acCableItems = specItems.filter((s) => s.category === 'ac_cable');
  // Catalogue editors may import a PVsyst file right here; the new values then show as a catalogue change.
  const canEditCatalogue = !!profile && ROLE_PERMISSIONS[profile.role].canEdit;
  const onSpecsSaved = (cid: string) => (specs: Record<string, unknown>) =>
    setSpecItems((xs) => xs.map((x) => (x.component_id === cid ? { ...x, specifications: specs } : x)));
  const itemById = (cid: string | null | undefined) => (cid ? specItems.find((s) => s.component_id === cid) ?? null : null);

  // ── Catalogue vs engineer (lib/bomCalc/catalogue) ──
  // A field the engineer typed over shows amber, with the catalogue value beside it.
  const modCat = (k: keyof ModuleSpec): CatRef | null => {
    const c = doc.module.catalogue;
    if (!c) return null;
    return { value: c[k] ?? null, over: !sameValue(doc.module[k] ?? null, c[k] ?? null),
      reset: () => setModule({ [k]: c[k] ?? null } as Partial<BomCalcDoc['module']>) };
  };
  const invCat = (g: BomCalcDoc['inverterGroups'][number], k: keyof InverterSpec): CatRef | null => {
    const c = g.catalogue;
    if (!c) return null;
    return { value: c[k] ?? null, over: !sameValue(g.inverter[k] ?? null, c[k] ?? null),
      reset: () => setInv(g.id, { [k]: c[k] ?? null } as Partial<InverterSpec>) };
  };
  const listCat = (g: BomCalcDoc['inverterGroups'][number]): CatRef | null => {
    const c = g.catalogue;
    if (!c) return null;
    const over = !sameValue(g.inverter.stringsPerMppt, c.stringsPerMppt ?? null) || !sameValue(g.inverter.stringsPerMpptList ?? null, c.stringsPerMpptList ?? null);
    return { value: c.stringsPerMpptList?.length ? c.stringsPerMpptList : c.stringsPerMppt ?? null, over,
      reset: () => setInv(g.id, { stringsPerMppt: c.stringsPerMppt ?? null, stringsPerMpptList: c.stringsPerMpptList ?? null }) };
  };
  const moduleItem = itemById(doc.module.componentId);
  const moduleFresh = moduleItem ? moduleFromSpecs(moduleItem.supplier_model, moduleItem.specifications) : null;
  const pickModule = (it: { component_id: string; supplier_model: string; specifications: Record<string, unknown> | null }) => {
    const vals = moduleFromSpecs(it.supplier_model, it.specifications);
    setModule({ ...vals, componentId: it.component_id, catalogue: vals });
  };
  const pickInverter = (gid: string, it: { component_id: string; supplier_model: string; specifications: Record<string, unknown> | null }) => {
    const vals = inverterFromSpecs(it.supplier_model, it.specifications);
    edit((d) => ({ ...d, inverterGroups: d.inverterGroups.map((g) => (g.id === gid ? { ...g, componentId: it.component_id, catalogue: vals, inverter: vals } : g)) }));
  };
  /** A catalogue cable for an AC segment: type and size from its name, the rating as laid. */
  const pickSegCable = (s: AcSegment, it: { component_id: string; supplier_model: string; specifications: Record<string, unknown> | null }) => {
    const cat = cableFromSpecs(it.component_id, it.supplier_model, it.specifications);
    const fam = cableTypeFromName(cat.model);
    setSeg(s.id, {
      cat, cableType: fam ?? s.cableType,
      sizeMm2: cat.sizeMm2 != null && (AC_SIZES_MM2 as readonly number[]).includes(cat.sizeMm2) ? cat.sizeMm2 : s.sizeMm2,
      ampacityA: cableAmpacity(cat, s.laying ?? 'surface') ?? s.ampacityA, r20OhmKm: null,
    });
  };
  /** The rating field against the catalogue cable, as laid. */
  const segAmpCat = (s: AcSegment): CatRef | null => {
    const v = cableAmpacity(segmentCatalogue(s.cat, s.cableType, s.sizeMm2), s.laying ?? 'surface');
    if (v == null) return null;
    return { value: v, over: s.ampacityA != null && s.ampacityA !== v, reset: () => setSeg(s.id, { ampacityA: v }) };
  };
  const setPvCable = (size: PvSize, cat: CableCatalogue | null) => edit((d) => {
    const pvCables = { ...(d.dc.pvCables ?? {}) };
    if (cat) pvCables[size] = cat; else delete pvCables[size];
    const pvCableOverrides = { ...(d.dc.pvCableOverrides ?? {}) };
    delete pvCableOverrides[size];
    return { ...d, dc: { ...d.dc, pvCables, pvCableOverrides } };
  });
  const setPvOverride = (size: PvSize, p: { r20OhmKm?: number | null; ampacityA?: number | null }) =>
    edit((d) => ({ ...d, dc: { ...d.dc, pvCableOverrides: { ...(d.dc.pvCableOverrides ?? {}), [size]: { ...(d.dc.pvCableOverrides?.[size] ?? {}), ...p } } } }));

  return (
    <SuggestContext.Provider value={suggestions}>
    {/* Full width, left edge fixed (owner, 2026-12-12: the page jumped right when To fix opened).
        The step menu stays at the left; the open drawer (380 px) takes room on the right only. */}
    <div className={`w-full px-4 lg:px-6 py-5 space-y-4 transition-[padding] duration-200 ${drawer ? 'lg:pr-[400px]' : ''} ${ISSUE_EDGES}`}>
      {/* ── Header ── */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/proposals/bom" className="text-xs text-slate-500 hover:text-slate-300">← {t('BOM Calculator')}</Link>
        <input value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} placeholder={t('Calculation title')}
          className="flex-1 min-w-[200px] bg-transparent text-lg font-bold text-white border-b border-transparent focus:border-slate-600 outline-none" />
        <span className="text-[11px] text-slate-500">{dirty ? t('Unsaved changes') : savedAt ? tf('Saved {when}', { when: new Date(savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }) : ''}</span>
        <DeleteCalc bar calcId={id} name={title} onError={setError}
          onDeleted={() => { dirtyRef.current = false; router.push('/proposals/bom'); }} />
        <DocumentPresence channelId={`bomcalc:${id}`} email={user?.email ?? ''} name={profile?.display_name || user?.email || ''} editing={dirty}
          onPeerSaved={() => setPeerSaved(true)} />
        <button onClick={undo} disabled={!hist.past.length} title={t('Undo (Ctrl+Z)')} className={`${BAR_BTN} ${BAR_BTN_OFF} px-2.5 disabled:opacity-40`}>↶</button>
        <button onClick={redo} disabled={!hist.future.length} title={t('Redo (Ctrl+Shift+Z)')} className={`${BAR_BTN} ${BAR_BTN_OFF} px-2.5 disabled:opacity-40`}>↷</button>
        {doc.proposal && <ProposalButton doc={doc} res={res} errors={errors} userEmail={user?.email ?? ''} onLinked={linkProposal} />}
        <button onClick={exportXls} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Export Excel')}</button>
        <button onClick={save} disabled={!dirty || saving} className={`${BAR_BTN} ${BAR_BTN_ON} px-3 disabled:opacity-40`}>{saving ? t('Saving…') : t('Save')}</button>
      </div>
      {error && <div className="px-3 py-2 bg-red-500/10 border border-red-500/25 rounded-lg text-xs text-red-300">{error}</div>}
      {peerSaved && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-sky-500/10 border border-sky-500/25 rounded-lg text-xs text-sky-200">
          <span className="flex-1">{dirty ? t('A colleague saved this calculation. Your unsaved changes and theirs cannot be merged: load theirs, or save yours over it.') : t('A colleague saved this calculation.')}</span>
          <button onClick={loadTheirs} className="px-2 py-0.5 rounded-md border border-sky-400/40 hover:text-white">{t('Load their version')}</button>
          <button onClick={() => setPeerSaved(false)} className="px-2 py-0.5 text-sky-300/70 hover:text-white">{t('Keep mine')}</button>
        </div>
      )}

      {/* ── Summary — frozen at the top while the page scrolls (owner, 2026-12-12:
          "make that fixed like freeze pane"). One thin line (owner, 2026-12-14, "Build 1
          and 2": slim summary row), so more of the tables shows: each figure is a small
          label and its value side by side, the checks at the right end open the To fix
          list. Phones scroll it sideways. Its height goes to --sum-h, so the step menu and
          the jump targets stop below it. The To fix drawer (z-40) stays above it. */}
      <div ref={sumRef} className="sticky top-0 z-30 -mx-4 lg:-mx-6 px-4 lg:px-6 py-1 bg-[rgb(var(--c-app-bg)/0.92)] backdrop-blur border-b border-slate-800/70">
      <div className="flex items-center gap-x-3 2xl:gap-x-4 h-7 overflow-x-auto scrollbar-none whitespace-nowrap text-xs">
        {([
          [t('Plant size'), `${fmtN(res.plantWp / 1000, 2)} kWp`, true],
          [t('Modules · strings'), `${fmtN(res.dc.modules)} · ${fmtN(res.dc.strings)}`, false],
          [t('Inverters · DC/AC'), `${fmtN(res.dc.inverters)} · ${res.dc.dcAcRatio ?? '—'}`, false],
          [t('Total (excl. PPN)'), fmtRp(res.totals.total), true],
          ['Rp/Wp', res.totals.perWp == null ? '—' : fmtN(res.totals.perWp), true],
        ] as [string, string, boolean][]).map(([k, v, main]) => (
          <span key={k} className="shrink-0 flex items-baseline gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500">{k}</span>
            <span className={`tabular-nums ${main ? 'font-semibold text-white' : 'text-slate-300'}`}>{v}</span>
          </span>
        ))}
        {/* Below 1536 px wide only the three counts show, so Total and Rp/Wp stay in view on a laptop screen (owner, 2026-12-14). */}
        <button type="button" onClick={() => setDrawer(true)} title={errors || warns || unpriced ? tf('{e} problems · {w} warnings · {u} not priced', { e: errors, w: warns, u: unpriced }) : t('To fix')}
          className={`shrink-0 ml-auto flex items-center gap-1.5 h-6 rounded-md border px-2 ${errors ? 'border-red-500/40 bg-red-500/5 text-red-300' : warns || unpriced ? 'border-amber-500/30 text-amber-200' : 'border-slate-800 text-emerald-300'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${errors ? 'bg-red-400' : warns || unpriced ? 'bg-amber-400' : 'bg-emerald-400'}`} />
          {errors || warns || unpriced ? (<>
            <span className="tabular-nums hidden 2xl:inline">{tf('{e} problems · {w} warnings · {u} not priced', { e: errors, w: warns, u: unpriced })}</span>
            <span className="tabular-nums 2xl:hidden">{errors} · {warns} · {unpriced}</span>
          </>) : <span>{t('All clear')}</span>}
        </button>
      </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)] items-start">
      <div className="space-y-2 lg:sticky lg:top-[calc(var(--sum-h,0px)+16px)]">
        <StepRail step={step} states={states} issues={issues} onLink={goLink}
          onStep={(s) => { setStep(s); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        <ToFixButton className="w-full" errors={errors} warns={warns} unpriced={unpriced} ideas={fixes.filter((f) => f.kind === 'optimise').length}
          open={drawer} onClick={() => setDrawer((v) => !v)} />
      </div>
      <main className="space-y-4 min-w-0">
      <div>
        <h2 className="text-base font-bold text-white">{t(STEPS.find((x) => x.id === step)!.label)}</h2>
        <p className="text-[11px] text-slate-500">{t(STEPS.find((x) => x.id === step)!.hint)}</p>
      </div>

      {/* ── Strings & inverters ── */}
      {show('project') && (
        <div id="sec-project" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]">
          <Card title={t('Project')}>
            <div className={FORM_ROW}>
              <Labeled label={t('Customer')} className="w-64"><TextField suggest="customer" value={doc.project.customer} onChange={(v) => setProject({ customer: v })} /></Labeled>
              <Labeled label={t('Location')} className="w-56"><TextField suggest="location" value={doc.project.location} onChange={(v) => setProject({ location: v })} /></Labeled>
              <Labeled label={t('Default margin %')} className="max-w-[18rem]" hint={t('Used on every row without its own margin. Selling price = cost ÷ (1 − margin).')}>
                <NumField value={Math.round(doc.project.defaultMargin * 10000) / 100} onChange={(v) => setProject({ defaultMargin: (v ?? 0) / 100 })} />
                {Object.keys(doc.project.categoryMargins ?? {}).length > 0 && (
                  <div className="mt-1 text-[10px] leading-tight text-amber-300/90">
                    {t('Own margin (price scenario):')}{' '}
                    {Object.entries(doc.project.categoryMargins!).map(([c, m]) => `${catLabel(c).replace(/^\d+\.\s*/, '')} ${Math.round(m * 10000) / 100} %`).join(' · ')}{' '}
                    <button className="underline hover:text-white" onClick={() => setProject({ categoryMargins: {} })}>{t('Use default for all')}</button>
                  </div>
                )}
              </Labeled>
              <Labeled label="PPN %"><NumField value={doc.project.ppnPct} onChange={(v) => setProject({ ppnPct: v ?? 0 })} /></Labeled>
              <Labeled label={t('Target price Rp/Wp')} hint={t('Optional. The checks say how far the total is from it.')}>
                <NumField value={doc.project.targetPerWp} onChange={(v) => setProject({ targetPerWp: v })} />
              </Labeled>
            </div>
          </Card>
        </div>
      )}

      {show('strings') && <div id="sec-strings" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('strings') && (
        <div className="space-y-4">
          <Card title={t('PV module')} pick={
            <CatalogueSelect items={modules} value={doc.module.componentId} onPick={pickModule}
              placeholder={t('Fill from the catalogue…')} className="!w-full max-w-[420px]" />}>
            <p className="text-[11px] text-slate-500">{t('Pick the module: every value fills from its catalogue specifications. A value you type over shows amber, with the catalogue value under it.')}</p>
            <Readiness item={moduleItem} />
            {moduleItem && canEditCatalogue && (
              <PvsystImport compact componentId={moduleItem.component_id} category={moduleItem.category} model={moduleItem.supplier_model}
                specs={moduleItem.specifications} userEmail={user?.email ?? null} onSaved={onSpecsSaved(moduleItem.component_id)} />
            )}
            {moduleItem && moduleFresh && (
              <CatalogueChanged changes={catalogueChanges(doc.module.catalogue, moduleFresh, MODULE_FIELDS)}
                noSnapshot={!doc.module.catalogue} onTrack={() => setModule({ catalogue: moduleFresh })}
                onTake={() => { if (!doc.module.catalogue) return; const r = refreshFromCatalogue(doc.module, doc.module.catalogue, moduleFresh, MODULE_FIELDS); setModule({ ...r.values, catalogue: r.snapshot }); }} />
            )}
            <div className={FORM_ROW}>
              <Labeled label={t('Module type')} className="w-72"><TextField suggest="moduleModel" value={doc.module.model} onChange={(v) => setModule({ model: v })} /></Labeled>
              <Labeled label="Wp"><CatNum value={doc.module.wp || null} cat={modCat('wp')} onChange={(v) => setModule({ wp: v ?? 0 })} /></Labeled>
              <Labeled label="Voc (V)"><CatNum value={doc.module.vocV || null} cat={modCat('vocV')} onChange={(v) => setModule({ vocV: v ?? 0 })} /></Labeled>
              <Labeled label="Vmp (V)"><CatNum value={doc.module.vmpV || null} cat={modCat('vmpV')} onChange={(v) => setModule({ vmpV: v ?? 0 })} /></Labeled>
              <Labeled label="Isc (A)"><CatNum value={doc.module.iscA || null} cat={modCat('iscA')} onChange={(v) => setModule({ iscA: v ?? 0 })} /></Labeled>
              <Labeled label="Imp (A)"><CatNum value={doc.module.impA || null} cat={modCat('impA')} onChange={(v) => setModule({ impA: v ?? 0 })} /></Labeled>
              <Labeled label="Voc %/°C" field="module.tempCoeffVocPct"><CatNum value={doc.module.tempCoeffVocPct} cat={modCat('tempCoeffVocPct')} onChange={(v) => setModule({ tempCoeffVocPct: v })} /></Labeled>
            </div>
            <div className={FORM_ROW}>
              <Labeled label={t('Module max system V')}><CatNum value={doc.module.maxSystemV} cat={modCat('maxSystemV')} onChange={(v) => setModule({ maxSystemV: v })} /></Labeled>
              <Labeled label={t('Size L × W × frame (mm)')} className="max-w-none" hint={t('Sizes the mounting rails and clamps')}>
                <div className="flex gap-1">
                  <CatNum value={doc.module.lengthMm ?? null} cat={modCat('lengthMm')} placeholder="L" onChange={(v) => setModule({ lengthMm: v })} />
                  <CatNum value={doc.module.widthMm ?? null} cat={modCat('widthMm')} placeholder="W" onChange={(v) => setModule({ widthMm: v })} />
                  <CatNum value={doc.module.frameMm ?? null} cat={modCat('frameMm')} placeholder="H" onChange={(v) => setModule({ frameMm: v })} />
                </div>
              </Labeled>
              <Labeled label={t('Coldest cell °C')} hint={t('Sets the highest string voltage.')}><NumField value={doc.dc.minCellTempC} onChange={(v) => edit((d) => ({ ...d, dc: { ...d.dc, minCellTempC: v ?? 18 } }))} /></Labeled>
              <Labeled label={t('Hottest cell °C')} hint={t('Sets the lowest working voltage against the MPPT window.')}><NumField value={doc.dc.maxCellTempC} onChange={(v) => edit((d) => ({ ...d, dc: { ...d.dc, maxCellTempC: v ?? 70 } }))} /></Labeled>
              {res.dc.vocColdV != null && <AtField className="text-[11px] text-slate-400">{tf('Highest string voltage: {v} V', { v: fmtN(res.dc.vocColdV, 0) })}</AtField>}
            </div>
          </Card>

          <Card id="card-inverters" title={t('Inverters and strings')} action={
            <button className={SMALL_BTN} onClick={() => edit((d) => ({ ...d, inverterGroups: [...d.inverterGroups, {
              id: newId('g'), label: '', count: 1, stringsEach: 1, modulesPerString: d.inverterGroups[0]?.modulesPerString ?? 18, componentId: null,
              inverter: { model: '', acKw: 0, acVoltageV: 800, acCurrentA: null, maxDcV: 1500, mpptMinV: null, mpptMaxV: null, mppts: null, stringsPerMppt: null, maxIscPerMpptA: null },
            }] }))}>{t('+ Inverter group')}</button>}>
            <p className="text-[11px] text-slate-500">{t('One group per identical set of inverters. The strings here are the only string count in the calculation — the roofs on the DC tab must add up to them.')}</p>
            {doc.inverterGroups.length === 0 && <p className="text-xs text-slate-500 italic">{t('No inverters yet.')}</p>}
            {doc.inverterGroups.map((g) => (
              <div key={g.id} id={`grp-${g.id}`} data-issue-box="" className={`scroll-mt-[calc(var(--sum-h,0px)+24px)] rounded-xl border p-3 space-y-2 ${flash === `grp-${g.id}` ? 'border-sky-500/50' : 'border-slate-800'}`}>
                <div className="flex flex-wrap items-start gap-2">
                  {/* The catalogue picker first, as on the PV module card (owner, 2026-12-15: "put in front? to be consistent throughout"). */}
                  <Labeled label={t('Inverter type')} className="flex-1 min-w-[280px] max-w-[560px]">
                    <div className="flex gap-1.5">
                      <CatalogueSelect items={inverters} value={g.componentId} onPick={(it) => pickInverter(g.id, it)} placeholder={t('Fill from the catalogue…')} className="!w-56 shrink-0" />
                      <TextField suggest="inverterModel" value={g.inverter.model} onChange={(v) => setInv(g.id, { model: v })} />
                    </div>
                  </Labeled>
                  <Labeled label={t('Group name')} className="w-40"><TextField suggest="groupLabel" value={g.label} placeholder="INV 1–9" onChange={(v) => setGroup(g.id, { label: v })} /></Labeled>
                  <Labeled label={t('Count')} className="w-20"><NumField value={g.count} onChange={(v) => setGroup(g.id, { count: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Strings each')} className="w-24" field="stringsEach"><NumField value={g.stringsEach} onChange={(v) => setGroup(g.id, { stringsEach: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Modules per string')} className="w-28" field="modulesPerString"><NumField value={g.modulesPerString} onChange={(v) => setGroup(g.id, { modulesPerString: v ?? 0 })} /></Labeled>
                  <AtField><DupBtn onClick={() => edit((d) => ({ ...d, inverterGroups: dupAfter(d.inverterGroups, g.id, (x) => ({ ...structuredClone(x), id: newId('g') })) }))} /><button className={DEL_BTN} title={t('Remove')} onClick={() => edit((d) => ({ ...d, inverterGroups: d.inverterGroups.filter((x) => x.id !== g.id) }))}>×</button></AtField>
                </div>
                <div className={FORM_ROW}>
                  <Labeled label="kW AC"><CatNum value={g.inverter.acKw || null} cat={invCat(g, 'acKw')} onChange={(v) => setInv(g.id, { acKw: v ?? 0 })} /></Labeled>
                  <Labeled label="V AC"><CatNum value={g.inverter.acVoltageV} cat={invCat(g, 'acVoltageV')} onChange={(v) => setInv(g.id, { acVoltageV: v })} /></Labeled>
                  <Labeled label="I AC max (A)"><CatNum value={g.inverter.acCurrentA} cat={invCat(g, 'acCurrentA')} onChange={(v) => setInv(g.id, { acCurrentA: v })} /></Labeled>
                  <Labeled label="V DC max" field="maxDcV"><CatNum value={g.inverter.maxDcV} cat={invCat(g, 'maxDcV')} onChange={(v) => setInv(g.id, { maxDcV: v })} /></Labeled>
                  <Labeled label="MPPT min V"><CatNum value={g.inverter.mpptMinV} cat={invCat(g, 'mpptMinV')} onChange={(v) => setInv(g.id, { mpptMinV: v })} /></Labeled>
                  <Labeled label="MPPT max V"><CatNum value={g.inverter.mpptMaxV} cat={invCat(g, 'mpptMaxV')} onChange={(v) => setInv(g.id, { mpptMaxV: v })} /></Labeled>
                  <Labeled label="MPPT" field="mppts"><CatNum value={g.inverter.mppts} cat={invCat(g, 'mppts')} onChange={(v) => setInv(g.id, { mppts: v })} /></Labeled>
                  <Labeled label={t('Strings / MPPT')}><StringsPerMpptField single={g.inverter.stringsPerMppt} list={g.inverter.stringsPerMpptList} cat={listCat(g)} onChange={(v) => setInv(g.id, v)} /></Labeled>
                  <Labeled label="Isc / MPPT (A)"><CatNum value={g.inverter.maxIscPerMpptA} cat={invCat(g, 'maxIscPerMpptA')} onChange={(v) => setInv(g.id, { maxIscPerMpptA: v })} /></Labeled>
                </div>
                {(() => {
                  const it = itemById(g.componentId);
                  if (!it) return null;
                  const fresh = inverterFromSpecs(it.supplier_model, it.specifications);
                  return <>
                    <Readiness item={it} />
                    {canEditCatalogue && (
                      <PvsystImport compact componentId={it.component_id} category={it.category} model={it.supplier_model}
                        specs={it.specifications} userEmail={user?.email ?? null} onSaved={onSpecsSaved(it.component_id)} />
                    )}
                    <CatalogueChanged changes={catalogueChanges(g.catalogue, fresh, INVERTER_FIELDS)} noSnapshot={!g.catalogue}
                      onTrack={() => setGroup(g.id, { catalogue: fresh })}
                      onTake={() => { if (!g.catalogue) return; const r = refreshFromCatalogue(g.inverter, g.catalogue, fresh, INVERTER_FIELDS); setGroup(g.id, { catalogue: r.snapshot, inverter: { ...g.inverter, ...r.values } }); }} />
                  </>;
                })()}
                <div className="text-[11px] text-slate-400">
                  {tf('{s} strings · {m} modules · {kwp} kWp', { s: fmtN(g.count * g.stringsEach), m: fmtN(g.count * g.stringsEach * g.modulesPerString), kwp: fmtN(g.count * g.stringsEach * g.modulesPerString * (doc.module.wp || 0) / 1000, 2) })}
                </div>
              </div>
            ))}
            <LinkLines keys={['pv.modules', 'pv.wp', 'pv.strings', 'inv.count']} explain={explain} usage={usage} onGo={goToRow} mustUse={['pv.modules']} />
          </Card>
        </div>
      )}

      {/* ── DC cable ── */}
      {show('dc') && <div id="sec-dc" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('dc') && (
        <Card title={t('Single line and string cable per roof')} action={
          <button className={SMALL_BTN} onClick={() => edit((d) => ({ ...d, roofs: [...d.roofs, { id: newId('f'), label: '', strings: 0, modulesPerString: null, distanceM: 0, runM: 0, size: 'auto' }] }))}>{t('+ Roof')}</button>}>
          <SingleLine doc={doc} res={res} issues={issues} mode="array" hot={hotRoof} onHover={setHotRoof}
            onRoof={(rid) => goSection('dc', `roof-${rid}`)} onGroup={(gid) => goSection('strings', `grp-${gid}`)} onSegment={(sid) => goSection('ac', `seg-${sid}`)} />
          <p className="text-[11px] text-slate-500">{t('Cable to buy per roof = (distance to the first string + average string run) × 2 × strings — the workbook rule. The voltage drop is taken over the electrical path, 2 × distance + run. Size "auto" picks the smallest cable within the limit.')}</p>
          <div className={FORM_ROW}>
            <Labeled label={t('Max voltage drop %')}><NumField value={doc.dc.maxVdPct} onChange={(v) => edit((d) => ({ ...d, dc: { ...d.dc, maxVdPct: v ?? 4 } }))} /></Labeled>
            <Labeled label={t('Extra cable %')}><NumField value={doc.dc.slackPct} onChange={(v) => edit((d) => ({ ...d, dc: { ...d.dc, slackPct: v ?? 0 } }))} /></Labeled>
            <Labeled label={t('Jumpers per string')} hint={t('Connector pairs per string besides its own end pair.')}><NumField value={doc.dc.jumpersPerString} onChange={(v) => edit((d) => ({ ...d, dc: { ...d.dc, jumpersPerString: v ?? 0 } }))} /></Labeled>
          </div>
          <div className="overflow-x-auto">
            <table className={`w-full table-fixed text-xs min-w-[740px] ${GRID_TABLE}`}>
              <thead><tr className={GRID_HEAD}>
                <th className={`${COL_TEXT} py-1 sticky left-0 z-10 bg-[rgb(var(--c-app-bg))] bg-gradient-to-r from-slate-900/40 to-slate-900/40`}>{t('Roof')}</th><th className={COL_SHORT}>{t('Strings')}</th><th className={COL_SHORT}>{t('Modules / string')}</th>
                <th className={COL_SHORT}><Caps>{t('Distance (m)')}</Caps></th><th className={COL_SHORT}><Caps>{t('String run (m)')}</Caps></th><th className={COL_PICK}>{t('Size')}</th>
                <th className={COL_NUM}><Caps>{t('Cable (m)')}</Caps></th><th className={COL_SHORT}>{t('Voltage drop %')}</th><th className={COL_ACT} />
              </tr></thead>
              <tbody>
                {doc.roofs.map((r) => {
                  const rr = res.dc.roofs.find((x) => x.id === r.id);
                  const lit = flash === `roof-${r.id}` || hotRoof === r.id;
                  const rf = fixesOn('roof', r.id);
                  const open = rf.find((x) => x.id === openFix);
                  return (
                    <Fragment key={r.id}>
                    <tr id={`roof-${r.id}`} className={`scroll-mt-[calc(var(--sum-h,0px)+24px)] ${GRID_ROW} ${lit ? 'bg-sky-500/10' : ''}`} onMouseEnter={() => setHotRoof(r.id)} onMouseLeave={() => setHotRoof(null)}>
                      <td className={`${COL_TEXT} py-1 sticky left-0 z-10 bg-[rgb(var(--c-app-bg))] bg-gradient-to-r ${lit ? 'from-sky-500/10 to-sky-500/10' : 'from-slate-900/40 to-slate-900/40'}`}>
                        <div className="flex items-center gap-1.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[toneOf(issues, 'dc', [r.label])]}`} />
                          <TextField suggest="roofLabel" value={r.label} onChange={(v) => setRoof(r.id, { label: v })} />
                        </div>
                      </td>
                      <td className="px-1.5"><NumField value={r.strings} onChange={(v) => setRoof(r.id, { strings: v ?? 0 })} /></td>
                      <td className="px-1.5"><NumField value={r.modulesPerString} placeholder={String(doc.inverterGroups[0]?.modulesPerString ?? '')} onChange={(v) => setRoof(r.id, { modulesPerString: v })} /></td>
                      <td className="px-1.5" data-field="distanceM"><NumField value={r.distanceM} onChange={(v) => setRoof(r.id, { distanceM: v ?? 0 })} /></td>
                      <td className="px-1.5"><NumField value={r.runM} onChange={(v) => setRoof(r.id, { runM: v ?? 0 })} /></td>
                      <td className="px-1.5" data-field="size">
                        <select value={String(r.size)} className={CELL} onChange={(e) => setRoof(r.id, { size: e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as 4 | 6 | 10 | 16) })}>
                          <option value="auto">{tf('auto ({s} mm²)', { s: rr?.size ?? '—' })}</option>
                          {[4, 6, 10, 16].map((s) => <option key={s} value={s}>{s} mm²</option>)}
                        </select>
                        {rf.length > 0 && <div className="mt-1"><FixChips doc={doc} res={res} fixes={rf} openId={openFix} onOpen={setOpenFix} /></div>}
                      </td>
                      <td className="px-1.5 text-right tabular-nums text-slate-200">{fmtN(rr?.cableM ?? 0)}</td>
                      <td className={`px-1.5 text-right tabular-nums ${rr?.vdPct != null && rr.vdPct > doc.dc.maxVdPct ? 'text-red-300' : 'text-slate-400'}`}>{rr?.vdPct ?? '—'}</td>
                      <td className={COL_ACT}><DupBtn onClick={() => edit((d) => ({ ...d, roofs: dupAfter(d.roofs, r.id, (x) => ({ ...structuredClone(x), id: newId('f') })) }))} /><button className={DEL_BTN} title={t('Remove')} onClick={() => edit((d) => ({ ...d, roofs: d.roofs.filter((x) => x.id !== r.id) }))}>×</button></td>
                    </tr>
                    {open && <tr><td colSpan={9} className="pb-2"><FixPreview doc={doc} res={res} fix={open} onApply={(x) => { applyFix(x); setOpenFix(null); }} onClose={() => setOpenFix(null)} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div data-issue-box="" className="rounded-xl border border-slate-800 p-3 space-y-2">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[240px]">
                <div className="text-xs font-semibold text-white">{t('PV cable from the catalogue')}</div>
                <p className="text-[11px] text-slate-500">{t('Pick the cable bought at each size. Its resistance sets the voltage drop, its rating checks 1.25 × Isc, and its diameter fills the tray. Without a pick, IEC 60228 resistance is used and the current is not checked.')}</p>
              </div>
              <Labeled label={t('Laid')} className="w-32">
                <select value={doc.dc.pvLaying ?? 'surface'} className={CELL} onChange={(e) => edit((d) => ({ ...d, dc: { ...d.dc, pvLaying: e.target.value as Laying } }))}>
                  <option value="surface">{t('On a surface')}</option>
                  <option value="air">{t('In free air')}</option>
                </select>
              </Labeled>
            </div>
            <div className="overflow-x-auto">
              <table className={`w-full table-fixed text-xs min-w-[560px] ${GRID_TABLE}`}>
                <thead><tr className={GRID_HEAD}>
                  <th className={`${COL_SHORT} py-1`}><Caps>mm²</Caps></th><th className={COL_TEXT}>{t('Catalogue cable')}</th>
                  <th className={COL_NUM}><Caps>R20 Ω/km</Caps></th><th className={COL_NUM}>{t('Rating (A)')}</th><th className={COL_SHORT}><Caps>OD mm</Caps></th>
                </tr></thead>
                <tbody>
                  {([4, 6, 10, 16] as PvSize[]).filter((z) => res.dc.cableBySize[z] || doc.dc.pvCables?.[z] || doc.roofs.some((r) => r.size === z)).map((z) => {
                    const cat = doc.dc.pvCables?.[z] ?? null;
                    const own = doc.dc.pvCableOverrides?.[z];
                    const r = pvR20(z, doc.dc);
                    const a = pvAmpacity(z, doc.dc);
                    const catR = cat?.r20OhmKm ?? null;
                    const catA = cableAmpacity(cat, doc.dc.pvLaying ?? 'surface');
                    const items = pvCableItems.filter((it) => { const c = cableFromSpecs(it.component_id, it.supplier_model, it.specifications); return c.sizeMm2 == null || c.sizeMm2 === z; });
                    return (
                      <tr key={z} className={`align-top ${GRID_ROW}`} data-field={`pvCable.${z}`}>
                        <td className="py-1 px-1.5 text-right tabular-nums text-slate-300">{z}</td>
                        <td className="px-1.5">
                          <div className="flex gap-1">
                            <CatalogueSelect items={items} value={cat?.componentId} placeholder={t('None — IEC 60228')}
                              onPick={(it) => setPvCable(z, cableFromSpecs(it.component_id, it.supplier_model, it.specifications))} />
                            {cat && <button type="button" className={DEL_BTN} title={t('Remove')} onClick={() => setPvCable(z, null)}>×</button>}
                          </div>
                          {cat && <Readiness item={itemById(cat.componentId)} />}
                        </td>
                        <td className="px-1.5 text-right">
                          <CatNum value={own?.r20OhmKm ?? null} placeholder={r.r == null ? '—' : String(r.r)}
                            cat={own?.r20OhmKm != null && catR != null ? { value: catR, over: true, reset: () => setPvOverride(z, { r20OhmKm: null }) } : null}
                            onChange={(v) => setPvOverride(z, { r20OhmKm: v })} />
                          <SourceTag source={r.source} />
                        </td>
                        <td className="px-1.5 text-right">
                          <CatNum value={own?.ampacityA ?? null} placeholder={a.a == null ? '—' : String(a.a)}
                            cat={own?.ampacityA != null && catA != null ? { value: catA, over: true, reset: () => setPvOverride(z, { ampacityA: null }) } : null}
                            onChange={(v) => setPvOverride(z, { ampacityA: v })} />
                          <SourceTag source={a.source} />
                        </td>
                        <td className="px-1.5 text-right tabular-nums text-slate-400">{cat?.odMm ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-400">
            <span data-field="roofStrings">{tf('Roofs: {a} strings — inverters: {b}', { a: fmtN(doc.roofs.reduce((x, r) => x + r.strings, 0)), b: fmtN(res.dc.strings) })}</span>
          </div>
          <LinkLines keys={Object.keys(res.dc.cableBySize).flatMap((z) => [`dc.cable.${z}`, `dc.connectors.${z}`])} explain={explain} usage={usage} onGo={goToRow}
            mustUse={Object.keys(res.dc.cableBySize).flatMap((z) => [`dc.cable.${z}`, `dc.connectors.${z}`])} />
        </Card>
      )}

      {/* ── AC cable ── */}
      {show('ac') && <div id="sec-ac" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('ac') && (
        <SingleLine doc={doc} res={res} issues={issues} mode="cables"
          onRoof={(rid) => goSection('dc', `roof-${rid}`)} onGroup={(gid) => goSection('strings', `grp-${gid}`)} onSegment={(sid) => goSection('ac', `seg-${sid}`)} />
      )}
      {show('ac') && (
        <Card id="card-ac-segments" title={t('AC cable segments')} action={
          <button className={SMALL_BTN} onClick={() => edit((d) => ({ ...d, acSegments: [...d.acSegments, { ...d.acSegments[0], id: newId('s'), label: '' }] }))}>{t('+ Segment')}</button>}>
          <p className="text-[11px] text-slate-500">{t('A segment is a set of identical circuits — e.g. 5 inverters at 18 m each. The rating is the catalogue figure for ONE conductor as laid; the calculator applies the derating and the 125 % factor and checks it. Voltage drop uses √3·I·(R·cosφ + X·sinφ)·L.')}</p>
          {doc.acSegments.map((s) => {
            const sr = res.ac.segments.find((x) => x.id === s.id);
            const sumInv = doc.inverterGroups.reduce((a, g) => a + g.count * (g.inverter.acCurrentA ?? 0), 0);
            return (
              <div key={s.id} id={`seg-${s.id}`} data-issue-box="" className={`scroll-mt-[calc(var(--sum-h,0px)+24px)] rounded-xl border p-3 space-y-2 ${flash === `seg-${s.id}` ? 'border-sky-500/50' : 'border-slate-800'}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <Labeled label={t('Segment')} className="flex-1 min-w-[200px]"><TextField suggest="segmentLabel" value={s.label} onChange={(v) => setSeg(s.id, { label: v })} /></Labeled>
                  <Labeled label={t('Circuits')} className="w-20"><NumField value={s.circuits} onChange={(v) => setSeg(s.id, { circuits: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Route length (m)')} className="w-28"><NumField value={s.lengthM} onChange={(v) => setSeg(s.id, { lengthM: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Extra per conductor (m)')} className="w-32"><NumField value={s.tailM} onChange={(v) => setSeg(s.id, { tailM: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Current per circuit (A)')} className="w-36">
                    <div className="flex gap-1">
                      <NumField value={s.currentA} onChange={(v) => setSeg(s.id, { currentA: v ?? 0 })} />
                      {sumInv > 0 && <button className={SMALL_BTN} title={t('Use the sum of all inverter currents')} onClick={() => setSeg(s.id, { currentA: Math.round(sumInv * 100) / 100 })}>Σ</button>}
                    </div>
                  </Labeled>
                  <Labeled label="V" className="w-20"><NumField value={s.voltageV} onChange={(v) => setSeg(s.id, { voltageV: v ?? 0 })} /></Labeled>
                  <Labeled label="cos φ" className="w-16"><NumField value={s.powerFactor} onChange={(v) => setSeg(s.id, { powerFactor: v ?? 0.9 })} /></Labeled>
                  <AtField><DupBtn onClick={() => edit((d) => ({ ...d, acSegments: dupAfter(d.acSegments, s.id, (x) => ({ ...structuredClone(x), id: newId('s') })) }))} />{!['inv', 'feeder', 'mv'].includes(s.id) && <button className={DEL_BTN} title={t('Remove')} onClick={() => edit((d) => ({ ...d, acSegments: d.acSegments.filter((x) => x.id !== s.id) }))}>×</button>}</AtField>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <Labeled label={t('Catalogue cable')} className="flex-1 min-w-[240px] max-w-[420px]" field="cat" hint={t('Fills the cable type, size, rating, diameter and resistance from the catalogue.')}>
                    <CatalogueSelect items={acCableItems} value={s.cat?.componentId} onPick={(it) => pickSegCable(s, it)} placeholder={t('Pick from the catalogue…')} />
                  </Labeled>
                  <Labeled label={t('Laid')} className="w-32">
                    <select value={s.laying ?? 'surface'} className={CELL} onChange={(e) => {
                      const laying = e.target.value as Laying;
                      const cat = segmentCatalogue(s.cat, s.cableType, s.sizeMm2);
                      const was = cableAmpacity(cat, s.laying ?? 'surface');
                      // A rating still at the catalogue value follows the new laying; an engineer's own stays.
                      setSeg(s.id, { laying, ...(cat && (s.ampacityA == null || s.ampacityA === was) ? { ampacityA: cableAmpacity(cat, laying) } : {}) });
                    }}>
                      <option value="surface">{t('On a surface')}</option>
                      <option value="air">{t('In free air')}</option>
                    </select>
                  </Labeled>
                  {s.cat && <AtField>
                    <button type="button" className={SMALL_BTN} onClick={() => setSeg(s.id, { cat: null })}>{t('Clear catalogue cable')}</button>
                    <Readiness item={itemById(s.cat.componentId)} />
                  </AtField>}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <Labeled label={t('Cable')} className="w-40">
                    <select value={s.cableType} className={CELL} onChange={(e) => setSeg(s.id, { cableType: e.target.value as CableType })}>
                      {(Object.keys(CABLE_TYPES) as CableType[]).map((k) => <option key={k} value={k}>{CABLE_TYPES[k].label}</option>)}
                    </select>
                  </Labeled>
                  <Labeled label="mm²" className="w-20" field="size">
                    <select value={s.sizeMm2} className={CELL} onChange={(e) => setSeg(s.id, { sizeMm2: Number(e.target.value) })}>
                      {AC_SIZES_MM2.map((z) => <option key={z} value={z}>{z}</option>)}
                    </select>
                  </Labeled>
                  <Labeled label={t('Runs per phase')} className="w-24" field="runs"><NumField value={s.runs} onChange={(v) => setSeg(s.id, { runs: v ?? 1 })} /></Labeled>
                  {fixesOn('seg', s.id).length > 0 && <AtField><FixChips doc={doc} res={res} fixes={fixesOn('seg', s.id)} openId={openFix} onOpen={setOpenFix} /></AtField>}
                  <Labeled label={t('Neutrals')} className="w-20"><NumField value={s.neutrals} onChange={(v) => setSeg(s.id, { neutrals: v ?? 0 })} /></Labeled>
                  <Labeled label={t('Rating per conductor (A)')} className="w-36" field="ampacityA">
                    <CatNum value={s.ampacityA} placeholder={t('from catalogue')} cat={segAmpCat(s)} onChange={(v) => setSeg(s.id, { ampacityA: v })} />
                    {sr && <SourceTag source={sr.ampacitySource} />}
                  </Labeled>
                  <Labeled label="k1" className="w-16"><NumField value={s.k1} onChange={(v) => setSeg(s.id, { k1: v ?? 1 })} /></Labeled>
                  <Labeled label="k2" className="w-16"><NumField value={s.k2} onChange={(v) => setSeg(s.id, { k2: v ?? 1 })} /></Labeled>
                  <Labeled label="k3" className="w-16"><NumField value={s.k3} onChange={(v) => setSeg(s.id, { k3: v ?? 1 })} /></Labeled>
                  <Labeled label="X Ω/km" className="w-20"><NumField value={s.reactanceOhmKm} onChange={(v) => setSeg(s.id, { reactanceOhmKm: v ?? 0.08 })} /></Labeled>
                  <Labeled label="R20 Ω/km" className="w-24" field="r20OhmKm" hint={t('Conductor resistance at 20 °C. Empty = the catalogue cable, else IEC 60228.')}>
                    <NumField value={s.r20OhmKm ?? null} placeholder={(() => { const r = segmentR20({ ...s, r20OhmKm: null }).r; return r == null ? '—' : String(r); })()}
                      className={s.r20OhmKm != null ? '!border-amber-500/70 !bg-amber-500/5' : ''} onChange={(v) => setSeg(s.id, { r20OhmKm: v })} />
                    {sr && <SourceTag source={sr.rSource} />}
                  </Labeled>
                </div>
                {(() => { const f = fixesOn('seg', s.id).find((x) => x.id === openFix); return f ? <FixPreview doc={doc} res={res} fix={f} onApply={(x) => { applyFix(x); setOpenFix(null); }} onClose={() => setOpenFix(null)} /> : null; })()}
                <div className="flex flex-wrap items-start gap-2">
                  <Labeled label={t('Earth conductor')} className="w-40">
                    <select value={s.pe?.cableType ?? ''} className={CELL} onChange={(e) => setSeg(s.id, { pe: e.target.value ? { cableType: e.target.value as CableType, sizeMm2: s.pe?.sizeMm2 ?? 95, count: s.pe?.count ?? 1 } : null })}>
                      <option value="">{t('None')}</option>
                      {(Object.keys(CABLE_TYPES) as CableType[]).map((k) => <option key={k} value={k}>{CABLE_TYPES[k].label}</option>)}
                    </select>
                  </Labeled>
                  {s.pe && <>
                    <Labeled label={t('Catalogue cable')} className="w-56">
                      <CatalogueSelect items={acCableItems} value={s.pe.cat?.componentId} placeholder={t('Pick from the catalogue…')} onPick={(it) => {
                        const cat = cableFromSpecs(it.component_id, it.supplier_model, it.specifications);
                        const fam = cableTypeFromName(cat.model);
                        setSeg(s.id, { pe: { ...s.pe!, cat, cableType: fam ?? s.pe!.cableType, sizeMm2: cat.sizeMm2 != null && (AC_SIZES_MM2 as readonly number[]).includes(cat.sizeMm2) ? cat.sizeMm2 : s.pe!.sizeMm2 } });
                      }} />
                    </Labeled>
                    <Labeled label="mm²" className="w-20">
                      <select value={s.pe.sizeMm2} className={CELL} onChange={(e) => setSeg(s.id, { pe: { ...s.pe!, sizeMm2: Number(e.target.value) } })}>
                        {AC_SIZES_MM2.map((z) => <option key={z} value={z}>{z}</option>)}
                      </select>
                    </Labeled>
                    <Labeled label={t('Per circuit')} className="w-20"><NumField value={s.pe.count} onChange={(v) => setSeg(s.id, { pe: { ...s.pe!, count: v ?? 1 } })} /></Labeled>
                  </>}
                  {sr && (
                    <AtField className="flex-1 min-w-[240px]"><div className="text-[11px] text-slate-400 flex flex-wrap gap-x-4">
                      <span>{`${sr.cable}: ${fmtN(sr.phaseM + sr.neutralM, 1)} m`} {sr.phaseM + sr.neutralM > 0 && <UsedBy rows={segUsage(s.id, 'phase', sr.cable)} onGo={goToRow} />}</span>
                      {sr.peCable && <span>{`${sr.peCable}: ${fmtN(sr.peM, 1)} m`} {sr.peM > 0 && <UsedBy rows={segUsage(s.id, 'pe', sr.peCable)} onGo={goToRow} />}</span>}
                      <span>{tf('{a} A needed', { a: fmtN(sr.designCurrentA, 1) })}{sr.capacityA != null && <> · <span className={sr.capacityA < sr.designCurrentA ? 'text-red-300' : 'text-emerald-300'}>{tf('{a} A available', { a: fmtN(sr.capacityA, 1) })}</span></>}</span>
                      {sr.vdPct != null && <span className={sr.vdPct > doc.ac.maxVdPct ? 'text-red-300' : ''}>{tf('voltage drop {v} %', { v: sr.vdPct })}</span>}
                      <span>{tf('{n} lugs', { n: sr.lugs })}</span>
                    </div></AtField>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* ── Mounting ── */}
      {show('mounting') && <div id="sec-mounting" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('mounting') && <MountingTab doc={doc} res={res} edit={edit} explain={explain} usage={usage} onGo={goToRow} companySets={bomMountingSets} />}

      {/* ── Cable raceway ── */}
      {show('raceway') && <div id="sec-raceway" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('raceway') && <RacewayTab doc={doc} res={res} edit={edit} explain={explain} usage={usage} onGo={goToRow}
        fixes={fixes} openFix={openFix} onOpenFix={setOpenFix} onApply={applyFix} />}

      {/* ── Civil works and O&M ── */}
      {show('civil') && <div id="sec-civil" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('civil') && <CivilTab doc={doc} res={res} edit={edit} explain={explain} usage={usage} onGo={goToRow} />}

      {/* ── Project works and manpower ── */}
      {show('works') && <div id="sec-works" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('works') && <WorksTab doc={doc} res={res} edit={edit} explain={explain} usage={usage} onGo={goToRow} />}

      {/* ── Bill of Material ── */}
      {show('bom') && (
        <BomTable doc={doc} res={res} links={links} setRow={setRow} edit={edit}
          offerable={offerable} costFor={costFor} explain={explain} onGoTab={(tb) => goSection(tb)} focusRow={focusRow} rowProblems={rowProblems} userEmail={user?.email ?? ''} />
      )}

      {/* ── PVsyst: the simulation against this calculation ── */}
      {show('pvsyst') && <div id="sec-pvsyst" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('pvsyst') && <PvsystTab doc={doc} res={res} edit={edit} />}

      {/* ── Parameters: this calculation against the company's figures ── */}
      {show('params') && <div id="sec-params" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('params') && (
        <ParamsTab doc={doc} res={res} defaults={bomDefaults} edit={edit} onGoTab={(tb) => goSection(tb as Section)}
          canEditDefaults={!!profile && ROLE_PERMISSIONS[profile.role].canManageUsers} />
      )}

      {/* ── Review & proposal ── */}
      {show('checks') && (
        <div id="sec-checks" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]">
          <ReviewStep doc={doc} res={res} issues={issues} userEmail={user?.email ?? ''} calcId={id} edit={edit} onLinked={linkProposal} onGo={goIssue} />
        </div>
      )}

      {/* ── Links: what is linked to what, and how ── */}
      {show('links') && <div id="sec-links" className="scroll-mt-[calc(var(--sum-h,0px)+16px)]" />}
      {show('links') && (
        <Card title={t('What is linked to what')}>
          <p className="text-[11px] text-slate-500">{t('Every result the calculation produces: the tab it is calculated on, the rule, the value now, and the Bill of Material rows that use it. Click a tab or a row to go there.')}</p>
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-xs min-w-[700px]">
              <thead><tr className={GRID_HEAD}>
                <th className={`${COL_NAME} py-1`}>{t('Result')}</th><th className={COL_NAME}>{t('Source tab')}</th><th className={COL_TEXT}>{t('Rule')}</th>
                <th className={COL_NUM}>{t('Value')}</th><th className={COL_NAME}>{t('Used in BOM rows')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-800/50">
                {links.filter((l) => l.value > 0 || usage.has(l.key)).map((l) => {
                  const ex = explain(l.key);
                  return (
                    <tr key={l.key} className="align-top">
                      <td className="py-1.5 px-1.5 text-slate-200">{l.label}</td>
                      <td className="py-1.5 px-1.5">{/* wraps: "Project works & manpower" ran into the Rule column (owner, 2026-12-14: "clashing texts") */}<button onClick={() => goSection(l.tab)} className="text-left leading-snug text-sky-300 hover:text-sky-200">{t(TAB_LABEL[l.tab])}</button></td>
                      <td className="py-1.5 px-1.5 text-slate-400">{ex ? t(ex.rule) : ''}</td>
                      <td className="py-1.5 px-1.5 text-right tabular-nums text-white whitespace-nowrap">{fmtN(l.value, l.value % 1 ? 2 : 0)} {l.unit}</td>
                      <td className="py-1.5 px-1.5"><UsedBy rows={usage.get(l.key) ?? []} onGo={goToRow} quiet={!MUST_USE.test(l.key)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const typed = doc.rows.filter((r) => r.qty.mode === 'typed' && (r.qty.value ?? 0) > 0);
            return typed.length > 0 && (
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-white">{tf('Rows with a typed quantity ({n})', { n: typed.length })}</h4>
                <p className="text-[11px] text-slate-500">{t('These quantities are typed by hand, not calculated — check them against the drawings.')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {typed.map((r) => (
                    <button key={r.id} onClick={() => goToRow(r.id)} className="px-2 py-0.5 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:text-white hover:border-slate-500">
                      {r.description || t('Untitled')} · {fmtN(r.qty.mode === 'typed' ? r.qty.value ?? 0 : 0)} {r.unit}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </Card>
      )}

      {(() => {
        const at = STEPS.findIndex((x) => x.id === step);
        const next = STEPS[at + 1];
        return next && (
          <div className="flex justify-end">
            <button onClick={() => { setStep(next.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={`${BAR_BTN} ${BAR_BTN_ON} px-4`}>
              {tf('Next: {step}', { step: t(next.label) })} →
            </button>
          </div>
        );
      })()}
      </main>
      </div>
      <IssuesDrawer open={drawer} onClose={closeDrawer}>
        <IssuesPanel doc={doc} res={res} issues={issues} fixes={fixes} step={step} selected={selIssue} onGo={goIssue} onApply={applyFix} onGoFix={goFix} onClose={closeDrawer} />
      </IssuesDrawer>
    </div>
    </SuggestContext.Provider>
  );
}
