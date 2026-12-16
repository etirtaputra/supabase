/**
 * specSchema — the contract between `3.0_components.specifications` and the
 * System Designer calculators (Module 28).
 *
 * Specs arrive from many sources (datasheet extraction, seed files, hand
 * entry) under many spellings. Everything is normalised ONCE, at write time,
 * into the canonical key vocabulary below — readers (SpecRenderer, the
 * sizing engines) never see aliases. `specReadiness` is the single judge of
 * whether an item carries enough data for its category's calculator: an item
 * that fails simply never appears as a design candidate, so the calculator
 * cannot size a system from missing numbers.
 *
 * `model`, `brand` and prices are COLUMN data, never specs — they are
 * stripped on normalisation. This also keeps the spec blob safe to print on
 * a customer-facing annex, where brand/supplier model must not appear.
 */

import type { ProductCategory } from '../constants/enums';

export type Specs = Record<string, unknown>;

/** Column data that must never live inside the specifications blob. */
export const NON_SPEC_KEYS = ['model', 'brand', 'selling_price_idr'] as const;

// ─── Alias normalisation ────────────────────────────────────────────────────

export interface AliasRule {
  to: string;
  /** Multiply numeric values on rename (e.g. kW → W). Non-numeric values rename unscaled. */
  scale?: number;
}

/** Aliases that apply to every category. */
const GLOBAL_ALIASES: Record<string, AliasRule> = {
  peak_power_wp: { to: 'power_stc_w' },
  efficiency_pct: { to: 'efficiency_percent' },
  phases: { to: 'phase' },
};

/**
 * Category-specific aliases — the same source key can mean different
 * canonical keys per category (`rated_power_kw` is W-canonical on hybrids
 * but kW-canonical on grid-tie units; `battery_voltage_v` is the system
 * voltage on a charge controller but the battery bus on an inverter).
 */
export const CATEGORY_ALIASES: Partial<Record<ProductCategory, Record<string, AliasRule>>> = {
  // Spellings that reached the catalogue before pv_module had a declared
  // field set. Folding them here means the old rows conform without anyone
  // re-typing a datasheet.
  pv_module: {
    power_tolerance_w: { to: 'power_tolerance' },
    glass_description: { to: 'front_glass' },
    packing_container_40ft_pcs_per_pallet: { to: 'packing_pcs_per_pallet' },
    packing_container_40ft_pallets_per_container: { to: 'packing_pallets_per_container_40ft' },
    packing_container_40ft_total_pcs: { to: 'packing_pcs_per_container_40ft' },
  },
  inverter_charger: {
    rated_power_kw: { to: 'rated_output_power_w', scale: 1000 },
    battery_voltage_v: { to: 'battery_nominal_voltage_vdc' },
    // The on-grid spelling reaches hybrids too, since a hybrid IS a grid-tie
    // inverter with a battery port.
    no_of_mpp_trackers: { to: 'no_of_mpp_trackers' },
    max_charging_current_a: { to: 'max_total_charging_current_a' },
    efficiency_percent: { to: 'max_conversion_efficiency_dc_ac_percent' },
  },
  power_inverter: {
    rated_power_kw: { to: 'rated_output_power_w', scale: 1000 },
    battery_voltage_v: { to: 'battery_nominal_voltage_vdc' },
  },
  on_grid_inverter: {
    rated_power_kw: { to: 'rated_output_power_kw' },
    pv_max_open_circuit_voltage_vdc: { to: 'pv_max_voltage_vdc' },
    no_of_mpp_trackers: { to: 'no_of_mppts' },
  },
  // UPS rows imported on 2026-11-05 carry the ICA label rating as ica_va /
  // ica_w (vendor_va / vendor_w, the maker's rating, stay as they are).
  ups: {
    ica_va: { to: 'rated_output_power_va' },
    ica_w: { to: 'rated_output_power_w' },
    indicator: { to: 'display' },
    communication_ports: { to: 'communication' },
    battery: { to: 'internal_battery' },
    topology: { to: 'ups_topology' },
  },
  solar_charge_controller: {
    battery_temp_compensation: { to: 'temperature_compensation' },
    type: { to: 'controller_type' },
    rated_current_a: { to: 'rated_charge_current_a' },
    max_pv_voc_v: { to: 'pv_max_voc_v' },
    battery_voltage_v: { to: 'system_voltage_v' },
  },
};

/** Parse a numeric spec value ("13.82", 13.82, "1,500") → number, else null. */
export function specNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const s = value.trim().replace(/,/g, '');
    if (s === '' || !/^-?\d+(\.\d+)?$/.test(s)) return null;
    return parseFloat(s);
  }
  return null;
}

/**
 * The TOP of a range spec ("500~900" → 900, "160-800" → 800), else null.
 *
 * Several datasheet fields state a window rather than a value —
 * `battery_voltage_range_vdc`, `pv_mppt_voltage_range_vdc`. `specNumber`
 * rejects them outright (correctly: "500~900" is not a number), which left the
 * ceiling of every one of them unreadable by anything that wanted to check a
 * design against it.
 *
 * Accepts `~`, `-`, `–` and `to` as separators, and tolerates units after the
 * number ("160-800 Vdc"). Returns the LARGER end whichever way round it was
 * written, because a range typed backwards is still a range. A bare number is
 * its own maximum.
 */
export function specRangeMax(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  // A hyphen BETWEEN two digits is a separator, not a sign — "160-800" is two
  // numbers, and reading the second as −800 makes the maximum 160.
  const flat = value.replace(/,/g, '').replace(/(\d)\s*[-–—~]\s*(?=\d)/g, '$1 ');
  const nums = flat.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const parsed = nums.map(Number).filter((n) => Number.isFinite(n));
  if (!parsed.length) return null;
  return Math.max(...parsed);
}

/**
 * Normalise a raw spec object for one component:
 * renames aliases (category-aware), coerces pure-numeric strings to numbers,
 * drops empty values and non-spec keys, and derives what is cheaply
 * derivable (battery energy_wh from V × Ah). Canonical keys already present
 * always win over an alias of the same key.
 */
export function normalizeSpecs(category: string | null | undefined, raw: Specs): Specs {
  const aliases: Record<string, AliasRule> = {
    ...GLOBAL_ALIASES,
    ...(category ? CATEGORY_ALIASES[category as ProductCategory] : undefined),
  };
  const out: Specs = {};
  const fromAlias = new Set<string>();

  for (const [key, value] of Object.entries(raw)) {
    if ((NON_SPEC_KEYS as readonly string[]).includes(key)) continue;
    if (value === null || value === undefined) continue;
    if (typeof value === 'string' && value.trim() === '') continue;

    const rule = aliases[key];
    const target = rule ? rule.to : key;
    let v: unknown = typeof value === 'string' ? value.trim() : value;
    const asNum = specNumber(v);
    if (asNum !== null) v = rule?.scale ? asNum * rule.scale : asNum;

    if (rule) {
      // an explicit canonical key beats its alias, whatever the object order
      if (target in out && !fromAlias.has(target)) continue;
      out[target] = v;
      fromAlias.add(target);
    } else {
      out[target] = v;
      fromAlias.delete(target);
    }
  }

  if (category === 'batteries' && specNumber(out.energy_wh) === null) {
    const v = specNumber(out.nominal_voltage_v);
    const ah = specNumber(out.rated_capacity_ah);
    if (v !== null && ah !== null) out.energy_wh = v * ah;
  }

  return out;
}

// ─── Calculator contracts ───────────────────────────────────────────────────

/**
 * Keys a category's calculator cannot run without. Categories absent here
 * have no calculator contract yet — readiness is "not applicable", never
 * "failed". Mounting parts are ready once they declare their BOM role (plus
 * the role's own discriminator, checked by BOM_ROLE_PARAMS).
 */
export const CATEGORY_SPEC_REQUIREMENTS: Partial<Record<ProductCategory, string[]>> = {
  pv_module: ['power_stc_w', 'voc_stc_v', 'dimensions_l_w_h_mm'],
  inverter_charger: ['rated_output_power_w', 'battery_nominal_voltage_vdc', 'pv_max_open_circuit_voltage_vdc'],
  on_grid_inverter: ['rated_output_power_kw', 'pv_max_voltage_vdc', 'nominal_ac_voltage_vac'],
  batteries: ['nominal_voltage_v', 'energy_wh', 'battery_type'],
  solar_charge_controller: ['controller_type', 'rated_charge_current_a', 'pv_max_voc_v', 'system_voltage_v'],
  mounting: ['bom_role'],
  accessories: ['bom_role'],
  // Cables live in their own category but serve a BoM role like any other part
  pv_cable: ['bom_role'],
};

/**
 * The generic line items the mounting/BoM engines emit, resolved to real
 * catalog items by matching `specifications.bom_role` (+ the discriminating
 * parameter where one exists — a 35mm mid clamp is not a 30mm one).
 */
export const BOM_ROLES = [
  'rail',            // param: rail_length_mm
  'rail_joint',
  'mid_clamp',       // param: clamp_thickness_mm
  'end_clamp',       // param: clamp_thickness_mm
  'roof_hook',       // param: roof_type ('metal' | 'tile' | 'concrete')
  'grounding_clip',
  'grounding_lug',
  'solar_cable',     // param: cable_cross_section_mm2
  'mc4_pair',
  'combiner_box',
  'dc_breaker',
  'ac_distribution', // param: phase
] as const;
export type BomRole = typeof BOM_ROLES[number];

/** Per-role discriminating spec key that must accompany bom_role. */
export const BOM_ROLE_PARAMS: Partial<Record<BomRole, string>> = {
  rail: 'rail_length_mm',
  mid_clamp: 'clamp_thickness_mm',
  end_clamp: 'clamp_thickness_mm',
  roof_hook: 'roof_type',
  solar_cable: 'cable_cross_section_mm2',
  ac_distribution: 'phase',
};

export interface SpecReadiness {
  /** false = this category has no calculator contract (nothing to be ready FOR). */
  relevant: boolean;
  ready: boolean;
  missing: string[];
}

/** Judge whether one item's specs satisfy its category's calculator contract. */
export function specReadiness(category: string | null | undefined, specs: Specs | null | undefined): SpecReadiness {
  const required = category ? CATEGORY_SPEC_REQUIREMENTS[category as ProductCategory] : undefined;
  if (!required) return { relevant: false, ready: false, missing: [] };
  const s = specs ?? {};
  const missing = required.filter((k) => {
    const v = s[k];
    return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  });
  if (missing.length === 0 && typeof s.bom_role === 'string') {
    const param = BOM_ROLE_PARAMS[s.bom_role as BomRole];
    if (param && (s[param] === null || s[param] === undefined || s[param] === '')) missing.push(param);
  }
  return { relevant: true, ready: missing.length === 0, missing };
}

// ─── Canonical field sets ────────────────────────────────────────────────────

/**
 * The FULL field list for a category — every key an item of that category
 * carries, in the order a person reads a datasheet.
 *
 * `CATEGORY_SPEC_REQUIREMENTS` above says what a calculator cannot run
 * without; this says what the record should LOOK like. They are different
 * questions and both matter: a module missing `voc_stc_v` cannot be strung,
 * but a catalogue where one brand carries 30 keys and another carries 3 (the
 * state before this list existed — TRINA TSM-715NEG21C.20 held three) cannot
 * be queried at all, because the absence of a key is indistinguishable from
 * the absence of a value.
 *
 * So every item of the category gets every key. A datasheet that does not
 * state a value writes `null` — "asked and not answered", which a query can
 * count, rather than a missing key, which it cannot.
 */
export const CATEGORY_SPEC_FIELDS: Partial<Record<ProductCategory, readonly string[]>> = {
  /**
   * Lead-acid and lithium share ONE field set. A float voltage reads null on a
   * lithium pack and a discharge cut-off reads null on a flooded cell; that is
   * the chemistry answering, not the record being incomplete.
   */
  batteries: [
    // Chemistry and rating
    'series',
    'battery_type',
    'configuration',
    'nominal_voltage_v',
    'rated_capacity_ah',
    'minimal_capacity_ah',
    'energy_wh',
    // Charge and discharge limits
    'charge_voltage_v',
    'charge_voltage_cycle_v',
    'charge_voltage_float_v',
    'discharge_cut_off_voltage_v',
    'rated_charge_current_a',
    'max_charge_current_a',
    'max_discharge_current_a',
    'recommended_discharge_current_a',
    'recommended_depth_of_discharge_percent',
    'max_parallel_units',
    // How it behaves over time
    'cycle_life',
    'internal_resistance_mohm',
    'self_discharge_percent_per_month',
    // Environment
    'operating_temp_range_charge_c',
    'operating_temp_range_discharge_c',
    'storage_temp_range_c',
    'humidity_range_percent',
    'ip_rating',
    // Physical and interface
    'dimensions_l_w_h_mm',
    'weight_kg',
    'terminal_type',
    'case_material',
    'mounting',
    'communication',
    'display',
    'certifications',
  ],
  /**
   * UPS — offline, line-interactive and online share ONE field set, read off
   * ICA's own datasheets (PN, SM, TP and SE series): capacity, input, battery,
   * output, efficiency, environment, physical. An offline unit answers null
   * for bypass and ECO; an online unit answers null for nothing much.
   * Competitor models (7.1_market_products) use the same set, so Find similar
   * and Compare read one shape.
   */
  ups: [
    // What it is
    'series',
    'ups_topology',
    'phase',
    'form_factor',
    'rated_output_power_va',
    'rated_output_power_w',
    // Input
    'ac_input_voltage_vac',
    'ac_input_voltage_range_vac',
    'ac_input_frequency_range_hz',
    'input_power_factor',
    'thdi_percent',
    'bypass_voltage_range_vac',
    // Battery
    'battery_types',
    'battery_nominal_voltage_vdc',
    'internal_battery',
    'external_battery',
    'charger_current_a',
    'backup_time_min',
    // Output
    'nominal_output_voltage_vac',
    'output_voltage_regulation_vac',
    'output_frequency_hz',
    'waveform',
    'transfer_time_ms',
    'crest_factor',
    'thdv_percent',
    'overload_capability',
    'output_outlets',
    // Efficiency
    'efficiency_ac_mode_percent',
    'efficiency_eco_mode_percent',
    // Interface and physical
    'display',
    'communication',
    'parallel_operation',
    'enclosure',
    'dimensions_d_w_h_mm',
    'weight_kg',
    // Environment and standards
    'operating_temperature_range_c',
    'storage_temperature_range_c',
    'humidity_range_percent',
    'max_operating_altitude_m',
    'noise_db',
    'certifications',
    'product_warranty_years',
  ],
  /**
   * MPPT and PWM share ONE field set — a PWM unit simply answers null where
   * the tracking questions are, which is the honest way to say "it does not
   * track".
   */
  solar_charge_controller: [
    // What it is and what bus it serves
    'controller_type',
    'system_voltage_v',
    'controller_operating_voltage_range_v',
    // Ratings
    'rated_charge_current_a',
    'rated_discharge_current_a',
    'rated_charging_power_w',
    // PV side
    'pv_max_voc_v',
    'mppt_voltage_range_v',
    'max_conversion_efficiency_percent',
    'max_load_efficiency_percent',
    'tracking_efficiency_percent',
    'self_consumption_ma',
    'discharge_circuit_voltage_drop_v',
    'temperature_compensation',
    'grounding_type',
    // Battery compatibility and interface
    'battery_types',
    'parallel_operation',
    'pv_inputs',
    'communication',
    'display',
    // Physical
    'dimensions_mm',
    'mounting_size_mm',
    'terminal_mm2',
    'recommended_cable_mm2',
    'weight_kg',
    // Environment
    'ip_rating',
    'operating_temperature_range_c',
    'storage_temperature_range_c',
    'humidity_range_percent',
    'pollution_degree',
    'certifications',
  ],
  /**
   * Off-grid and hybrid units share ONE field set. A hybrid is an off-grid
   * inverter that can also export, so splitting them would mean two shapes
   * for one shelf — and the grid block simply reads null on an off-grid unit,
   * which is itself the answer to "can this export?".
   */
  inverter_charger: [
    // Topology — what kind of machine this is
    'system_type',
    'phase',
    'parallel_operation',
    'no_of_mpp_trackers',
    // AC output
    'rated_output_power_w',
    'rated_output_power_va',
    'surge_power_va',
    'overload_capability',
    'nominal_output_voltage_vac',
    'output_voltage_regulation_vac',
    'nominal_output_frequency_hz',
    'waveform',
    'transfer_time_ms',
    'efficiency_dc_to_ac_percent',
    'max_conversion_efficiency_dc_ac_percent',
    // Grid-tied export — null on an off-grid unit, which is the answer
    'grid_output_voltage_range_vac',
    'grid_output_frequency_range_hz',
    'grid_nominal_output_current_a',
    'power_factor',
    'ac_start_up_voltage_vac',
    // AC input (mains / genset) and the AC charger
    'ac_input_voltage_vac',
    'ac_input_voltage_range_vac',
    'ac_input_frequency_range_hz',
    'max_ac_input_current_a',
    'max_ac_charging_current_a',
    // PV input — what the array may present
    'pv_solar_charger_type',
    'pv_max_input_power_w',
    'pv_nominal_voltage_vdc',
    'pv_max_open_circuit_voltage_vdc',
    'pv_mppt_voltage_range_vdc',
    'max_pv_input_current_a',
    'max_solar_charging_current_a',
    // Battery port
    'battery_nominal_voltage_vdc',
    'battery_voltage_range_vdc',
    'floating_charge_voltage_vdc',
    'overcharge_protection_vdc',
    'max_total_charging_current_a',
    // Physical, interface, environment
    'dimensions_d_w_h_mm',
    'weight_kg',
    'communication_interfaces',
    'intelligent_slot',
    'humidity_range_percent',
    'operating_temperature_range_c',
    'storage_temperature_range_c',
  ],
  /**
   * Grid-tie (string) inverters. The keys are the ones the catalogue already
   * carried before this list existed (2026-10-15: 8 of 22 items held the full
   * set, 14 only rating and AC voltage), so declaring them renames nothing —
   * it makes every on-grid item answer the same questions, which the BOM
   * Calculator's catalogue fill (MPPT window, strings and current per MPPT,
   * max AC current) needs.
   */
  on_grid_inverter: [
    // AC output
    'rated_output_power_kw',
    'max_ac_apparent_power_kva',
    'nominal_ac_voltage_vac',
    'max_output_current_a',
    'ac_grid_frequency_range_hz',
    'power_factor_cos_phi',
    'thdi_percent',
    // PV input — what the array may present
    'max_pv_input_power_kw',
    'pv_max_voltage_vdc',
    'pv_start_voltage_vdc',
    'pv_nominal_voltage_vdc',
    'pv_mppt_voltage_range_vdc',
    'no_of_mppts',
    'strings_per_mppt',
    'max_input_current_per_mppt_a',
    'max_short_circuit_current_per_mppt_a',
    // Efficiency
    'max_efficiency_percent',
    'euro_efficiency_percent',
    // Protection
    'dc_switch',
    'dc_reverse_polarity_protection',
    'insulation_detection',
    'string_fault_detection',
    'anti_islanding_protection',
    'ac_short_circuit_protection',
    'output_over_current_protection',
    'surge_protection_dc_ac',
    // Physical and interface
    'topology',
    'cooling_type',
    'display',
    'communication_interfaces',
    'ip_rating',
    'dimensions_w_h_d_mm',
    'weight_kg',
    // Environment and commercial
    'operating_temperature_range_c',
    'max_operating_humidity_percent',
    'max_operating_altitude_m',
    'product_warranty_years',
    'certifications',
  ],
  pv_module: [
    // Cell / construction
    'cell_type',
    'number_of_cells',
    'cell_configuration',
    'cell_size_mm',
    'bifacial',
    'bifaciality_percent',
    // Electrical at STC
    'power_stc_w',
    'power_tolerance',
    'vmp_stc_v',
    'imp_stc_a',
    'voc_stc_v',
    'isc_stc_a',
    'efficiency_percent',
    // Electrical at NOCT
    'power_noct_w',
    'vmp_noct_v',
    'imp_noct_a',
    'voc_noct_v',
    'isc_noct_a',
    'noct_c',
    // Temperature behaviour
    'temp_coeff_pmax_percent_per_c',
    'temp_coeff_voc_percent_per_c',
    'temp_coeff_isc_percent_per_c',
    // Ratings that bound a string design
    'max_system_voltage_vdc',
    'max_series_fuse_a',
    'operating_temp_range_c',
    // Mechanical
    'dimensions_l_w_h_mm',
    'weight_kg',
    'frame_material',
    'front_glass',
    'back_glass',
    'encapsulant',
    'junction_box',
    'connector_type',
    'cable_cross_section_mm2',
    'cable_length_mm',
    // Logistics — what a container costs to fill
    'packing_pcs_per_pallet',
    'packing_pallets_per_container_40ft',
    'packing_pcs_per_container_40ft',
    // Commercial
    'product_warranty_years',
    'performance_warranty_years',
    'certifications',
  ],
} as const;

/**
 * Put one item's specs into its category's canonical shape: every declared
 * key present, in declared order, `null` where the value is unknown. Keys the
 * category does not declare are KEPT, after the declared ones — a spec nobody
 * anticipated is data, not litter, and dropping it here would lose it on the
 * next save.
 *
 * Categories with no declared field set pass through untouched.
 */
export function conformSpecs(category: string | null | undefined, specs: Specs | null | undefined): Specs {
  const fields = category ? CATEGORY_SPEC_FIELDS[category as ProductCategory] : undefined;
  const src = normalizeSpecs(category, specs ?? {});
  if (!fields) return src;
  const out: Specs = {};
  for (const key of fields) out[key] = key in src ? src[key] : null;
  for (const [key, value] of Object.entries(src)) if (!(key in out)) out[key] = value;
  return out;
}

/** Declared keys this item is still missing a value for. */
export function specGaps(category: string | null | undefined, specs: Specs | null | undefined): string[] {
  const fields = category ? CATEGORY_SPEC_FIELDS[category as ProductCategory] : undefined;
  if (!fields) return [];
  const s = specs ?? {};
  return fields.filter((k) => {
    const v = s[k];
    return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  });
}
