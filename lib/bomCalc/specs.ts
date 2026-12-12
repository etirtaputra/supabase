/**
 * Catalogue specifications (3.0_components.specifications) → the calculator's
 * module and inverter data. Values arrive as text ("200-1000", "400 3L+N+PE",
 * "200~1500"); a value that is not there stays null and the check that needs
 * it says so — nothing is guessed.
 */
import type { InverterSpec, ModuleSpec } from './dc.ts';
import { CATEGORY_SPEC_REQUIREMENTS } from '../specSchema.ts';

type Specs = Record<string, unknown> | null | undefined;

/** First number in a value ("400 3L+N+PE" → 400, "1,500" → 1500). */
export function specNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = v.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** A range "200-1000" / "200~1500" / "200 – 1000 V" → [200, 1000]. */
export function specRange(v: unknown): [number, number] | null {
  if (typeof v !== 'string') return null;
  const nums = v.replace(/,/g, '').match(/\d+(?:\.\d+)?/g);
  return nums && nums.length >= 2 ? [Number(nums[0]), Number(nums[nums.length - 1])] : null;
}

/** "2384 x 1303 x 33" → long side, short side, frame (mm); missing parts stay null. */
export function moduleSize(v: unknown): { lengthMm: number | null; widthMm: number | null; frameMm: number | null } {
  const nums = typeof v === 'string' ? (v.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number) : [];
  const [a, b, c] = nums;
  return { lengthMm: a && b ? Math.max(a, b) : null, widthMm: a && b ? Math.min(a, b) : null, frameMm: c || null };
}

export function moduleFromSpecs(model: string, s: Specs): ModuleSpec {
  const g = (k: string) => specNum(s?.[k]);
  return {
    model,
    wp: g('power_stc_w') ?? 0, vocV: g('voc_stc_v') ?? 0, vmpV: g('vmp_stc_v') ?? 0,
    iscA: g('isc_stc_a') ?? 0, impA: g('imp_stc_a') ?? 0,
    tempCoeffVocPct: g('temp_coeff_voc_percent_per_c'), maxSystemV: g('max_system_voltage_vdc'),
    ...moduleSize(s?.dimensions_l_w_h_mm),
  };
}

/**
 * A list of counts, one per MPPT: "4/5/5/4/5/5" → [4, 5, 5, 4, 5, 5]. Datasheets
 * write uneven inputs this way (Huawei SUN2000-330KTL-H1: 28 strings on 6
 * MPPTs). Reading it with specNum took the first number, 4, and capped the
 * inverter at 6 × 4 = 24. A single number ("2") is not a list: null.
 */
export function specCounts(v: unknown): number[] | null {
  if (Array.isArray(v)) {
    const nums = v.map((x) => specNum(x));
    return nums.length > 1 && nums.every((n) => n != null && n >= 0) ? (nums as number[]) : null;
  }
  if (typeof v !== 'string') return null;
  const parts = v.split(/\s*[/;,+|]\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || !parts.every((x) => /^\d+$/.test(x))) return null;
  return parts.map(Number);
}

export function inverterFromSpecs(model: string, s: Specs): InverterSpec {
  const g = (k: string) => specNum(s?.[k]);
  const mppt = specRange(s?.pv_mppt_voltage_range_vdc);
  const list = specCounts(s?.strings_per_mppt);
  return {
    model,
    acKw: g('rated_output_power_kw') ?? 0,
    acVoltageV: g('nominal_ac_voltage_vac'),
    acCurrentA: g('max_output_current_a'),
    maxDcV: g('pv_max_voltage_vdc'),
    mpptMinV: mppt?.[0] ?? null, mpptMaxV: mppt?.[1] ?? null,
    mppts: g('no_of_mppts') ?? (list ? list.length : null),
    // With a list, the single field holds the largest input (what one MPPT can take);
    // the limit and the per-MPPT check read the list.
    stringsPerMppt: list ? Math.max(...list) : g('strings_per_mppt'),
    stringsPerMpptList: list,
    maxIscPerMpptA: g('max_short_circuit_current_per_mppt_a') ?? g('max_input_current_per_mppt_a'),
  };
}

// ─── Cables ─────────────────────────────────────────────────────────────────

/**
 * What the calculator reads from a catalogue cable (3.0_components, category
 * pv_cable or ac_cable). Every value is the maker's figure or null — the
 * calculator falls back to IEC 60228 for resistance only; an ampacity or a
 * diameter that is not in the catalogue stays null and the check says so.
 */
export interface CableCatalogue {
  componentId: string;
  model: string;
  /** Conductor size, mm² — from cable_cross_section_mm2, else read from the name ("1 x 300 mm²"). */
  sizeMm2: number | null;
  /** Cores, from the name ("3 x 4 mm²" → 3). Null when the name does not say. */
  cores: number | null;
  ampacityAirA: number | null;
  ampacitySurfaceA: number | null;
  odMm: number | null;
  r20OhmKm: number | null;
  weightKgKm: number | null;
}

export type Laying = 'surface' | 'air';

/** The spec keys the calculator reads from a cable, in the order the review shows them. */
export const CABLE_SPEC_KEYS = [
  'ampacity_free_air_60c_a', 'ampacity_on_surface_60c_a', 'ampacity_in_air_a', 'outer_diameter_mm',
  'conductor_resistance_20c_ohm_per_km', 'weight_kg_per_km',
] as const;

/** "JEMBO Kabel N2XY 1 x 300 mm²" → { cores: 1, sizeMm2: 300 }; "NYA 95 mm²" → { cores: null, sizeMm2: 95 }. */
export function cableSizeFromName(name: string): { cores: number | null; sizeMm2: number | null } {
  const n = name.replace(/,/g, '.');
  const m = n.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm|sq)/i);
  if (m) return { cores: Number(m[1]), sizeMm2: Number(m[2]) };
  // "JEMBO Kabel NYA 95 mm² (Kuning Hijau)": a size with no core count — the cores stay unknown.
  const z = n.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(?:mm|sq)/i);
  return { cores: null, sizeMm2: z ? Number(z[1]) : null };
}

export function cableFromSpecs(componentId: string, model: string, s: Specs): CableCatalogue {
  const g = (k: string) => specNum(s?.[k]);
  const fromName = cableSizeFromName(model);
  return {
    componentId, model,
    sizeMm2: g('cable_cross_section_mm2') ?? fromName.sizeMm2,
    cores: fromName.cores,
    // AC cable makers (Jembo, KMI, Supreme) print one rating: in air at 30 °C
    // ambient (ampacity_in_air_a). It stands in for both layings when no 60 °C
    // rating is there; the AC check's k1·k2·k3 derating then applies to it.
    ampacityAirA: g('ampacity_free_air_60c_a') ?? g('ampacity_in_air_a'),
    ampacitySurfaceA: g('ampacity_on_surface_60c_a') ?? g('ampacity_in_air_a'),
    odMm: g('outer_diameter_mm'),
    r20OhmKm: g('conductor_resistance_20c_ohm_per_km'),
    weightKgKm: g('weight_kg_per_km'),
  };
}

/** The catalogue rating for the way the cable is laid; null when the catalogue has none. */
export function cableAmpacity(c: CableCatalogue | null | undefined, laying: Laying = 'surface'): number | null {
  if (!c) return null;
  return laying === 'air' ? c.ampacityAirA : c.ampacitySurfaceA;
}

// ─── Readiness ──────────────────────────────────────────────────────────────

/**
 * Beyond the category contract (specSchema CATEGORY_SPEC_REQUIREMENTS, which
 * decides "ready"), the keys whose absence switches a BoM check off. An item
 * without them can still be picked; the picker says which check is lost.
 */
const CALC_WANTS: Record<string, Record<string, string>> = {
  pv_module: {
    vmp_stc_v: 'voltage drop and MPPT window', imp_stc_a: 'voltage drop', isc_stc_a: 'MPPT current',
    temp_coeff_voc_percent_per_c: 'cold string voltage', max_system_voltage_vdc: 'module voltage limit',
  },
  on_grid_inverter: {
    max_output_current_a: 'AC cable current', pv_mppt_voltage_range_vdc: 'MPPT window',
    no_of_mppts: 'string limit', strings_per_mppt: 'string limit',
    max_short_circuit_current_per_mppt_a: 'MPPT current',
  },
  pv_cable: {
    ampacity_on_surface_60c_a: 'cable current', outer_diameter_mm: 'tray fill',
    conductor_resistance_20c_ohm_per_km: 'resistance (IEC 60228 used instead)',
  },
  ac_cable: {
    ampacity_on_surface_60c_a: 'cable current', outer_diameter_mm: 'tray fill',
    conductor_resistance_20c_ohm_per_km: 'resistance (IEC 60228 used instead)',
  },
};

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

export interface CalcReadiness {
  /** False = a key the category contract requires is missing; the calculator cannot size from it. */
  ready: boolean;
  /** Required keys that are missing. */
  missing: string[];
  /** Keys that are missing and the check each one switches off. */
  weak: { key: string; check: string }[];
}

/** Why an item is or is not ready for the BoM Calculator, key by key. */
export function calcReadiness(category: string | null | undefined, s: Specs): CalcReadiness {
  const specs = s ?? {};
  const required = (category && CATEGORY_SPEC_REQUIREMENTS[category as keyof typeof CATEGORY_SPEC_REQUIREMENTS]) || [];
  // A cable's contract is its BoM role; the calculator itself needs a size it can read.
  const missing = required.filter((k) => k !== 'bom_role' && blank(specs[k]));
  const wants = (category && CALC_WANTS[category]) || {};
  let weak = Object.entries(wants).filter(([k]) => blank(specs[k])).map(([key, check]) => ({ key, check }));
  // An inverter with one count for every MPPT, or a module with a current per MPPT, is enough.
  if (category === 'on_grid_inverter' && !blank(specs.max_input_current_per_mppt_a)) weak = weak.filter((w) => w.key !== 'max_short_circuit_current_per_mppt_a');
  if ((category === 'pv_cable' || category === 'ac_cable') && (!blank(specs.ampacity_free_air_60c_a) || !blank(specs.ampacity_in_air_a))) weak = weak.filter((w) => w.key !== 'ampacity_on_surface_60c_a');
  return { ready: missing.length === 0, missing, weak };
}

/** One line for the picker: "not ready: rated_output_power_kw missing" / "no check: cold string voltage". */
export function readinessLine(r: CalcReadiness): string | null {
  if (!r.ready) return `not ready: ${r.missing.join(', ')} missing`;
  if (r.weak.length) return `missing ${r.weak.map((w) => w.key).join(', ')}`;
  return null;
}
