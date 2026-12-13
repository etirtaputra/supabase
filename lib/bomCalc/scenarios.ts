/**
 * Price scenarios — what the quote is at other margins (owner, 2026-12-14:
 * "Add Price Sensitivity Analysis in Review & Proposal section … margin A is
 * for example 10%, B is 9%, C is 8% … with the different PVSyst or Energy kWh
 * generation or guaranteed … the user can also choose and select which Margin
 * is the final proposal using. So we can also glance or review in Open Bidding
 * negotiation what's the lowest we will go.").
 *
 * A scenario sets a margin per MARGIN LINE, like the margin column of the
 * Hon Chuan R2 BOM: one line per BOM category (the rows that use the category
 * margin), and one line for each row with its own margin (panels 15 %,
 * transformer 12 %). Each scenario also has the yearly energy it is judged
 * on (PVsyst P50, P90 or a guaranteed figure), for Rp per kWh.
 *
 * Every scenario is priced by the calculator itself (computeBomCalc on a copy
 * with its margins), so percent items such as CAR insurance follow too. A
 * scenario never changes the calculation until someone presses "Use for
 * proposal": then its margins are written to the calculation (category
 * margins on project.categoryMargins, own margins on the rows), and the BOM,
 * totals and EPC proposal follow.
 *
 * Cost and margin stay inside ICAPROC: nothing here goes to a proposal export.
 */
import { computeBomCalc, type BomCalcDoc, type BomCalcResult } from './index.ts';
import { STANDARD_CATEGORIES } from './template.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type EnergyBasis = 'p50' | 'p90' | 'guaranteed' | 'other';

export interface MarginScenario {
  id: string;
  name: string;
  /** Margin (fraction) per line key: `cat:<category>` or `row:<row id>`. A missing key = the margin in use now. */
  margins: Record<string, number>;
  /** Energy a year, kWh, the scenario is judged on. Null = none yet. */
  kwhYear: number | null;
  basis: EnergyBasis;
}

export interface ScenarioSet {
  list: MarginScenario[];
  /** The scenario last used for the proposal. */
  finalId: string | null;
  /** Years for the lifetime Rp/kWh, and the yearly drop in energy, %. */
  years: number;
  degradationPct: number;
}

export interface MarginLine {
  key: string;
  kind: 'cat' | 'row';
  category: string;
  label: string;
  /** Material cost of the rows on this line, IDR (installation is sold at cost, no margin). */
  cost: number;
  /** The margin in use now. */
  margin: number;
}

export const catLabel = (k: string) => STANDARD_CATEGORIES.find((c) => c.key === k)?.label ?? k;

/** The margin a row is priced at: its own, else its category's, else the project default. */
export function rowMargin(doc: BomCalcDoc, row: { margin: number | null; category: string }): number {
  return row.margin ?? doc.project.categoryMargins?.[row.category] ?? doc.project.defaultMargin;
}

/** The margin lines of this calculation, in BOM order. Lines with no material cost are left out. */
export function marginLines(doc: BomCalcDoc, res: BomCalcResult): MarginLine[] {
  const priced = new Map(res.rows.map((p) => [p.id, p]));
  const cats = new Map<string, MarginLine>();
  const own: MarginLine[] = [];
  for (const r of doc.rows) {
    const cost = priced.get(r.id)?.costTotal ?? 0;
    if (r.margin != null) {
      if (cost > 0) own.push({ key: `row:${r.id}`, kind: 'row', category: r.category, label: r.description || catLabel(r.category), cost, margin: r.margin });
      continue;
    }
    const k = `cat:${r.category}`;
    const line = cats.get(k) ?? { key: k, kind: 'cat' as const, category: r.category, label: catLabel(r.category), cost: 0, margin: rowMargin(doc, r) };
    line.cost = round2(line.cost + cost);
    cats.set(k, line);
  }
  const order = (c: string) => { const i = STANDARD_CATEGORIES.findIndex((x) => x.key === c); return i < 0 ? 99 : i; };
  return [...[...cats.values()].filter((l) => l.cost > 0), ...own]
    .sort((a, b) => order(a.category) - order(b.category) || (a.kind === b.kind ? 0 : a.kind === 'cat' ? -1 : 1));
}

/** The margins in use now, by line key. */
export function currentMargins(lines: MarginLine[]): Record<string, number> {
  return Object.fromEntries(lines.map((l) => [l.key, l.margin]));
}

/**
 * The calculation with a scenario's margins written in. The margin most
 * category lines share becomes the default margin; only the categories that
 * differ keep their own (project.categoryMargins), so the default-margin field
 * still moves most of the BOM. Rows the scenario does not name keep theirs.
 */
export function applyScenario(doc: BomCalcDoc, sc: Pick<MarginScenario, 'margins'>): BomCalcDoc {
  const cats = new Map<string, number>();
  for (const [c, m] of Object.entries(doc.project.categoryMargins ?? {})) cats.set(c, m);
  for (const [k, m] of Object.entries(sc.margins)) if (k.startsWith('cat:')) cats.set(k.slice(4), m);
  const named = Object.keys(sc.margins).filter((k) => k.startsWith('cat:')).map((k) => sc.margins[k]);
  let base = doc.project.defaultMargin;
  if (named.length) {
    const count = new Map<number, number>();
    for (const m of named) count.set(m, (count.get(m) ?? 0) + 1);
    base = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    // Categories the scenario does not name keep the margin they had.
    for (const c of new Set(doc.rows.map((r) => r.category))) if (!cats.has(c)) cats.set(c, doc.project.categoryMargins?.[c] ?? doc.project.defaultMargin);
  }
  const categoryMargins: Record<string, number> = {};
  for (const [c, m] of cats) if (Math.abs(m - base) > 1e-9) categoryMargins[c] = m;
  return {
    ...doc,
    project: { ...doc.project, defaultMargin: base, categoryMargins },
    rows: doc.rows.map((r) => {
      const m = sc.margins[`row:${r.id}`];
      return r.margin != null && m != null ? { ...r, margin: m } : r;
    }),
  };
}

export interface ScenarioResult {
  id: string;
  total: number;
  totalInclPpn: number;
  perWp: number | null;
  cost: number;
  /** Total − material cost − installation, IDR, and its share of the total, %. */
  grossMargin: number;
  grossMarginPct: number | null;
  /** Rp per kWh in the first year, and over the set years with the yearly drop. */
  rpPerKwhYear1: number | null;
  rpPerKwhLife: number | null;
  /** Against the calculation as it is now, IDR. */
  deltaVsNow: number;
}

/** Lifetime energy: the first year's, less the yearly drop, summed over the years. */
export function lifetimeKwh(kwhYear: number, years: number, degradationPct: number): number {
  let sum = 0;
  for (let y = 0; y < Math.max(0, Math.floor(years)); y++) sum += kwhYear * Math.pow(1 - degradationPct / 100, y);
  return sum;
}

export function priceScenario(doc: BomCalcDoc, now: BomCalcResult, sc: MarginScenario, set: Pick<ScenarioSet, 'years' | 'degradationPct'>): ScenarioResult {
  const r = computeBomCalc(applyScenario(doc, sc));
  const t = r.totals;
  const gm = round2(t.total - t.cost - t.install);
  const kwh = sc.kwhYear != null && sc.kwhYear > 0 ? sc.kwhYear : null;
  const life = kwh ? lifetimeKwh(kwh, set.years, set.degradationPct) : 0;
  return {
    id: sc.id, total: t.total, totalInclPpn: t.totalInclPpn, perWp: t.perWp, cost: t.cost,
    grossMargin: gm, grossMarginPct: t.grossMarginPct,
    rpPerKwhYear1: kwh ? round2(t.total / kwh) : null,
    rpPerKwhLife: life > 0 ? round2(t.total / life) : null,
    deltaVsNow: round2(t.total - now.totals.total),
  };
}

/** True when the calculation is priced at exactly this scenario's margins. */
export function inUse(lines: MarginLine[], sc: MarginScenario): boolean {
  return lines.every((l) => Math.abs((sc.margins[l.key] ?? l.margin) - l.margin) < 1e-9);
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let seq = 0;
const newId = () => `sc${Date.now().toString(36)}${(seq++).toString(36)}`;

/** The energy the first scenario starts with: PVsyst P50 when a report is in. */
export function defaultEnergy(doc: BomCalcDoc): { kwhYear: number | null; basis: EnergyBasis } {
  const p50 = doc.pvsyst?.report.production?.p50Kwh ?? null;
  return p50 ? { kwhYear: p50, basis: 'p50' } : { kwhYear: null, basis: 'guaranteed' };
}

/**
 * The next scenario: the first takes the margins in use now; each later one
 * copies the last and lowers every line by `stepPts` points (never below 0).
 */
export function nextScenario(set: ScenarioSet | null | undefined, lines: MarginLine[], doc: BomCalcDoc, stepPts = 1): MarginScenario {
  const list = set?.list ?? [];
  const last = list[list.length - 1];
  const name = LETTERS[list.length % LETTERS.length] + (list.length >= LETTERS.length ? String(Math.floor(list.length / LETTERS.length) + 1) : '');
  if (!last) return { id: newId(), name, margins: currentMargins(lines), ...defaultEnergy(doc) };
  const margins: Record<string, number> = {};
  for (const l of lines) margins[l.key] = Math.max(0, round2(((last.margins[l.key] ?? l.margin) * 100 - stepPts)) / 100);
  return { id: newId(), name, margins, kwhYear: last.kwhYear, basis: last.basis };
}

export const emptyScenarioSet = (): ScenarioSet => ({ list: [], finalId: null, years: 25, degradationPct: 0.4 });

/** The cheapest scenario by total — the floor for an open bid. */
export function lowest(results: ScenarioResult[]): ScenarioResult | null {
  return results.reduce<ScenarioResult | null>((a, r) => (!a || r.total < a.total ? r : a), null);
}
