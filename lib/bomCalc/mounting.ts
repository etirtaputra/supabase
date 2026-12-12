/**
 * Mounting for C&I rooftops — the engineers' 'Mounting' sheet as a calculation
 * (owner, 2026-12-03: "mounting for C&I project maybe slightly different and
 * more advance than normal residential … We may need to preset what one set
 * or one string looks like").
 *
 * The residential engine (lib/systemDesign/mounting.ts, the v11 port) lays
 * one array on one rail length. A factory roof is different: each roof type
 * has its own recipe — rails per module row (2, or 3 on a long purlin span),
 * the purlin or rib spacing the supports land on, the rail lengths on the
 * shelf — and each roof carries rows of different lengths. So here:
 *
 *   SET   — one mounting recipe, preset once (company sets live in Settings
 *           and a new calculation starts from them): support part, rail,
 *           rails per row, spacing, rail lengths, clamp frame, gaps.
 *   ARRAY — on a roof, ROWS × MODULES PER ROW on one set, optionally tied to
 *           the DC roof whose strings it carries.
 *
 * Per rail line, the rules of the 'Mounting' sheet (Hon Chuan R2 workbook,
 * rows 74–91 — a sheet copied in from another job, but the method the
 * engineers use), each pinned by mounting.test.ts:
 *   length needed = module side × n + mid gap × (n − 1) + end clamp × 2 + allowance   (D)
 *   rail pieces   = the fewest pieces from the shelf that cover it, then the shortest  (F–M, chosen by hand in the sheet)
 *   splices       = pieces − 1                                                         (R)
 *   supports      = ROUNDUP(line length ÷ spacing)                                     (S)
 *   end clamps 2 · mid clamps n − 1 · grounding clips n − 1 · grounding lug 1          (P, Q, T, U)
 *   cable clips   = (n + 4) a module row                                               (V × rails per row)
 * Lines = rows × rails per row. Spares go on the totals (Parameters).
 *
 * Nothing structural is invented: the spacing, the rails per row and the clamp
 * frame are the engineer's inputs; a missing one is an error, not a guess.
 */
import type { Check, ModuleSpec, DcResult } from './dc.ts';

export interface MountingSet {
  id: string;
  /** "FCW — L-feet, Y-38 rail" — what the engineers call this recipe. */
  label: string;
  /** The part the rail sits on: "L-feet kit", "Kliplok clamp", "Hook", "Ballast block". */
  supportName: string;
  /** The rail profile: "Y-38", "H43". */
  railName: string;
  /** Rails under one row of modules: 2, or 3 on a long purlin span. */
  railsPerRow: number;
  orientation: 'portrait' | 'landscape';
  /** Purlin / rib spacing the supports land on, along the rail, m. */
  supportSpacingM: number;
  /** Rail lengths on the shelf, m. */
  stockLengthsM: number[];
  /** Frame height the clamps are made for, mm; null = adjustable or not stated. */
  clampFrameMm: number | null;
  /** Gap between modules on a rail (the mid clamp), mm. */
  midGapMm: number;
  /** Width of an end clamp, mm. */
  endClampMm: number;
  /** Rail beyond the end clamps, both ends together, mm. */
  endAllowanceMm: number;
  /** Cable clips a module row takes beyond one per module. */
  cableClipsExtraPerRow: number;
}

export interface MountingArray {
  id: string;
  label: string;
  /** The DC roof whose strings this array carries; null = not tied to one. */
  roofId: string | null;
  setId: string;
  rows: number;
  modulesPerRow: number;
  /** The engineer's own rail pieces for one line, m; null = the calculator's best fit. */
  railPiecesM: number[] | null;
}

export interface MountingSettings {
  /** Spare rails on top of the count, %. */
  railSparePct: number;
  /** Spare clamps, splices, supports, clips and lugs, %. */
  partsSparePct: number;
}

export interface MountingDoc {
  sets: MountingSet[];
  arrays: MountingArray[];
  settings: MountingSettings;
}

/** The sheet carries no spare rails, and 1–3 % on the small parts (rows 19, 66, 90). */
export const MOUNTING_DEFAULTS: MountingSettings = { railSparePct: 0, partsSparePct: 3 };

/** A new set: the sheet's gaps and clips; the spacing and rails per row are the engineer's to enter. */
export function newMountingSet(id: string): MountingSet {
  return {
    id, label: '', supportName: 'L-feet kit', railName: 'Rail',
    railsPerRow: 2, orientation: 'portrait', supportSpacingM: 0, stockLengthsM: [4.85],
    clampFrameMm: null, midGapMm: 18, endClampMm: 30, endAllowanceMm: 100, cableClipsExtraPerRow: 4,
  };
}

export function newMountingDoc(sets: MountingSet[] = []): MountingDoc {
  return { sets: sets.map((s) => ({ ...s, stockLengthsM: [...s.stockLengthsM] })), arrays: [], settings: { ...MOUNTING_DEFAULTS } };
}

/** A set from stored JSON (company settings) — anything malformed falls back to the new-set figure. */
export function coerceMountingSet(v: unknown, fallbackId: string): MountingSet | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const d = newMountingSet(typeof o.id === 'string' && o.id ? o.id : fallbackId);
  const num = (x: unknown, f: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : f);
  const str = (x: unknown, f: string) => (typeof x === 'string' ? x : f);
  const lengths = Array.isArray(o.stockLengthsM) ? o.stockLengthsM.filter((x): x is number => typeof x === 'number' && x > 0) : d.stockLengthsM;
  return {
    id: d.id, label: str(o.label, ''), supportName: str(o.supportName, d.supportName), railName: str(o.railName, d.railName),
    railsPerRow: Math.max(1, Math.round(num(o.railsPerRow, d.railsPerRow))), orientation: o.orientation === 'landscape' ? 'landscape' : 'portrait',
    supportSpacingM: num(o.supportSpacingM, 0), stockLengthsM: lengths.length ? lengths : d.stockLengthsM,
    clampFrameMm: typeof o.clampFrameMm === 'number' && o.clampFrameMm > 0 ? o.clampFrameMm : null,
    midGapMm: num(o.midGapMm, d.midGapMm), endClampMm: num(o.endClampMm, d.endClampMm),
    endAllowanceMm: num(o.endAllowanceMm, d.endAllowanceMm), cableClipsExtraPerRow: num(o.cableClipsExtraPerRow, d.cableClipsExtraPerRow),
  };
}

export function coerceMountingSets(v: unknown): MountingSet[] {
  return Array.isArray(v) ? v.map((x, i) => coerceMountingSet(x, `ms${i + 1}`)).filter((x): x is MountingSet => !!x) : [];
}

/** mm, as an integer — rail lengths are compared in whole millimetres. */
const mm = (m: number) => Math.round(m * 1000);
export const railKey = (m: number) => `mnt.rail.${mm(m)}`;
export const fmtM = (m: number) => `${Math.round(m * 1000) / 1000}`;

/**
 * The rail for one line: the FEWEST pieces from the shelf that cover `needM`,
 * then the shortest total, then the longer pieces. Fewer pieces is fewer
 * splices and a stiffer line; the engineer can still type their own.
 */
export function bestRailPieces(needM: number, stockM: number[]): number[] {
  const lengths = [...new Set(stockM.map(mm).filter((x) => x > 0))].sort((a, b) => b - a);
  const need = Math.ceil(needM * 1000 - 1e-6);
  if (!lengths.length || need <= 0) return [];
  const k = Math.ceil(need / lengths[0]);
  let best: number[] | null = null;
  let bestLen = Infinity;
  // Multisets of k pieces in non-increasing order; prune when even all-longest falls short.
  const pick = (from: number, left: number, sum: number, cur: number[]) => {
    if (left === 0) {
      if (sum >= need && sum < bestLen) { bestLen = sum; best = [...cur]; }
      return;
    }
    for (let i = from; i < lengths.length; i++) {
      if (sum + lengths[i] * left < need) break;            // shorter pieces only fall further short
      if (sum + lengths[i] + lengths[lengths.length - 1] * (left - 1) >= bestLen) continue;
      cur.push(lengths[i]);
      pick(i, left - 1, sum + lengths[i], cur);
      cur.pop();
    }
  };
  pick(0, k, 0, []);
  const found = best as number[] | null;
  return (found ?? Array(k).fill(lengths[0])).map((x: number) => x / 1000);
}

export interface MountingArrayResult {
  id: string;
  label: string;
  setId: string;
  modules: number;
  lines: number;
  /** Rail one line needs, m. */
  needM: number;
  /** The pieces of one line, m, and whether the engineer typed them. */
  piecesM: number[];
  typed: boolean;
  lineM: number;
  /** The calculator's best fit, for comparison when the pieces are typed. */
  bestPiecesM: number[];
  splices: number;
  supports: number;
  endClamps: number;
  midClamps: number;
  groundClips: number;
  groundLugs: number;
  cableClips: number;
}

export interface MountingTotals {
  railPieces: Record<string, number>;
  railM: number;
  splices: number;
  supports: number;
  endClamps: number;
  midClamps: number;
  groundClips: number;
  groundLugs: number;
  cableClips: number;
}

export interface MountingResult {
  modules: number;
  lines: number;
  arrays: MountingArrayResult[];
  /** Before spares — what the layout itself needs. */
  needed: MountingTotals;
  /** With spares — what is bought. */
  bought: MountingTotals;
  /** Supports per set, bought (a project can mix L-feet and Kliplok roofs). */
  supportsBySet: Record<string, number>;
  settings: MountingSettings;
  checks: Check[];
}

const zero = (): MountingTotals => ({ railPieces: {}, railM: 0, splices: 0, supports: 0, endClamps: 0, midClamps: 0, groundClips: 0, groundLugs: 0, cableClips: 0 });
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const plus = (n: number, pct: number) => n + Math.ceil(n * Math.max(0, pct) / 100 - 1e-9);

export function calculateMounting(doc: MountingDoc, ctx: { module: ModuleSpec; dc: DcResult; roofs: { id: string; label: string }[] }): MountingResult {
  const st = { ...MOUNTING_DEFAULTS, ...doc.settings };
  const checks: Check[] = [];
  const m = ctx.module;
  const needed = zero();
  const supportsNeeded: Record<string, number> = {};
  const arrays: MountingArrayResult[] = [];
  const hasDims = (m.lengthMm ?? 0) > 0 && (m.widthMm ?? 0) > 0;

  if (doc.arrays.length && !hasDims) {
    checks.push({ level: 'error', where: 'Mounting', message: `${m.model || 'The module'} has no size. Enter its length and width (and frame) on the Strings tab — the rails cannot be sized without them.` });
  }
  for (const s of doc.sets) {
    if (!doc.arrays.some((a) => a.setId === s.id)) continue;
    const where = s.label || 'Mounting set';
    if (!(s.supportSpacingM > 0)) checks.push({ level: 'error', where, message: 'No purlin or rib spacing. Enter it from the roof drawing — it sets how many supports each rail takes.' });
    if (!s.stockLengthsM.some((x) => x > 0)) checks.push({ level: 'error', where, message: 'No rail lengths on the shelf.' });
    if (s.clampFrameMm != null && m.frameMm != null && m.frameMm > 0 && Math.abs(s.clampFrameMm - m.frameMm) > 0.5) {
      checks.push({ level: 'error', where, message: `Clamps for a ${s.clampFrameMm} mm frame; ${m.model || 'the module'} has a ${m.frameMm} mm frame. Order the clamp that fits, or leave the clamp size blank if it is adjustable.` });
    }
  }

  for (const a of doc.arrays) {
    const s = doc.sets.find((x) => x.id === a.setId);
    const where = a.label || 'Array';
    const rows = Math.max(0, Math.floor(a.rows || 0));
    const n = Math.max(0, Math.floor(a.modulesPerRow || 0));
    if (!s) { checks.push({ level: 'error', where, message: 'Choose the mounting set this array sits on.' }); continue; }
    const rails = Math.max(1, Math.round(s.railsPerRow || 1));
    const lines = rows * rails;
    const along = s.orientation === 'portrait' ? Math.min(m.lengthMm ?? 0, m.widthMm ?? 0) : Math.max(m.lengthMm ?? 0, m.widthMm ?? 0);
    const needM = n > 0 && along > 0 ? (along * n + s.midGapMm * (n - 1) + s.endClampMm * 2 + s.endAllowanceMm) / 1000 : 0;
    const bestPiecesM = needM > 0 ? bestRailPieces(needM, s.stockLengthsM) : [];
    const typed = !!a.railPiecesM && a.railPiecesM.some((x) => x > 0);
    const piecesM = typed ? a.railPiecesM!.filter((x) => x > 0) : bestPiecesM;
    const lineM = r3(piecesM.reduce((x, y) => x + y, 0));
    const bestM = r3(bestPiecesM.reduce((x, y) => x + y, 0));
    const spacing = s.supportSpacingM;
    const supportsPerLine = spacing > 0 && lineM > 0 ? Math.ceil(lineM / spacing - 1e-9) : 0;

    if (typed && needM > 0 && lineM + 1e-6 < needM) {
      checks.push({ level: 'error', where, message: `The typed rail is ${fmtM(lineM)} m a line; ${n} modules need ${fmtM(r3(needM))} m.` });
    } else if (typed && spacing > 0 && lineM - bestM > spacing + 1e-6) {
      checks.push({ level: 'warn', where, message: `${fmtM(r3(lineM - bestM))} m more rail a line than the best fit (${bestPiecesM.map(fmtM).join(' + ')} = ${fmtM(bestM)} m) — more than one support span, on ${lines} lines. Check the layout needs it.` });
    }

    const res: MountingArrayResult = {
      id: a.id, label: a.label, setId: s.id, modules: rows * n, lines, needM: r3(needM), piecesM, typed, lineM, bestPiecesM,
      splices: lines * Math.max(0, piecesM.length - 1),
      supports: lines * supportsPerLine,
      endClamps: n > 0 ? lines * 2 : 0,
      midClamps: lines * Math.max(0, n - 1),
      groundClips: lines * Math.max(0, n - 1),
      groundLugs: n > 0 ? lines : 0,
      cableClips: n > 0 ? rows * (n + Math.max(0, s.cableClipsExtraPerRow)) : 0,
    };
    arrays.push(res);
    for (const p of piecesM) needed.railPieces[railKey(p)] = (needed.railPieces[railKey(p)] ?? 0) + lines;
    needed.railM += lines * lineM;
    for (const k of ['splices', 'supports', 'endClamps', 'midClamps', 'groundClips', 'groundLugs', 'cableClips'] as const) needed[k] += res[k];
    supportsNeeded[s.id] = (supportsNeeded[s.id] ?? 0) + res.supports;
  }
  needed.railM = r3(needed.railM);

  const bought = zero();
  for (const [k, v] of Object.entries(needed.railPieces)) {
    bought.railPieces[k] = plus(v, st.railSparePct);
    bought.railM += bought.railPieces[k] * Number(k.slice('mnt.rail.'.length)) / 1000;
  }
  bought.railM = r3(bought.railM);
  for (const k of ['splices', 'supports', 'endClamps', 'midClamps', 'groundClips', 'groundLugs', 'cableClips'] as const) bought[k] = plus(needed[k], st.partsSparePct);
  const supportsBySet = Object.fromEntries(Object.entries(supportsNeeded).map(([k, v]) => [k, plus(v, st.partsSparePct)]));

  // The mounting must carry exactly the modules the strings are made of —
  // the sheet's own "Total PV" against "Check" columns (X, AB), per roof.
  const modules = arrays.reduce((x, a) => x + a.modules, 0);
  if (doc.arrays.length && ctx.dc.modules > 0 && modules !== ctx.dc.modules) {
    checks.push({ level: 'error', where: 'Mounting vs strings', message: `The mounting carries ${modules} modules; the strings are made of ${ctx.dc.modules}.` });
  }
  for (const roof of ctx.dc.roofs) {
    const on = doc.arrays.filter((a) => a.roofId === roof.id);
    if (!on.length) continue;
    const carried = arrays.filter((r) => on.some((a) => a.id === r.id)).reduce((x, r) => x + r.modules, 0);
    if (carried !== roof.modules) {
      checks.push({ level: 'error', where: roof.label || 'Roof', message: `${carried} modules mounted on this roof; its strings on the DC tab hold ${roof.modules}.` });
    }
  }
  return { modules, lines: arrays.reduce((x, a) => x + a.lines, 0), arrays, needed, bought, supportsBySet, settings: st, checks };
}

/** The values a BOM row can link to, all with spares — what is bought. */
export function mountingValues(doc: MountingDoc, r: MountingResult): Record<string, number> {
  const v: Record<string, number> = {
    'mnt.modules': r.modules, 'mnt.rail.m': r.bought.railM, 'mnt.splices': r.bought.splices, 'mnt.supports': r.bought.supports,
    'mnt.endClamps': r.bought.endClamps, 'mnt.midClamps': r.bought.midClamps, 'mnt.groundClips': r.bought.groundClips,
    'mnt.groundLugs': r.bought.groundLugs, 'mnt.cableClips': r.bought.cableClips,
    'mnt.rows': moduleRows(doc, r),
    ...r.bought.railPieces,
  };
  if (doc.sets.length > 1) for (const s of doc.sets) v[`mnt.set.${s.id}.supports`] = r.supportsBySet[s.id] ?? 0;
  return v;
}

/** Module rows over all arrays (rail lines ÷ rails per row) — the workbooks' "Total ARRay". */
export function moduleRows(doc: MountingDoc, r: MountingResult): number {
  return r.arrays.reduce((x, a) => {
    const s = doc.sets.find((z) => z.id === a.setId);
    return x + Math.round(a.lines / Math.max(1, Math.round(s?.railsPerRow || 1)));
  }, 0);
}

/** Part keys in the order a BOM lists them. */
export const MOUNTING_PART_KEYS = ['mnt.splices', 'mnt.endClamps', 'mnt.midClamps', 'mnt.supports', 'mnt.groundClips', 'mnt.groundLugs', 'mnt.cableClips'] as const;
