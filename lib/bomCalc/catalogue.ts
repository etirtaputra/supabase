/**
 * Model first (owner, 2026-12-10): the engineer picks the module, the inverter
 * and the cable; every parameter fills from 3.0_components.specifications.
 * The engineer may still type over a value — but the calculation then keeps
 * BOTH: the value used and the catalogue's, so the screen can mark the
 * override, the checks can list it, and a reviewer sees who said what.
 *
 * The catalogue values are a SNAPSHOT taken at the pick. When the catalogue is
 * corrected later, the screen offers to take the new values; fields the
 * engineer overrode stay as they are.
 */
import type { Check, InverterSpec, ModuleSpec } from './dc.ts';

export interface FieldDef<T> { key: keyof T & string; label: string; unit?: string }

export const MODULE_FIELDS: FieldDef<ModuleSpec>[] = [
  { key: 'wp', label: 'Wp' }, { key: 'vocV', label: 'Voc', unit: 'V' }, { key: 'vmpV', label: 'Vmp', unit: 'V' },
  { key: 'iscA', label: 'Isc', unit: 'A' }, { key: 'impA', label: 'Imp', unit: 'A' },
  { key: 'tempCoeffVocPct', label: 'Voc temperature coefficient', unit: '%/°C' },
  { key: 'maxSystemV', label: 'Module max system voltage', unit: 'V' },
  { key: 'lengthMm', label: 'Length', unit: 'mm' }, { key: 'widthMm', label: 'Width', unit: 'mm' }, { key: 'frameMm', label: 'Frame', unit: 'mm' },
];

export const INVERTER_FIELDS: FieldDef<InverterSpec>[] = [
  { key: 'acKw', label: 'kW AC' }, { key: 'acVoltageV', label: 'V AC' }, { key: 'acCurrentA', label: 'I AC max', unit: 'A' },
  { key: 'maxDcV', label: 'V DC max' }, { key: 'mpptMinV', label: 'MPPT min', unit: 'V' }, { key: 'mpptMaxV', label: 'MPPT max', unit: 'V' },
  { key: 'mppts', label: 'MPPT' }, { key: 'stringsPerMppt', label: 'Strings / MPPT' },
  { key: 'stringsPerMpptList', label: 'Strings per MPPT list' },
  { key: 'maxIscPerMpptA', label: 'Isc / MPPT', unit: 'A' },
];

type Val = unknown;

/** Two field values are the same: numbers to 1e-9, lists element by element, blank = blank. */
export function sameValue(a: Val, b: Val): boolean {
  const blank = (v: Val) => v === null || v === undefined || (Array.isArray(v) && v.length === 0);
  if (blank(a) && blank(b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  }
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return a === b;
}

export interface Override { key: string; label: string; unit?: string; value: Val; catalogue: Val }

/** The fields where the value used differs from the catalogue snapshot. No snapshot = nothing picked = no overrides. */
export function overrides<T extends object>(current: T, snapshot: Partial<T> | null | undefined, fields: FieldDef<T>[]): Override[] {
  if (!snapshot) return [];
  const out: Override[] = [];
  for (const f of fields) {
    const cur = (current as Record<string, Val>)[f.key];
    const cat = (snapshot as Record<string, Val>)[f.key];
    // A list field only counts when one side has a list (older calculations have none).
    if (f.key === 'stringsPerMpptList' && cur == null && cat == null) continue;
    if (!sameValue(cur, cat)) out.push({ key: f.key, label: f.label, unit: f.unit, value: cur, catalogue: cat });
  }
  return out;
}

/** The fields the catalogue changed since the pick. */
export function catalogueChanges<T extends object>(snapshot: Partial<T> | null | undefined, fresh: Partial<T>, fields: FieldDef<T>[]): Override[] {
  if (!snapshot) return [];
  return fields.flatMap((f) => {
    const was = (snapshot as Record<string, Val>)[f.key];
    const now = (fresh as Record<string, Val>)[f.key];
    return sameValue(was, now) ? [] : [{ key: f.key, label: f.label, unit: f.unit, value: now, catalogue: was }];
  });
}

/**
 * Take the catalogue's new values: a field still at the old catalogue value
 * follows the catalogue; a field the engineer overrode stays. Returns the new
 * values and the new snapshot.
 */
export function refreshFromCatalogue<T extends object>(current: T, snapshot: Partial<T>, fresh: Partial<T>, fields: FieldDef<T>[]): { values: Partial<T>; snapshot: Partial<T> } {
  const values: Record<string, Val> = {};
  for (const f of fields) {
    const cur = (current as Record<string, Val>)[f.key];
    if (sameValue(cur, (snapshot as Record<string, Val>)[f.key])) values[f.key] = (fresh as Record<string, Val>)[f.key] ?? null;
  }
  return { values: values as Partial<T>, snapshot: fresh };
}

/** The value a field shows for "catalogue": a list as 4/5/5, a blank as —. */
export function showValue(v: Val): string {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) return v.join('/');
  return String(v);
}

/** One line per overridden value, for the checks and the export: engineer value beside the catalogue's. */
export function overrideChecks(where: string, list: Override[]): Check[] {
  return list.map((o) => ({
    level: 'ok' as const, where,
    message: `Engineer value for ${o.label}: ${showValue(o.value)}${o.unit ? ` ${o.unit}` : ''} (catalogue ${showValue(o.catalogue)}${o.catalogue == null ? '' : o.unit ? ` ${o.unit}` : ''}).`,
  }));
}
