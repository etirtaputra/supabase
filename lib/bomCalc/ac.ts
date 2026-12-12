/**
 * AC side of the BOM calculator: inverter → combiner → service breaker →
 * transformer / interconnection — the 'Kabel AC' sheets of the EPC workbooks.
 *
 * Each SEGMENT is a set of identical circuits (e.g. "5 inverters, 18 m each").
 * From it come the metres of phase, neutral and earth conductor, the cable
 * lugs, and two checks the workbooks only ever wrote out by hand:
 *
 *  - ampacity: runs × catalogue rating × k1·k2·k3 ≥ 1.25 × circuit current.
 *    One 2026-10 workbook typed its feeder as "sufficient" against the
 *    under-rated figure; here the comparison is arithmetic, not prose.
 *  - voltage drop: ΔV = √3 · I · (R·cosφ + X·sinφ) · L / runs. The sheets
 *    left out sinφ on X (slightly pessimistic) and only ever checked the short
 *    inverter cable, never the long feeder.
 *
 * The rating comes from the catalogue the engineer is quoting from — it is an
 * input, never a number this file makes up (see cables.ts).
 */
import { acResistance, CABLE_TYPES, cableTypeFromName, type CableType } from './cables.ts';
import type { Check, ValueSource } from './dc.ts';
import { cableAmpacity, type CableCatalogue, type Laying } from './specs.ts';

/** A segment at or above this voltage is a medium-voltage (MV) connection. */
export const MV_FROM_V = 1000;

export interface AcSegment {
  id: string;
  label: string;
  /** Identical circuits in this segment (inverters at this distance, or 1 feeder). */
  circuits: number;
  /** Route length of one circuit, m (one way). */
  lengthM: number;
  /** Extra per conductor for terminations and slack, m (the sheets: 1.5–4). */
  tailM: number;
  /** Current of ONE circuit at full output, A (inverter max AC current, or the sum it feeds). */
  currentA: number;
  /** Line-to-line voltage, V. */
  voltageV: number;
  powerFactor: number;
  cableType: CableType;
  sizeMm2: number;
  /** Parallel runs per phase. */
  runs: number;
  /** Neutral conductors per circuit (0 for a 3-wire inverter output). */
  neutrals: number;
  /** Catalogue current rating of ONE conductor as laid, A. */
  ampacityA: number | null;
  /** Derating: temperature, grouping, installation. */
  k1: number;
  k2: number;
  k3: number;
  /** Earth conductor per circuit; null = none in this segment. */
  pe: { cableType: CableType; sizeMm2: number; count: number; cat?: CableCatalogue | null } | null;
  /** Reactance, Ω/km (single-core trefoil ≈ 0.08). */
  reactanceOhmKm: number;
  /**
   * The catalogue cable picked for the phase conductors (absent on older
   * calculations). Its values apply while its type and size match the segment.
   */
  cat?: CableCatalogue | null;
  /** How the cable is laid — picks the catalogue rating. Default: on a surface (the lower one). */
  laying?: Laying;
  /** Engineer's resistance at 20 °C, Ω/km. Null = the catalogue's, else IEC 60228. */
  r20OhmKm?: number | null;
}

/** The catalogue cable, when it is the cable the segment designs (same family and size). */
export function segmentCatalogue(c: CableCatalogue | null | undefined, cableType: CableType, sizeMm2: number): CableCatalogue | null {
  if (!c) return null;
  const fam = cableTypeFromName(c.model);
  if (c.sizeMm2 != null && c.sizeMm2 !== sizeMm2) return null;
  if (fam && fam !== cableType) return null;
  return c;
}

/** Where a segment's rating comes from: the catalogue (as laid), the engineer, or nowhere. */
export function ampacitySource(s: AcSegment): ValueSource {
  if (s.ampacityA == null || !(s.ampacityA > 0)) return 'missing';
  const cat = cableAmpacity(segmentCatalogue(s.cat, s.cableType, s.sizeMm2), s.laying ?? 'surface');
  return cat != null && cat === s.ampacityA ? 'catalogue' : 'engineer';
}

/** A segment's resistance at 20 °C and its source: the engineer, the catalogue, else IEC 60228. */
export function segmentR20(s: AcSegment): { r: number | null; source: ValueSource } {
  if (s.r20OhmKm != null && s.r20OhmKm > 0) return { r: s.r20OhmKm, source: 'engineer' };
  const cat = segmentCatalogue(s.cat, s.cableType, s.sizeMm2)?.r20OhmKm;
  if (cat != null && cat > 0) return { r: cat, source: 'catalogue' };
  const iec = acResistance(CABLE_TYPES[s.cableType].material, s.sizeMm2, 20);
  return { r: iec, source: iec == null ? 'missing' : 'iec' };
}

export interface AcSettings {
  /** Safety factor on the circuit current for sizing (PUIL: 125 %). */
  designFactor: number;
  /** Voltage-drop limit, % (PUIL: 3 %). */
  maxVdPct: number;
  /** Spare lugs on top of the counted ones, per size. */
  spareLugs: number;
}

export const AC_DEFAULTS: AcSettings = { designFactor: 1.25, maxVdPct: 3, spareLugs: 2 };

export interface AcSegmentResult {
  id: string;
  label: string;
  cable: string;
  phaseM: number;
  neutralM: number;
  peM: number;
  peCable: string | null;
  designCurrentA: number;
  capacityA: number | null;
  vdPct: number | null;
  lugs: number;
  /** Where the rating and the resistance came from. */
  ampacitySource: ValueSource;
  rSource: ValueSource;
}

export interface AcResult {
  segments: AcSegmentResult[];
  /** Metres by "TYPE size" (e.g. "NYY 300"), phase + neutral + earth together. */
  metresByCable: Record<string, number>;
  lugsBySize: Record<number, number>;
  checks: Check[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
export const cableKey = (t: CableType, size: number) => `${t} ${size}`;

/**
 * What fixes a short feeder at this size: the runs a phase that carry the
 * design current with the same derating. One answer, so the BOM, the KHA
 * block and the tray sheet cannot each say something else (Hon Chuan R2: 4,
 * 5 and 6 runs in one workbook).
 */
function runsHint(s: AcSegment, key: string, needA: number): string {
  const per = (s.ampacityA ?? 0) * s.k1 * s.k2 * s.k3;
  if (!(per > 0)) return 'Add a run or go up a size.';
  const n = Math.ceil(needA / per - 1e-9);
  return `At this size it needs ${n} runs a phase (${n} × ${key} = ${round2(n * per)} A), or go up a size.`;
}

export function calculateAc(segments: AcSegment[], settings: Partial<AcSettings> = {}): AcResult {
  const st = { ...AC_DEFAULTS, ...settings };
  const checks: Check[] = [];
  const metresByCable: Record<string, number> = {};
  const lugsBySize: Record<number, number> = {};
  const add = (k: string, m: number) => { metresByCable[k] = round2((metresByCable[k] ?? 0) + m); };
  const addLugs = (size: number, n: number) => { lugsBySize[size] = (lugsBySize[size] ?? 0) + n; };

  const results = segments.map((s): AcSegmentResult => {
    const where = s.label || 'AC segment';
    const circuits = Math.max(0, s.circuits);
    const runs = Math.max(1, s.runs);
    const perConductor = Math.max(0, s.lengthM) + Math.max(0, s.tailM);
    const phaseM = round2(circuits * perConductor * 3 * runs);
    const neutralM = round2(circuits * perConductor * Math.max(0, s.neutrals));
    const key = cableKey(s.cableType, s.sizeMm2);
    add(key, phaseM + neutralM);
    const phaseConductors = circuits * (3 * runs + Math.max(0, s.neutrals));
    addLugs(s.sizeMm2, phaseConductors * 2);

    let peM = 0, peCable: string | null = null;
    if (s.pe && s.pe.count > 0) {
      peM = round2(circuits * perConductor * s.pe.count);
      peCable = cableKey(s.pe.cableType, s.pe.sizeMm2);
      add(peCable, peM);
      addLugs(s.pe.sizeMm2, circuits * s.pe.count * 2);
    }

    // ── Ampacity ──
    const designCurrentA = round2(s.currentA * st.designFactor);
    let capacityA: number | null = null;
    if (s.ampacityA != null && s.ampacityA > 0) {
      capacityA = round2(runs * s.ampacityA * s.k1 * s.k2 * s.k3);
      checks.push(capacityA < designCurrentA
        ? { level: 'error', where, partId: s.id, field: 'runs', message: `${runs} × ${key} carries ${capacityA} A after derating — below the ${designCurrentA} A needed (${st.designFactor} × ${round2(s.currentA)} A). ${runsHint(s, key, designCurrentA)}` }
        : { level: 'ok', where, message: `${runs} × ${key}: ${capacityA} A ≥ ${designCurrentA} A.` });
    } else {
      checks.push({ level: 'warn', where, partId: s.id, field: 'ampacityA', message: `No catalogue rating entered for ${key}, so its current capacity is not checked.` });
    }

    // ── Voltage drop ──
    let vdPct: number | null = null;
    const spec = CABLE_TYPES[s.cableType];
    const r20 = segmentR20(s);
    const alpha = spec.material === 'al' ? 0.00403 : 0.00393;
    const r = r20.r == null ? null : r20.r * (1 + alpha * (spec.maxTempC - 20));
    if (s.cat && !segmentCatalogue(s.cat, s.cableType, s.sizeMm2)) {
      checks.push({ level: 'warn', where, partId: s.id, field: 'cat', message: `The catalogue cable ${s.cat.model} is not ${key}, so its values are not used. Pick the cable again or change the size.` });
    } else if (s.cat?.cores != null && s.cat.cores > 1) {
      checks.push({ level: 'warn', where, partId: s.id, field: 'cat', message: `${s.cat.model} is a ${s.cat.cores}-core cable; the metres here count single conductors.` });
    }
    if (r == null) {
      checks.push({ level: 'warn', where, partId: s.id, field: 'r20OhmKm', message: `${key}: no standard resistance for this size, so voltage drop is not checked.` });
    } else if (s.voltageV > 0 && s.lengthM > 0) {
      const pf = Math.min(1, Math.max(0, s.powerFactor));
      const sin = Math.sqrt(1 - pf * pf);
      const dv = Math.sqrt(3) * designCurrentA * (r * pf + s.reactanceOhmKm * sin) * (s.lengthM / 1000) / runs;
      vdPct = round2(dv / s.voltageV * 100);
      if (vdPct > st.maxVdPct) checks.push({ level: 'error', where, partId: s.id, field: 'runs', message: `Voltage drop ${vdPct} % over ${s.lengthM} m — above ${st.maxVdPct} %. Add a run or go up a size.` });
    }
    return { id: s.id, label: s.label, cable: key, phaseM, neutralM, peM, peCable, designCurrentA, capacityA, vdPct, lugs: phaseConductors * 2,
      ampacitySource: ampacitySource(s), rSource: r20.source };
  });

  for (const size of Object.keys(lugsBySize)) lugsBySize[Number(size)] += st.spareLugs;
  return { segments: results, metresByCable, lugsBySize, checks };
}
