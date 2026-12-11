/**
 * One-click fixes and one-click resize ideas for the BoM Calculator
 * (owner, 2026-12-11: "the cable size or tray size should be upsized or
 * downsized to make things more optimal or efficient, you should prepare
 * that so the user can just click").
 *
 * Nothing here is a rule of its own. Every candidate is a changed copy of
 * the calculation, run through computeBomCalc like any edit, and offered
 * only when the calculation itself says it works:
 *
 *   FIX      — a problem on a cable or tray is gone after the change.
 *   OPTIMISE — no problem on that part, and the change either costs less with
 *              no new problem, or cuts a high voltage drop at a price shown.
 *
 * previewFix() shows what a click would do BEFORE it is applied: the price
 * change, the problems it clears, the problems it adds, and the BOM rows
 * whose quantity moves. A cable rating is never invented (the ac.ts rule):
 * an AC cable goes to another size only when the catalogue gives that size
 * a rating; otherwise only the number of runs changes.
 *
 * A size change moves metres to another key (dc.cable.6 → dc.cable.10). When
 * no BOM row reads the new key, a row like the old one is added — unpriced and
 * flagged open — so the metres never drop silently out of the price.
 */
import { computeBomCalc, racewayOf, type BomCalcDoc, type BomCalcResult } from './index.ts';
import { placeChecks, type Issue, type Section } from './steps.ts';
import { describeKey } from './links.ts';
import { AC_SIZES_MM2, PV_SIZES_MM2, cableTypeFromName } from './cables.ts';
import { cableAmpacity, type CableCatalogue } from './specs.ts';
import { sizeKey, sizeLabel } from './raceway.ts';
import { costLinked, linkedRow, typedRow } from './template.ts';
import type { AcSegment } from './ac.ts';
import type { BomRow } from './bom.ts';
import type { PvSize } from './dc.ts';

export interface Fix {
  /** Stable for the same change on the same part. */
  id: string;
  kind: 'fix' | 'optimise';
  section: Section;
  /** The part it changes — the same words as the problem's "where". */
  where: string;
  /** What the click does, e.g. "Use 6 runs a phase (now 4)". */
  title: string;
  /** Why, in a few words, from the calculation. */
  why: string;
  /** The change, as a pure function of the calculation. */
  apply: (doc: BomCalcDoc) => BomCalcDoc;
  /** Change in the total, IDR, at the time it was suggested (for sorting and the chip). */
  delta: number;
  /** The change adds rows with no price yet, so the new total is not the whole price. */
  incomplete?: boolean;
}

export interface FixPreview {
  totalBefore: number;
  totalAfter: number;
  perWpBefore: number | null;
  perWpAfter: number | null;
  /** Problems that go away. */
  cleared: { where: string; level: Issue['level']; message: string }[];
  /** Problems that appear (a larger cable can overfill a tray). */
  added: { where: string; level: Issue['level']; message: string; unpriced: boolean }[];
  /** BOM rows whose quantity or price moves. */
  rows: { id: string; description: string; qtyBefore: number; qtyAfter: number; totalBefore: number; totalAfter: number }[];
  /** Rows the change adds (a new cable size), unpriced. */
  newRows: string[];
  /** Things to know that are not problems (a row that keeps the old size's price). */
  notes: string[];
}

export interface FixOptions {
  /** The catalogue's AC cables — the only source of a rating for another size. */
  acCables?: CableCatalogue[];
}

// ── Helpers ─────────────────────────────────────────────────────────────────

let seq = 0;
const rowId = () => `x${Date.now().toString(36)}${(seq++).toString(36)}`;
const clone = <T>(x: T): T => structuredClone(x);
const num = (s: string) => s.replace(/(?<![A-Za-z])\d[\d.,]*/g, '#');
const issueKey = (i: Issue) => `${i.section}|${i.where}|${i.level}|${num(i.message).slice(0, 28)}`;

/** The rows that read a key (quantity links only). */
const rowsOn = (doc: BomCalcDoc, key: string) => doc.rows.filter((r) => r.qty.mode === 'link' && r.qty.key === key);

/** Replace a size in a row description: "NYY 1C×300 mm²" → "NYY 1C×400 mm²". */
function swapSize(text: string, from: string, to: string): string {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\d.])${esc}(?![\\d.])`, 'g');
  return re.test(text) ? text.replace(re, to) : `${text} (${to})`;
}

/**
 * After a size change: for each [old key, new key], when the new key has a
 * value and no row reads it, add a row like the first one on the old key —
 * the description with the new size, no price, flagged open. A row the
 * engineer priced for one size must not carry that price to another.
 */
function carryRows(before: BomCalcDoc, after: BomCalcDoc, pairs: [string, string, string, string][], note: string): BomCalcDoc {
  const values = computeBomCalc(after).values;
  const add: BomRow[] = [];
  for (const [oldKey, newKey, fromText, toText] of pairs) {
    if (oldKey === newKey || (values[newKey] ?? 0) <= 0 || rowsOn(after, newKey).length) continue;
    if (add.some((r) => r.qty.mode === 'link' && r.qty.key === newKey)) continue;
    const tpl = rowsOn(before, oldKey)[0];
    if (!tpl || tpl.qty.mode !== 'link') continue;
    add.push({
      ...tpl, id: rowId(), qty: { ...tpl.qty, key: newKey },
      description: swapSize(tpl.description, fromText, toText),
      cost: null, costKey: null, install: null, componentId: null, brand: '',
      remarks: note, confirmed: null, open: true,
    });
  }
  if (!add.length) return after;
  // The new row goes right after the row it was copied from.
  const rows = [...after.rows];
  for (const r of add) {
    const key = r.qty.mode === 'link' ? r.qty.key : '';
    const pair = pairs.find((p) => p[1] === key);
    const at = pair ? rows.findIndex((x) => x.qty.mode === 'link' && x.qty.key === pair[0]) : -1;
    rows.splice(at >= 0 ? at + 1 : rows.length, 0, r);
  }
  return { ...after, rows };
}

/** Rows that read ONE segment's cable keep the old size's price — flag them open with a remark. */
function flagSegmentRows(doc: BomCalcDoc, segId: string, note: string): BomCalcDoc {
  const keys = new Set([`ac.seg.${segId}.phase`]);
  if (!doc.rows.some((r) => r.qty.mode === 'link' && keys.has(r.qty.key))) return doc;
  return {
    ...doc,
    rows: doc.rows.map((r) => (r.qty.mode === 'link' && keys.has(r.qty.key)
      ? { ...r, open: true, remarks: r.remarks ? `${r.remarks} ${note}` : note } : r)),
  };
}

interface Run { doc: BomCalcDoc; res: BomCalcResult; issues: Issue[] }
const cost = (before: Run, after: Run) => ({
  delta: after.res.totals.total - before.res.totals.total,
  incomplete: newUnpricedRows(before.doc, after.doc).some((r) => r.cost == null && !r.costKey),
});
const run = (doc: BomCalcDoc): Run => { const res = computeBomCalc(doc); return { doc, res, issues: placeChecks(doc, res) }; };

const errorsOn = (r: Run, section: Section, where: string) => r.issues.filter((i) => i.section === section && i.where === where && i.level === 'error');
const newProblems = (before: Run, after: Run) => {
  const had = new Set(before.issues.map(issueKey));
  return after.issues.filter((i) => !had.has(issueKey(i)));
};
const newUnpricedRows = (before: BomCalcDoc, after: BomCalcDoc) => {
  const had = new Set(before.rows.map((r) => r.id));
  return after.rows.filter((r) => !had.has(r.id));
};

/** The catalogue cable of a family and size with a rating as laid, or null. */
function ratedCable(cables: CableCatalogue[] | undefined, s: AcSegment, size: number): CableCatalogue | null {
  for (const c of cables ?? []) {
    if (c.sizeMm2 !== size || cableTypeFromName(c.model) !== s.cableType) continue;
    if (cableAmpacity(c, s.laying ?? 'surface') != null) return c;
  }
  return null;
}

// ── AC segments ─────────────────────────────────────────────────────────────

function setSegRuns(segId: string, runs: number) {
  return (d: BomCalcDoc): BomCalcDoc => ({ ...d, acSegments: d.acSegments.map((s) => (s.id === segId ? { ...s, runs } : s)) });
}

function setSegSize(segId: string, size: number, cat: CableCatalogue) {
  return (d: BomCalcDoc): BomCalcDoc => {
    const s = d.acSegments.find((x) => x.id === segId);
    if (!s) return d;
    const oldKey = `${s.cableType} ${s.sizeMm2}`, newKey = `${s.cableType} ${size}`;
    const amp = cableAmpacity(cat, s.laying ?? 'surface');
    let after: BomCalcDoc = { ...d, acSegments: d.acSegments.map((x) => (x.id === segId ? { ...x, sizeMm2: size, cat, ampacityA: amp, r20OhmKm: null } : x)) };
    const note = `Cable changed from ${oldKey} to ${newKey} — check the price.`;
    after = carryRows(d, after, [
      [`ac.cable.${oldKey}`, `ac.cable.${newKey}`, String(s.sizeMm2), String(size)],
      [`ac.lugs.${s.sizeMm2}`, `ac.lugs.${size}`, String(s.sizeMm2), String(size)],
    ], note);
    return flagSegmentRows(after, segId, note);
  };
}

function acCandidates(base: Run, opts: FixOptions, out: Fix[]) {
  const st = { maxVdPct: base.doc.ac.maxVdPct ?? 3 };
  for (const s of base.doc.acSegments) {
    const where = s.label || 'AC segment';
    const r = base.res.ac.segments.find((x) => x.id === s.id);
    if (!r) continue;
    const runs = Math.max(1, s.runs);
    const key = `${s.cableType} ${s.sizeMm2}`;
    const hasError = errorsOn(base, 'ac', where).length > 0;
    const sizes = AC_SIZES_MM2 as readonly number[];
    const at = sizes.indexOf(s.sizeMm2);

    if (hasError) {
      // More runs of the same cable — the rating per conductor is unchanged.
      for (let k = 1; k <= 6; k++) {
        const apply = setSegRuns(s.id, runs + k);
        const after = run(apply(base.doc));
        if (!errorsOn(after, 'ac', where).length) {
          out.push({ id: `ac:${s.id}:runs:${runs + k}`, kind: 'fix', section: 'ac', where, apply,
            title: `Use ${runs + k} runs a phase (now ${runs})`,
            why: `${runs + k} × ${key} clears the problem on this segment.`, ...cost(base, after) });
          break;
        }
      }
      // A larger size, only where the catalogue rates it.
      for (let j = at + 1; at >= 0 && j < sizes.length && j <= at + 3; j++) {
        const cat = ratedCable(opts.acCables, s, sizes[j]);
        if (!cat) continue;
        const apply = setSegSize(s.id, sizes[j], cat);
        const after = run(apply(base.doc));
        if (!errorsOn(after, 'ac', where).length) {
          out.push({ id: `ac:${s.id}:size:${sizes[j]}`, kind: 'fix', section: 'ac', where, apply,
            title: `Go up to ${runs} × ${s.cableType} ${sizes[j]} (now ${s.sizeMm2})`,
            why: `${cat.model} is rated ${cableAmpacity(cat, s.laying ?? 'surface')} A as laid.`, ...cost(base, after) });
          break;
        }
      }
      continue;
    }

    if (r.capacityA == null) continue;   // not checked → nothing to optimise against
    // Smaller: one run fewer, or one size down — only if nothing new goes wrong and it costs less.
    const smaller: { id: string; title: string; why: string; apply: (d: BomCalcDoc) => BomCalcDoc }[] = [];
    if (runs > 1) smaller.push({ id: `ac:${s.id}:runs:${runs - 1}`, title: `Use ${runs - 1} runs a phase (now ${runs})`, why: '', apply: setSegRuns(s.id, runs - 1) });
    if (at > 0) {
      const cat = ratedCable(opts.acCables, s, sizes[at - 1]);
      if (cat) smaller.push({ id: `ac:${s.id}:size:${sizes[at - 1]}`, title: `Go down to ${runs} × ${s.cableType} ${sizes[at - 1]} (now ${s.sizeMm2})`, why: '', apply: setSegSize(s.id, sizes[at - 1], cat) });
    }
    for (const c of smaller) {
      const after = run(c.apply(base.doc));
      const delta = after.res.totals.total - base.res.totals.total;
      const ar = after.res.ac.segments.find((x) => x.id === s.id);
      if (delta < -1 && !newProblems(base, after).length && !newUnpricedRows(base.doc, after.doc).length && ar?.capacityA != null) {
        out.push({ ...c, kind: 'optimise', section: 'ac', where, delta, incomplete: false,
          why: `Still carries ${ar.capacityA} A for ${ar.designCurrentA} A needed; voltage drop ${r.vdPct ?? '—'} % → ${ar.vdPct ?? '—'} %.` });
      }
    }
    // Larger, for loss: only when the drop is high and the step cuts it clearly.
    if (r.vdPct != null && r.vdPct >= Math.max(1, 0.5 * st.maxVdPct)) {
      const larger: { id: string; title: string; apply: (d: BomCalcDoc) => BomCalcDoc }[] = [
        { id: `ac:${s.id}:runs:${runs + 1}`, title: `Use ${runs + 1} runs a phase (now ${runs})`, apply: setSegRuns(s.id, runs + 1) },
      ];
      const cat = at >= 0 && at + 1 < sizes.length ? ratedCable(opts.acCables, s, sizes[at + 1]) : null;
      if (cat) larger.push({ id: `ac:${s.id}:size:${sizes[at + 1]}`, title: `Go up to ${runs} × ${s.cableType} ${sizes[at + 1]} (now ${s.sizeMm2})`, apply: setSegSize(s.id, sizes[at + 1], cat) });
      let best: Fix | null = null;
      for (const c of larger) {
        const after = run(c.apply(base.doc));
        const ar = after.res.ac.segments.find((x) => x.id === s.id);
        if (ar?.vdPct == null || r.vdPct - ar.vdPct < 0.4) continue;
        if (newProblems(base, after).some((i) => i.level === 'error') || newUnpricedRows(base.doc, after.doc).length) continue;
        const delta = after.res.totals.total - base.res.totals.total;
        if (!best || delta < best.delta) {
          best = { ...c, kind: 'optimise', section: 'ac', where, delta,
            why: `Voltage drop ${r.vdPct} % → ${ar.vdPct} % (limit ${st.maxVdPct} %): less energy lost in the cable.` };
        }
      }
      if (best) out.push(best);
    }
  }
}

// ── DC roofs ────────────────────────────────────────────────────────────────

function setRoofSize(roofId: string, size: PvSize) {
  return (d: BomCalcDoc): BomCalcDoc => {
    const res = computeBomCalc(d);
    const was = res.dc.roofs.find((x) => x.id === roofId)?.size;
    let after: BomCalcDoc = { ...d, roofs: d.roofs.map((r) => (r.id === roofId ? { ...r, size } : r)) };
    if (was && was !== size) {
      after = carryRows(d, after, [
        [`dc.cable.${was}`, `dc.cable.${size}`, String(was), String(size)],
        [`dc.connectors.${was}`, `dc.connectors.${size}`, String(was), String(size)],
      ], `PV cable ${size} mm² added by a size change — price it.`);
    }
    return after;
  };
}

function dcCandidates(base: Run, out: Fix[]) {
  const limit = base.doc.dc.maxVdPct;
  for (const roof of base.doc.roofs) {
    const where = roof.label || 'Roof';
    const r = base.res.dc.roofs.find((x) => x.id === roof.id);
    if (!r?.size) continue;
    const sizes = PV_SIZES_MM2 as readonly PvSize[];
    const at = sizes.indexOf(r.size);
    if (errorsOn(base, 'dc', where).length) {
      for (let j = at + 1; j < sizes.length; j++) {
        const apply = setRoofSize(roof.id, sizes[j]);
        const after = run(apply(base.doc));
        if (!errorsOn(after, 'dc', where).length) {
          const ar = after.res.dc.roofs.find((x) => x.id === roof.id);
          out.push({ id: `dc:${roof.id}:size:${sizes[j]}`, kind: 'fix', section: 'dc', where, apply,
            title: `Use ${sizes[j]} mm² on this roof (now ${r.size})`,
            why: `Voltage drop ${r.vdPct ?? '—'} % → ${ar?.vdPct ?? '—'} % (limit ${limit} %).`, ...cost(base, after) });
          break;
        }
      }
      continue;
    }
    if (roof.size === 'auto') continue;   // auto already takes the smallest that passes
    // Smaller: the smallest size that still passes, with a priced row on that size.
    for (let j = 0; j < at; j++) {
      const apply = setRoofSize(roof.id, sizes[j]);
      const after = run(apply(base.doc));
      const delta = after.res.totals.total - base.res.totals.total;
      if (errorsOn(after, 'dc', where).length || newProblems(base, after).length || newUnpricedRows(base.doc, after.doc).length || delta >= -1) continue;
      const ar = after.res.dc.roofs.find((x) => x.id === roof.id);
      out.push({ id: `dc:${roof.id}:size:${sizes[j]}`, kind: 'optimise', section: 'dc', where, apply, delta,
        title: `Use ${sizes[j]} mm² on this roof (now ${r.size})`,
        why: `Voltage drop ${r.vdPct ?? '—'} % → ${ar?.vdPct ?? '—'} %, still within ${limit} %.` });
      break;
    }
    // Larger, for loss: the drop is close to the limit and the next size has a priced row.
    if (r.vdPct != null && r.vdPct >= 0.8 * limit && at + 1 < sizes.length) {
      const apply = setRoofSize(roof.id, sizes[at + 1]);
      const after = run(apply(base.doc));
      const ar = after.res.dc.roofs.find((x) => x.id === roof.id);
      if (ar?.vdPct != null && !newProblems(base, after).some((i) => i.level === 'error') && !newUnpricedRows(base.doc, after.doc).length) {
        out.push({ id: `dc:${roof.id}:size:${sizes[at + 1]}`, kind: 'optimise', section: 'dc', where, apply,
          ...cost(base, after),
          title: `Use ${sizes[at + 1]} mm² on this roof (now ${r.size})`,
          why: `Voltage drop ${r.vdPct} % is close to the ${limit} % limit; ${sizes[at + 1]} mm² brings it to ${ar.vdPct} %.` });
      }
    }
  }
}

// ── Trays ───────────────────────────────────────────────────────────────────

function setTraySize(trayId: string, size: string) {
  return (d: BomCalcDoc): BomCalcDoc => {
    const rw = racewayOf(d);
    const res = computeBomCalc(d);
    const was = res.raceway.trays.find((x) => x.id === trayId)?.size;
    let after: BomCalcDoc = { ...d, raceway: { ...rw, trays: rw.trays.map((t) => (t.id === trayId ? { ...t, size } : t)) } };
    const now = computeBomCalc(after).raceway.trays.find((x) => x.id === trayId)?.size;
    if (was && now && was !== now) {
      after = carryRows(d, after, [[`rw.tray.${was}.m`, `rw.tray.${now}.m`, sizeLabel(was), sizeLabel(now)]],
        `Tray ${sizeLabel(now)} added by a size change — price it.`);
      // A per-size row priced from the size table can take that size's price.
      const sz = rw.sizes.find((s) => sizeKey(s) === now);
      const st = rw.settings;
      if (sz?.stickCost != null && sz.stickCost > 0) {
        const perM = Math.round((sz.stickCost + (sz.coverCost ?? 0)) / (st.stickM > 0 ? st.stickM : 3));
        after = { ...after, rows: after.rows.map((r) => (r.qty.mode === 'link' && r.qty.key === `rw.tray.${now}.m` && r.cost == null && r.open
          ? { ...r, cost: perM, remarks: `${r.remarks} Price from the tray size table (Rp ${perM.toLocaleString('en-US')}/m).` } : r)) };
      }
    }
    return after;
  };
}

function trayCandidates(base: Run, out: Fix[]) {
  const rw = racewayOf(base.doc);
  const limit = rw.settings.fillLimitPct;
  const sizes = [...rw.sizes].filter((s) => s.widthMm > 0 && s.heightMm > 0)
    .sort((a, b) => a.widthMm * a.heightMm - b.widthMm * b.heightMm || a.widthMm - b.widthMm);
  for (const t of rw.trays) {
    const where = t.label || 'Tray run';
    const r = base.res.raceway.trays.find((x) => x.id === t.id);
    if (!r) continue;
    if (errorsOn(base, 'raceway', where).length) {
      const tries: string[] = [];
      if (t.size !== 'auto') tries.push('auto');
      if (r.cableAreaMm2 != null) {
        for (const s of sizes) if (r.cableAreaMm2 / (s.widthMm * s.heightMm) * 100 <= limit + 1e-9 && sizeKey(s) !== t.size) tries.push(sizeKey(s));
      }
      for (const size of tries.slice(0, 4)) {
        const apply = setTraySize(t.id, size);
        const after = run(apply(base.doc));
        if (!errorsOn(after, 'raceway', where).length) {
          const ar = after.res.raceway.trays.find((x) => x.id === t.id);
          out.push({ id: `rw:${t.id}:size:${size}`, kind: 'fix', section: 'raceway', where, apply,
            title: size === 'auto' ? `Size this tray from its cables (→ ${ar?.size ? sizeLabel(ar.size) : '—'})` : `Use tray ${sizeLabel(size)}`,
            why: `Fill ${r.fillPct ?? '—'} % → ${ar?.fillPct ?? '—'} % (limit ${limit} %).`, ...cost(base, after) });
          break;
        }
      }
      continue;
    }
    // Smaller: the smallest priced size that still holds the cables.
    if (t.size === 'auto' || r.cableAreaMm2 == null || !(r.cableAreaMm2 > 0) || r.fillPct == null || !r.size) continue;
    const cur = sizes.find((s) => sizeKey(s) === r.size);
    if (!cur) continue;
    const fit = sizes.find((s) => s.widthMm * s.heightMm < cur.widthMm * cur.heightMm
      && s.stickCost != null && s.stickCost > 0 && r.cableAreaMm2! / (s.widthMm * s.heightMm) * 100 <= limit + 1e-9);
    if (!fit) continue;
    const apply = setTraySize(t.id, sizeKey(fit));
    const after = run(apply(base.doc));
    const delta = after.res.totals.total - base.res.totals.total;
    if (delta >= -1 || newProblems(base, after).some((i) => i.level === 'error')) continue;
    if (newUnpricedRows(base.doc, after.doc).some((x) => x.cost == null && !x.costKey)) continue;
    const ar = after.res.raceway.trays.find((x) => x.id === t.id);
    out.push({ id: `rw:${t.id}:size:${sizeKey(fit)}`, kind: 'optimise', section: 'raceway', where, apply, delta,
      title: `Use tray ${sizeLabel(sizeKey(fit))} (now ${sizeLabel(r.size)})`,
      why: `The cables fill ${ar?.fillPct ?? '—'} % of the smaller tray (limit ${limit} %).` });
  }
}

// ── A result no row takes ───────────────────────────────────────────────────

/** The category a new row for a key goes in. */
export function categoryForKey(key: string): string {
  if (key === 'pv.modules') return 'modules';
  if (/^ac\.seg\.[^.]+\.pe$/.test(key) || key === 'civil.pits') return 'grounding';
  if (/^(dc\.|ac\.)/.test(key)) return 'ac_dc_cable';
  if (key.startsWith('rw.')) return 'raceway';
  if (key.startsWith('mnt.')) return 'mounting';
  if (key.startsWith('civil.') || key.startsWith('om.')) return 'om';
  if (key.startsWith('works.')) return 'project';
  return 'misc';
}

/** Keys of the same family ("dc.cable.10" ↔ "dc.cable.6"), to copy a row's wording from. */
function siblingRow(doc: BomCalcDoc, key: string): { row: BomRow; from: string; to: string } | null {
  const fam: [RegExp, (m: RegExpExecArray) => string][] = [
    [/^dc\.(cable|connectors)\.(\d+)$/, (m) => `dc.${m[1]}.`],
    [/^rw\.tray\.(\d+x\d+)\.m$/, () => 'rw.tray.'],
    [/^ac\.cable\.(\S+) (\d+)$/, (m) => `ac.cable.${m[1]} `],
  ];
  for (const [re, prefix] of fam) {
    const m = re.exec(key);
    if (!m) continue;
    const p = prefix(m);
    const row = doc.rows.find((r) => r.qty.mode === 'link' && r.qty.key.startsWith(p) && r.qty.key !== key && re.test(r.qty.key));
    if (!row || row.qty.mode !== 'link') continue;
    const other = re.exec(row.qty.key)!;
    const a = other[other.length - 1], b = m[m.length - 1];
    return key.startsWith('rw.tray.') ? { row, from: sizeLabel(a), to: sizeLabel(b) } : { row, from: a, to: b };
  }
  return null;
}

/** The row that takes an unused result — modelled on a sibling row when there is one. */
export function rowForKey(doc: BomCalcDoc, key: string): BomRow | null {
  const info = describeKey(doc, key);
  if (!info) return null;
  let m = /^om\.([^.]+)\.perYear$/.exec(key);
  if (m) return costLinked(linkedRow('om', info.label.replace(/^O&M: /, '').replace(/, cost per year$/, ''), 'year', 'om.years'), key);
  m = /^works\.([^.]+)\.cost$/.exec(key);
  if (m) return costLinked(typedRow('project', info.label.replace(/^Project works: /, ''), 'overall', 1), key);
  const sib = siblingRow(doc, key);
  if (sib && sib.row.qty.mode === 'link') {
    return { ...sib.row, id: rowId(), qty: { ...sib.row.qty, key }, description: swapSize(sib.row.description, sib.from, sib.to),
      cost: null, costKey: null, install: null, componentId: null, brand: '', remarks: '', confirmed: null, open: true };
  }
  return linkedRow(categoryForKey(key), info.label, info.unit, key);
}

function unusedCandidates(base: Run, out: Fix[]) {
  for (const i of base.issues) {
    if (!i.unusedKey) continue;
    const key = i.unusedKey;
    const apply = (d: BomCalcDoc): BomCalcDoc => {
      if (rowsOn(d, key).length) return d;
      const row = rowForKey(d, key);
      return row ? { ...d, rows: [...d.rows, row] } : d;
    };
    const row = rowForKey(base.doc, key);
    if (!row) continue;
    out.push({ id: `row:${key}`, kind: 'fix', section: 'bom', where: i.where, apply, delta: 0, incomplete: true,
      title: `Add a BOM row: ${row.description}`,
      why: 'The row reads this result, so it moves when the design moves. Price it after.' });
  }
}

// ── Public ──────────────────────────────────────────────────────────────────

/**
 * Every fix and resize idea for the calculation as it stands. Fixes come in
 * the order of the problems; ideas after, the largest saving first, then the
 * ones that cost money to cut a loss.
 */
export function suggestFixes(doc: BomCalcDoc, res: BomCalcResult, opts: FixOptions = {}): Fix[] {
  const base: Run = { doc, res, issues: placeChecks(doc, res) };
  const out: Fix[] = [];
  acCandidates(base, opts, out);
  dcCandidates(base, out);
  trayCandidates(base, out);
  unusedCandidates(base, out);
  const fixes = out.filter((f) => f.kind === 'fix');
  const ideas = out.filter((f) => f.kind === 'optimise').sort((a, b) => a.delta - b.delta);
  const order = new Map(base.issues.map((i, n) => [`${i.section}|${i.where}`, n]));
  fixes.sort((a, b) => (order.get(`${a.section}|${a.where}`) ?? 1e9) - (order.get(`${b.section}|${b.where}`) ?? 1e9));
  const seen = new Set<string>();
  return [...fixes, ...ideas].filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
}

/** What a fix would change, without changing anything. */
export function previewFix(doc: BomCalcDoc, res: BomCalcResult, fix: Fix): FixPreview {
  const before: Run = { doc, res, issues: placeChecks(doc, res) };
  const after = run(fix.apply(clone(doc)));
  const had = new Map(before.issues.map((i) => [issueKey(i), i]));
  const has = new Map(after.issues.map((i) => [issueKey(i), i]));
  const cleared = [...had].filter(([k]) => !has.has(k)).map(([, i]) => ({ where: i.where, level: i.level, message: i.message }));
  const added = [...has].filter(([k]) => !had.has(k)).map(([, i]) => ({ where: i.where, level: i.level, message: i.message, unpriced: i.tag === 'unpriced' }));
  const desc = new Map(after.doc.rows.map((r) => [r.id, r.description]));
  const b = new Map(res.rows.map((r) => [r.id, r]));
  const oldIds = new Set(doc.rows.map((r) => r.id));
  const rows: FixPreview['rows'] = [];
  for (const r of after.res.rows) {
    const o = b.get(r.id);
    if (!o) continue;
    if (Math.abs(o.qty - r.qty) > 1e-6 || Math.abs(o.total - r.total) > 0.5) {
      rows.push({ id: r.id, description: desc.get(r.id) ?? '', qtyBefore: o.qty, qtyAfter: r.qty, totalBefore: o.total, totalAfter: r.total });
    }
  }
  const newRows = after.doc.rows.filter((r) => !oldIds.has(r.id)).map((r) => r.description);
  const notes: string[] = [];
  const beforeRows = new Map(doc.rows.map((r) => [r.id, r]));
  for (const r of after.doc.rows) {
    const o = beforeRows.get(r.id);
    if (o && !o.open && r.open) notes.push(`"${r.description}" is flagged open: ${r.remarks.slice(o.remarks.length).trim()}`);
  }
  return {
    totalBefore: res.totals.total, totalAfter: after.res.totals.total,
    perWpBefore: res.totals.perWp, perWpAfter: after.res.totals.perWp,
    cleared, added, rows, newRows, notes,
  };
}

// ── Where a fix sits on screen (owner, 2026-12-11: "compact, easily readable") ──
//
// A resize idea shows as a small chip on its own roof, segment or tray, not in
// a list apart. The chip only reads the fix; the change, its pre-check and its
// preview stay the ones above.

export interface FixTarget { kind: 'roof' | 'seg' | 'tray'; id: string; part: 'size' | 'runs' }

/** The roof, AC segment or tray a fix changes, from its stable id. Null for a BOM-row fix. */
export function fixTarget(f: Pick<Fix, 'id'>): FixTarget | null {
  const parts = f.id.split(':');
  if (parts.length < 4) return null;
  const kind = parts[0] === 'dc' ? 'roof' : parts[0] === 'ac' ? 'seg' : parts[0] === 'rw' ? 'tray' : null;
  const part = parts[parts.length - 2];
  if (!kind || (part !== 'size' && part !== 'runs')) return null;
  return { kind, id: parts.slice(1, -2).join(':'), part };
}

export interface FixChipText {
  /** What the part becomes, e.g. "4 mm²", "6 runs", "300 × 100", "auto". */
  to: string;
  /** Smaller (cheaper) or larger than now; null when it cannot be told (auto). */
  dir: 'up' | 'down' | null;
}

const trayArea = (key: string) => {
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(key);
  return m ? Number(m[1]) * Number(m[2]) : null;
};

/** The short words on a fix's chip, against the part as it is now. */
export function fixChipText(doc: BomCalcDoc, res: BomCalcResult, f: Pick<Fix, 'id'>): FixChipText | null {
  const tg = fixTarget(f);
  if (!tg) return null;
  const v = f.id.split(':').pop()!;
  const cmp = (now: number | null | undefined, to: number): FixChipText['dir'] => (now == null || now === to ? null : to > now ? 'up' : 'down');
  if (tg.kind === 'roof') {
    const now = res.dc.roofs.find((x) => x.id === tg.id)?.size ?? null;
    return { to: `${v} mm²`, dir: cmp(now, Number(v)) };
  }
  if (tg.kind === 'seg') {
    const s = doc.acSegments.find((x) => x.id === tg.id);
    if (tg.part === 'runs') return { to: `${v} runs`, dir: cmp(s?.runs ?? 1, Number(v)) };
    return { to: `${v} mm²`, dir: cmp(s?.sizeMm2, Number(v)) };
  }
  if (v === 'auto') return { to: 'auto', dir: null };
  const now = res.raceway.trays.find((x) => x.id === tg.id)?.size;
  const a = trayArea(v);
  const b = now ? trayArea(now) : null;
  return { to: sizeLabel(v), dir: a == null || b == null || a === b ? null : a > b ? 'up' : 'down' };
}
