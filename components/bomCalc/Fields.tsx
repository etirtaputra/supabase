'use client';
/**
 * Inputs for the BOM Calculator. A number field keeps what is being typed
 * ("1.", "-0.2") as text and hands the number up only when it is one, so a
 * half-typed decimal never snaps back under the cursor.
 */
import React, { useContext, useState } from 'react';
import { SuggestInput, useSuggestions } from './Suggest';
import { useT } from '@/hooks/useT';
import type { SuggestField, Suggestion } from '@/lib/bomCalc/suggest';

export const CELL = 'w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-500/60 focus:outline-none text-xs text-white placeholder:text-slate-600 transition-colors';

/*
 * Inside a Labeled form field (not a table cell), a number reads left like its
 * label, and its box is as wide as its figure (owner, 2026-12-15: "the field text
 * should be aligned left similar to the title", "some field could be smaller to
 * save space? Can the box be size to scale to fit automatically?"). Table cells
 * keep the right-aligned grid under their right-aligned headers.
 */
const FormCtx = React.createContext(false);
/** True inside a Labeled field. */
export const useInForm = () => useContext(FormCtx);
/** The width of a form box that fits `chars` characters: at least 5, at most 16. */
export function fitWidth(chars: number): string {
  const n = Math.min(16, Math.max(5, chars)) + 1;
  return `calc(${n}ch + 1rem + 2px)`;
}
/** Form fields wrap along a row, each as wide as it needs. */
export const FORM_ROW = 'flex flex-wrap items-start gap-x-3 gap-y-2';

const parse = (s: string): number | null => {
  const t = s.replace(/,/g, '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export function NumField({ value, onChange, placeholder, className = '', align, title, disabled }: {
  value: number | null; onChange: (v: number | null) => void; placeholder?: string; className?: string;
  align?: 'left' | 'right'; title?: string; disabled?: boolean;
}) {
  const inForm = useInForm();
  const right = (align ?? (inForm ? 'left' : 'right')) === 'right';
  const [text, setText] = useState(value == null ? '' : String(value));
  // Follow the value when it changes from outside (a catalogue pick, a reset) —
  // adjusted during render, React's pattern for state derived from a prop.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parse(text) !== value) setText(value == null ? '' : String(value));
  }
  return (
    <input inputMode="decimal" value={text} placeholder={placeholder} title={title} disabled={disabled}
      onChange={(e) => { setText(e.target.value); const n = parse(e.target.value); if (n !== null || e.target.value.trim() === '') onChange(n); }}
      style={inForm ? { width: fitWidth(Math.max(text.length, placeholder?.length ?? 0)) } : undefined}
      className={`${CELL} tabular-nums ${right ? 'text-right' : ''} disabled:opacity-50 ${className}`} />
  );
}

/**
 * A text cell. Given `suggest`, it offers what earlier calculations (and the
 * CRM, past proposals, the description library) hold for that field —
 * components/bomCalc/Suggest.tsx, lib/bomCalc/suggest.ts.
 */
export function TextField({ value, onChange, placeholder, className = '', title, suggest, onPick }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string; title?: string;
  suggest?: SuggestField; onPick?: (s: Suggestion) => void;
}) {
  const list = useSuggestions(suggest);
  if (suggest) {
    return <SuggestInput value={value} onChange={onChange} onPick={onPick} list={list ?? []} placeholder={placeholder} title={title} className={`${CELL} ${className}`} />;
  }
  return <input value={value} placeholder={placeholder} title={title} onChange={(e) => onChange(e.target.value)} className={`${CELL} ${className}`} />;
}

/** `field` names the input for Go in the To fix list (data-field), so a problem can light it up. */
/*
 * Alignment (owner, 2026-12-11: "check that all fields dont have misalignment").
 * Every label keeps room for two lines and sits on the bottom of it, so a label
 * that wraps never pushes its input below the inputs beside it. A row of
 * fields is `items-start`; a button or a note in that row sits in `AtField`,
 * level with the inputs. Tables use GRID_TABLE: headers on one baseline, every
 * cell from the top, text level with the text inside the inputs.
 */
export const LABEL_H = 'min-h-[25px]';
/*
 * One casing for every label, header and card title: caps (owner, 2026-12-15:
 * "PV module" is not caps while the others are caps", then "Switch to caps").
 * Units keep their own case inside the caps (Caps below): kW, Voc, mm², m, Ω/km.
 */
export const LABEL_TEXT = 'text-[10px] leading-tight font-bold uppercase tracking-wider text-slate-500';

/** Units and symbols whose case carries meaning: m is metre, M is mega; kW is not KW. */
const UNIT = /(?<![A-Za-z0-9])(Rp\/Wp|kWp|kWh|kVA|kW|MWp|Wp|Voc|Vmp|Isc|Imp|mm²|m²|mm|km|Ω\/km|cos φ|k[1-3]|°C|Hz|m)(?![A-Za-z0-9²])/g;
/** Text for a caps label or header, with its units left in their own case. */
export function Caps({ children }: { children: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of children.matchAll(UNIT)) {
    if (m.index! > at) parts.push(children.slice(at, m.index));
    parts.push(<span key={m.index} className="normal-case">{m[0]}</span>);
    at = m.index! + m[0].length;
  }
  if (!parts.length) return <>{children}</>;
  if (at < children.length) parts.push(children.slice(at));
  return <>{parts}</>;
}
export function Labeled({ label, hint, children, className = '', field }: { label: string; hint?: string; children: React.ReactNode; className?: string; field?: string }) {
  // Without a width of its own, a field is as wide as its box, and a long label wraps.
  const sized = /(^|\s)(!?w-|flex-1|min-w-|max-w-)/.test(className);
  return (
    <label className={`block space-y-1 ${sized ? '' : 'max-w-[10rem]'} ${className}`} title={hint} data-field={field}>
      <span className={`flex items-end ${LABEL_H} ${LABEL_TEXT}`}><span><Caps>{label}</Caps></span></span>
      <FormCtx.Provider value={true}>{children}</FormCtx.Provider>
    </label>
  );
}

/** A button, chip or short note in a row of Labeled fields, level with their inputs. */
export function AtField({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`pt-[29px] ${className}`}><div className="min-h-[30px] flex items-center gap-1.5">{children}</div></div>;
}

/** A table of inputs: headers bottom-aligned on one baseline, cells top-aligned,
 *  cells without an input padded so their text sits level with the input text. */
export const GRID_TABLE = [
  '[&>thead>tr>th]:align-bottom [&>thead>tr>th]:leading-tight [&>thead>tr>th]:pb-1',
  '[&>tbody>tr>td]:align-top [&>tbody>tr>td]:pt-1 [&>tbody>tr>td]:pb-1',
  '[&>tbody>tr>td:not(:has(input)):not(:has(select)):not(:has(textarea)):not(:has([data-cell]))]:pt-[11px]',
].join(' ');

/*
 * One grid for every BoM table (owner, 2026-12-14, on the Price scenarios card:
 * "aligned well, fixed grid, symmetrical"). A number column has one of two
 * fixed widths, and its header, its inputs and its figures all end on the same
 * right edge. Text columns stay left and take the space that is left. A table
 * that holds a text column is `w-full table-fixed`, so the widths in its header
 * hold; one with only number columns is `w-auto`, like the scenarios card.
 */
/*
 * The widths follow the window (owner, 2026-12-14, on a laptop screen:
 * "misalignment in smaller monitor size?"): each one is a clamp on the window
 * width, so a column is the same width in every table at a given window, and
 * shrinks on a smaller screen down to a floor where its figures still fit. Each
 * table's min-width is the sum of those floors, so below it the table scrolls
 * rather than cut figures.
 */
/** Money, metres, quantities: the scenario column width. 104 px at 1280 wide, 128 px from 1600. */
export const COL_NUM = 'w-[clamp(104px,8vw,128px)] px-1.5 text-right tabular-nums';
/** Counts, %, mm and other short figures. 69 px at 1280 wide, 88 px from about 1630. */
export const COL_SHORT = 'w-[clamp(64px,5.4vw,88px)] px-1.5 text-right tabular-nums';
/** A short choice (unit, size) that reads as text. */
export const COL_PICK = 'w-[clamp(104px,8vw,128px)] px-1.5 text-left';
/** A named choice or label (array, set, category, priced as). 154 px at 1280 wide, 224 px from about 1870. */
export const COL_NAME = 'w-[clamp(140px,12vw,224px)] px-1.5 text-left';
/** A text column: left, the rest of the width. */
export const COL_TEXT = 'px-1.5 text-left';
/** Duplicate and remove, at the right edge. */
export const COL_ACT = 'w-[52px] px-1 text-right whitespace-nowrap';
/** Header row and body rows: the scenarios card's thin rules. */
export const GRID_HEAD = 'text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800';
export const GRID_ROW = 'border-b border-slate-800/50';

/**
 * A value the calculation fills, drawn as a box the size of an input (dashed,
 * so it reads as "not typed") so it lines up with the typed cells beside it.
 * data-cell keeps GRID_TABLE from padding its cell down to the text line.
 */
export const LINKED_BOX = 'h-[30px] flex items-center justify-end gap-1 px-2 rounded-lg border border-dashed border-sky-500/30 bg-sky-500/5';

/** A card takes no problem tint: the tint goes on the row or small box that holds the field
 *  (owner, 2026-12-15: "just focus on the specific row"; lib/bomCalc/issueMarks.ts).
 *  `id` lets the step menu jump to the card (lib/bomCalc/steps STEP_LINKS).
 *  `pick` (a catalogue picker) sits right after the title, at the left where the eye
 *  starts (owner, 2026-12-12); `action` (add/remove buttons) stays at the right. */
export function Card({ id, title, pick, action, children, className = '' }: { id?: string; title?: string; pick?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`bg-slate-900/40 rounded-2xl border border-slate-800/80 p-4 space-y-3 ${id ? 'scroll-mt-[calc(var(--sum-h,0px)+16px)]' : ''} ${className}`}>
      {(title || pick || action) && (
        <div className="flex flex-wrap items-center gap-2">
          {title && <h3 className={`text-sm font-bold uppercase tracking-wider text-white ${pick ? 'mr-1' : 'flex-1'}`}><Caps>{title}</Caps></h3>}
          {pick && <div className="flex-1 min-w-[240px] flex flex-wrap items-center gap-2">{pick}</div>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const SMALL_BTN = 'px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] text-slate-300 hover:text-white hover:border-slate-500 transition-colors';
export const DEL_BTN = 'text-slate-600 hover:text-red-400 transition-colors text-base leading-none px-1';
export const DUP_BTN = 'text-slate-600 hover:text-sky-300 transition-colors text-sm leading-none px-1';

/** Copy this line right under itself, every value kept (owner, 2026-12-12: "so engineers dont need to retype"). */
export function DupBtn({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return <button type="button" className={DUP_BTN} title={t('Duplicate')} aria-label={t('Duplicate')} onClick={onClick}>⧉</button>;
}
