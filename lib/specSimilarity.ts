/**
 * specSimilarity — "how close is this model to that one?", as one %.
 *
 * Owner, 2026-12-16: rate how similar another model is to a chosen one, the
 * way a find-similar page does, for our own items and competitors' alike.
 *
 * The score is a weighted average over the specs that BOTH models answer:
 *
 *   number  — the gap as a share of the larger value. Equal → 100 %; the
 *             score falls in a straight line to 0 at `tol` (0.5 = 50 % apart).
 *   text    — same words → 100 %; otherwise the share of words they share
 *             (so "Online double conversion" vs "Online" still counts a bit).
 *
 * A spec either side leaves blank is SKIPPED, not scored as a miss: a blank
 * is "nobody entered it", not "it differs". `coverage` says how much of the
 * weight was actually compared, and the screen shows it ("based on 5 of 9
 * specs") so a 100 % built on one spec does not pass as a twin.
 *
 * Price is deliberately NOT in the score: the point is to find the models a
 * buyer would weigh against ours, and then see the price gap beside them.
 */
import { normalizeSpecs, specNumber, specRangeMax, type Specs } from './specSchema.ts';

export interface SimDim {
  key: string;
  label: string;
  kind: 'number' | 'text';
  weight: number;
  /** number only: the relative gap at which this spec scores 0. */
  tol?: number;
  /** Read these keys, in order, when `key` is blank (older spellings). */
  fallback?: string[];
}

const num = (key: string, label: string, weight: number, tol = 0.5, fallback?: string[]): SimDim =>
  ({ key, label, kind: 'number', weight, tol, fallback });
const txt = (key: string, label: string, weight: number, fallback?: string[]): SimDim =>
  ({ key, label, kind: 'text', weight, fallback });

/**
 * What counts, per category, and how much. The first few are what a buyer
 * means by "the same kind of thing"; the rest refine within it.
 */
export const SIMILARITY_DIMS: Record<string, SimDim[]> = {
  ups: [
    txt('ups_topology', 'Topology', 3),
    num('rated_output_power_va', 'VA', 3, 0.5, ['vendor_va']),
    num('rated_output_power_w', 'W', 2, 0.5, ['vendor_w']),
    txt('phase', 'Phase', 2),
    txt('form_factor', 'Form factor', 1),
    txt('enclosure', 'Enclosure', 0.5),
    num('battery_nominal_voltage_vdc', 'Battery voltage', 1, 0.5),
    txt('waveform', 'Waveform', 1),
    num('backup_time_min', 'Backup time', 1, 0.6),
    num('transfer_time_ms', 'Transfer time', 0.5, 1),
    num('efficiency_ac_mode_percent', 'Efficiency', 0.5, 0.1),
    txt('display', 'Display', 0.5),
    txt('communication', 'Ports', 0.5),
    num('weight_kg', 'Weight', 0.5, 0.6),
  ],
  batteries: [
    txt('battery_type', 'Chemistry', 3),
    num('nominal_voltage_v', 'Voltage', 3, 0.3),
    num('rated_capacity_ah', 'Ah', 3, 0.5),
    num('energy_wh', 'Wh', 2, 0.5),
    num('cycle_life', 'Cycle life', 1, 0.7),
    num('max_discharge_current_a', 'Max discharge', 1, 0.6),
    txt('mounting', 'Mounting', 1),
    txt('communication', 'Communication', 0.5),
    txt('display', 'Display', 0.5),
    txt('ip_rating', 'IP rating', 0.5),
    num('weight_kg', 'Weight', 0.5, 0.6),
  ],
  inverter_charger: [
    txt('system_type', 'System type', 3),
    num('rated_output_power_w', 'Power', 3, 0.5),
    txt('phase', 'Phase', 2),
    num('battery_nominal_voltage_vdc', 'Battery voltage', 2, 0.3),
    num('pv_max_input_power_w', 'PV input', 1, 0.6),
    num('no_of_mpp_trackers', 'MPPT', 0.5, 1),
    num('max_conversion_efficiency_dc_ac_percent', 'Efficiency', 0.5, 0.1),
    num('weight_kg', 'Weight', 0.5, 0.6),
  ],
  on_grid_inverter: [
    num('rated_output_power_kw', 'Power', 3, 0.5),
    num('nominal_ac_voltage_vac', 'AC voltage', 2, 0.3),
    num('no_of_mppts', 'MPPT', 1, 1),
    num('pv_max_voltage_vdc', 'Max PV voltage', 1, 0.4),
    num('max_efficiency_percent', 'Efficiency', 0.5, 0.1),
    num('weight_kg', 'Weight', 0.5, 0.6),
  ],
  pv_module: [
    num('power_stc_w', 'Wp', 3, 0.3),
    txt('cell_type', 'Cell type', 2),
    num('efficiency_percent', 'Efficiency', 2, 0.15),
    txt('bifacial', 'Bifacial', 1),
    num('number_of_cells', 'Cells', 1, 0.5),
    num('weight_kg', 'Weight', 0.5, 0.5),
  ],
  solar_charge_controller: [
    txt('controller_type', 'Type', 3),
    num('rated_charge_current_a', 'Current', 3, 0.5),
    num('system_voltage_v', 'System voltage', 2, 0.5),
    num('pv_max_voc_v', 'Max PV Voc', 1, 0.5),
    txt('communication', 'Communication', 0.5),
  ],
};

export const similarityDims = (category: string | null | undefined): SimDim[] =>
  (category && SIMILARITY_DIMS[category]) || [];

/** First number a value holds: 1000, "1000", "≤ 4", "160~250" (the top). */
export function simNumber(v: unknown): number | null {
  const n = specNumber(v);
  if (n !== null) return n;
  if (typeof v !== 'string') return null;
  if (/[~–]|\d\s*-\s*\d|\bto\b/.test(v)) return specRangeMax(v);
  const m = v.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const words = (v: unknown): string[] => {
  const s = Array.isArray(v) ? v.join(' ') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v ?? '');
  return s.toLowerCase().replace(/[^a-z0-9.+]+/g, ' ').trim().split(' ').filter(Boolean);
};

const blank = (v: unknown) =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

/** One dimension's value on one item, falling back through older spellings. */
export function dimValue(specs: Specs, d: SimDim): unknown {
  for (const k of [d.key, ...(d.fallback ?? [])]) {
    const v = specs[k];
    if (!blank(v)) return v;
  }
  return null;
}

/** 0..1 — how alike two answers to one question are. null when either is blank or unreadable. */
export function dimScore(d: SimDim, a: unknown, b: unknown): number | null {
  if (blank(a) || blank(b)) return null;
  if (d.kind === 'number') {
    const x = simNumber(a), y = simNumber(b);
    if (x === null || y === null) return null;
    const big = Math.max(Math.abs(x), Math.abs(y));
    if (big === 0) return 1;
    const gap = Math.abs(x - y) / big;
    return Math.max(0, 1 - gap / (d.tol ?? 0.5));
  }
  const wa = words(a), wb = words(b);
  if (!wa.length || !wb.length) return null;
  if (wa.join(' ') === wb.join(' ')) return 1;
  const sa = new Set(wa), sb = new Set(wb);
  let both = 0;
  for (const w of sa) if (sb.has(w)) both++;
  return both / new Set([...sa, ...sb]).size;
}

export interface SimPart { key: string; label: string; weight: number; score: number; a: unknown; b: unknown }

export interface Similarity {
  /** 0..100, over the specs both answer. */
  score: number;
  /** 0..1 — share of the category's weight that was compared. */
  coverage: number;
  /** Specs compared, and specs the category scores on. */
  used: number;
  of: number;
  parts: SimPart[];
}

/**
 * How similar `b` is to `a`. Both are raw specs objects of the same category;
 * they are normalised (aliases folded) before reading. `off` drops dimensions
 * the person switched off.
 */
export function similarity(
  category: string | null | undefined, a: Specs | null | undefined, b: Specs | null | undefined,
  off: ReadonlySet<string> = new Set(),
): Similarity {
  const dims = similarityDims(category).filter((d) => !off.has(d.key));
  const na = normalizeSpecs(category, { ...(a ?? {}) });
  const nb = normalizeSpecs(category, { ...(b ?? {}) });
  // normalizeSpecs drops blanks and NON_SPEC keys only; fallbacks such as
  // vendor_va survive it, so read them from the raw objects too.
  const ra = { ...(a ?? {}), ...na }, rb = { ...(b ?? {}), ...nb };
  const total = dims.reduce((s, d) => s + d.weight, 0);
  const parts: SimPart[] = [];
  for (const d of dims) {
    const va = dimValue(ra, d), vb = dimValue(rb, d);
    const s = dimScore(d, va, vb);
    if (s === null) continue;
    parts.push({ key: d.key, label: d.label, weight: d.weight, score: s, a: va, b: vb });
  }
  const w = parts.reduce((s, p) => s + p.weight, 0);
  const score = w > 0 ? (parts.reduce((s, p) => s + p.weight * p.score, 0) / w) * 100 : 0;
  return { score, coverage: total > 0 ? w / total : 0, used: parts.length, of: dims.length, parts };
}

/** Below this share of the weight compared, a score is too thin to rank with the rest. */
export const MIN_COVERAGE = 0.4;

export interface Ranked<T> { item: T; sim: Similarity }

/**
 * Every candidate against the chosen model, most similar first. Candidates
 * with too little in common to judge go last, in their own order, so a
 * 100 % from one spec never sits above a 92 % from nine.
 */
export function rankSimilar<T>(
  category: string | null | undefined, base: Specs | null | undefined,
  candidates: T[], specsOf: (t: T) => Specs | null | undefined,
  off: ReadonlySet<string> = new Set(),
): Ranked<T>[] {
  const out = candidates.map((item) => ({ item, sim: similarity(category, base, specsOf(item), off) }));
  const solid = (r: Ranked<T>) => r.sim.coverage >= MIN_COVERAGE;
  return out.sort((x, y) =>
    Number(solid(y)) - Number(solid(x)) || y.sim.score - x.sim.score || y.sim.coverage - x.sim.coverage);
}

/** The parts that pull the score down most — what to show as "differs on". */
export const biggestGaps = (sim: Similarity, n = 3): SimPart[] =>
  [...sim.parts].filter((p) => p.score < 0.999)
    .sort((x, y) => (1 - y.score) * y.weight - (1 - x.score) * x.weight).slice(0, n);
