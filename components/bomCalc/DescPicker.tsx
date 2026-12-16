'use client';
/**
 * The Bill of Material row description: a searchable item picker like the one
 * in EPC Proposal (owner, 2026-12-15: "item description should be searchable
 * autocomplete like the item list in EPC Proposal").
 *
 * Two lists, as in EPC Proposal:
 *  - Catalogue: items on sale, every word in any order (lib/catalogSearch),
 *    with brand, category and today's cost. Picking links the row.
 *  - Description Library, past proposals and earlier calculations
 *    (lib/bomCalc/suggest), with brand, unit and how often each was used.
 *
 * The list is drawn `fixed` under the input, so the table's scroll area cannot
 * clip it. It opens on typing, and on focus when the field already holds text.
 * ↑ ↓ move, Enter picks, Tab picks and moves on, Esc closes. Nothing here
 * reads a supplier table, so no supplier name can show.
 *
 * Every price says what it is, as in EPC Proposal (owner, 2026-12-15: "doesn't
 * have the tag is it raw cost or STD cost"): Std Cost, TUC, latest quote or last
 * used, and "aged" past AGED_PRICE_DAYS. A past wording says where it was used:
 * the EPC proposals and calculations, newest first.
 */
import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import { catalogMatches } from '@/lib/catalogSearch';
import { libNorm } from '@/lib/libraryMatch';
import { rankSuggestions, type Suggestion } from '@/lib/bomCalc/suggest';
import { CATEGORY_LABELS } from '@/constants/categoryUnits';
import type { Component } from '@/types/database';
import { CELL } from './Fields';
import { AGED_PRICE_DAYS, priceAgeDays } from '@/lib/computeTUC';

/** A cost and where it came from (lib/computeTUC pickCost). */
export interface TaggedCost { cost: number; source?: string; asOf?: string; buffered?: boolean }

/** The same names and colours as EPC Proposal's item list. */
const SOURCE_LABEL: Record<string, string> = { tuc: 'TUC', quote: 'latest quote', used: 'last used' };
const SOURCE_TEXT: Record<string, string> = { tuc: 'text-violet-300', quote: 'text-sky-300', used: 'text-amber-300' };

function CostCell({ cc }: { cc: TaggedCost }) {
  const { t, tf } = useT();
  const src = SOURCE_LABEL[cc.source ?? ''];
  const label = cc.buffered ? 'Std Cost' : src ? t(src) : '';
  const aged = !!cc.asOf && priceAgeDays(cc.asOf) > AGED_PRICE_DAYS;
  return (
    <span className="shrink-0 text-right tabular-nums">
      <span className={`block font-semibold ${cc.buffered ? SOURCE_TEXT.tuc : SOURCE_TEXT[cc.source ?? ''] ?? 'text-emerald-300'}`}>{fmtRp(cc.cost)}</span>
      {label && (aged
        ? <span className="block text-[10px] font-semibold text-amber-400" title={tf('Price is from {d}. Check it again with the supplier.', { d: cc.asOf ?? '' })}>⚠ {tf('aged · {src}', { src: label })}</span>
        : <span className="block text-[10px] text-slate-500" title={cc.buffered ? t('Standard cost: recent landed cost plus a safety buffer set by management') : undefined}>{label}</span>)}
    </span>
  );
}

/** The tag before a wording, by where it came from. Codes, as in EPC Proposal. */
const TAG: Record<Suggestion['source'], { text: string; cls: string }> = {
  library: { text: 'LIB', cls: 'bg-violet-500/20 text-violet-300' },
  proposal: { text: 'PREV', cls: 'bg-amber-500/20 text-amber-300' },
  bom: { text: 'BOM', cls: 'bg-sky-500/15 text-sky-300' },
  crm: { text: 'CRM', cls: 'bg-slate-700 text-slate-300' },
};

const compLabel = (c: Component) => c.internal_description || c.supplier_model;

export function DescPicker({ value, linked, offerable, costFor, past, onType, onPickComponent, onPickPast }: {
  value: string;
  /** The row is linked to a catalogue item. */
  linked: boolean;
  offerable: Component[];
  costFor: (componentId: string) => TaggedCost | null;
  past: Suggestion[] | undefined;
  onType: (v: string) => void;
  onPickComponent: (c: Component) => void;
  onPickPast: (s: Suggestion) => void;
}) {
  const { t, tf } = useT();
  const ref = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);

  const q = value.trim();
  const { comps, more } = useMemo(() => {
    if (!open || q.length < 2) return { comps: [] as Component[], more: 0 };
    const m = catalogMatches(offerable, q, { limit: 10 });
    return { comps: m.shown, more: m.total - m.shown.length };
  }, [open, q, offerable]);
  const prev = useMemo(() => {
    if (!open || !q) return [] as Suggestion[];
    const names = new Set(comps.map((c) => libNorm(compLabel(c))));
    return rankSuggestions(past, q, 12).filter((s) => !names.has(libNorm(s.value))).slice(0, 8);
  }, [open, q, past, comps]);
  const count = comps.length + prev.length;
  const byId = useMemo(() => new Map(offerable.map((c) => [String(c.component_id), c])), [offerable]);

  // Keep the list under the input while the page or the table scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (r) setBox({ left: Math.max(16, Math.min(r.left, window.innerWidth - 476)), top: r.bottom + 4 });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  const close = () => { setOpen(false); setActive(0); };
  const pickAt = (i: number) => {
    if (i < comps.length) onPickComponent(comps[i]);
    else if (prev[i - comps.length]) onPickPast(prev[i - comps.length]);
    close();
  };

  return (
    <>
      <input ref={ref} value={value} autoComplete="off" role="combobox" aria-expanded={open && count > 0} aria-controls={listId}
        title={linked ? t('Linked to a catalogue item') : undefined}
        placeholder={t('Type to search the catalogue and earlier rows…')}
        onChange={(e) => { onType(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => { if (value.trim()) setOpen(true); }}
        onBlur={close}
        onKeyDown={(e) => {
          if (!open || count === 0) { if (e.key === 'Escape') close(); return; }
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % count); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + count) % count); }
          else if (e.key === 'Escape') { e.preventDefault(); close(); }
          else if (e.key === 'Enter') { e.preventDefault(); pickAt(active); }
          else if (e.key === 'Tab') pickAt(active);
        }}
        className={`${CELL} ${linked ? 'pr-5' : ''}`} />
      {linked && (
        <svg className="absolute right-3 top-[11px] w-3 h-3 text-emerald-400/70 pointer-events-none" aria-hidden fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 010 5.656l-3 3a4 4 0 01-5.656-5.656l1.5-1.5m7.156-7.156a4 4 0 015.656 5.656l-1.5 1.5" />
        </svg>
      )}
      {open && box && count > 0 && (
        <div id={listId} role="listbox" className="fixed z-50 w-[460px] max-w-[calc(100vw-32px)] max-h-80 overflow-y-auto bg-slate-900 border border-slate-700 rounded-xl shadow-2xl text-xs"
          style={{ left: box.left, top: box.top }} onMouseDown={(e) => e.preventDefault()}>
          {comps.length > 0 && <p className="px-3 pt-2 pb-1 text-[9px] uppercase tracking-wider text-slate-600">{t('Catalogue')}</p>}
          {comps.map((c, i) => {
            const cc = costFor(String(c.component_id));
            return (
              <button key={c.component_id} type="button" onClick={() => pickAt(i)} onMouseEnter={() => setActive(i)}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 ${active === i ? 'bg-slate-800' : ''}`}>
                <span className="min-w-0">
                  <span className="block text-slate-200 font-medium truncate">{compLabel(c)}</span>
                  <span className="block text-[10px] text-slate-500 truncate">
                    {[c.brand, c.category ? (CATEGORY_LABELS[c.category] ?? c.category) : null, c.internal_description ? c.supplier_model : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {cc ? <CostCell cc={cc} /> : <span className="shrink-0 text-[10px] text-slate-600">{t('no price data')}</span>}
              </button>
            );
          })}
          {more > 0 && (
            <p className="px-3 py-1.5 text-[10px] text-slate-500 border-t border-slate-800">
              {tf('+{n} more catalogue items match — keep typing to narrow', { n: more })}
            </p>
          )}
          {prev.length > 0 && <p className="px-3 pt-2 pb-1 text-[9px] uppercase tracking-wider text-slate-600 border-t border-slate-800">{t('Description Library & previous proposals')}</p>}
          {prev.map((s, j) => {
            const i = comps.length + j;
            const c = s.componentId ? byId.get(s.componentId) : undefined;
            const cc = c ? costFor(String(c.component_id)) : null;
            const tag = TAG[s.source];
            return (
              <button key={`p-${s.source}-${s.value}`} type="button" onClick={() => pickAt(i)} onMouseEnter={() => setActive(i)}
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 ${active === i ? 'bg-slate-800' : ''}`}>
                <span className="min-w-0">
                  <span className="block text-slate-200 font-medium truncate" title={s.value}>
                    <span className={`mr-1.5 px-1 py-0.5 rounded text-[9px] font-bold align-middle ${tag.cls}`}>{tag.text}</span>{s.value}
                  </span>
                  <span className="block text-[10px] text-slate-500 truncate">
                    {[s.brand, s.unit, s.uses > 1 ? tf('Used {n}×', { n: s.uses }) : null].filter(Boolean).join(' · ')}
                  </span>
                  {s.usedIn?.length ? (
                    <span className="block text-[10px] text-slate-500 truncate" title={s.usedIn.join(', ')}>{tf('In {where}', { where: s.usedIn.join(', ') })}</span>
                  ) : null}
                </span>
                {cc && <span className="shrink-0" title={t("Today's catalogue cost of the linked item")}><CostCell cc={cc} /></span>}
              </button>
            );
          })}
          <button type="button" onClick={close} className="w-full text-left px-3 py-1.5 text-[10px] text-slate-500 hover:text-slate-300 border-t border-slate-800">{t('Keep as typed')}</button>
        </div>
      )}
    </>
  );
}
