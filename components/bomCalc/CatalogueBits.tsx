'use client';
/**
 * Model first (owner, 2026-12-10). The pieces the BoM Calculator uses to show
 * where each value came from:
 *
 *   • CatNum — a number field that marks an engineer override in amber and
 *     keeps the catalogue value beside it, with a button to go back to it;
 *   • CatalogueSelect — a searchable catalogue picker, ready items first, that
 *     says per item why it is not ready (the missing spec keys);
 *   • Readiness — the same, under the picked item, with a link to the item;
 *   • CatalogueChanged — the catalogue moved since the pick: take the new values,
 *     keep the overrides;
 *   • SourceTag — catalogue / engineer / IEC 60228 / missing.
 */
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/hooks/useT';
import { CELL, NumField, SMALL_BTN, fitWidth, useInForm } from '@/components/bomCalc/Fields';
import { calcReadiness, specCounts, specNum, type CalcReadiness } from '@/lib/bomCalc/specs';
import { showValue, type Override } from '@/lib/bomCalc/catalogue';
import type { ValueSource } from '@/lib/bomCalc/dc';
import { pickerGroups } from '@/lib/bomCalc/pickerSearch';

export interface CatItem { component_id: string; supplier_model: string; category: string; specifications: Record<string, unknown> | null }

/** What the field compares against: the catalogue value, and whether the value used differs. */
export interface CatRef { value: unknown; over: boolean; reset: () => void }

const OVER = '!border-amber-500/70 !bg-amber-500/5';

function CatNote({ cat }: { cat: CatRef }) {
  const { t, tf } = useT();
  return (
    <button type="button" onClick={cat.reset} title={t('You changed this value. Press to go back to the catalogue value.')}
      className="block w-full text-left text-[10px] text-amber-300 hover:text-amber-200 truncate">
      {tf('catalogue {v} ↺', { v: showValue(cat.value === 0 ? null : cat.value) })}
    </button>
  );
}

/** A number field tied to a catalogue value. No `cat` = nothing picked: a plain field. */
export function CatNum({ value, onChange, cat, placeholder, title }: {
  value: number | null; onChange: (v: number | null) => void; cat?: CatRef | null; placeholder?: string; title?: string;
}) {
  const over = !!cat?.over;
  return (
    <div>
      <NumField value={value} onChange={onChange} placeholder={placeholder} title={title} className={over ? OVER : ''} />
      {over && cat && <CatNote cat={cat} />}
    </div>
  );
}

/**
 * Strings per MPPT, one field: "5" for every MPPT alike, or "4/5/5/4/5/5" for
 * a list (one count per MPPT). Hands up the list and the largest count.
 */
export function StringsPerMpptField({ single, list, onChange, cat }: {
  single: number | null; list: number[] | null | undefined;
  onChange: (v: { stringsPerMppt: number | null; stringsPerMpptList: number[] | null }) => void; cat?: CatRef | null;
}) {
  const shown = list && list.length ? list.join('/') : single == null ? '' : String(single);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) { setSeen(shown); setText(shown); }
  const { t } = useT();
  const inForm = useInForm();
  const over = !!cat?.over;
  return (
    <div>
      <input value={text} inputMode="text" placeholder="5 or 4/5/5"
        style={inForm ? { width: fitWidth(Math.max(text.length, 10)) } : undefined}
        title={t('One number when every MPPT takes the same, or one count per MPPT: 4/5/5/4/5/5.')}
        onChange={(e) => {
          setText(e.target.value);
          const l = specCounts(e.target.value);
          if (l) onChange({ stringsPerMppt: Math.max(...l), stringsPerMpptList: l });
          else if (e.target.value.trim() === '') onChange({ stringsPerMppt: null, stringsPerMpptList: null });
          else if (/^\s*\d+\s*$/.test(e.target.value)) onChange({ stringsPerMppt: specNum(e.target.value), stringsPerMpptList: null });
        }}
        className={`${CELL} tabular-nums ${inForm ? '' : 'text-right'} ${over ? OVER : ''}`} />
      {over && cat && <CatNote cat={cat} />}
    </div>
  );
}

/** A picker option's label: the model, and why it is not ready for the calculator. */
export function readinessText(r: CalcReadiness, tf: (en: string, v: Record<string, string | number>) => string): string | null {
  if (!r.ready) return tf('not ready: {keys} missing', { keys: r.missing.join(', ') });
  if (r.weak.length) return tf('{keys} missing', { keys: r.weak.map((w) => w.key).join(', ') });
  return null;
}

/** How many rows the open list draws; typing narrows the rest. */
const PICKER_ROWS = 150;

/**
 * The catalogue picker (owner, 2026-12-12: "List ready items first" and "make
 * the list searchable with autocomplete"). Type to filter by any words of the
 * model name; items fully ready for the calculator come first, then items with
 * gaps, each with the gap label. ↑ ↓ move, Enter picks, Esc closes and keeps
 * the pick. The list is drawn `fixed`, so a table's overflow cannot clip it.
 */
export function CatalogueSelect({ items, value, onPick, placeholder, className = '' }: {
  items: CatItem[]; value: string | null | undefined; onPick: (it: CatItem) => void; placeholder: string; className?: string;
}) {
  const { t, tf } = useT();
  const picked = useMemo(() => items.find((m) => m.component_id === value) ?? null, [items, value]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [box, setBox] = useState<{ left: number; top: number; width: number; maxH: number } | null>(null);

  const groups = useMemo(() => (open ? pickerGroups(items, query) : { ready: [], gaps: [] }), [open, items, query]);
  const flat = useMemo(() => [...groups.ready, ...groups.gaps], [groups]);
  const shown = flat.slice(0, PICKER_ROWS);
  const readyShown = Math.min(groups.ready.length, shown.length);

  // Keep the list under the input while the page or a table scrolls; open upwards near the bottom.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const width = Math.min(Math.max(r.width, 340), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      if (below < 200 && r.top > below) setBox({ left, top: Math.max(8, r.top - Math.min(320, r.top - 8) - 2), width, maxH: Math.min(320, r.top - 10) });
      else setBox({ left, top: r.bottom + 2, width, maxH: Math.min(320, Math.max(160, below)) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  // The row under the keyboard stays in view.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const close = () => { setOpen(false); setQuery(''); };
  const pick = (it: CatItem) => { onPick(it); close(); ref.current?.blur(); };
  const label = (m: CatItem) => readinessText(calcReadiness(m.category, m.specifications), tf);

  const row = (m: CatItem, i: number) => {
    const line = label(m);
    const isPicked = m.component_id === value;
    return (
      <button key={m.component_id} type="button" role="option" aria-selected={i === active} data-row={i}
        onMouseDown={(e) => { e.preventDefault(); pick(m); }} onMouseEnter={() => setActive(i)}
        className={`w-full text-left px-2.5 py-1.5 text-[11px] border-t border-white/[0.04] ${i === active ? 'bg-emerald-600/25 text-white' : 'text-slate-300 hover:bg-white/10'}`}>
        <span className="block truncate" title={m.supplier_model}>{isPicked ? '✓ ' : ''}{m.supplier_model}</span>
        {line && <span className="block truncate text-[10px] text-amber-300/80" title={line}>{line}</span>}
      </button>
    );
  };
  const head = (text: string, n: number) => (
    <p className="sticky top-0 z-10 px-2.5 pt-1.5 pb-1 text-[9px] uppercase tracking-wider text-slate-500 bg-slate-900">{text} · {n}</p>
  );

  const pickedLine = picked ? label(picked) : null;
  return (
    <>
      <input ref={ref} value={open ? query : picked?.supplier_model ?? ''} placeholder={open && picked ? picked.supplier_model : placeholder}
        title={picked ? (pickedLine ? `${picked.supplier_model} — ${pickedLine}` : picked.supplier_model) : t('Type to search the catalogue')}
        autoComplete="off" spellCheck={false}
        role="combobox" aria-controls={listId} aria-expanded={open} aria-autocomplete="list"
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => { setOpen(true); setQuery(''); setActive(0); }}
        onClick={() => { if (!open) { setOpen(true); setActive(0); } }}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); setActive((i) => Math.min(i + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter') { if (open && shown[active]) { e.preventDefault(); pick(shown[active]); } }
          else if (e.key === 'Escape') { e.preventDefault(); close(); ref.current?.blur(); }
          else if (e.key === 'Tab') { close(); }
        }}
        className={`${CELL} ${className} ${!open && picked && pickedLine ? '!border-amber-500/50' : ''}`} />
      {open && box && (
        <div id={listId} ref={listRef} role="listbox" style={{ position: 'fixed', left: box.left, top: box.top, width: box.width, maxHeight: box.maxH, zIndex: 60 }}
          className="overflow-y-auto bg-slate-900 border border-slate-700 rounded-lg shadow-2xl">
          {shown.length === 0 && <p className="px-2.5 py-2 text-[11px] text-slate-500">{t('No catalogue item has these words.')}</p>}
          {readyShown > 0 && head(t('Ready'), groups.ready.length)}
          {shown.slice(0, readyShown).map((m, i) => row(m, i))}
          {shown.length > readyShown && head(t('With gaps'), groups.gaps.length)}
          {shown.slice(readyShown).map((m, i) => row(m, readyShown + i))}
          {flat.length > shown.length && (
            <p className="px-2.5 py-1.5 text-[10px] text-slate-500 border-t border-white/[0.04]">{tf('{n} more. Type to narrow the list.', { n: flat.length - shown.length })}</p>
          )}
        </div>
      )}
    </>
  );
}

/** Under the picked item: which spec keys are missing, and which check each one switches off. */
export function Readiness({ item }: { item: CatItem | null | undefined }) {
  const { t, tf } = useT();
  if (!item) return null;
  const r = calcReadiness(item.category, item.specifications);
  if (r.ready && r.weak.length === 0) return null;
  return (
    <div className={`text-[11px] rounded-lg border px-2.5 py-1.5 ${r.ready ? 'border-amber-500/25 bg-amber-500/5 text-amber-200' : 'border-red-500/25 bg-red-500/5 text-red-200'}`}>
      {!r.ready && <div>{tf('Not ready for the calculator: {keys} missing in the catalogue.', { keys: r.missing.join(', ') })}</div>}
      {r.weak.length > 0 && (
        <div>{t('Missing in the catalogue, so a check is off:')} {r.weak.map((w) => `${w.key} (${w.check})`).join('; ')}</div>
      )}
      <Link href={`/items/${item.component_id}`} className="underline text-slate-300 hover:text-white">{t('Fill the specifications on the item page')}</Link>
    </div>
  );
}

/** The catalogue moved since the pick: show what, and take the new values (overrides stay). */
export function CatalogueChanged({ changes, onTake, noSnapshot, onTrack }: {
  changes: Override[]; onTake: () => void; noSnapshot?: boolean; onTrack?: () => void;
}) {
  const { t } = useT();
  if (noSnapshot && onTrack) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
        <span>{t('This calculation was filled before overrides were marked.')}</span>
        <button type="button" className={SMALL_BTN} onClick={onTrack}>{t('Compare with the catalogue')}</button>
      </div>
    );
  }
  if (changes.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] rounded-lg border border-sky-500/25 bg-sky-500/5 px-2.5 py-1.5 text-sky-200">
      <span>{t('The catalogue changed since this was picked:')} {changes.map((c) => `${c.label} ${showValue(c.catalogue)} → ${showValue(c.value)}`).join('; ')}</span>
      <button type="button" className={SMALL_BTN} onClick={onTake}>{t('Take the new values (your changes stay)')}</button>
    </div>
  );
}

const SOURCE_STYLE: Record<ValueSource, string> = {
  catalogue: 'text-emerald-300', engineer: 'text-amber-300', iec: 'text-slate-400', missing: 'text-red-300',
};

export function SourceTag({ source }: { source: ValueSource }) {
  const { t } = useT();
  const label = { catalogue: t('catalogue'), engineer: t('engineer'), iec: 'IEC 60228', missing: t('not in catalogue') }[source];
  return <span className={`text-[10px] ${SOURCE_STYLE[source]}`}>{label}</span>;
}
