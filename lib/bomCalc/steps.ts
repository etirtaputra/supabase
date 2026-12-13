/**
 * The BOM Calculator as a design flow (owner, 2026-12-11: "the format right
 * now is almost a copy of the Excel format … the UI, UX needs to be right").
 *
 * Twelve flat tabs became six steps in the order an engineer designs:
 * project → array → cables → mounting and site works → priced BOM → review.
 * Nothing here calculates. It only says WHERE each check belongs, so a
 * problem shows beside the work that causes it and each step can say
 * whether it is done.
 *
 * Every check is placed by the part of the calculation that raised it
 * (res.dc.checks, res.ac.checks, …, by identity), never by reading its words.
 */
import type { BomCalcDoc, BomCalcResult } from './index.ts';
import type { Check } from './dc.ts';
import type { SourceTab } from './links.ts';
import { describeKey, unusedKeys } from './links.ts';
import { racewayOf } from './index.ts';
import { STANDARD_CATEGORIES } from './template.ts';

export type StepId = 'project' | 'array' | 'cables' | 'mounting' | 'bom' | 'review';
/** A panel inside a step. The first seven are the calculation's own source tabs (lib/bomCalc/links SourceTab). */
export type Section = SourceTab | 'project' | 'params' | 'pvsyst' | 'bom' | 'checks' | 'links' | 'proposal';

export interface StepDef { id: StepId; label: string; hint: string; sections: Section[] }

export const STEPS: StepDef[] = [
  { id: 'project', label: 'Project & site', hint: 'Customer, margin, company parameters, PVsyst report', sections: ['project', 'params', 'pvsyst'] },
  { id: 'array', label: 'Array & strings', hint: 'Module, inverters, strings and the string cable per roof', sections: ['strings', 'dc'] },
  { id: 'cables', label: 'Single-line & cables', hint: 'AC cable from the inverters to the grid, and the trays that carry it', sections: ['ac', 'raceway'] },
  { id: 'mounting', label: 'Mounting & site works', hint: 'Mounting, walkway, lifeline, O&M, project works and crew', sections: ['mounting', 'civil', 'works'] },
  { id: 'bom', label: 'Bill of Material', hint: 'Every priced row, where its quantity comes from, and what is still typed by hand', sections: ['bom'] },
  { id: 'review', label: 'Review & proposal', hint: 'Open problems, a second pair of eyes, then the EPC proposal', sections: ['checks', 'links', 'proposal'] },
];

export const SECTION_STEP: Record<Section, StepId> = Object.fromEntries(
  STEPS.flatMap((s) => s.sections.map((x) => [x, s.id])),
) as Record<Section, StepId>;

/**
 * A place inside a step that the step menu jumps to (owner, 2026-12-12: "the
 * menu on the left should have links to sub menu … so engineers can quickly
 * jump to that section"). `anchor` is the element id on the screen. `step` is
 * set only where the same work lives in another step: the DC string cable
 * sits with the array, and the cables step points at it too.
 */
export interface StepLink { label: string; anchor: string; section: Section; step?: StepId }

/** Each step's links, in the order they show on the screen. */
export const STEP_LINKS: Record<StepId, StepLink[]> = {
  project: [
    { label: 'Project', anchor: 'sec-project', section: 'project' },
    { label: 'PVsyst', anchor: 'sec-pvsyst', section: 'pvsyst' },
    { label: 'Parameters', anchor: 'sec-params', section: 'params' },
  ],
  array: [
    { label: 'PV module', anchor: 'sec-strings', section: 'strings' },
    { label: 'Inverters and strings', anchor: 'card-inverters', section: 'strings' },
    { label: 'DC cables', anchor: 'sec-dc', section: 'dc' },
  ],
  cables: [
    { label: 'DC cables', anchor: 'sec-dc', section: 'dc', step: 'array' },
    { label: 'Single line', anchor: 'sec-ac', section: 'ac' },
    { label: 'AC cables', anchor: 'card-ac-segments', section: 'ac' },
    { label: 'Cable trays', anchor: 'sec-raceway', section: 'raceway' },
    { label: 'Tray sizes', anchor: 'card-tray-sizes', section: 'raceway' },
    { label: 'Conduit and small parts', anchor: 'card-raceway-parts', section: 'raceway' },
  ],
  mounting: [
    { label: 'Mounting sets', anchor: 'sec-mounting', section: 'mounting' },
    { label: 'Arrays', anchor: 'card-arrays', section: 'mounting' },
    { label: 'Walkway and lifeline', anchor: 'sec-civil', section: 'civil' },
    { label: 'Grounding pits', anchor: 'card-grounding', section: 'civil' },
    { label: 'Operation & maintenance', anchor: 'card-om', section: 'civil' },
    { label: 'Project works', anchor: 'sec-works', section: 'works' },
    { label: 'Manpower', anchor: 'card-manpower', section: 'works' },
  ],
  bom: STANDARD_CATEGORIES.map((c) => ({ label: c.label, anchor: `bomcat-${c.key}`, section: 'bom' as Section })),
  review: [
    { label: 'Ready to quote?', anchor: 'sec-checks', section: 'checks' },
    { label: 'Open problems', anchor: 'card-open-problems', section: 'checks' },
    { label: 'Price scenarios', anchor: 'card-price-scenarios', section: 'proposal' },
    { label: 'EPC proposal', anchor: 'card-epc-proposal', section: 'proposal' },
    { label: 'What is linked to what', anchor: 'sec-links', section: 'links' },
  ],
};

/** One open check, placed in the flow. */
export interface Issue extends Check {
  section: Section;
  step: StepId;
  /** The BOM row it is about, when it is about one. */
  rowId?: string;
  /** A calculated result no BOM row takes (the "add a row" case). */
  unusedKey?: string;
}

/**
 * Every check that is not "ok", with the step it belongs to. Order: errors
 * first, then warnings, then rows waiting for a price — each in the order of
 * the steps, so the list reads top to bottom like the design.
 */
export function placeChecks(doc: BomCalcDoc, res: BomCalcResult): Issue[] {
  const from = new Map<Check, Section>();
  const groupNames = new Set(doc.inverterGroups.flatMap((g) => [g.label, g.inverter.model].filter(Boolean)));
  for (const c of res.dc.checks) from.set(c, groupNames.has(c.where) || c.where === 'DC/AC ratio' ? 'strings' : 'dc');
  for (const c of res.ac.checks) from.set(c, 'ac');
  for (const c of res.mounting.checks) from.set(c, 'mounting');
  for (const c of res.raceway.checks) from.set(c, 'raceway');
  for (const c of res.civil.checks) from.set(c, 'civil');
  for (const c of res.works.checks) from.set(c, 'works');

  const unused = new Map<string, { key: string; tab: SourceTab }>();
  for (const k of unusedKeys(doc, res.values)) {
    const info = describeKey(doc, k);
    if (info && !unused.has(info.label)) unused.set(info.label, { key: k, tab: info.tab });
  }
  const rowByDesc = new Map<string, string>();
  for (const r of doc.rows) if (!rowByDesc.has(r.description || 'Row')) rowByDesc.set(r.description || 'Row', r.id);

  const out: Issue[] = [];
  for (const c of res.checks) {
    if (c.level === 'ok') continue;
    let section = from.get(c);
    let rowId: string | undefined;
    let unusedKey: string | undefined;
    if (!section) {
      const u = unused.get(c.where);
      if (c.where === 'PVsyst') section = 'pvsyst';
      else if (c.where === 'Target price') section = 'checks';
      else if (u && /no BOM row takes it/.test(c.message)) { section = u.tab; unusedKey = u.key; }
      else if (rowByDesc.has(c.where)) { section = 'bom'; rowId = rowByDesc.get(c.where); }
      else section = 'bom';
    }
    out.push({ ...c, section, step: SECTION_STEP[section], ...(rowId ? { rowId } : {}), ...(unusedKey ? { unusedKey } : {}) });
  }
  const rank = (i: Issue) => (i.level === 'error' ? 0 : i.tag === 'unpriced' ? 2 : 1);
  const stepAt = (s: StepId) => STEPS.findIndex((x) => x.id === s);
  return out
    .map((i, n) => ({ i, n }))
    .sort((a, b) => rank(a.i) - rank(b.i) || stepAt(a.i.step) - stepAt(b.i.step) || a.n - b.n)
    .map((x) => x.i);
}

/**
 * A name for one open check that stays the same while the engineer types, so
 * the To fix list and the field the check is about can point at each other
 * (owner, 2026-12-12: "the highlight should go both ways").
 */
export function issueKey(i: Issue): string {
  // The message tells two checks on one line apart; its figures move as the engineer types, so they are left out.
  const kind = i.message.replace(/[\d.,]+/g, '#');
  return [i.section, i.partId ?? '', i.field ?? '', i.rowId ?? '', i.unusedKey ?? '', i.where, i.tag ?? '', i.level, kind].join('|');
}

/** Where an open check sits on the screen: the line (element id) and the input in it. */
export interface IssueSpot { section: Section; anchor?: string; field?: string; rowId?: string }

/**
 * The line and input a check is about: its BOM row; the roof, inverter
 * group, AC segment or tray it names; else the line whose name it carries.
 * Go in the To fix list and the marks on the fields both read this, so they
 * always agree.
 */
export function issueSpot(doc: BomCalcDoc, i: Issue): IssueSpot {
  if (i.rowId) return { section: 'bom', anchor: `row-${i.rowId}`, rowId: i.rowId };
  const pid = i.partId;
  const trays = racewayOf(doc).trays;
  if (pid) {
    if (doc.inverterGroups.some((g) => g.id === pid)) return { section: 'strings', anchor: `grp-${pid}`, field: i.field };
    if (doc.roofs.some((r) => r.id === pid)) return { section: 'dc', anchor: `roof-${pid}`, field: i.field };
    if (doc.acSegments.some((x) => x.id === pid)) return { section: 'ac', anchor: `seg-${pid}`, field: i.field };
    if (trays.some((x) => x.id === pid)) return { section: 'raceway', anchor: `tray-${pid}`, field: i.field };
  }
  if (i.field) return { section: i.section, anchor: `sec-${i.section}`, field: i.field };
  if (i.section === 'raceway') { const x = trays.find((t) => t.label === i.where); if (x) return { section: 'raceway', anchor: `tray-${x.id}` }; }
  if (i.section === 'ac') { const x = doc.acSegments.find((s) => s.label === i.where); if (x) return { section: 'ac', anchor: `seg-${x.id}` }; }
  if (i.section === 'dc') { const x = doc.roofs.find((r) => r.label === i.where); if (x) return { section: 'dc', anchor: `roof-${x.id}` }; }
  if (i.section === 'strings') {
    const x = doc.inverterGroups.find((g) => g.label === i.where || g.inverter.model === i.where);
    if (x) return { section: 'strings', anchor: `grp-${x.id}` };
  }
  return { section: i.section };
}

export interface StepState { errors: number; warns: number; unpriced: number }

/** What each step still has open. A step with none is done. */
export function stepStates(issues: Issue[]): Record<StepId, StepState> {
  const s = Object.fromEntries(STEPS.map((x) => [x.id, { errors: 0, warns: 0, unpriced: 0 }])) as Record<StepId, StepState>;
  for (const i of issues) {
    const st = s[i.step];
    if (i.level === 'error') st.errors++;
    else if (i.tag === 'unpriced') st.unpriced++;
    else st.warns++;
  }
  return s;
}

// ── Review: is it ready to quote? ────────────────────────────────────────────
/** The checker's sign-off, kept in the calculation (BomCalcDoc.review). */
export interface ReviewSignOff {
  by: string;
  at: string;
  /** Why a problem that is still open is accepted. Required when one is. */
  note: string;
  /** Open problems and warnings when it was signed — a later change shows. */
  openAtSignOff: { errors: number; warns: number };
  /** The total it was signed at, so a changed price is seen. */
  total: number;
}

/** A typed quantity that someone confirmed, still at the value they confirmed. */
export const isConfirmed = (r: BomCalcDoc['rows'][number]): boolean =>
  r.qty.mode === 'link' || (!!r.confirmed && r.confirmed.value === r.qty.value);

/** Rows whose quantity is typed by hand (and is not zero) — the ones to check against the drawings. */
export const typedRows = (doc: BomCalcDoc) => doc.rows.filter((r) => r.qty.mode === 'typed' && (r.qty.value ?? 0) > 0);

export interface ReadyItem { id: string; label: string; done: boolean; detail: string }

/**
 * The list on the Review step. It never blocks: the proposal can be written
 * with any item open, the way the EPC proposal checks warn and the person
 * decides (lib/proposalChecks.ts).
 */
export function readiness(doc: BomCalcDoc, res: BomCalcResult, issues: Issue[]): ReadyItem[] {
  const errors = issues.filter((i) => i.level === 'error').length;
  const unpriced = issues.filter((i) => i.tag === 'unpriced').length;
  const typed = typedRows(doc);
  const unconfirmed = typed.filter((r) => !isConfirmed(r)).length;
  const open = doc.rows.filter((r) => r.open).length;
  const pv = issues.filter((i) => i.section === 'pvsyst').length;
  const review = doc.review ?? null;
  const signedFresh = !!review && Math.abs(review.total - res.totals.total) < 1;
  const items: ReadyItem[] = [
    { id: 'errors', label: 'No design problems', done: errors === 0, detail: errors ? `${errors} open` : 'none' },
    { id: 'priced', label: 'Every row priced', done: unpriced === 0, detail: unpriced ? `${unpriced} not priced` : 'all priced' },
    { id: 'typed', label: 'Hand-typed quantities confirmed', done: unconfirmed === 0, detail: typed.length ? `${typed.length - unconfirmed} of ${typed.length} confirmed` : 'none typed' },
    { id: 'open', label: 'No open items', done: open === 0, detail: open ? `${open} flagged` : 'none flagged' },
  ];
  if (doc.pvsyst?.report) items.push({ id: 'pvsyst', label: 'PVsyst report matches', done: pv === 0, detail: pv ? `${pv} differences` : 'matches' });
  items.push({
    id: 'signoff', label: 'Checked by a second engineer', done: signedFresh,
    detail: !review ? 'not yet' : signedFresh ? `by ${review.by}` : 'the total changed since the sign-off',
  });
  return items;
}
