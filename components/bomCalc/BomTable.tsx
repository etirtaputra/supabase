'use client';
/**
 * The priced Bill of Material, as fast to work in as the EPC proposal
 * editor (owner, 2026-12-11: "they will need to prefer using the BoM
 * Calculator than on the usual excel or google sheet option").
 *
 * Each row says where its numbers come from: "calc" (linked to the
 * calculation), "typed" (typed by hand) or "cost linked". A typed quantity
 * stays amber until someone confirms it against the drawings; a later change
 * makes it amber again. Each row has a visible remark and an open-item flag.
 * Quantity and cost cells take "=" formulas, as in Excel.
 */
import React, { useMemo, useState } from 'react';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import { evalFormula } from '@/lib/formula';
import { catalogMatches } from '@/lib/catalogSearch';
import type { BomCalcDoc, BomCalcResult, BomRow, linkOptions } from '@/lib/bomCalc';
import { STANDARD_CATEGORIES, typedRow } from '@/lib/bomCalc/template';
import type { Explanation, SourceTab } from '@/lib/bomCalc/links';
import { isConfirmed } from '@/lib/bomCalc/steps';
import type { Component } from '@/types/database';
import { NumField, TextField, Card, CELL, SMALL_BTN, DEL_BTN, GRID_TABLE, LINKED_BOX, DupBtn } from './Fields';
import { dupAfter, copyBomRow } from '@/lib/bomCalc/duplicate';
import { TAB_LABEL, fmtN, LinkSelect } from './LinkBits';
import { SuggestInput, useSuggestions } from './Suggest';
import { rankSuggestions, type Suggestion } from '@/lib/bomCalc/suggest';

let uid = 0;
const newRowId = () => `r${Date.now().toString(36)}${(uid++).toString(36)}`;

type Filter = 'all' | 'confirm' | 'problems' | 'open';

/**
 * A number cell that also takes an Excel-style formula: "=2520*720" becomes
 * 1814400 on Enter or when the cell is left. A plain number goes up as it is typed.
 */
function CalcField({ value, onChange, placeholder, className = '' }: {
  value: number | null; onChange: (v: number | null) => void; placeholder?: string; className?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (!text.trim().startsWith('=') && Number(text.replace(/,/g, '')) !== value) setText(value == null ? '' : String(value));
  }
  const commit = () => {
    if (!text.trim().startsWith('=')) return;
    const v = evalFormula(text);
    if (v != null) { setText(String(v)); setSeen(v); onChange(v); }
  };
  const bad = text.trim().startsWith('=') && evalFormula(text) == null && text.trim().length > 1;
  return (
    <input inputMode="decimal" value={text} placeholder={placeholder} title="= 2520*720"
      onChange={(e) => {
        const s = e.target.value;
        setText(s);
        if (s.trim().startsWith('=')) return;
        const tx = s.replace(/,/g, '').trim();
        if (tx === '') { onChange(null); return; }
        const n = Number(tx);
        if (Number.isFinite(n)) onChange(n);
      }}
      onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      className={`${CELL} tabular-nums text-right ${bad ? '!border-red-500/60' : ''} ${className}`} />
  );
}

// ── The priced BOM ───────────────────────────────────────────────────────────
export function BomTable({ doc, res, links, setRow, edit, offerable, costFor, explain, onGoTab, focusRow, rowProblems, userEmail }: {
  doc: BomCalcDoc; res: BomCalcResult; links: ReturnType<typeof linkOptions>;
  setRow: (id: string, p: Partial<BomRow>) => void; edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void;
  offerable: Component[]; costFor: (componentId: string) => { cost: number } | null;
  explain: (key: string) => Explanation | null; onGoTab: (tab: SourceTab) => void; focusRow: string | null;
  /** The open problem on each row, by row id (lib/bomCalc/steps placeChecks). */
  rowProblems: Map<string, string>;
  userEmail: string;
}) {
  const { t, tf } = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const [howOpen, setHowOpen] = useState<Set<string>>(new Set());
  const toggleHow = (id: string) => setHowOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const priced = new Map(res.rows.map((r) => [r.id, r]));
  const rowChecks = rowProblems;
  const toConfirm = (r: BomRow) => r.qty.mode === 'typed' && (r.qty.value ?? 0) > 0 && !isConfirmed(r);
  const keep = (r: BomRow) => filter === 'all' || (filter === 'confirm' ? toConfirm(r) : filter === 'problems' ? rowChecks.has(r.id) : !!r.open);
  const counts = {
    confirm: doc.rows.filter(toConfirm).length,
    problems: doc.rows.filter((r) => rowChecks.has(r.id)).length,
    open: doc.rows.filter((r) => r.open).length,
  };
  const confirm = (r: BomRow) => setRow(r.id, { confirmed: { by: userEmail, at: new Date().toISOString(), value: r.qty.mode === 'typed' ? r.qty.value : null } });
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const matches = useMemo(() => (pickFor && query.trim().length >= 2 ? catalogMatches(offerable, query, { limit: 8 }).shown : []), [pickFor, query, offerable]);

  const pick = (rowId: string, c: Component) => {
    const cost = costFor(String(c.component_id));
    setRow(rowId, { componentId: String(c.component_id), description: c.internal_description || c.supplier_model, brand: c.brand ?? '', cost: cost ? Math.round(cost.cost) : null, costKey: null });
    setPickFor(null); setQuery('');
  };
  // Wordings used in earlier calculations and the EPC Description Library
  // (lib/bomCalc/suggest). A past row that was a catalogue item still on sale
  // links the same way a catalogue pick does, at today's cost.
  const pastList = useSuggestions('bomDescription');
  const remarkList = useSuggestions('bomRemark');
  const past = useMemo(() => (pickFor && query.trim() ? rankSuggestions(pastList, query, 6) : []), [pickFor, query, pastList]);
  const pickPast = (r: BomRow, sug: Suggestion) => {
    const c = sug.componentId ? offerable.find((o) => String(o.component_id) === sug.componentId) : undefined;
    if (c) { pick(r.id, c); setRow(r.id, { description: sug.value, ...(sug.unit ? { unit: sug.unit } : {}) }); return; }
    setRow(r.id, { description: sug.value, ...(sug.unit ? { unit: sug.unit } : {}) });
    setPickFor(null); setQuery('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {([
          ['all', t('All rows'), doc.rows.length],
          ['confirm', t('To confirm'), counts.confirm],
          ['problems', t('Problems'), counts.problems],
          ['open', t('Open items'), counts.open],
        ] as [Filter, string, number][]).map(([k, label, n]) => (
          <button key={k} onClick={() => setFilter(k)}
            className={`px-2.5 py-1 rounded-full border text-[11px] transition-colors ${filter === k ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
            {label} <span className="tabular-nums opacity-70">{n}</span>
          </button>
        ))}
        <span className="text-[10px] text-slate-500 ml-1">{t('Quantity and cost cells take formulas, as in Excel: =2520*720')}</span>
      </div>
      {STANDARD_CATEGORIES.map((cat) => {
        const all = doc.rows.filter((r) => r.category === cat.key);
        const rows = all.filter(keep);
        const tot = res.totals.byCategory[cat.key];
        if (filter !== 'all' && rows.length === 0) return null;
        return (
          <Card key={cat.key} id={`bomcat-${cat.key}`} title={filter === 'all' ? cat.label : `${cat.label} · ${rows.length} / ${all.length}`} action={
            <div className="flex items-center gap-3">
              {tot && <span className="text-xs tabular-nums text-slate-300">{fmtRp(tot.total)}{tot.perWp != null && <span className="text-slate-500"> · {fmtN(tot.perWp)} Rp/Wp</span>}</span>}
              {filter === 'confirm' && rows.length > 1 && (
                <button className={SMALL_BTN} title={t('I checked every quantity shown in this group against the drawings')}
                  onClick={() => { const at = new Date().toISOString(); const ids = new Set(rows.map((r) => r.id));
                    edit((d) => ({ ...d, rows: d.rows.map((r) => (ids.has(r.id) && r.qty.mode === 'typed' ? { ...r, confirmed: { by: userEmail, at, value: r.qty.value } } : r)) })); }}>
                  {tf('Confirm these {n}', { n: rows.length })}
                </button>
              )}
              <button className={SMALL_BTN} onClick={() => edit((d) => ({ ...d, rows: [...d.rows, typedRow(cat.key, '', 'pcs')] }))}>{t('+ Row')}</button>
            </div>}>
            <div className="overflow-x-auto">
              <table className={`w-full table-fixed text-xs min-w-[900px] ${GRID_TABLE}`}>
                <thead><tr className="text-[10px] uppercase tracking-wider text-slate-500 whitespace-nowrap">
                  <th className="text-left py-1 pr-2">{t('Description')}</th><th className="text-right px-1 w-28">{t('Qty')}</th><th className="text-left px-1 w-14">{t('Unit')}</th>
                  <th className="text-right px-1 w-28">{t('Cost / unit')}</th><th className="text-right px-1 w-14">{t('Margin %')}</th>
                  <th className="text-right px-1 w-28">{t('Price / unit')}</th><th className="text-right px-1 w-24">{t('Install / unit')}</th>
                  <th className="text-right px-1 w-28">{t('Total')}</th><th className="w-6" />
                </tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const p = priced.get(r.id);
                    const problem = rowChecks.get(r.id);
                    return (
                      <React.Fragment key={r.id}>
                        <tr id={`row-${r.id}`} className={`align-top ${focusRow === r.id ? 'bg-sky-500/10' : ''}`}>
                          <td className="py-1 pr-2 relative">
                            <input value={r.description} title={r.componentId ? t('Linked to a catalogue item') : undefined} autoComplete="off"
                              onChange={(e) => { setRow(r.id, { description: e.target.value }); setPickFor(r.id); setQuery(e.target.value); }}
                              onBlur={() => setPickFor((p) => (p === r.id ? null : p))}
                              onKeyDown={(e) => { if (e.key === 'Escape') setPickFor(null); }}
                              className={CELL} />
                            {pickFor === r.id && (matches.length > 0 || past.length > 0) && (
                              <div className="absolute z-20 left-0 right-2 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl overflow-hidden max-h-80 overflow-y-auto">
                                {matches.length > 0 && past.length > 0 && <p className="px-2.5 pt-1.5 pb-1 text-[9px] uppercase tracking-wider text-slate-500">{t('Catalogue')}</p>}
                                {matches.map((c) => (
                                  <button key={c.component_id} onMouseDown={(e) => { e.preventDefault(); pick(r.id, c); }}
                                    className="w-full text-left px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10 border-b border-white/[0.04] last:border-0">
                                    {c.internal_description || c.supplier_model} <span className="text-slate-500">· {c.supplier_model}</span>
                                  </button>
                                ))}
                                {past.length > 0 && <p className="px-2.5 pt-1.5 pb-1 text-[9px] uppercase tracking-wider text-slate-500 border-t border-slate-800">{t('Used before')}</p>}
                                {past.map((sug) => (
                                  <button key={`past-${sug.value}`} onMouseDown={(e) => { e.preventDefault(); pickPast(r, sug); }}
                                    className="w-full flex items-center gap-2 text-left px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10 border-b border-white/[0.04] last:border-0">
                                    <span className="flex-1 min-w-0 truncate" title={sug.value}>{sug.value}</span>
                                    {sug.source === 'library' && <span className="shrink-0 px-1 rounded bg-slate-800 text-[9px] text-slate-400">{t('Library')}</span>}
                                    {sug.unit && <span className="shrink-0 text-[10px] text-slate-500">{sug.unit}</span>}
                                    {sug.uses > 1 && <span className="shrink-0 text-[10px] tabular-nums text-slate-500">{sug.uses}×</span>}
                                  </button>
                                ))}
                                <button onMouseDown={(e) => { e.preventDefault(); setPickFor(null); }} className="w-full text-left px-2.5 py-1 text-[10px] text-slate-500 hover:text-slate-300">{t('Keep as typed')}</button>
                              </div>
                            )}
                            {problem && <div className="text-[10px] text-amber-300 mt-0.5">{problem}</div>}
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span className={`px-1.5 rounded text-[9px] font-semibold uppercase tracking-wide ${r.qty.mode === 'link' ? 'bg-sky-500/15 text-sky-300' : toConfirm(r) ? 'bg-amber-500/15 text-amber-300' : 'bg-slate-700/60 text-slate-300'}`}
                                title={r.qty.mode === 'link' ? t('The quantity comes from the calculation') : t('The quantity is typed by hand')}>
                                {r.qty.mode === 'link' ? t('calc') : t('typed')}
                              </span>
                              {r.costKey && <span className="px-1.5 rounded text-[9px] font-semibold uppercase tracking-wide bg-sky-500/15 text-sky-300" title={t('The cost comes from the calculation')}>{t('cost linked')}</span>}
                              {toConfirm(r) && (
                                <button onClick={() => confirm(r)} className="px-1.5 rounded border border-amber-500/40 text-[10px] text-amber-200 hover:bg-amber-500/15"
                                  title={t('I checked this quantity against the drawings')}>{t('Confirm')}</button>
                              )}
                              {r.qty.mode === 'typed' && isConfirmed(r) && r.confirmed && (
                                <span className="text-[10px] text-emerald-300/90" title={new Date(r.confirmed.at).toLocaleString('en-GB')}>✓ {tf('confirmed by {who}', { who: r.confirmed.by.split('@')[0] })}</span>
                              )}
                              <button onClick={() => setRow(r.id, { open: !r.open })}
                                className={`px-1.5 rounded border text-[10px] ${r.open ? 'border-red-400/50 bg-red-500/10 text-red-200' : 'border-slate-700 text-slate-500 hover:text-white'}`}
                                title={t('Flag this row as an open item, still to be settled')}>⚑ {r.open ? t('Open item') : t('Flag')}</button>
                            </div>
                            <SuggestInput value={r.remarks ?? ''} onChange={(v) => setRow(r.id, { remarks: v })} placeholder={t('Remark')} list={remarkList ?? []}
                              className="mt-1 w-full bg-transparent border-b border-dashed border-slate-800 focus:border-slate-500 outline-none text-[11px] text-slate-400 placeholder:text-slate-700" />
                          </td>
                          <td className="px-1">
                            {r.qty.mode === 'typed' ? (
                              <div className="flex gap-1">
                                <LinkSelect links={links} value="" placeholder="↔" title={t('Link the quantity to the calculation')} className="!w-8 shrink-0 !px-0.5 text-slate-500"
                                  onChange={(k) => k && setRow(r.id, { qty: { mode: 'link', key: k, factor: 1, add: 0, roundUp: false } })} />
                                <CalcField value={r.qty.value} className={toConfirm(r) ? '!border-amber-500/50 !bg-amber-500/5' : ''} onChange={(v) => setRow(r.id, { qty: { mode: 'typed', value: v } })} />
                              </div>
                            ) : (() => {
                              const ex = explain(r.qty.key);
                              return (
                                <div className="space-y-0.5">
                                  <div data-cell className={LINKED_BOX}>
                                    <span className="tabular-nums text-sky-300 font-semibold">{fmtN(p?.qty ?? 0, (p?.qty ?? 0) % 1 ? 2 : 0)}</span>
                                    <button className="text-[10px] text-slate-500 hover:text-white" title={t('Type the quantity instead')} onClick={() => setRow(r.id, { qty: { mode: 'typed', value: p?.qty ?? null } })}>✎</button>
                                  </div>
                                  <div className="flex items-center justify-end gap-1.5 text-[10px] leading-tight">
                                    {ex ? (
                                      <button onClick={() => onGoTab(ex.tab)} title={`${ex.label} — ${tf('Calculated on the {tab} tab', { tab: t(TAB_LABEL[ex.tab]) })}`}
                                        className="min-w-0 truncate text-sky-400/90 hover:text-sky-300">← {ex.label}</button>
                                    ) : <span className="min-w-0 truncate text-red-300">{r.qty.key}</span>}
                                    <button onClick={() => toggleHow(r.id)} className="shrink-0 text-slate-500 hover:text-white">{howOpen.has(r.id) ? t('Hide') : t('How?')}</button>
                                  </div>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-1"><TextField suggest="bomUnit" value={r.unit} onChange={(v) => setRow(r.id, { unit: v })} /></td>
                          <td className="px-1">
                            {r.costKey ? (() => {
                              const ex = explain(r.costKey);
                              return (
                                <div className="space-y-0.5">
                                  <div data-cell className={LINKED_BOX}>
                                    <span className="tabular-nums text-sky-300 font-semibold">{fmtN(res.values[r.costKey] ?? 0)}</span>
                                    <button className="text-[10px] text-slate-500 hover:text-white" title={t('Type the cost instead')} onClick={() => setRow(r.id, { costKey: null, cost: Math.round(res.values[r.costKey!] ?? 0) || null })}>✎</button>
                                  </div>
                                  <div className="flex justify-end text-[10px] leading-tight">
                                    {ex ? (
                                      <button onClick={() => onGoTab(ex.tab)} title={`${ex.label} — ${tf('Calculated on the {tab} tab', { tab: t(TAB_LABEL[ex.tab]) })}`}
                                        className="min-w-0 truncate text-sky-400/90 hover:text-sky-300">← {ex.label}</button>
                                    ) : <span className="min-w-0 truncate text-red-300">{r.costKey}</span>}
                                  </div>
                                </div>
                              );
                            })() : (
                              <div className="flex gap-1">
                                {links.some((l) => l.cost) && (
                                  <LinkSelect links={links} costs value="" placeholder="↔" title={t('Link the cost to the calculation')} className="!w-8 shrink-0 !px-0.5 text-slate-500"
                                    onChange={(k) => k && setRow(r.id, { costKey: k })} />
                                )}
                                <CalcField value={r.cost} onChange={(v) => setRow(r.id, { cost: v })} />
                              </div>
                            )}
                            {r.componentId && !r.costKey && (
                              <button className="block ml-auto mt-0.5 text-[10px] leading-tight text-slate-500 hover:text-emerald-300" title={t('Take the cost from the catalogue again (paid POs first, then the latest supplier quote)')}
                                onClick={() => { const c = costFor(r.componentId!); if (c) setRow(r.id, { cost: Math.round(c.cost) }); }}>
                                {t('↻ catalogue')}
                              </button>
                            )}
                          </td>
                          <td className="px-1"><NumField value={r.margin == null ? null : Math.round(r.margin * 10000) / 100} placeholder={String(Math.round((doc.project.categoryMargins?.[r.category] ?? doc.project.defaultMargin) * 10000) / 100)} onChange={(v) => setRow(r.id, { margin: v == null ? null : v / 100 })} /></td>
                          <td className="px-1 text-right tabular-nums text-slate-300">{p && p.materialUnit ? fmtN(p.materialUnit) : '—'}</td>
                          <td className="px-1"><NumField value={r.install} onChange={(v) => setRow(r.id, { install: v })} /></td>
                          <td className="px-1 text-right tabular-nums">
                            <div className="text-white font-semibold">{p && p.total ? fmtN(p.total) : '—'}</div>
                            {p?.perWp ? <div className="text-[10px] leading-tight text-slate-500">{fmtN(p.perWp, 1)} Rp/Wp</div> : null}
                          </td>
                          <td className="whitespace-nowrap"><DupBtn onClick={() => edit((d) => ({ ...d, rows: dupAfter(d.rows, r.id, (x) => copyBomRow(structuredClone(x), newRowId())) }))} /><button className={DEL_BTN} title={t('Remove')} onClick={() => edit((d) => ({ ...d, rows: d.rows.filter((x) => x.id !== r.id) }))}>×</button></td>
                        </tr>
                        {r.qty.mode === 'link' && howOpen.has(r.id) && (() => {
                          const q = r.qty;
                          const ex = explain(q.key);
                          return (
                            <tr><td colSpan={9} className="pb-2">
                              <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 space-y-2 text-[11px]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-slate-400">{t('Source of the quantity')}</span>
                                  <LinkSelect links={links} value={q.key} className="!w-auto max-w-[360px] text-sky-300" onChange={(k) => k && setRow(r.id, { qty: { ...q, key: k } })} />
                                  <span className="text-slate-500">×</span>
                                  <NumField value={q.factor} className="!w-16" onChange={(v) => setRow(r.id, { qty: { ...q, factor: v ?? 1 } })} />
                                  <span className="text-slate-500">+</span>
                                  <NumField value={q.add} className="!w-16" onChange={(v) => setRow(r.id, { qty: { ...q, add: v ?? 0 } })} />
                                  <label className="flex items-center gap-1 text-slate-400">
                                    <input type="checkbox" checked={q.roundUp} onChange={(e) => setRow(r.id, { qty: { ...q, roundUp: e.target.checked } })} className="accent-sky-500" />
                                    {t('Round up')}
                                  </label>
                                </div>
                                {ex && <>
                                  <div className="text-slate-300">
                                    {tf('Calculated on the {tab} tab: {rule}', { tab: t(TAB_LABEL[ex.tab]), rule: t(ex.rule) })}{' '}
                                    <button onClick={() => onGoTab(ex.tab)} className="text-sky-300 hover:text-sky-200">{t('Open it')} →</button>
                                  </div>
                                  {ex.parts.length > 0 && (
                                    <table className="text-[11px]">
                                      <tbody>
                                        {ex.parts.map((pt, i) => (
                                          <tr key={i}>
                                            <td className="pr-3 text-slate-400">{pt.label}</td>
                                            <td className="pr-3 text-slate-500 tabular-nums">{pt.detail}</td>
                                            <td className="text-right tabular-nums text-slate-200">{fmtN(pt.value, pt.value % 1 ? 2 : 0)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  )}
                                  <div className="tabular-nums text-slate-200">
                                    {`${fmtN(ex.value, ex.value % 1 ? 2 : 0)} ${ex.unit} × ${q.factor} + ${q.add}${q.roundUp ? ' ↑' : ''} = `}
                                    <b className="text-sky-300">{fmtN(p?.qty ?? 0, (p?.qty ?? 0) % 1 ? 2 : 0)} {r.unit}</b>
                                  </div>
                                </>}
                                {r.costKey && (() => {
                                  const cx = explain(r.costKey);
                                  return cx && (
                                    <div className="pt-2 border-t border-sky-500/15 space-y-1">
                                      <div className="text-slate-300">
                                        {tf('Cost per unit, calculated on the {tab} tab: {rule}', { tab: t(TAB_LABEL[cx.tab]), rule: t(cx.rule) })}{' '}
                                        <button onClick={() => onGoTab(cx.tab)} className="text-sky-300 hover:text-sky-200">{t('Open it')} →</button>
                                      </div>
                                      <table className="text-[11px]"><tbody>
                                        {cx.parts.map((pt, i) => (
                                          <tr key={i}>
                                            <td className="pr-3 text-slate-400">{pt.label}</td>
                                            <td className="pr-3 text-slate-500 tabular-nums">{pt.detail}</td>
                                            <td className="text-right tabular-nums text-slate-200">{fmtN(pt.value, pt.value % 1 ? 2 : 0)}</td>
                                          </tr>
                                        ))}
                                      </tbody></table>
                                      <div className="tabular-nums text-slate-200">= <b className="text-sky-300">{fmtN(cx.value, cx.value % 1 ? 2 : 0)} {cx.unit}</b></div>
                                    </div>
                                  );
                                })()}
                              </div>
                            </td></tr>
                          );
                        })()}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
      <Card>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Material total')}</div><div className="tabular-nums text-white">{fmtRp(res.totals.material)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Installation')}</div><div className="tabular-nums text-white">{fmtRp(res.totals.install)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Total (excl. PPN)')}</div><div className="tabular-nums text-white font-bold">{fmtRp(res.totals.total)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{tf('Incl. PPN {p}%', { p: doc.project.ppnPct })}</div><div className="tabular-nums text-white">{fmtRp(res.totals.totalInclPpn)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Material cost')}</div><div className="tabular-nums text-slate-300">{fmtRp(res.totals.cost)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Margin share of total')}</div><div className="tabular-nums text-slate-300">{res.totals.grossMarginPct == null ? '—' : `${res.totals.grossMarginPct} %`}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">Rp/Wp</div><div className="tabular-nums text-white">{res.totals.perWp == null ? '—' : fmtN(res.totals.perWp)}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Rp/Wp incl. PPN')}</div><div className="tabular-nums text-slate-300">{res.totals.perWpInclPpn == null ? '—' : fmtN(res.totals.perWpInclPpn)}</div></div>
        </div>
      </Card>
    </div>
  );
}
