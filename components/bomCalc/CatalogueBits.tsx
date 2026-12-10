'use client';
/**
 * Model first (owner, 2026-12-10). The pieces the BoM Calculator uses to show
 * where each value came from:
 *
 *   • CatNum — a number field that marks an engineer override in amber and
 *     keeps the catalogue value beside it, with a button to go back to it;
 *   • CatalogueSelect — a catalogue picker that says, per item, why it is not
 *     ready (the missing spec keys), so the team knows what to fill;
 *   • Readiness — the same, under the picked item, with a link to the item;
 *   • CatalogueChanged — the catalogue moved since the pick: take the new values,
 *     keep the overrides;
 *   • SourceTag — catalogue / engineer / IEC 60228 / missing.
 */
import React, { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/hooks/useT';
import { CELL, NumField, SMALL_BTN } from '@/components/bomCalc/Fields';
import { calcReadiness, specCounts, specNum, type CalcReadiness } from '@/lib/bomCalc/specs';
import { showValue, type Override } from '@/lib/bomCalc/catalogue';
import type { ValueSource } from '@/lib/bomCalc/dc';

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
  const over = !!cat?.over;
  return (
    <div>
      <input value={text} inputMode="text" placeholder="5 or 4/5/5"
        title={t('One number when every MPPT takes the same, or one count per MPPT: 4/5/5/4/5/5.')}
        onChange={(e) => {
          setText(e.target.value);
          const l = specCounts(e.target.value);
          if (l) onChange({ stringsPerMppt: Math.max(...l), stringsPerMpptList: l });
          else if (e.target.value.trim() === '') onChange({ stringsPerMppt: null, stringsPerMpptList: null });
          else if (/^\s*\d+\s*$/.test(e.target.value)) onChange({ stringsPerMppt: specNum(e.target.value), stringsPerMpptList: null });
        }}
        className={`${CELL} tabular-nums text-right ${over ? OVER : ''}`} />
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

export function CatalogueSelect({ items, value, onPick, placeholder, className = '' }: {
  items: CatItem[]; value: string | null | undefined; onPick: (it: CatItem) => void; placeholder: string; className?: string;
}) {
  const { tf } = useT();
  return (
    <select value={value ?? ''} className={`${CELL} ${className}`}
      onChange={(e) => { const it = items.find((m) => m.component_id === e.target.value); if (it) onPick(it); }}>
      <option value="">{placeholder}</option>
      {items.map((m) => {
        const line = readinessText(calcReadiness(m.category, m.specifications), tf);
        return <option key={m.component_id} value={m.component_id}>{line ? `${m.supplier_model} — ${line}` : m.supplier_model}</option>;
      })}
    </select>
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
