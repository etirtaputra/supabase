/**
 * The catalogue picker's search (owner, 2026-12-12: "List ready items first"
 * and "make the list searchable with autocomplete … as little resistance as
 * possible").
 *
 *  - Items fully ready for the calculator (no missing or weak spec keys) come
 *    first, then items with gaps. Each group keeps the page's own order.
 *  - Search: every word typed must be in the model name. Case, spaces, dots
 *    and "×" do not count, so "nyy 4x95", "NYY4X95" and "4 x 95" all find
 *    "NYY 4 x 95 mm²". A name that starts with the typed text rises in its
 *    group.
 *
 * Only the model name is searched. Pure functions, no I/O.
 */
import { calcReadiness } from './specs.ts';

export interface PickerItem { component_id: string; supplier_model: string; category: string; specifications: Record<string, unknown> | null }

/** Lower case, "×" → "x", every space, dot, dash and slash out. */
export function squash(s: string): string {
  return s.toLowerCase().replace(/×/g, 'x').replace(/[\s.\-_/,()]+/g, '');
}

/** The words of a search, squashed; empty words dropped. */
export function searchWords(q: string): string[] {
  return q.split(/\s+/).map(squash).filter(Boolean);
}

/** Every word is in the model name. No words: every item matches. */
export function matchesModel(model: string, words: string[]): boolean {
  if (words.length === 0) return true;
  const hay = squash(model);
  return words.every((w) => hay.includes(w));
}

export function isFullyReady(it: PickerItem): boolean {
  const r = calcReadiness(it.category, it.specifications);
  return r.ready && r.weak.length === 0;
}

export interface PickerGroups<T extends PickerItem> { ready: T[]; gaps: T[] }

/** The items that match the search, ready ones first. */
export function pickerGroups<T extends PickerItem>(items: T[], query: string): PickerGroups<T> {
  const words = searchWords(query);
  const whole = squash(query);
  const ready: T[] = [];
  const gaps: T[] = [];
  for (const it of items) {
    if (!matchesModel(it.supplier_model, words)) continue;
    (isFullyReady(it) ? ready : gaps).push(it);
  }
  if (whole) {
    // A name that starts with what was typed comes first; the rest keep their order.
    const starts = (it: T) => (squash(it.supplier_model).startsWith(whole) ? 0 : 1);
    const order = (list: T[]) => list.map((it, i) => ({ it, i })).sort((a, b) => starts(a.it) - starts(b.it) || a.i - b.i).map((x) => x.it);
    return { ready: order(ready), gaps: order(gaps) };
  }
  return { ready, gaps };
}
