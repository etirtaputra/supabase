/**
 * BOM calculator — the advanced EPC costing that replaces the engineers'
 * multi-sheet Excel workbooks (owner, 2026-10-11: "when manually linked, my
 * engineers often missed linking to the right formula or even missing rows or
 * columns"). One document holds every input; `computeBomCalc` derives every
 * quantity, price, total and check from it. Nothing is typed twice.
 *
 * Runs beside the existing EPC proposals and never writes to them.
 * Study of the source workbooks: docs/epc-bom/WORKBOOK_STUDY.md.
 */
import { calculateDc, DC_DEFAULTS, type Check, type DcResult, type DcSettings, type InverterGroup, type InverterSpec, type ModuleSpec, type RoofRun } from './dc.ts';
import { overrides, overrideChecks, MODULE_FIELDS, INVERTER_FIELDS } from './catalogue.ts';
import { ampacitySource } from './ac.ts';
import { calculateAc, AC_DEFAULTS, MV_FROM_V, type AcResult, type AcSegment, type AcSettings } from './ac.ts';
import { priceBom, type BomRow, type BomTotals, type PricedRow } from './bom.ts';
import { CABLE_TYPES, type CableType } from './cables.ts';
import { standardRows, STANDARD_CATEGORIES } from './template.ts';
import type { ProposalLink } from './proposal.ts';
import { calculateRaceway, newRacewayDoc, type RacewayDoc, type RacewayResult } from './raceway.ts';
import { calculateCivil, newCivilDoc, type CivilDoc, type CivilResult } from './civil.ts';
import { calculateWorks, crossCheckLabour, newWorksDoc, priceWorksPercent, type WorksDoc, type WorksResult } from './works.ts';
import { describeKey, unusedKeys, isCostKey, type SourceTab } from './links.ts';
import type { ReviewSignOff } from './steps.ts';
import type { ScenarioSet } from './scenarios.ts';
import { crossCheckPvsyst, type PvsystReport } from './pvsyst.ts';
import { calculateMounting, mountingValues, newMountingDoc, MOUNTING_DEFAULTS, type MountingDoc, type MountingResult } from './mounting.ts';

export type { Check, ModuleSpec, InverterGroup, RoofRun, AcSegment, BomRow, PricedRow, BomTotals, DcResult, AcResult, RacewayDoc, RacewayResult, CivilDoc, CivilResult, WorksDoc, WorksResult, MountingDoc, MountingResult };

export interface BomCalcDoc {
  version: 1;
  /** 'standard' (older documents may still say 'hon_chuan' — the same layout). */
  template: 'standard' | 'hon_chuan';
  project: {
    customer: string; location: string; defaultMargin: number; ppnPct: number; targetPerWp: number | null;
    /** Margin per BOM category, written by a price scenario's "Use for proposal" (lib/bomCalc/scenarios). Absent = the default for all. */
    categoryMargins?: Record<string, number>;
  };
  /** `catalogue` = the values the catalogue gave at the pick (lib/bomCalc/catalogue); absent on older calculations. */
  module: ModuleSpec & { componentId: string | null; catalogue?: Partial<ModuleSpec> | null };
  inverterGroups: (InverterGroup & { componentId: string | null; catalogue?: Partial<InverterSpec> | null })[];
  roofs: RoofRun[];
  dc: DcSettings;
  acSegments: AcSegment[];
  ac: AcSettings;
  /** Cable trays and the raceway counts. Absent on calculations saved before 2026-10-12 — read it through racewayOf(). */
  raceway?: RacewayDoc;
  /** Civil works and O&M. Absent on calculations saved before 2026-10-15 — read it through civilOf(). */
  civil?: CivilDoc;
  /** Project works and manpower. Absent on calculations saved before 2026-10-16 — read it through worksOf(). */
  works?: WorksDoc;
  /** Mounting sets and arrays (C&I). Absent on calculations saved before 2026-12-03 — read it through mountingOf(). */
  mounting?: MountingDoc;
  rows: BomRow[];
  /**
   * The PVsyst report this calculation is checked against (lib/bomCalc/pvsyst).
   * Read from the engineer's PDF by /api/bom/pvsyst, or transcribed (the
   * worked example). The PDF stays on Drive; only what it says is kept.
   */
  pvsyst?: { report: PvsystReport; fileName: string; readAt: string; by: 'reader' | 'transcribed' } | null;
  /**
   * The EPC proposal this calculation wrote (lib/bomCalc/proposal): which
   * proposal line came from which row. A snapshot link, never a live one —
   * the proposal changes only when someone presses Update and confirms.
   */
  proposal?: ProposalLink | null;
  /** The second engineer's sign-off on the Review step (lib/bomCalc/steps). Absent = not checked. */
  review?: ReviewSignOff | null;
  /** Price scenarios on the Review step (lib/bomCalc/scenarios). Absent = none made. */
  scenarios?: ScenarioSet | null;
}

export interface BomCalcResult {
  dc: DcResult;
  ac: AcResult;
  raceway: RacewayResult;
  civil: CivilResult;
  works: WorksResult;
  mounting: MountingResult;
  /** Every value a BOM row can link to, by key. */
  values: Record<string, number>;
  rows: PricedRow[];
  totals: BomTotals;
  /** Plant size the per-Wp figures use. */
  plantWp: number;
  /** All checks, errors first. */
  checks: Check[];
}

export const EMPTY_MODULE: BomCalcDoc['module'] = { model: '', wp: 0, vocV: 0, vmpV: 0, iscA: 0, impA: 0, tempCoeffVocPct: null, maxSystemV: null, componentId: null };

const segment = (id: string, label: string, over: Partial<AcSegment>): AcSegment => ({
  id, label, circuits: 1, lengthM: 0, tailM: 0, currentA: 0, voltageV: 800, powerFactor: 0.9,
  cableType: 'NYY', sizeMm2: 185, runs: 1, neutrals: 0, ampacityA: null, k1: 0.94, k2: 1, k3: 1,
  pe: null, reactanceOhmKm: 0.08, ...over,
});

/** A new, empty calculation in the standard layout. */
export function newBomCalcDoc(): BomCalcDoc {
  return {
    version: 1,
    template: 'standard',
    project: { customer: '', location: '', defaultMargin: 0.11, ppnPct: 11, targetPerWp: null },
    module: { ...EMPTY_MODULE },
    inverterGroups: [],
    roofs: [],
    dc: { ...DC_DEFAULTS },
    acSegments: [
      segment('inv', 'Inverter → AC combiner', { pe: { cableType: 'NYA', sizeMm2: 95, count: 1 }, tailM: 1.5 }),
      segment('feeder', 'AC combiner → interconnection', { sizeMm2: 300, runs: 1, pe: { cableType: 'NYA', sizeMm2: 300, count: 1 } }),
      segment('mv', 'MV transformer → cubicle', { cableType: 'N2XSY', sizeMm2: 50, voltageV: 20000, circuits: 0 }),
    ],
    ac: { ...AC_DEFAULTS },
    raceway: newRacewayDoc(),
    civil: newCivilDoc(),
    works: newWorksDoc(),
    mounting: newMountingDoc(),
    rows: standardRows(),
  };
}

/** Cable family names as written in descriptions, longest first so "NA2XY" is not read as "NYY"-ish. */
const FAMILY_NAMES = (Object.keys(CABLE_TYPES) as CableType[]).sort((a, b) => b.length - a.length);
function familyIn(text: string): CableType | null {
  const up = ` ${text.toUpperCase()} `;
  for (const f of FAMILY_NAMES) if (new RegExp(`[^A-Z0-9]${f}[^A-Z0-9]`).test(up)) return f;
  return null;
}

/** The raceway inputs, with defaults for a calculation saved before the raceway existed. */
export function racewayOf(doc: BomCalcDoc): RacewayDoc {
  const rw = doc.raceway ?? newRacewayDoc();
  return { ...rw, settings: { ...newRacewayDoc().settings, ...rw.settings } };
}

/** The civil and O&M inputs, with defaults for a calculation saved before they existed. */
export function civilOf(doc: BomCalcDoc): CivilDoc {
  const d = newCivilDoc();
  const cv = doc.civil ?? d;
  return { ...cv, settings: { ...d.settings, ...cv.settings }, om: { items: cv.om?.items ?? d.om.items, settings: { ...d.om.settings, ...cv.om?.settings } } };
}

/** The project-works and manpower inputs, with defaults for a calculation saved before they existed. */
export function worksOf(doc: BomCalcDoc): WorksDoc {
  const d = newWorksDoc();
  const w = doc.works ?? d;
  return { items: w.items ?? d.items, crew: w.crew ?? [], settings: { ...d.settings, ...w.settings } };
}

/** The mounting inputs, with defaults for a calculation saved before the mounting existed. */
export function mountingOf(doc: BomCalcDoc): MountingDoc {
  const m = doc.mounting ?? newMountingDoc();
  return { sets: m.sets ?? [], arrays: m.arrays ?? [], settings: { ...MOUNTING_DEFAULTS, ...m.settings } };
}

/** Rows that price the mounting as one kit per Wp / per module, rather than by the part. */
const MOUNTING_KIT_KEYS = new Set(['pv.wp', 'pv.kwp', 'pv.modules', 'mnt.modules']);

export function computeBomCalc(doc: BomCalcDoc): BomCalcResult {
  const dc = calculateDc(doc.module, doc.inverterGroups, doc.roofs, doc.dc);
  const ac = calculateAc(doc.acSegments, doc.ac);
  const raceway = calculateRaceway(racewayOf(doc), {
    strings: dc.strings, inverters: dc.inverters, modules: dc.modules,
    roofs: doc.roofs, acSegments: doc.acSegments,
    roofOdMm: Object.fromEntries(dc.roofs.map((r) => [r.id, r.size ? doc.dc.pvCables?.[r.size]?.odMm ?? null : null])),
  });
  const civil = calculateCivil(civilOf(doc), { inverters: dc.inverters, plantWp: dc.wp });
  const worksDoc = worksOf(doc);
  const works = calculateWorks(worksDoc, { plantWp: dc.wp });
  const mountingDoc = mountingOf(doc);
  const mounting = calculateMounting(mountingDoc, { module: doc.module, dc, roofs: doc.roofs });

  const values: Record<string, number> = {
    'pv.modules': dc.modules, 'pv.strings': dc.strings, 'pv.wp': dc.wp, 'pv.kwp': dc.wp / 1000,
    'inv.count': dc.inverters, 'inv.kw': dc.acKw,
    // 1 when the plant connects at MV (a segment of 1 kV or more has circuits): one MV panel, one step-up transformer.
    'ac.mv': doc.acSegments.some((s) => s.voltageV >= MV_FROM_V && s.circuits > 0) ? 1 : 0,
  };
  for (const g of doc.inverterGroups) values[`inv.${g.id}`] = g.count;
  for (const s of [4, 6, 10, 16]) {
    values[`dc.cable.${s}`] = dc.cableBySize[s] ?? 0;
    values[`dc.connectors.${s}`] = dc.connectorsBySize[s] ?? 0;
  }
  for (const s of ac.segments) {
    values[`ac.seg.${s.id}.phase`] = s.phaseM + s.neutralM;
    values[`ac.seg.${s.id}.pe`] = s.peM;
    values[`ac.seg.${s.id}.lugs`] = s.lugs;
  }
  for (const [k, m] of Object.entries(ac.metresByCable)) values[`ac.cable.${k}`] = m;
  for (const [size, n] of Object.entries(ac.lugsBySize)) values[`ac.lugs.${size}`] = n;
  Object.assign(values, {
    'rw.tray.m': raceway.trayM, 'rw.tray.pieces': raceway.pieces, 'rw.tray.covers': raceway.covers,
    'rw.tray.clamps': raceway.clamps, 'rw.tray.joints': raceway.joints, 'rw.tray.bolts': raceway.bolts,
    'rw.conduit': raceway.conduitM, 'rw.glands': raceway.glands, 'rw.labels': raceway.labels,
    'rw.ties': raceway.ties, 'rw.clips': raceway.clips,
    // A cost key with no price yet reads 0, so its row says "not priced" rather than "broken link".
    'rw.tray.costPerM': raceway.costPerM ?? 0,
    'civil.walkway.m': civil.walkwayM, 'civil.walkway.panels': civil.walkwayPanels, 'civil.walkway.supports': civil.walkwaySupports,
    'civil.walkway.costPerM': civil.walkwayCostPerM ?? 0,
    'civil.lifeline.m': civil.lifelineM, 'civil.lifeline.endAnchors': civil.endAnchors, 'civil.lifeline.midAnchors': civil.midAnchors, 'civil.lifeline.intAnchors': civil.intAnchors,
    'civil.lifeline.costPerM': civil.lifelineCostPerM ?? 0,
    'civil.pipe.m': civil.pipeM, 'civil.pump': civil.pumps, 'civil.pits': civil.pits, 'civil.stations': civil.stations,
    'om.years': civil.om.includedYears,
  });
  for (const it of civil.om.items) {
    values[`om.${it.id}.perYear`] = it.perYear;
    if (it.visits > 0) values[`om.${it.id}.visits`] = it.visits;
  }
  for (const [size, b] of Object.entries(raceway.bySize)) {
    values[`rw.tray.${size}.m`] = b.m;
    values[`rw.tray.${size}.pieces`] = b.pieces;
  }

  Object.assign(values, mountingValues(mountingDoc, mounting));

  values['works.months'] = works.months;
  values['mp.mandays'] = works.manDays;
  for (const it of works.items) values[`works.${it.id}.cost`] = it.cost;

  const plantWp = dc.wp;
  const opts = { defaultMargin: doc.project.defaultMargin, plantWp, ppnPct: doc.project.ppnPct, categoryMargins: doc.project.categoryMargins };
  let bom = priceBom(doc.rows, values, opts);
  // Percent items (insurance) are a share of every OTHER row — priced on the
  // first pass's total of rows that do not read one, then the BOM is priced
  // again. Never on themselves, so never circular.
  const percentKeys = new Set(works.items.filter((i) => i.basis === 'percent').map((i) => `works.${i.id}.cost`));
  if (percentKeys.size) {
    const byId = new Map(bom.rows.map((r) => [r.id, r]));
    const base = doc.rows.filter((r) => !(r.costKey && percentKeys.has(r.costKey))).reduce((a, r) => a + (byId.get(r.id)?.total ?? 0), 0);
    priceWorksPercent(worksDoc, works, base);
    for (const it of works.items) values[`works.${it.id}.cost`] = it.cost;
    bom = priceBom(doc.rows, values, opts);
  }
  const catLabel = (k: string) => STANDARD_CATEGORIES.find((c) => c.key === k)?.label ?? k;
  crossCheckLabour(works, {
    total: bom.totals.install,
    byCategory: Object.fromEntries(Object.entries(bom.totals.byCategory).map(([k, v]) => [k, v.install])),
  }, catLabel);

  // A row that says one cable but is linked to another — the copper-vs-aluminium
  // mistake that swung one 2026-10 rooftop bid by about Rp 2 billion.
  const checks: Check[] = [...dc.checks, ...ac.checks, ...mounting.checks, ...raceway.checks, ...civil.checks, ...works.checks, ...bom.checks,
    ...(doc.pvsyst?.report ? crossCheckPvsyst(doc, dc, ac, doc.pvsyst.report) : [])];
  // Where the engineer typed over the catalogue — listed, never hidden.
  checks.push(...overrideChecks(doc.module.model || 'PV module', overrides(doc.module, doc.module.catalogue, MODULE_FIELDS)));
  for (const g of doc.inverterGroups) checks.push(...overrideChecks(g.label || g.inverter.model || 'Inverter', overrides(g.inverter, g.catalogue, INVERTER_FIELDS)));
  for (const s of doc.acSegments) {
    if (s.cat && ampacitySource(s) === 'engineer') checks.push({ level: 'ok', where: s.label || 'AC segment', message: `Engineer rating ${s.ampacityA} A for ${s.cableType} ${s.sizeMm2} (catalogue ${s.laying === 'air' ? s.cat.ampacityAirA ?? '—' : s.cat.ampacitySurfaceA ?? '—'} A).` });
  }
  for (const r of doc.rows) {
    if (r.qty.mode !== 'link') continue;
    let linkedType: CableType | null = null;
    const seg = /^ac\.seg\.([^.]+)\.(phase|pe)$/.exec(r.qty.key);
    if (seg) {
      const s = doc.acSegments.find((x) => x.id === seg[1]);
      linkedType = s ? (seg[2] === 'pe' ? s.pe?.cableType ?? null : s.cableType) : null;
    } else {
      const fam = /^ac\.cable\.(\S+) /.exec(r.qty.key)?.[1];
      if (fam && fam in CABLE_TYPES) linkedType = fam as CableType;
    }
    const written = familyIn(`${r.description} ${r.remarks}`);
    if (linkedType && written && written !== linkedType) {
      checks.push({ level: 'error', where: r.description, message: `The row says ${written} but the design uses ${linkedType} (${CABLE_TYPES[linkedType].material === 'al' ? 'aluminium' : 'copper'}). Price the cable that is designed.` });
    }
  }
  // The mounting priced twice: as a kit per Wp AND by the part.
  const priced = (r: BomRow) => (r.cost ?? 0) > 0 || (r.install ?? 0) > 0;
  const kit = doc.rows.filter((r) => r.category === 'mounting' && r.qty.mode === 'link' && MOUNTING_KIT_KEYS.has(r.qty.key) && priced(r));
  const parts = doc.rows.filter((r) => r.qty.mode === 'link' && r.qty.key.startsWith('mnt.') && r.qty.key !== 'mnt.modules' && priced(r));
  if (kit.length && parts.length) {
    checks.push({ level: 'warn', where: 'Mounting', message: `Priced twice: as a kit ("${kit[0].description}") and by the part (${parts.length} rows such as "${parts[0].description}"). Keep one — clear the price of the other.` });
  }
  // Designed but never priced: a result no BOM row reads.
  for (const k of unusedKeys(doc, values)) {
    const info = describeKey(doc, k);
    if (info) checks.push({ level: 'warn', where: info.label, message: `${Math.round(values[k] * 100) / 100} ${info.unit} calculated, but no BOM row takes it. Add a row and link it, or it is not in the price.` });
  }
  if (doc.project.targetPerWp && bom.totals.perWp != null) {
    const gap = bom.totals.perWp - doc.project.targetPerWp;
    if (Math.abs(gap) > 0.005 * doc.project.targetPerWp) {
      checks.push({ level: 'warn', where: 'Target price', message: `Rp ${bom.totals.perWp.toFixed(0)}/Wp against the target Rp ${doc.project.targetPerWp}/Wp (${gap > 0 ? '+' : ''}${gap.toFixed(0)}).` });
    }
  }
  const order = { error: 0, warn: 1, ok: 2 } as const;
  checks.sort((a, b) => order[a.level] - order[b.level]);
  return { dc, ac, raceway, civil, works, mounting, values, rows: bom.rows, totals: bom.totals, plantWp, checks };
}

/** What a BOM row can link its quantity (or, for cost keys, its cost) to — name, source tab, unit and today's value. */
export function linkOptions(doc: BomCalcDoc, res: BomCalcResult): { key: string; label: string; tab: SourceTab; unit: string; value: number; cost: boolean }[] {
  const keys = ['pv.modules', 'pv.wp', 'pv.strings', 'inv.count', ...doc.inverterGroups.map((g) => `inv.${g.id}`)];
  for (const s of [4, 6, 10, 16]) if (res.values[`dc.cable.${s}`] > 0 || s === 4 || s === 6) keys.push(`dc.cable.${s}`, `dc.connectors.${s}`);
  keys.push('ac.mv');
  for (const s of doc.acSegments) keys.push(`ac.seg.${s.id}.phase`, `ac.seg.${s.id}.pe`, `ac.seg.${s.id}.lugs`);
  keys.push(...Object.keys(res.ac.metresByCable).map((k) => `ac.cable.${k}`), ...Object.keys(res.ac.lugsBySize).map((k) => `ac.lugs.${k}`));
  keys.push('mnt.modules', 'mnt.rail.m', ...Object.keys(res.mounting.bought.railPieces).sort(),
    'mnt.splices', 'mnt.endClamps', 'mnt.midClamps', 'mnt.supports',
    ...(doc.mounting && doc.mounting.sets.length > 1 ? doc.mounting.sets.map((s) => `mnt.set.${s.id}.supports`) : []),
    'mnt.groundClips', 'mnt.groundLugs', 'mnt.cableClips', 'mnt.rows');
  keys.push('rw.tray.m', ...Object.keys(res.raceway.bySize).map((z) => `rw.tray.${z}.m`),
    'rw.tray.pieces', ...Object.keys(res.raceway.bySize).map((z) => `rw.tray.${z}.pieces`),
    'rw.tray.covers', 'rw.tray.clamps', 'rw.tray.joints', 'rw.tray.bolts',
    'rw.conduit', 'rw.glands', 'rw.labels', 'rw.ties', 'rw.clips', 'rw.tray.costPerM');
  keys.push('civil.walkway.m', 'civil.walkway.panels', 'civil.walkway.supports', 'civil.walkway.costPerM',
    'civil.lifeline.m', 'civil.lifeline.endAnchors', 'civil.lifeline.midAnchors', 'civil.lifeline.intAnchors', 'civil.lifeline.costPerM',
    'civil.pipe.m', 'civil.pump', 'civil.pits', 'civil.stations', 'om.years',
    ...res.civil.om.items.flatMap((i) => [`om.${i.id}.visits`, `om.${i.id}.perYear`]),
    'works.months', 'mp.mandays', ...res.works.items.map((i) => `works.${i.id}.cost`));
  return keys.flatMap((key) => {
    const info = key in res.values ? describeKey(doc, key) : null;
    return info ? [{ key, label: info.label, tab: info.tab, unit: info.unit, value: res.values[key], cost: isCostKey(key) }] : [];
  });
}
