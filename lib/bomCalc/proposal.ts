/**
 * BOM calculation → EPC proposal (owner, 2026-12-03: "snapshot with update
 * button"). The calculation never becomes the proposal and the proposal never
 * reads the calculation live. "Create proposal" writes a normal draft
 * (10.0 / 10.1 / 10.2) from the priced BOM. Later, "Update proposal" compares
 * the calculation with what the proposal holds NOW and shows every line it
 * would add, change or remove before anything is written.
 *
 *   one BOM row with a quantity   → one proposal line (material: cost, sell)
 *   the installation of a category → one line under Services › Installation
 *                                    (1 ls, sold at cost, as in the BOM)
 *   a row with quantity 0          → no line (an option not taken)
 *   a row not priced yet           → a line with no price, so the proposal's
 *                                    own checks still flag it
 *
 * Which proposal line came from which row is remembered in the calculation
 * (BomCalcDoc.proposal.items: line key → item_id). Lines typed by hand in the
 * proposal are not in that map, so an update never touches them. A line
 * moved to another section in the proposal stays where the engineer put it.
 *
 * A sent, won or lost proposal is locked (lib/lifecycles
 * PROPOSAL_LOCKED_STATES). The update then goes into a NEW REVISION, a copy
 * of it as a draft, and the calculation follows the revision.
 *
 * Pure: the page does the reading and writing (lib/bomProposalWrite.ts).
 */
import type { BomCalcDoc, BomCalcResult } from './index.ts';
import type { BomRow } from './bom.ts';
import { STANDARD_CATEGORIES } from './template.ts';
import { STANDARD_SECTIONS } from '../../types/quotes.ts';

export type ProposalGroup = 'solar_panels' | 'bos' | 'services';

/** What the calculation remembers about the proposal it wrote. */
export interface ProposalLink {
  quoteId: string;
  quoteNumber: string;
  /** When it was last written from this calculation, and by whom. */
  at: string;
  by: string;
  /** Line key (see lineKey) → 10.2_quote_items.item_id. */
  items: Record<string, string>;
  /**
   * What the BOM said for each linked line when it was last written or
   * linked (key → values). The proposal compares its lines with this to show
   * which ones were changed from the BOM (bomDeviations). Absent on links
   * saved before 2026-12-11; those compare with the calculation as it is now.
   */
  written?: Record<string, WrittenLine>;
}

/** The values of one proposal line as the BOM put it there. */
export interface WrittenLine {
  description: string;
  brand: string;
  quantity: number;
  unit: string;
  cost: number | null;
  sell: number | null;
  componentId: string | null;
}

export interface ProposalLine {
  key: string;
  group: ProposalGroup;
  section: string;
  description: string;
  brand: string;
  quantity: number;
  unit: string;
  /** Per unit, IDR. Null = not priced yet. */
  cost: number | null;
  sell: number | null;
  componentId: string | null;
  note: string;
}

/** The proposal's header figures the calculation decides. */
export interface ProposalHeader {
  kwpDc: number;
  kwAc: number;
  ppnPct: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const plainLabel = (category: string) =>
  (STANDARD_CATEGORIES.find((c) => c.key === category)?.label ?? category).replace(/^\d+\.\s*/, '');

const SECTION_OF: Record<string, { group: ProposalGroup; title: string }> = {
  modules: { group: 'solar_panels', title: 'Solar panels' },
  inverters: { group: 'bos', title: 'Inverters' },
  mounting: { group: 'bos', title: 'Array mounting kits' },
  switchgear: { group: 'bos', title: 'AC switchgears and protection devices' },
  // The section titles the proposals already use most for these (2026-12-03).
  grounding: { group: 'bos', title: 'Grounding System' },
  raceway: { group: 'bos', title: 'Cable Raceway' },
  monitoring: { group: 'bos', title: 'Monitoring systems' },
  om: { group: 'bos', title: 'Operation and Maintenance' },
  project: { group: 'services', title: 'Project works' },
  misc: { group: 'services', title: 'Logistics and misc.' },
};
export const INSTALLATION_SECTION = 'Installation';
const DC_SECTION = 'DC cables, conduits and terminators';
const AC_SECTION = 'AC cables, conduits and terminators';

/**
 * The proposal section a BOM row lands in. The BOM keeps AC and DC cable in
 * one category and the proposals keep them apart: a row linked to a DC or PV
 * figure is DC, one linked to an AC figure is AC, and a typed row is DC only
 * when its description says DC, PV or solar.
 */
export function sectionFor(row: Pick<BomRow, 'category' | 'description' | 'qty'>): { group: ProposalGroup; title: string } {
  if (row.category === 'ac_dc_cable') {
    const key = row.qty.mode === 'link' ? row.qty.key : '';
    if (/^(dc|pv)\./.test(key)) return { group: 'bos', title: DC_SECTION };
    if (/^ac\./.test(key)) return { group: 'bos', title: AC_SECTION };
    return { group: 'bos', title: /\b(DC|PV|solar)\b/i.test(row.description) ? DC_SECTION : AC_SECTION };
  }
  if (row.category === 'switchgear' && /\b(transformer|trafo)\b/i.test(row.description)) return { group: 'bos', title: 'Transformers' };
  return SECTION_OF[row.category] ?? { group: 'bos', title: plainLabel(row.category) };
}

export const lineKey = {
  row: (rowId: string) => `row:${rowId}`,
  install: (category: string) => `install:${category}`,
};

/** Every line the calculation would put in a proposal, in BOM order (installation last). */
export function proposalLines(doc: BomCalcDoc, res: BomCalcResult): ProposalLine[] {
  const priced = new Map(res.rows.map((p) => [p.id, p]));
  const lines: ProposalLine[] = [];
  const install = new Map<string, number>();
  for (const r of doc.rows) {
    const p = priced.get(r.id);
    if (!p || !(p.qty > 0)) continue;
    const { group, title } = sectionFor(r);
    const pricedAtAll = p.costUnit > 0 || p.installTotal > 0;
    lines.push({
      key: lineKey.row(r.id), group, section: title,
      description: r.description.trim() || plainLabel(r.category),
      brand: r.brand ?? '', quantity: p.qty, unit: r.unit ?? '',
      cost: pricedAtAll ? p.costUnit : null,
      sell: pricedAtAll ? p.materialUnit : null,
      componentId: r.componentId ?? null, note: (r.remarks ?? '').trim(),
    });
    if (p.installTotal > 0) install.set(r.category, round2((install.get(r.category) ?? 0) + p.installTotal));
  }
  // Installation is sold as-is in the BOM (no margin), so cost = sell.
  for (const [category, total] of install) {
    lines.push({
      key: lineKey.install(category), group: 'services', section: INSTALLATION_SECTION,
      description: `Installation — ${plainLabel(category)}`, brand: '', quantity: 1, unit: 'ls',
      cost: total, sell: total, componentId: null, note: '',
    });
  }
  return lines;
}

export function proposalHeader(doc: BomCalcDoc, res: BomCalcResult): ProposalHeader {
  const kwAc = doc.inverterGroups.reduce((s, g) => s + Math.max(0, g.count) * (g.inverter.acKw || 0), 0);
  return { kwpDc: round2(res.plantWp / 1000), kwAc: round2(kwAc), ppnPct: doc.project.ppnPct };
}

// ── The proposal as it is now ────────────────────────────────────────────────
export interface LiveSection { section_id: string; group_key: string; title: string; sort_order: number }
export interface LiveItem {
  item_id: string; section_id: string; parent_item_id?: string | null; component_id: string | null;
  description: string; brand: string | null; quantity: number | null; unit: string | null;
  cost_price: number | null; sell_price: number | null; sort_order: number; eng_note?: string | null;
}
export interface LiveHeader { status: string | null; project_type: string | null; ppn_pct: number | null; system_specs: Record<string, unknown> | null }

export type ItemField = 'description' | 'brand' | 'quantity' | 'unit' | 'cost_price' | 'sell_price' | 'component_id';
export interface FieldChange { field: ItemField; from: string | number | null; to: string | number | null }

export type LineChange =
  | { kind: 'add'; line: ProposalLine; /** The proposal had this line once and someone deleted it there. */ wasDeleted: boolean }
  | { kind: 'change'; line: ProposalLine; itemId: string; fields: FieldChange[] }
  | { kind: 'remove'; key: string; itemId: string; item: LiveItem };

export interface HeaderChange { field: 'kwp_dc' | 'kw_ac' | 'ppn_pct'; from: number | null; to: number }

export interface ProposalDiff {
  changes: LineChange[];
  header: HeaderChange[];
  /** Lines the calculation wrote that are still exactly as written. */
  same: number;
  /** Σ qty × price over the lines that came from the calculation, now and after the update. */
  before: { cost: number; sell: number };
  after: { cost: number; sell: number };
}

const numEq = (a: number | null | undefined, b: number | null | undefined) =>
  (a == null || !Number.isFinite(Number(a))) ? (b == null) : (b != null && Math.abs(Number(a) - Number(b)) < 0.005);
const strEq = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim() === (b ?? '').trim();

export function itemFields(line: ProposalLine, item: LiveItem): FieldChange[] {
  const out: FieldChange[] = [];
  if (!strEq(line.description, item.description)) out.push({ field: 'description', from: item.description, to: line.description });
  if (!strEq(line.brand, item.brand)) out.push({ field: 'brand', from: item.brand ?? '', to: line.brand });
  if (!numEq(item.quantity, line.quantity)) out.push({ field: 'quantity', from: item.quantity, to: line.quantity });
  if (!strEq(line.unit, item.unit)) out.push({ field: 'unit', from: item.unit ?? '', to: line.unit });
  if (!numEq(item.cost_price, line.cost)) out.push({ field: 'cost_price', from: item.cost_price, to: line.cost });
  if (!numEq(item.sell_price, line.sell)) out.push({ field: 'sell_price', from: item.sell_price, to: line.sell });
  if ((item.component_id ?? null) !== (line.componentId ?? null)) out.push({ field: 'component_id', from: item.component_id, to: line.componentId });
  return out;
}

const money = (qty: number | null, price: number | null) => round2((Number(qty) || 0) * (Number(price) || 0));

/**
 * What an update would do: the calculation's lines against the proposal's
 * lines NOW (the engineer may have edited them since). Hand-typed lines are
 * not in `links` and never appear here.
 */
export function diffProposal(lines: ProposalLine[], links: Record<string, string>, items: LiveItem[], header?: { now: LiveHeader; want: ProposalHeader }): ProposalDiff {
  const byId = new Map(items.map((i) => [i.item_id, i]));
  const changes: LineChange[] = [];
  let same = 0;
  const before = { cost: 0, sell: 0 }, after = { cost: 0, sell: 0 };
  const wanted = new Set(lines.map((l) => l.key));
  for (const l of lines) {
    after.cost += money(l.quantity, l.cost); after.sell += money(l.quantity, l.sell);
    const itemId = links[l.key];
    const item = itemId ? byId.get(itemId) : undefined;
    if (!item) { changes.push({ kind: 'add', line: l, wasDeleted: !!itemId }); continue; }
    before.cost += money(item.quantity, item.cost_price); before.sell += money(item.quantity, item.sell_price);
    const fields = itemFields(l, item);
    if (fields.length) changes.push({ kind: 'change', line: l, itemId: item.item_id, fields });
    else same++;
  }
  for (const [key, itemId] of Object.entries(links)) {
    if (wanted.has(key)) continue;
    const item = byId.get(itemId);
    if (!item) continue; // gone on both sides
    before.cost += money(item.quantity, item.cost_price); before.sell += money(item.quantity, item.sell_price);
    changes.push({ kind: 'remove', key, itemId, item });
  }
  const hdr: HeaderChange[] = [];
  if (header) {
    const specs = header.now.system_specs ?? {};
    const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    if (header.want.kwpDc > 0 && !numEq(num(specs.kwp_dc), header.want.kwpDc)) hdr.push({ field: 'kwp_dc', from: num(specs.kwp_dc), to: header.want.kwpDc });
    if (header.want.kwAc > 0 && !numEq(num(specs.kw_ac), header.want.kwAc)) hdr.push({ field: 'kw_ac', from: num(specs.kw_ac), to: header.want.kwAc });
    if (!numEq(num(header.now.ppn_pct), header.want.ppnPct)) hdr.push({ field: 'ppn_pct', from: num(header.now.ppn_pct), to: header.want.ppnPct });
  }
  return {
    changes, header: hdr, same,
    before: { cost: round2(before.cost), sell: round2(before.sell) },
    after: { cost: round2(after.cost), sell: round2(after.sell) },
  };
}

// ── The writes an update needs ───────────────────────────────────────────────
export interface WritePlan {
  newSections: { section_id: string; group_key: ProposalGroup; title: string; lead_time: string; sort_order: number }[];
  inserts: Record<string, unknown>[];
  updates: { item_id: string; patch: Record<string, unknown> }[];
  deletes: string[];
  /** The link map after the writes. */
  links: Record<string, string>;
}

const GROUP_ORDER: ProposalGroup[] = ['solar_panels', 'bos', 'services'];
/** House order of a section: group first, then its place in STANDARD_SECTIONS, unknown titles after. */
export function sectionRank(group: ProposalGroup, title: string): number {
  const g = Math.max(0, GROUP_ORDER.indexOf(group));
  const i = (STANDARD_SECTIONS[group] ?? []).findIndex((s) => s.toLowerCase() === title.toLowerCase());
  return g * 100 + (i < 0 ? 50 : i);
}
const secKey = (group: string, title: string) => `${group}|${title.trim().toLowerCase()}`;

/** The 10.2 columns a line writes. */
export function lineRow(l: ProposalLine): Record<string, unknown> {
  return {
    description: l.description, brand: l.brand, quantity: l.quantity, unit: l.unit,
    cost_price: l.cost, sell_price: l.sell, component_id: l.componentId,
  };
}

/**
 * Turn a diff into rows. New sections are created only for lines that need
 * one; an existing section with the same group and title (any case) is used.
 * New lines go to the end of their section, in BOM order.
 */
export function writePlan(diff: ProposalDiff, quoteId: string, sections: LiveSection[], items: LiveItem[], links: Record<string, string>, newId: () => string): WritePlan {
  const secs = new Map(sections.map((s) => [secKey(s.group_key, s.title), s.section_id]));
  const nextItemSort = new Map<string, number>();
  for (const i of items) nextItemSort.set(i.section_id, Math.max(nextItemSort.get(i.section_id) ?? 0, (i.sort_order ?? 0) + 1));
  const newSections: WritePlan['newSections'] = [];
  const needed: { group: ProposalGroup; title: string }[] = [];
  for (const c of diff.changes) {
    if (c.kind !== 'add') continue;
    const k = secKey(c.line.group, c.line.section);
    if (!secs.has(k) && !needed.some((n) => secKey(n.group, n.title) === k)) needed.push({ group: c.line.group, title: c.line.section });
  }
  // New sections go after the existing ones (the editor shows them inside
  // their group), in house order among themselves.
  let maxSort = sections.reduce((m, s) => Math.max(m, s.sort_order ?? 0), -1);
  needed.sort((a, b) => sectionRank(a.group, a.title) - sectionRank(b.group, b.title));
  for (const n of needed) {
    const id = newId();
    newSections.push({ section_id: id, group_key: n.group, title: n.title, lead_time: 'Ready', sort_order: ++maxSort });
    secs.set(secKey(n.group, n.title), id);
  }
  const out: WritePlan = { newSections, inserts: [], updates: [], deletes: [], links: { ...links } };
  for (const c of diff.changes) {
    if (c.kind === 'add') {
      const section_id = secs.get(secKey(c.line.group, c.line.section))!;
      const sort = nextItemSort.get(section_id) ?? 0;
      nextItemSort.set(section_id, sort + 1);
      const item_id = newId();
      out.inserts.push({
        item_id, section_id, quote_id: quoteId, parent_item_id: null, ...lineRow(c.line),
        sort_order: sort, eng_note: c.line.note, qty_formula: '',
      });
      out.links[c.line.key] = item_id;
    } else if (c.kind === 'change') {
      const patch: Record<string, unknown> = {};
      for (const f of c.fields) patch[f.field] = f.to;
      // A typed quantity formula would recompute over the BOM's figure.
      if (c.fields.some((f) => f.field === 'quantity')) patch.qty_formula = '';
      out.updates.push({ item_id: c.itemId, patch });
    } else {
      out.deletes.push(c.itemId);
      delete out.links[c.key];
    }
  }
  // Keys whose item is gone on both sides drop out of the map.
  const live = new Set(items.map((i) => i.item_id));
  for (const [k, id] of Object.entries(out.links)) if (!live.has(id) && !out.inserts.some((r) => r.item_id === id)) delete out.links[k];
  return out;
}

/** The header patch an update writes (specs merged, description recomposed by the caller). */
export function headerPatch(changes: HeaderChange[], now: LiveHeader): { system_specs?: Record<string, unknown>; ppn_pct?: number } {
  const out: { system_specs?: Record<string, unknown>; ppn_pct?: number } = {};
  const specs = { ...(now.system_specs ?? {}) };
  let specsChanged = false;
  for (const c of changes) {
    if (c.field === 'ppn_pct') out.ppn_pct = c.to;
    else { specs[c.field] = c.to; specsChanged = true; }
  }
  if (specsChanged) out.system_specs = specs;
  return out;
}

// ── Link a calculation to a proposal that already exists ────────────────────
/**
 * Which lines of an EXISTING proposal (made by hand, or from an older
 * calculation) are the calculation's lines — so a first Update changes them
 * instead of adding them a second time. A match must be unique on both sides:
 * first the same catalogue item, then the same description (case and spacing
 * ignored). Sub-lines are never matched. Anything unmatched is left alone:
 * the calculation's line is added by the Update, the proposal's line stays
 * hand-typed. Nothing is written here.
 */
export function matchExistingLines(lines: ProposalLine[], items: LiveItem[]): Record<string, string> {
  const top = items.filter((i) => !i.parent_item_id);
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  const uniq = <T, K>(xs: T[], key: (x: T) => K | null) => {
    const m = new Map<K, T[]>();
    for (const x of xs) { const k = key(x); if (k == null) continue; m.set(k, [...(m.get(k) ?? []), x]); }
    return m;
  };
  const pass = <K>(lk: (l: ProposalLine) => K | null, ik: (i: LiveItem) => K | null) => {
    const ls = uniq(lines.filter((l) => !out[l.key]), lk);
    const is = uniq(top.filter((i) => !taken.has(i.item_id)), ik);
    for (const [k, l] of ls) {
      const i = is.get(k);
      if (l.length !== 1 || !i || i.length !== 1) continue;
      out[l[0].key] = i[0].item_id; taken.add(i[0].item_id);
    }
  };
  pass((l) => l.componentId || null, (i) => i.component_id || null);
  const norm = (s: string | null | undefined) => { const t = (s ?? '').trim().toLowerCase().replace(/\s+/g, ' '); return t || null; };
  pass((l) => norm(l.description), (i) => norm(i.description));
  return out;
}

// ── Which proposal lines differ from the BOM (owner, 2026-12-11) ─────────────
/**
 * "Just tag and filter. If a line item is changed, it should just note that
 * it is changed from the original BoM" (owner, 2026-12-11). Nothing is
 * blocked and nothing needs a sign-off: the proposal stays free to edit, and
 * these are only the notes it shows.
 */
export const writtenOf = (l: ProposalLine): WrittenLine => ({
  description: l.description, brand: l.brand, quantity: l.quantity, unit: l.unit,
  cost: l.cost, sell: l.sell, componentId: l.componentId,
});

/** The BOM's values for every key the link holds — saved with the link on each write. */
export function writtenFor(lines: ProposalLine[], links: Record<string, string>): Record<string, WrittenLine> {
  const out: Record<string, WrittenLine> = {};
  for (const l of lines) if (links[l.key]) out[l.key] = writtenOf(l);
  return out;
}

/** A proposal line's fields as the editor holds them (numbers may still be typed text). */
export interface CheckItem {
  item_id: string;
  parent_item_id?: string | null;
  component_id: string | null;
  description: string;
  brand: string | null;
  quantity: number | string | null;
  unit: string | null;
  cost_price: number | string | null;
  sell_price: number | string | null;
}

export type DeviationField = 'description' | 'brand' | 'quantity' | 'unit' | 'cost_price' | 'sell_price' | 'component_id';
export interface Deviation { field: DeviationField; bom: string | number | null; now: string | number | null }

export interface BomCheck {
  /** item_id → line key, for every line that came from the BOM and is still there. */
  fromBom: Map<string, string>;
  /** item_id → what differs from the BOM. Only lines that differ are in it. */
  changed: Map<string, Deviation[]>;
  /** Lines that did not come from the BOM (typed in the proposal), top-level and sub-lines. */
  added: string[];
  /** BOM lines that are no longer in the proposal. */
  removed: { key: string; line: WrittenLine | null }[];
}

const asNum = (v: number | string | null | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/**
 * Compare the proposal's lines with what the BOM wrote. `fallback` stands in
 * for a link saved before `written` existed (the calculation's lines now).
 */
export function bomDeviations(link: Pick<ProposalLink, 'items' | 'written'>, items: CheckItem[], fallback?: Record<string, WrittenLine>): BomCheck {
  const byId = new Map(items.map((i) => [i.item_id, i]));
  const fromBom = new Map<string, string>();
  const changed = new Map<string, Deviation[]>();
  const removed: BomCheck['removed'] = [];
  for (const [key, itemId] of Object.entries(link.items ?? {})) {
    const bom = link.written?.[key] ?? fallback?.[key] ?? null;
    const item = byId.get(itemId);
    if (!item) { removed.push({ key, line: bom }); continue; }
    fromBom.set(itemId, key);
    if (!bom) continue;
    const out: Deviation[] = [];
    const s = (field: DeviationField, b: string | null, n: string | null) => { if (!strEq(b, n)) out.push({ field, bom: b ?? '', now: n ?? '' }); };
    const m = (field: DeviationField, b: number | null, n: number | null) => { if (!numEq(n, b)) out.push({ field, bom: b, now: n }); };
    s('description', bom.description, item.description);
    s('brand', bom.brand, item.brand);
    m('quantity', bom.quantity, asNum(item.quantity));
    s('unit', bom.unit, item.unit);
    m('cost_price', bom.cost, asNum(item.cost_price));
    m('sell_price', bom.sell, asNum(item.sell_price));
    if ((bom.componentId ?? null) !== (item.component_id ?? null)) out.push({ field: 'component_id', bom: bom.componentId, now: item.component_id });
    if (out.length) changed.set(itemId, out);
  }
  const added = items.filter((i) => !fromBom.has(i.item_id)).map((i) => i.item_id);
  return { fromBom, changed, added, removed };
}
