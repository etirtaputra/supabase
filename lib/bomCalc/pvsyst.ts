/**
 * PVsyst against the BOM calculation (owner, 2026-12-03: "reduce the mistakes
 * that the calculator can reduce, so the engineers can just focus on the
 * AutoCAD drafting and PVSyst" — and "most of the errors comes from DC and AC
 * cabling, cable trays, walkway, mounting, AC DC or transformer calculations,
 * PV stringing… all these affects qty").
 *
 * The engineers design in PVsyst, draw in AutoCAD and price in the BoM; each
 * is typed by hand, so they drift apart. The PVsyst report is read once
 * (lib/pvsystRead, the Inbox's reader) into a PvsystReport and stored on the
 * calculation; crossCheckPvsyst compares it with the design every time the
 * calculation is computed. What it compares — the things a quantity hangs on:
 *
 *   · modules, kWp, the module model and its Wp;
 *   · inverters, model, kWac, DC/AC ratio;
 *   · strings and modules per string, per array;
 *   · DC wiring loss PVsyst assumes against the drop of the cables designed;
 *   · the AC route PVsyst models (often a few metres straight to the
 *     transformer) against the inverter cable + feeder the BoM buys;
 *   · the MV cable and the transformer size.
 *
 * Pure; the reading (Anthropic, server-only) is in lib/pvsystRead.
 */
import type { Check } from './dc.ts';
import type { BomCalcDoc } from './index.ts';
import type { DcResult } from './dc.ts';
import type { AcResult } from './ac.ts';

export interface PvsystArray {
  name: string;
  /** Inverters in this array (usually 1). */
  inverters: number;
  modules: number;
  /** Strings per inverter. */
  strings: number;
  modulesPerString: number;
}

export interface PvsystReport {
  version: string | null;
  project: string | null;
  variant: string | null;
  simulationDate: string | null;
  module: { manufacturer: string | null; model: string | null; wp: number | null };
  modulesTotal: number | null;
  pnomKwp: number | null;
  inverter: { manufacturer: string | null; model: string | null; kwac: number | null };
  invertersTotal: number | null;
  kwacTotal: number | null;
  pnomRatio: number | null;
  arrays: PvsystArray[];
  /** DC wiring loss fraction at STC, %. */
  dcWiringLossPct: number | null;
  /** "Inv. output line up to MV transfo" (or to injection when there is no transformer). */
  acLine: { voltageV: number | null; section: string | null; sectionMm2: number | null; lengthM: number | null; lossPct: number | null } | null;
  /** "MV line up to Injection". */
  mvLine: { section: string | null; sectionMm2: number | null; lengthM: number | null; lossPct: number | null } | null;
  transformerMva: number | null;
  production: { p50Kwh: number | null; p90Kwh: number | null; specificKwhKwp: number | null; prPct: number | null };
}

/** What the reader is asked for — one JSON object in exactly this shape. */
export const PVSYST_PROMPT = `This is a PVsyst simulation report for a grid-connected solar plant. Read it and return ONLY a JSON object, no prose, no code fence:

{
  "version": "PVsyst version as printed, e.g. V8.1.8",
  "project": "project name", "variant": "variant name", "simulation_date": "YYYY-MM-DD",
  "module": { "manufacturer": "...", "model": "as printed", "wp": 725 },
  "modules_total": 4860, "pnom_kwp": 3524,
  "inverter": { "manufacturer": "...", "model": "as printed", "kwac": 330 },
  "inverters_total": 9, "kwac_total": 2970, "pnom_ratio": 1.19,
  "arrays": [ { "name": "Array #1 - INV 1", "inverters": 1, "modules": 540, "strings": 20, "modules_per_string": 27 } ],
  "dc_wiring_loss_pct": 1.5,
  "ac_line": { "voltage_v": 800, "section": "as printed, e.g. Copper 9 x 3 x 150 mm²", "section_mm2": 150, "length_m": 3, "loss_pct": 0.03 },
  "mv_line": { "section": "as printed", "section_mm2": 25, "length_m": 20, "loss_pct": 0.01 },
  "transformer_mva": 3.47,
  "production": { "p50_kwh": 4426536, "p90_kwh": 4095256, "specific_kwh_kwp": 1256, "pr_pct": 73.35 }
}

Rules:
- Every array, in order, from the "PV Array Characteristics" pages: "Modules 20 units x 27 In series" means strings 20, modules_per_string 27.
- dc_wiring_loss_pct is the DC wiring "Loss Fraction … at STC". ac_line is "AC wiring losses — Inv. output line up to MV transfo" (or up to injection); mv_line is "MV line up to Injection"; transformer_mva is the MV transformer's nominal power.
- Numbers as numbers: no thousands separators, a decimal point (PVsyst may print a decimal comma).
- Anything not in the report: null. Never invent a number.`;

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  // "n/a" must stay empty, not become 0 — a false 0 m reads as a measurement.
  const cleaned = typeof v === 'number' ? null : String(v).replace(/[^\d.,-]/g, '').replace(',', '.');
  if (cleaned !== null && !/\d/.test(cleaned)) return null;
  const n = typeof v === 'number' ? v : Number(cleaned);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {});

/** The reader's JSON → a PvsystReport; anything missing or garbled becomes null, never a guess. */
export function coercePvsyst(raw: unknown): PvsystReport {
  const r = obj(raw);
  const m = obj(r.module), inv = obj(r.inverter), ac = r.ac_line ? obj(r.ac_line) : null, mv = r.mv_line ? obj(r.mv_line) : null, p = obj(r.production);
  const arrays = Array.isArray(r.arrays) ? r.arrays.map(obj).map((a, i) => ({
    name: str(a.name) ?? `Array #${i + 1}`,
    inverters: num(a.inverters) ?? 1,
    modules: num(a.modules) ?? 0,
    strings: num(a.strings) ?? 0,
    modulesPerString: num(a.modules_per_string) ?? 0,
  })).filter((a) => a.strings > 0 && a.modulesPerString > 0) : [];
  return {
    version: str(r.version), project: str(r.project), variant: str(r.variant), simulationDate: str(r.simulation_date),
    module: { manufacturer: str(m.manufacturer), model: str(m.model), wp: num(m.wp) },
    modulesTotal: num(r.modules_total), pnomKwp: num(r.pnom_kwp),
    inverter: { manufacturer: str(inv.manufacturer), model: str(inv.model), kwac: num(inv.kwac) },
    invertersTotal: num(r.inverters_total), kwacTotal: num(r.kwac_total), pnomRatio: num(r.pnom_ratio),
    arrays,
    dcWiringLossPct: num(r.dc_wiring_loss_pct),
    acLine: ac ? { voltageV: num(ac.voltage_v), section: str(ac.section), sectionMm2: num(ac.section_mm2), lengthM: num(ac.length_m), lossPct: num(ac.loss_pct) } : null,
    mvLine: mv ? { section: str(mv.section), sectionMm2: num(mv.section_mm2), lengthM: num(mv.length_m), lossPct: num(mv.loss_pct) } : null,
    transformerMva: num(r.transformer_mva),
    production: { p50Kwh: num(p.p50_kwh), p90Kwh: num(p.p90_kwh), specificKwhKwp: num(p.specific_kwh_kwp), prPct: num(p.pr_pct) },
  };
}

/** "TSM-NEG-21C-20-725" and "TRINA TSM-725NEG21C.20" are one module: compare letter and digit runs, order aside. */
export function sameModel(a: string | null | undefined, b: string | null | undefined): boolean | null {
  if (!a || !b) return null;
  const runs = (x: string) => (x.toLowerCase().match(/[a-z]+|\d+/g) ?? []);
  const within = (small: string[], big: string[]) => { const pool = [...big]; return small.every((t) => { const i = pool.indexOf(t); if (i < 0) return false; pool.splice(i, 1); return true; }); };
  const ra = runs(a), rb = runs(b);
  if (!ra.length || !rb.length) return null;
  // One name may carry the brand ("TRINA TSM-…") and the other not: the shorter must sit inside the longer.
  return ra.length <= rb.length ? within(ra, rb) : within(rb, ra);
}

const pct = (v: number) => `${(Math.round(v * 100) / 100).toLocaleString('en-US')} %`;
const nf = (v: number) => Math.round(v).toLocaleString('en-US');

/** What the calculation designs, in PVsyst's terms. */
export interface DesignLosses {
  /** String-weighted DC drop at STC over the cables designed, %. Null with no roofs. */
  dcPct: number | null;
  /** LV AC voltage drop at full output, inverter cable + feeder, % — a drop, not an annual energy loss. Null when not computable. */
  acLvPct: number | null;
  /** Total LV route one inverter's output travels to the transformer, m. */
  acLvRouteM: number | null;
}

export function designLosses(doc: BomCalcDoc, dc: DcResult, ac: AcResult): DesignLosses {
  const roofs = dc.roofs.filter((r) => r.vdPct != null);
  const strings = roofs.reduce((a, r) => a + (doc.roofs.find((x) => x.id === r.id)?.strings ?? 0), 0);
  const dcPct = strings > 0 ? roofs.reduce((a, r) => a + (r.vdPct as number) * (doc.roofs.find((x) => x.id === r.id)?.strings ?? 0), 0) / strings : null;
  // LV segments (below 1 kV): the worst inverter-side segment plus every single-circuit trunk after it.
  const lv = doc.acSegments.filter((s) => s.voltageV < 1000);
  const res = new Map(ac.segments.map((s) => [s.id, s]));
  const branch = lv.filter((s) => s.circuits > 1);
  const trunk = lv.filter((s) => s.circuits <= 1);
  const vd = (s: { id: string }) => res.get(s.id)?.vdPct ?? null;
  const worstBranch = branch.length ? branch.reduce((a, s) => ((vd(s) ?? -1) > (vd(a) ?? -1) ? s : a)) : null;
  const parts = [...(worstBranch ? [worstBranch] : []), ...trunk];
  const acLvPct = parts.length && parts.every((s) => vd(s) != null) ? parts.reduce((a, s) => a + (vd(s) as number), 0) : null;
  const acLvRouteM = parts.length ? parts.reduce((a, s) => a + s.lengthM, 0) : null;
  return { dcPct, acLvPct, acLvRouteM };
}

/**
 * Where PVsyst and the calculation disagree. Errors: a quantity differs (modules,
 * inverters, strings). Warnings: an assumption the yield rests on differs from
 * what is being bought (losses, cable route, transformer). An agreement is an
 * 'ok', so the PVsyst tab can show what was checked.
 */
export function crossCheckPvsyst(doc: BomCalcDoc, dc: DcResult, ac: AcResult, rep: PvsystReport): Check[] {
  const out: Check[] = [];
  const where = 'PVsyst';
  const add = (level: Check['level'], message: string) => out.push({ level, where, message });

  if (rep.modulesTotal != null) {
    if (rep.modulesTotal !== dc.modules) add('error', `PVsyst simulates ${nf(rep.modulesTotal)} modules; this calculation has ${nf(dc.modules)}. The yield and the BOM are for different plants.`);
    else add('ok', `${nf(dc.modules)} modules in both.`);
  }
  if (rep.module.wp != null && doc.module.wp && rep.module.wp !== doc.module.wp) add('error', `PVsyst's module is ${rep.module.wp} Wp; this calculation's is ${doc.module.wp} Wp.`);
  const mm = sameModel(rep.module.model, doc.module.model);
  if (mm === false) add('warn', `PVsyst simulates module "${rep.module.model}"; this calculation prices "${doc.module.model}".`);
  else if (mm) add('ok', `Module ${rep.module.model} in both.`);

  if (rep.invertersTotal != null) {
    if (rep.invertersTotal !== dc.inverters) add('error', `PVsyst has ${rep.invertersTotal} inverters; this calculation has ${dc.inverters}.`);
    else add('ok', `${dc.inverters} inverters in both.`);
  }
  const im = rep.inverter.model ? doc.inverterGroups.some((g) => sameModel(rep.inverter.model, g.inverter.model)) : null;
  if (im === false) add('warn', `PVsyst simulates inverter "${rep.inverter.model}"; this calculation uses ${doc.inverterGroups.map((g) => g.inverter.model || '?').join(', ')}.`);
  if (rep.kwacTotal != null && Math.abs(rep.kwacTotal - dc.acKw) > 0.5) add('error', `PVsyst's AC power is ${nf(rep.kwacTotal)} kW; this calculation's inverters give ${nf(dc.acKw)} kW.`);

  if (rep.arrays.length) {
    const pvStrings = rep.arrays.reduce((a, x) => a + x.strings * Math.max(1, x.inverters), 0);
    if (pvStrings !== dc.strings) add('error', `PVsyst strings ${nf(pvStrings)}; this calculation's inverters take ${nf(dc.strings)}. Every string is cable, connectors and conduit.`);
    else add('ok', `${nf(dc.strings)} strings in both.`);
    const lengths = new Set(rep.arrays.map((x) => x.modulesPerString));
    const ours = new Set(doc.inverterGroups.map((g) => g.modulesPerString));
    const odd = [...lengths].filter((n) => !ours.has(n));
    if (odd.length) add('error', `PVsyst strings of ${odd.join(', ')} modules; this calculation's are ${[...ours].join(', ')}.`);
  }

  const d = designLosses(doc, dc, ac);
  if (rep.dcWiringLossPct != null && d.dcPct != null) {
    const gap = d.dcPct - rep.dcWiringLossPct;
    if (gap > 0.3) add('warn', `PVsyst assumes ${pct(rep.dcWiringLossPct)} DC wiring loss at STC; the cables designed here drop ${pct(d.dcPct)} on average at STC. Either PVsyst's yield is a little high, or the cable here is smaller than PVsyst expects — set one to match the other.`);
    else if (gap < -0.5) add('warn', `PVsyst assumes ${pct(rep.dcWiringLossPct)} DC wiring loss; the cables designed here drop only ${pct(d.dcPct)}. The cable may be larger than it needs to be.`);
    else add('ok', `DC wiring loss: PVsyst ${pct(rep.dcWiringLossPct)}, design ${pct(d.dcPct)}.`);
  }
  if (rep.acLine && d.acLvPct != null) {
    const pv = rep.acLine.lossPct ?? 0;
    const routeNote = rep.acLine.lengthM != null && d.acLvRouteM != null ? ` PVsyst models ${nf(rep.acLine.lengthM)} m from inverter to transformer; this design runs about ${nf(d.acLvRouteM)} m (inverter cable and feeder).` : '';
    // A voltage drop at full output is not a year's energy loss (losses go
    // with the current squared, and the X·sinφ part loses nothing) — so the
    // message says what to fix, not a yield figure it cannot back.
    if (d.acLvPct - pv > 0.3) add('warn', `PVsyst's AC wiring loss is ${pct(pv)} at STC; the LV cables designed here drop about ${pct(d.acLvPct)} at full output.${routeNote} PVsyst's yield leaves this route out — model the inverter cable and feeder in its AC losses.`);
    else add('ok', `LV AC loss: PVsyst ${pct(pv)}, design ${pct(d.acLvPct)}.`);
    const inv = doc.acSegments.find((s) => s.circuits > 1 && s.voltageV < 1000);
    if (rep.acLine.sectionMm2 != null && inv && rep.acLine.sectionMm2 !== inv.sizeMm2) add('warn', `PVsyst's inverter cable is ${rep.acLine.sectionMm2} mm²; the BOM buys ${inv.cableType} ${inv.sizeMm2} mm².`);
  }
  const mvSeg = doc.acSegments.find((s) => s.voltageV >= 1000);
  if (rep.mvLine && mvSeg) {
    const diffs: string[] = [];
    if (rep.mvLine.sectionMm2 != null && rep.mvLine.sectionMm2 !== mvSeg.sizeMm2) diffs.push(`${rep.mvLine.sectionMm2} mm² in PVsyst, ${mvSeg.sizeMm2} mm² in the BOM`);
    if (rep.mvLine.lengthM != null && Math.abs(rep.mvLine.lengthM - mvSeg.lengthM) > Math.max(5, 0.2 * mvSeg.lengthM)) diffs.push(`${nf(rep.mvLine.lengthM)} m in PVsyst, ${nf(mvSeg.lengthM)} m in the BOM`);
    if (diffs.length) add('warn', `MV cable: ${diffs.join('; ')}.`);
  }
  if (rep.transformerMva != null) {
    const kva = doc.rows.map((r) => /(\d[\d.,]*)\s*kVA/i.exec(r.description)?.[1]).find(Boolean);
    const bom = kva ? Number(kva.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) : null;
    if (bom != null && Number.isFinite(bom) && Math.abs(bom / 1000 - rep.transformerMva) / rep.transformerMva > 0.05) add('warn', `PVsyst's transformer is ${rep.transformerMva} MVA; the BOM prices ${nf(bom)} kVA.`);
    else if (bom != null) add('ok', `Transformer: PVsyst ${rep.transformerMva} MVA, BOM ${nf(bom)} kVA.`);
  }
  return out;
}
