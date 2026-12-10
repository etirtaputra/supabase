/**
 * PVsyst component files → catalogue specifications (owner, 2026-12-10).
 *
 * A .PAN file describes a PV module, a .OND file an inverter. Both are text:
 * nested blocks of `Key=Value` lines that open with `PVObject_=pvModule` (or
 * `pvGInverter`) and close with `End of PVObject …`. This file reads that text
 * and maps the values it can map, unit for unit, onto the keys of
 * lib/specSchema.ts. Nothing is guessed:
 *
 *   • a file that is not PVsyst text (binary, or encrypted — some makers send
 *     protected files) is refused whole: no values read;
 *   • a value that is missing, or not a plain number, maps to nothing;
 *   • what a PVsyst file does not say in the catalogue's terms (strings per
 *     MPPT, the current per MPPT) is not derived — the result says so.
 *
 * Brand and model are columns, not specs: they are read only to warn when the
 * file names another model than the item it is imported into.
 */

export type PvsystKind = 'pan' | 'ond';

export interface PvsystValue { key: string; value: number | string | boolean; from: string }

export type PvsystParse =
  | {
    ok: true;
    kind: PvsystKind;
    manufacturer: string | null;
    model: string | null;
    version: string | null;
    /** Spec key → value, in the order the review shows them. */
    values: PvsystValue[];
    /** What was in the file but not mapped, and why. */
    notes: string[];
  }
  | { ok: false; error: string };

export const PVSYST_KIND_CATEGORY: Record<PvsystKind, string> = { pan: 'pv_module', ond: 'on_grid_inverter' };

/** .PAN / .OND from a file name; null for anything else. */
export function pvsystKind(fileName: string): PvsystKind | null {
  const m = fileName.toLowerCase().match(/\.(pan|ond)$/);
  return m ? (m[1] as PvsystKind) : null;
}

const NOT_TEXT = 'This file is not in PVsyst\'s text format. It may be binary or encrypted (some makers send protected files). No values were read.';

/**
 * Bytes → text. PVsyst writes plain ANSI text (Windows-1252); newer versions
 * may write UTF-8. A NUL byte, or many control bytes, means binary: refused.
 */
export function decodePvsystBytes(bytes: Uint8Array): { text: string } | { error: string } {
  if (bytes.length === 0) return { error: 'The file is empty.' };
  let control = 0;
  for (const b of bytes) {
    if (b === 0) return { error: NOT_TEXT };
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) control++;
  }
  if (control / bytes.length > 0.01) return { error: NOT_TEXT };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return { text: text.replace(/^﻿/, '') };
}

/** Every `Key=Value` in the file; the commercial block's keys get a `Commercial.` prefix. First one wins. */
export function readPvsystBlocks(text: string): { root: string | null; fields: Map<string, string> } {
  const fields = new Map<string, string>();
  const stack: string[] = [];
  let root: string | null = null;
  const lines = text.split(/\r?\n/);
  // A sub-block ("Converter=TConverter" … "End of Converter") is a key the file later closes by name.
  const closed = new Set(lines.map((l) => l.trim().match(/^End of (?!PVObject)(\S+)/i)?.[1]?.toLowerCase()).filter(Boolean) as string[]);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const end = line.match(/^End of (?:PVObject\s+)?(\S+)/i);
    if (end) { stack.pop(); continue; }
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (/^PVObject_/i.test(key)) {
      // "PVObject_=pvModule" opens the root; "PVObject_Commercial=pvCommercial" a child.
      if (root === null && key === 'PVObject_') root = value;
      stack.push(value);
      continue;
    }
    // "Converter=TConverter" (OND) opens a sub-block closed by "End of Converter".
    if (closed.has(key.toLowerCase())) { stack.push(key); continue; }
    const inCommercial = stack.some((s) => /commercial/i.test(s));
    const name = inCommercial ? `Commercial.${key}` : key;
    const lower = name.toLowerCase();
    if (![...fields.keys()].some((k) => k.toLowerCase() === lower)) fields.set(name, value);
  }
  return { root, fields };
}

const NUM = /^-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

function getter(fields: Map<string, string>) {
  const lower = new Map([...fields].map(([k, v]) => [k.toLowerCase(), { k, v }]));
  const text = (k: string) => lower.get(k.toLowerCase())?.v ?? null;
  const num = (k: string): number | null => {
    const v = text(k);
    return v != null && NUM.test(v) ? Number(v) : null;
  };
  return { text, num };
}

const r = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;
const mm = (m: number) => Math.round(m * 1000);

const TECHNOLOGY: Record<string, string> = {
  mtsimono: 'Monocrystalline', mtsipoly: 'Polycrystalline', mthit: 'HJT',
  mtcdte: 'CdTe', mtcis: 'CIS', mtasih: 'Amorphous silicon',
};

/** Read one PVsyst file's text. `kind` is the extension the file came with. */
export function parsePvsystText(text: string, kind: PvsystKind): PvsystParse {
  if (!/PVObject_\s*=/.test(text)) return { ok: false, error: NOT_TEXT };
  const { root, fields } = readPvsystBlocks(text);
  const isModule = root != null && /^pvmodule$/i.test(root);
  const isInverter = root != null && /inverter/i.test(root);
  if (kind === 'pan' && !isModule) return { ok: false, error: `This .PAN file holds ${root ?? 'no PVsyst object'}, not a PV module. No values were read.` };
  if (kind === 'ond' && !isInverter) return { ok: false, error: `This .OND file holds ${root ?? 'no PVsyst object'}, not an inverter. No values were read.` };

  const { text: s, num } = getter(fields);
  const values: PvsystValue[] = [];
  const notes: string[] = [];
  const put = (key: string, value: number | string | boolean | null, from: string) => { if (value !== null) values.push({ key, value, from }); };

  if (kind === 'pan') {
    put('power_stc_w', num('PNom'), 'PNom');
    const voc = num('Voc'); const isc = num('Isc');
    put('voc_stc_v', voc, 'Voc');
    put('isc_stc_a', isc, 'Isc');
    put('vmp_stc_v', num('Vmp'), 'Vmp');
    put('imp_stc_a', num('Imp'), 'Imp');
    // PVsyst gives the Voc coefficient in mV/°C and the Isc coefficient in mA/°C; the catalogue keeps %/°C.
    const muVoc = num('muVocSpec');
    put('temp_coeff_voc_percent_per_c', muVoc != null && voc ? r(muVoc / (voc * 10)) : null, 'muVocSpec ÷ Voc');
    const muIsc = num('muISC');
    put('temp_coeff_isc_percent_per_c', muIsc != null && isc ? r(muIsc / (isc * 10)) : null, 'muISC ÷ Isc');
    put('temp_coeff_pmax_percent_per_c', num('muPmpReq'), 'muPmpReq');
    const ns = num('NCelS'); const np = num('NCelP');
    put('number_of_cells', ns != null ? ns * (np ?? 1) : null, np != null ? 'NCelS × NCelP' : 'NCelS');
    const tech = s('Technol');
    if (tech) {
      const name = TECHNOLOGY[tech.toLowerCase()];
      if (name) put('cell_type', name, 'Technol');
      else notes.push(`Technol=${tech} has no catalogue name, so cell_type is not filled.`);
    }
    put('max_system_voltage_vdc', num('VMaxIEC'), 'VMaxIEC');
    const bf = num('BifacialityFactor');
    if (bf != null && bf > 0) { put('bifacial', true, 'BifacialityFactor'); put('bifaciality_percent', r(bf * 100, 1), 'BifacialityFactor × 100'); }
    const w = num('Commercial.Width'); const h = num('Commercial.Height'); const d = num('Commercial.Depth');
    if (w && h && d) put('dimensions_l_w_h_mm', `${mm(Math.max(w, h))} x ${mm(Math.min(w, h))} x ${mm(d)}`, 'Height × Width × Depth (m → mm)');
    else notes.push('The file has no full size (Width, Height, Depth), so dimensions are not filled.');
    put('weight_kg', num('Commercial.Weight'), 'Weight');
  } else {
    put('rated_output_power_kw', num('PNomConv'), 'PNomConv');
    put('nominal_ac_voltage_vac', num('VOutConv'), 'VOutConv');
    put('max_output_current_a', num('IMaxAC'), 'IMaxAC');
    put('pv_max_voltage_vdc', num('VAbsMax'), 'VAbsMax');
    const lo = num('VMppMin'); const hi = num('VMPPMax');
    put('pv_mppt_voltage_range_vdc', lo != null && hi != null ? `${lo}–${hi}` : null, 'VMppMin–VMPPMax');
    put('no_of_mppts', num('NbMPPT'), 'NbMPPT');
    put('max_pv_input_power_kw', num('PMaxDC'), 'PMaxDC');
    put('max_efficiency_percent', num('EfficMax'), 'EfficMax');
    put('euro_efficiency_percent', num('EfficEuro'), 'EfficEuro');
    const w = num('Commercial.Width'); const h = num('Commercial.Height'); const d = num('Commercial.Depth');
    if (w && h && d) put('dimensions_w_h_d_mm', `${mm(w)} x ${mm(h)} x ${mm(d)}`, 'Width × Height × Depth (m → mm)');
    put('weight_kg', num('Commercial.Weight'), 'Weight');
    const inputs = num('NbInputs');
    notes.push(inputs != null
      ? `The file lists ${inputs} string inputs but not how they split over the MPPTs, so strings_per_mppt is not filled. Type it from the datasheet (for example 4/5/5/4/5/5).`
      : 'strings_per_mppt is not in the file. Type it from the datasheet.');
    notes.push('The current per MPPT is not in the file in the catalogue\'s terms, so it is not filled.');
  }
  if (values.length === 0) return { ok: false, error: 'The file is PVsyst text, but none of the values the catalogue keeps were found. No values were read.' };
  return {
    ok: true, kind,
    manufacturer: s('Commercial.Manufacturer'), model: s('Commercial.Model'), version: s('Version'),
    values, notes,
  };
}

/** Read a file's bytes: decode, then parse. */
export function parsePvsystFile(fileName: string, bytes: Uint8Array): PvsystParse {
  const kind = pvsystKind(fileName);
  if (!kind) return { ok: false, error: 'Only PVsyst .PAN (PV module) and .OND (inverter) files can be read.' };
  const dec = decodePvsystBytes(bytes);
  if ('error' in dec) return { ok: false, error: dec.error };
  return parsePvsystText(dec.text, kind);
}

// ─── Review ─────────────────────────────────────────────────────────────────

export type DiffChange = 'new' | 'changed' | 'same';
export interface SpecDiffRow { key: string; old: unknown; next: number | string | boolean; from: string; change: DiffChange; /** Ticked by default in the review. */ take: boolean }

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const asNum = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && NUM.test(v.trim().replace(/,/g, ''))) return Number(v.trim().replace(/,/g, ''));
  return null;
};
/** Words the file's value cannot add to: an existing cell_type such as "N-type TOPCon Monocrystalline" stays unless the reviewer ticks it. */
const KEEP_WORDING = new Set(['cell_type']);

function same(a: unknown, b: unknown): boolean {
  const x = asNum(a); const y = asNum(b);
  if (x != null && y != null) return Math.abs(x - y) <= Math.max(1e-9, Math.abs(y) * 1e-6);
  const norm = (v: unknown) => String(v).toLowerCase().replace(/[\s–—~-]+/g, ' ').trim();
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  return norm(a) === norm(b);
}

/** Old value vs new value, key by key. Same values are shown but not ticked. */
export function pvsystDiff(current: Record<string, unknown> | null | undefined, values: PvsystValue[]): SpecDiffRow[] {
  const cur = current ?? {};
  return values.map(({ key, value, from }) => {
    const old = cur[key];
    const change: DiffChange = blank(old) ? 'new' : same(old, value) ? 'same' : 'changed';
    const take = change === 'new' || (change === 'changed' && !KEEP_WORDING.has(key));
    return { key, old: blank(old) ? null : old, next: value, from, change, take };
  });
}

/** The specs after the merge: the ticked rows over the current specs. */
export function mergePvsyst(current: Record<string, unknown> | null | undefined, rows: SpecDiffRow[]): { specs: Record<string, unknown>; merged: Record<string, { old: unknown; new: unknown }> } {
  const specs: Record<string, unknown> = { ...(current ?? {}) };
  const merged: Record<string, { old: unknown; new: unknown }> = {};
  for (const r of rows) {
    if (!r.take || r.change === 'same') continue;
    specs[r.key] = r.next;
    merged[r.key] = { old: r.old, new: r.next };
  }
  return { specs, merged };
}

/** Letters and digits only, lower case: "JA Solar JAM72D40-580/LB" → "jasolarjam72d40580lb". */
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The file names another model than the item: a warning, not a stop (makers write models differently). */
export function modelMismatch(fileModel: string | null, itemModel: string | null | undefined): boolean {
  if (!fileModel || !itemModel) return false;
  const a = flat(fileModel); const b = flat(itemModel);
  if (!a || !b) return false;
  return !(a.includes(b) || b.includes(a));
}

/** A storage-safe file name: keeps letters, digits, dot, dash and underscore. */
export function safeFileName(name: string): string {
  const s = name.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  return s.slice(-120) || 'file';
}
