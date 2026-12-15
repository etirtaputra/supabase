/**
 * Suggestions for the BOM Calculator's text fields, from what was typed before
 * (owner, 2026-12-11: "for bom calculator fields, implement autocomplete list
 * based on previous entries").
 *
 * Sources, all read by the page (hooks/useBomSuggestions):
 *  - every saved calculation (10.6_bom_calcs) and the one on screen — every
 *    free-text field below;
 *  - CRM customers (20.0) and past EPC proposals (10.0) — customer, location;
 *  - the EPC Description Library (10.4) and past EPC proposal lines (10.2) —
 *    BOM row descriptions, with unit, brand and catalogue link.
 *
 * No source carries a supplier name: the BOM Calculator never stores one, and
 * the supplier tables are not read. Sales cannot open the calculator, and the
 * hook loads nothing for a role that cannot.
 *
 * Pure functions, no I/O.
 */
import { libNorm } from '../libraryMatch.ts';

export type SuggestField =
  | 'customer' | 'location'
  | 'moduleModel' | 'inverterModel' | 'groupLabel' | 'roofLabel'
  | 'segmentLabel' | 'trayRun' | 'trayCable'
  | 'mountingArray' | 'mountingSet' | 'supportName' | 'railName'
  | 'civilArea' | 'omItem' | 'worksItem' | 'crewRole'
  | 'bomDescription' | 'bomUnit' | 'bomRemark';

export type SuggestSource = 'bom' | 'crm' | 'proposal' | 'library';

export interface Suggestion {
  value: string;
  /** How many calculations (or proposals, library uses) used this wording. */
  uses: number;
  /** ISO time it was last used; '' when unknown. */
  last: string;
  /** Where it came from, best first when one wording has several. */
  source: SuggestSource;
  /** For a BOM description: what the row it came from carried. */
  unit?: string;
  componentId?: string | null;
  /** For a BOM description: the brand the row or library entry carried. */
  brand?: string;
  /** For a BOM description: where it was used, newest first, at most USED_IN_MAX names
   *  (an EPC proposal's number and customer, a calculation's title). Never a supplier. */
  usedIn?: string[];
}

/** How many places a wording names. */
export const USED_IN_MAX = 3;
/** Add a place to a wording's list: once, newest first, at most USED_IN_MAX. */
function noteUse(s: { usedIn?: string[] }, names: (string | null | undefined)[] | undefined) {
  for (const n of names ?? []) {
    const name = (n ?? '').trim();
    if (!name) continue;
    const list = s.usedIn ?? [];
    if (list.includes(name) || list.length >= USED_IN_MAX) continue;
    s.usedIn = [...list, name];
  }
}

export type SuggestionBook = Partial<Record<SuggestField, Suggestion[]>>;

/** A wording from a source other than the calculations. */
export interface SourceItem { value: string; source: SuggestSource; uses?: number; last?: string | null; unit?: string; componentId?: string | null; brand?: string; usedIn?: string[] }

export interface PastCalc { calcId: string; doc: unknown; updatedAt: string | null; title?: string | null }

/** How a calculation is named where a wording says where it was used. */
export function calcName(c: { title?: string | null; doc?: unknown }): string {
  const title = str(c.title);
  if (title) return `BoM ${title}`;
  const customer = str(obj(obj(c.doc)?.project)?.customer);
  return customer ? `BoM ${customer}` : '';
}

const SOURCE_ORDER: Record<SuggestSource, number> = { crm: 0, library: 1, bom: 2, proposal: 3 };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj).filter((x): x is Obj => !!x) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** One wording seen in one calculation. */
interface Seen { field: SuggestField; value: string; unit?: string; componentId?: string | null; brand?: string }

/** Every free-text value one calculation holds. Tolerates old and partial documents. */
export function valuesOf(doc: unknown): Seen[] {
  const d = obj(doc);
  if (!d) return [];
  const out: Seen[] = [];
  const add = (field: SuggestField, v: unknown, more?: Partial<Seen>) => {
    const value = str(v);
    if (value) out.push({ field, value, ...more });
  };
  const project = obj(d.project);
  add('customer', project?.customer);
  add('location', project?.location);
  add('moduleModel', obj(d.module)?.model);
  for (const g of arr(d.inverterGroups)) { add('groupLabel', g.label); add('inverterModel', obj(g.inverter)?.model); }
  for (const r of arr(d.roofs)) add('roofLabel', r.label);
  for (const s of arr(d.acSegments)) add('segmentLabel', s.label);
  for (const t of arr(obj(d.raceway)?.trays)) {
    add('trayRun', t.label);
    for (const c of arr(t.cables)) add('trayCable', c.label);
  }
  const mounting = obj(d.mounting);
  for (const s of arr(mounting?.sets)) { add('mountingSet', s.label); add('supportName', s.supportName); add('railName', s.railName); }
  for (const a of arr(mounting?.arrays)) add('mountingArray', a.label);
  const civil = obj(d.civil);
  for (const a of arr(civil?.areas)) add('civilArea', a.label);
  for (const i of arr(obj(civil?.om)?.items)) add('omItem', i.label);
  const works = obj(d.works);
  for (const i of arr(works?.items)) add('worksItem', i.label);
  for (const c of arr(works?.crew)) add('crewRole', c.label);
  for (const r of arr(d.rows)) {
    add('bomDescription', r.description, { unit: str(r.unit) || undefined, componentId: str(r.componentId) || null, brand: str(r.brand) || undefined });
    add('bomUnit', r.unit);
    add('bomRemark', r.remarks);
  }
  return out;
}

/**
 * The book from saved calculations: one entry per wording (case, spacing and
 * punctuation aside), counted once per calculation, the newest spelling kept.
 * `skipCalcId` leaves out the saved copy of the calculation on screen — pass
 * its live document as `live` instead, so what was just typed elsewhere on the
 * page is offered too.
 */
export function harvestCalcs(calcs: PastCalc[], live?: { doc: unknown; at: string } | null, skipCalcId?: string | null): SuggestionBook {
  const list = calcs.filter((c) => c.calcId !== skipCalcId)
    .map((c) => ({ doc: c.doc, at: c.updatedAt ?? '', name: calcName(c) }));
  if (live) list.push({ doc: live.doc, at: live.at, name: '' });
  // Newest first, so the first spelling met is the newest one.
  list.sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0));
  const book: SuggestionBook = {};
  const index = new Map<string, Suggestion>();
  for (const c of list) {
    const inThis = new Set<string>();
    for (const s of valuesOf(c.doc)) {
      const key = `${s.field}|${libNorm(s.value)}`;
      if (!libNorm(s.value)) continue;
      const hit = index.get(key);
      if (!hit) {
        const sug: Suggestion = { value: s.value, uses: 1, last: c.at, source: 'bom' };
        if (s.field === 'bomDescription') { sug.unit = s.unit; sug.componentId = s.componentId ?? null; if (s.brand) sug.brand = s.brand; noteUse(sug, [c.name]); }
        index.set(key, sug);
        (book[s.field] ??= []).push(sug);
        inThis.add(key);
      } else if (!inThis.has(key)) {
        hit.uses += 1;
        inThis.add(key);
        if (s.field === 'bomDescription') noteUse(hit, [c.name]);
      }
    }
  }
  return book;
}

/**
 * Add another source's wordings to a field. A wording already in the book
 * keeps one entry: the uses add up, the newest date stays, and the CRM's or the
 * library's spelling wins over a typed one (it is the approved spelling).
 */
export function addSource(book: SuggestionBook, field: SuggestField, items: SourceItem[]): SuggestionBook {
  const list = [...(book[field] ?? [])].map((s) => ({ ...s }));
  const byKey = new Map(list.map((s) => [libNorm(s.value), s]));
  for (const it of items) {
    const value = str(it.value);
    const key = libNorm(value);
    if (!key) continue;
    const uses = Math.max(0, Number(it.uses ?? 1)) || 0;
    const last = it.last ?? '';
    const hit = byKey.get(key);
    if (!hit) {
      const s: Suggestion = { value, uses, last, source: it.source };
      if (it.unit) s.unit = it.unit;
      if (it.componentId) s.componentId = it.componentId;
      if (it.brand) s.brand = it.brand;
      noteUse(s, it.usedIn);
      list.push(s); byKey.set(key, s);
      continue;
    }
    hit.uses += uses;
    if (last > hit.last) hit.last = last;
    if (SOURCE_ORDER[it.source] < SOURCE_ORDER[hit.source]) { hit.value = value; hit.source = it.source; }
    if (!hit.unit && it.unit) hit.unit = it.unit;
    if (!hit.brand && it.brand) hit.brand = it.brand;
    if (!hit.componentId && it.componentId) hit.componentId = it.componentId;
    noteUse(hit, it.usedIn);
  }
  return { ...book, [field]: list };
}

/**
 * What to show under a field, best first. Empty query: the most used. Typed:
 * every word appears, in any order; starts with the query › holds it as a
 * phrase › all words; then most used, newest, A–Z. The value already in the
 * field is not offered back.
 */
export function rankSuggestions(list: Suggestion[] | undefined, query: string, limit = 8): Suggestion[] {
  if (!list?.length) return [];
  const q = libNorm(query);
  const qw = q.split(' ').filter(Boolean);
  const scored: { s: Suggestion; rank: number }[] = [];
  for (const s of list) {
    const v = libNorm(s.value);
    if (!v || v === q) continue;
    if (qw.length && !qw.every((w) => v.includes(w))) continue;
    const rank = !qw.length ? 0 : v.startsWith(q) ? 3 : v.includes(q) ? 2 : 1;
    scored.push({ s, rank });
  }
  scored.sort((a, b) => b.rank - a.rank
    || b.s.uses - a.s.uses
    || (b.s.last > a.s.last ? 1 : b.s.last < a.s.last ? -1 : 0)
    || a.s.value.localeCompare(b.s.value));
  return scored.slice(0, limit).map((x) => x.s);
}
