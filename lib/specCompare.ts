/**
 * Compare-table helpers for /specs. The first picked item is the reference;
 * every other cell is read against it, the way a side-by-side spec sheet is.
 *
 * Direction ("is more better?") is NOT known for most fields, so a change is
 * shown as up or down against the reference, never as better or worse.
 */
import { simNumber } from './specSimilarity.ts';
import { displaySpecValue, isAnswered } from './specFields.ts';

export type RowState = 'empty' | 'same' | 'differs';

/** empty: nobody answered · same: every answer reads the same · differs: anything else. */
export function rowState(values: unknown[]): RowState {
  const answered = values.filter(isAnswered).map(displaySpecValue);
  if (answered.length === 0) return 'empty';
  return answered.length === values.length && new Set(answered).size === 1 ? 'same' : 'differs';
}

/**
 * A plain number for the row's bar, or null. Only a value that IS a number
 * ("1000", 1000, "1000 W") gets a bar: a range or a list ("12/24 auto",
 * "-40 to 60") would draw a bar for one end of it and mislead.
 */
export function barNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/,/g, '');
  if (!/^[≤≥<>~]?\s*-?\d+(\.\d+)?\s*[a-zA-Z%°]*$/.test(s)) return null;
  return simNumber(s);
}

/** Bar widths 0..1 for one row, against the row's largest |value|; null where no bar. */
export function rowBars(values: unknown[]): (number | null)[] {
  const nums = values.map(barNumber);
  const withNum = nums.filter((n): n is number => n !== null);
  if (withNum.length < 2) return values.map(() => null);
  const max = Math.max(...withNum.map(Math.abs));
  return nums.map((n) => (n === null || max === 0 ? null : Math.abs(n) / max));
}

/**
 * Change against the reference, as a share: 0.25 is 25 % more. null when
 * either side is not a plain number, or the reference is 0.
 */
export function deltaVsRef(ref: unknown, v: unknown): number | null {
  const a = barNumber(ref), b = barNumber(v);
  if (a === null || b === null || a === 0) return null;
  return (b - a) / Math.abs(a);
}

/** How a cell reads against the reference cell. */
export type CellVsRef = 'ref' | 'blank' | 'same' | 'other';
export function cellVsRef(isRef: boolean, ref: unknown, v: unknown): CellVsRef {
  if (isRef) return 'ref';
  if (!isAnswered(v)) return 'blank';
  return isAnswered(ref) && displaySpecValue(ref) === displaySpecValue(v) ? 'same' : 'other';
}

/** "+25%", "−8%", "0%" — whole percent, a real minus sign. */
export const fmtDelta = (d: number): string => {
  const p = Math.round(d * 100);
  return p > 0 ? `+${p}%` : p < 0 ? `−${Math.abs(p)}%` : '0%';
};

/** Colour band for a 0..100 match score, shared by Compare and Find similar. */
export const matchTone = (pct: number): 'high' | 'mid' | 'low' =>
  pct >= 85 ? 'high' : pct >= 65 ? 'mid' : 'low';

/** Colour band for one spec's 0..1 likeness. */
export const partTone = (s: number): 'high' | 'mid' | 'low' =>
  s >= 0.95 ? 'high' : s >= 0.7 ? 'mid' : 'low';

// ── Which way is better ─────────────────────────────────────────────────────

export type Better = 'higher' | 'lower';

/**
 * Fields where a reader of a datasheet would call one end better, all else
 * equal. Anything not here (voltages, sizes, ranges, types) has no better
 * end: a 48 V battery is not "better" than a 12 V one, only different.
 */
const BETTER: Record<string, Better> = {
  // Power, capacity, current the product can carry
  rated_output_power_w: 'higher', rated_output_power_va: 'higher', rated_output_power_kw: 'higher',
  surge_power_va: 'higher', max_ac_apparent_power_kva: 'higher', max_output_current_a: 'higher',
  pv_max_input_power_w: 'higher', max_pv_input_power_kw: 'higher', max_pv_input_current_a: 'higher',
  max_solar_charging_current_a: 'higher', max_total_charging_current_a: 'higher', max_ac_charging_current_a: 'higher',
  max_input_current_per_mppt_a: 'higher', max_short_circuit_current_per_mppt_a: 'higher',
  pv_max_open_circuit_voltage_vdc: 'higher', pv_max_voltage_vdc: 'higher', pv_max_voc_v: 'higher',
  max_system_voltage_vdc: 'higher', no_of_mpp_trackers: 'higher', no_of_mppts: 'higher', strings_per_mppt: 'higher',
  rated_charge_current_a: 'higher', rated_discharge_current_a: 'higher', rated_charging_power_w: 'higher',
  charger_current_a: 'higher', backup_time_min: 'higher', max_parallel_units: 'higher',
  rated_capacity_ah: 'higher', minimal_capacity_ah: 'higher', energy_wh: 'higher', cycle_life: 'higher',
  max_charge_current_a: 'higher', max_discharge_current_a: 'higher', recommended_discharge_current_a: 'higher',
  recommended_depth_of_discharge_percent: 'higher', power_stc_w: 'higher', power_noct_w: 'higher',
  // Efficiency and quality of the output
  efficiency_dc_to_ac_percent: 'higher', max_conversion_efficiency_dc_ac_percent: 'higher',
  max_efficiency_percent: 'higher', euro_efficiency_percent: 'higher', efficiency_percent: 'higher',
  max_conversion_efficiency_percent: 'higher', max_load_efficiency_percent: 'higher', tracking_efficiency_percent: 'higher',
  efficiency_ac_mode_percent: 'higher', efficiency_eco_mode_percent: 'higher',
  power_factor: 'higher', input_power_factor: 'higher', bifaciality_percent: 'higher',
  thdv_percent: 'lower', thdi_percent: 'lower', transfer_time_ms: 'lower',
  // Losses, weight, noise
  self_consumption_ma: 'lower', discharge_circuit_voltage_drop_v: 'lower', internal_resistance_mohm: 'lower',
  self_discharge_percent_per_month: 'lower', noise_db: 'lower', weight_kg: 'lower',
  temp_coeff_pmax_percent_per_c: 'lower', noct_c: 'lower', pv_start_voltage_vdc: 'lower',
  // Protection and promises
  ip_rating: 'higher', max_operating_altitude_m: 'higher', product_warranty_years: 'higher',
  performance_warranty_years: 'higher',
};

export const betterOf = (key: string): Better | null => BETTER[key] ?? null;

/**
 * The number a row ranks on. IP ratings read as their two digits (IP65 → 65);
 * a temperature coefficient ranks on its size, since −0.29 %/°C loses less
 * than −0.35 %/°C.
 */
export function rankNumber(key: string, v: unknown): number | null {
  if (key === 'ip_rating') {
    const m = typeof v === 'string' && v.match(/IP\s*(\d)(\d)/i);
    return m ? Number(m[1] + m[2]) : null;
  }
  const n = barNumber(v);
  if (n === null) return null;
  return key.startsWith('temp_coeff_') ? Math.abs(n) : n;
}

/**
 * Two numbers this close (relative) are a tie for "best": 1.20 kg against
 * 1.18 kg is not a reason to pick a model. Percentages (98.6 % against
 * 97.9 % matters), power factor and IP ratings compare exactly.
 */
const TIE = 0.02;
const exact = (key: string) => key === 'ip_rating' || key.endsWith('_percent') || key.endsWith('power_factor');
const near = (key: string, n: number, top: number) =>
  exact(key) ? n === top : Math.abs(n - top) <= TIE * Math.max(Math.abs(top), Math.abs(n));

/**
 * Which cells hold the best value in a row: true where best. All false when
 * the field has no better end, fewer than two cells rank, or every ranked
 * cell ties (within TIE) — a "best" that everyone shares tells the reader nothing.
 */
export function bestCells(key: string, values: unknown[]): boolean[] {
  const dir = betterOf(key);
  const none = values.map(() => false);
  if (!dir) return none;
  const nums = values.map((v) => rankNumber(key, v));
  const ranked = nums.filter((n): n is number => n !== null);
  if (ranked.length < 2) return none;
  const top = dir === 'higher' ? Math.max(...ranked) : Math.min(...ranked);
  if (ranked.every((n) => near(key, n, top))) return none;
  return nums.map((n) => n !== null && near(key, n, top));
}

/**
 * Fields that set a product's size. More VA or more Ah is "better" only
 * between models of one size, so Find similar (which ranks across sizes)
 * marks no ▲/▼ on them.
 */
const SIZE_KEYS = new Set([
  'rated_output_power_va', 'rated_output_power_w', 'rated_output_power_kw', 'max_ac_apparent_power_kva',
  'rated_capacity_ah', 'minimal_capacity_ah', 'energy_wh', 'rated_charge_current_a', 'power_stc_w', 'power_noct_w',
]);
export const isSizeField = (key: string) => SIZE_KEYS.has(key);

/**
 * Whether `b` beats `a` on a field with a better end: 'better', 'worse', or
 * null when the field has none, either side does not rank, or they tie.
 */
export function betterThan(key: string, a: unknown, b: unknown): 'better' | 'worse' | null {
  const dir = betterOf(key);
  if (!dir) return null;
  const x = rankNumber(key, a);
  const y = rankNumber(key, b);
  if (x === null || y === null || near(key, y, x)) return null;
  return (dir === 'higher' ? y > x : y < x) ? 'better' : 'worse';
}
