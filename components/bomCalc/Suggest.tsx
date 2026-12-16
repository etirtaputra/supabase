'use client';
/**
 * A text input that offers what was typed before (lib/bomCalc/suggest.ts).
 * The page puts the suggestion book in SuggestContext; any TextField given a
 * `suggest` field reads it. Without the context, or with nothing to offer,
 * it is a plain input.
 *
 * The list is drawn `fixed` under the input, so a table's overflow cannot
 * clip it. ↑ ↓ move, Enter picks, Esc closes; typing past the list keeps what
 * was typed.
 */
import React, { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rankSuggestions, type Suggestion, type SuggestField, type SuggestionBook } from '@/lib/bomCalc/suggest';
import { useT } from '@/hooks/useT';

export const SuggestContext = createContext<SuggestionBook | null>(null);

/** The suggestion list for one field, or undefined when the page gives none. */
export function useSuggestions(field: SuggestField | undefined): Suggestion[] | undefined {
  const book = useContext(SuggestContext);
  return field && book ? book[field] : undefined;
}

/** The tag beside a suggestion that did not come from a calculation. 'CRM' is a code, the same in both languages. */
const SOURCE_TAG: Record<Suggestion['source'], string | null> = { crm: null, library: 'Library', proposal: 'Past proposal', bom: null };

export function SuggestInput({ value, onChange, onPick, list, placeholder, title, className, limit = 8 }: {
  value: string; onChange: (v: string) => void;
  /** A suggestion was picked (after onChange with its value). */
  onPick?: (s: Suggestion) => void;
  list: Suggestion[]; placeholder?: string; title?: string; className?: string; limit?: number;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);
  const shown = useMemo(() => (open ? rankSuggestions(list, value, limit) : []), [open, list, value, limit]);

  // Keep the list under the input while the page or a table scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (r) setBox({ left: r.left, top: r.bottom + 2, width: Math.max(r.width, 220) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  const pick = (s: Suggestion) => {
    onChange(s.value);
    onPick?.(s);
    setOpen(false);
    setActive(-1);
  };

  return (
    <>
      <input ref={ref} value={value} placeholder={placeholder} title={title} autoComplete="off"
        role="combobox" aria-controls={listId} aria-expanded={open && shown.length > 0} aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
          else if (e.key === 'Enter' && open && active >= 0 && shown[active]) { e.preventDefault(); pick(shown[active]); }
          else if (e.key === 'Escape') { setOpen(false); }
        }}
        className={className} />
      {open && box && shown.length > 0 && (
        <div id={listId} role="listbox" style={{ position: 'fixed', left: box.left, top: box.top, width: box.width, zIndex: 60 }}
          className="max-h-64 overflow-y-auto bg-slate-900 border border-slate-700 rounded-lg shadow-2xl">
          <p className="px-2.5 pt-1.5 pb-1 text-[9px] uppercase tracking-wider text-slate-500">{t('Used before')}</p>
          {shown.map((s, i) => (
            <button key={`${s.value}|${i}`} type="button" role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(s); }} onMouseEnter={() => setActive(i)}
              className={`w-full flex items-center gap-2 text-left px-2.5 py-1.5 text-[11px] border-t border-white/[0.04] ${i === active ? 'bg-emerald-600/25 text-white' : 'text-slate-300 hover:bg-white/10'}`}>
              <span className="flex-1 min-w-0 truncate" title={s.value}>{s.value}</span>
              {(s.source === 'crm' || SOURCE_TAG[s.source]) && <span className="shrink-0 px-1 rounded bg-slate-800 text-[9px] text-slate-400">{s.source === 'crm' ? 'CRM' : t(SOURCE_TAG[s.source]!)}</span>}
              {s.uses > 1 && <span className="shrink-0 text-[10px] tabular-nums text-slate-500">{s.uses}×</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
