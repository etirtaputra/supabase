/**
 * BOM calculation → EPC proposal (lib/bomCalc/proposal.ts), on the Hon Chuan
 * R2 worked example. The proposal a calculation writes must sell for exactly
 * what the BOM says, and an update must touch only the lines that came from
 * the calculation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBomCalc } from './index.ts';
import { honChuanR2Example } from './examples.ts';
import {
  proposalLines, proposalHeader, sectionFor, diffProposal, writePlan, headerPatch, lineKey, sectionRank,
  writtenFor, bomDeviations, matchExistingLines,
  type LiveItem, type LiveSection, type ProposalLine,
} from './proposal.ts';
import { newQuoteNumber, nextRevisionNumber } from '../quoteNumbers.ts';

const doc = honChuanR2Example();
const res = computeBomCalc(doc);
const lines = proposalLines(doc, res);
const sum = (ls: ProposalLine[], f: 'sell' | 'cost') => ls.reduce((s, l) => s + l.quantity * (l[f] ?? 0), 0);

let n = 0;
const newId = () => `id${++n}`;
/** Write a plan into an in-memory proposal, the way the page writes it to 10.1 / 10.2. */
function applyTo(sections: LiveSection[], items: LiveItem[], plan: ReturnType<typeof writePlan>) {
  const secs = [...sections, ...plan.newSections.map((s) => ({ section_id: s.section_id, group_key: s.group_key, title: s.title, sort_order: s.sort_order }))];
  let its = items.filter((i) => !plan.deletes.includes(i.item_id))
    .map((i) => { const u = plan.updates.find((x) => x.item_id === i.item_id); return u ? { ...i, ...u.patch } as LiveItem : i; });
  its = [...its, ...plan.inserts.map((r) => r as unknown as LiveItem)];
  return { sections: secs, items: its };
}

test('the proposal sells for exactly the BOM total — material at its sell price, installation at cost', () => {
  assert.ok(Math.abs(sum(lines, 'sell') - res.totals.total) < 0.01, `${sum(lines, 'sell')} vs ${res.totals.total}`);
  // Cost per unit is kept to the cent, so the total cost may drift by rupiahs on a 20-billion plant, never more.
  assert.ok(Math.abs(sum(lines, 'cost') - (res.totals.cost + res.totals.install)) < 10);
  const inst = lines.filter((l) => l.key.startsWith('install:'));
  assert.equal(inst.length, 9, 'one installation line per category that has installation');
  assert.ok(inst.every((l) => l.section === 'Installation' && l.group === 'services' && l.quantity === 1 && l.unit === 'ls' && l.cost === l.sell));
  assert.equal(inst.find((l) => l.key === lineKey.install('modules'))!.sell, 413_100_000);
  assert.ok(Math.abs(inst.reduce((s, l) => s + (l.sell ?? 0), 0) - res.totals.install) < 0.01);
});

test('rows with no quantity stay out; rows not priced yet go in without a price', () => {
  const zero = res.rows.filter((p) => !(p.qty > 0)).map((p) => lineKey.row(p.id));
  assert.ok(zero.length > 0);
  assert.ok(zero.every((k) => !lines.some((l) => l.key === k)));
  const unpriced = lines.filter((l) => l.sell == null);
  assert.deepEqual(unpriced.map((l) => l.description).sort(), [
    'Construction All Risk (CAR) insurance incl. third-party liability',
    'Other communication and control cable, conduit and accessories',
    'Temporary warehouse',
  ]);
  assert.ok(unpriced.every((l) => l.cost == null), 'never a price of 0 that reads as free');
});

test('sections: the proposals’ own titles, AC and DC cable apart, transformers on their own', () => {
  const dc = { category: 'ac_dc_cable', description: 'Solar cable 6 mm²', qty: { mode: 'link' as const, key: 'dc.cable.6', factor: 1, add: 0, roundUp: false } };
  assert.equal(sectionFor(dc).title, 'DC cables, conduits and terminators');
  assert.equal(sectionFor({ ...dc, qty: { ...dc.qty, key: 'pv.strings' } }).title, 'DC cables, conduits and terminators');
  assert.equal(sectionFor({ ...dc, description: 'AC cable inverter to combiner', qty: { ...dc.qty, key: 'ac.seg.inv.phase' } }).title, 'AC cables, conduits and terminators');
  assert.equal(sectionFor({ ...dc, description: 'Other AC cables and accessories', qty: { mode: 'typed', value: 1 } }).title, 'AC cables, conduits and terminators');
  assert.equal(sectionFor({ ...dc, description: 'PV cable spare', qty: { mode: 'typed', value: 1 } }).title, 'DC cables, conduits and terminators');
  assert.equal(sectionFor({ category: 'switchgear', description: 'Step-up transformer 20 kV', qty: { mode: 'typed', value: 1 } }).title, 'Transformers');
  assert.deepEqual(sectionFor({ category: 'modules', description: 'x', qty: { mode: 'typed', value: 1 } }), { group: 'solar_panels', title: 'Solar panels' });
  assert.deepEqual(sectionFor({ category: 'misc', description: 'x', qty: { mode: 'typed', value: 1 } }), { group: 'services', title: 'Logistics and misc.' });
  assert.deepEqual(sectionFor({ category: 'my_own', description: 'x', qty: { mode: 'typed', value: 1 } }), { group: 'bos', title: 'my_own' });
  assert.ok(sectionRank('solar_panels', 'Solar panels') < sectionRank('bos', 'Inverters'));
  assert.ok(sectionRank('bos', 'Inverters') < sectionRank('bos', 'Array mounting kits'));
  assert.ok(sectionRank('bos', 'Transformers') < sectionRank('bos', 'Grounding System'), 'a house title before one the house list does not have');
});

test('the header: kWp DC from the plant, kW AC from the inverters', () => {
  assert.deepEqual(proposalHeader(doc, res), { kwpDc: 3523.5, kwAc: 2970, ppnPct: 11 });
});

test('create = a diff against an empty proposal; sections in house order', () => {
  const diff = diffProposal(lines, {}, []);
  assert.equal(diff.changes.length, lines.length);
  assert.ok(diff.changes.every((c) => c.kind === 'add' && !c.wasDeleted));
  assert.equal(diff.before.sell, 0);
  assert.ok(Math.abs(diff.after.sell - res.totals.total) < 0.01);
  const plan = writePlan(diff, 'q1', [], [], {}, newId);
  assert.equal(plan.newSections[0].title, 'Solar panels');
  assert.equal(plan.newSections.at(-1)!.group_key, 'services');
  assert.deepEqual(plan.newSections.map((s) => s.sort_order), plan.newSections.map((_, i) => i));
  assert.equal(plan.inserts.length, lines.length);
  assert.equal(Object.keys(plan.links).length, lines.length);
  assert.ok(plan.inserts.every((r) => r.quote_id === 'q1' && r.qty_formula === ''));
});

test('update: an unchanged calculation changes nothing; a changed one changes only its lines', () => {
  n = 0;
  const p0 = writePlan(diffProposal(lines, {}, []), 'q1', [], [], {}, newId);
  let state = applyTo([], [], p0);
  let links = p0.links;
  const again = diffProposal(lines, links, state.items);
  assert.equal(again.changes.length, 0);
  assert.equal(again.same, lines.length);

  // The engineer adds a line by hand in the proposal and edits a BOM line's price.
  const hand: LiveItem = { item_id: 'hand1', section_id: state.sections[0].section_id, component_id: null, description: 'Customer-requested spare', brand: '', quantity: 2, unit: 'pcs', cost_price: 10, sell_price: 20, sort_order: 99 };
  const modId = links[lines[0].key];
  state.items = [...state.items.map((i) => (i.item_id === modId ? { ...i, sell_price: 1 } : i)), hand];

  // The calculation changes: one row more modules, one row dropped, one row new.
  const d2 = structuredClone(doc);
  d2.inverterGroups[0].count += 1;
  const dropped = d2.rows.find((r) => /Temporary site office/.test(r.description))!;
  d2.rows = d2.rows.filter((r) => r.id !== dropped.id);
  d2.rows.push({ id: 'new1', category: 'misc', description: 'Drone survey', unit: 'ls', qty: { mode: 'typed', value: 1 }, cost: 5_000_000, margin: 0.2, install: null, componentId: null, brand: '', remarks: '' });
  const r2 = computeBomCalc(d2);
  const l2 = proposalLines(d2, r2);
  const diff = diffProposal(l2, links, state.items);
  const kinds = (k: string) => diff.changes.filter((c) => c.kind === k);
  assert.ok(kinds('add').some((c) => c.kind === 'add' && c.line.description === 'Drone survey'));
  assert.ok(kinds('remove').some((c) => c.kind === 'remove' && c.key === lineKey.row(dropped.id)));
  const modChange = diff.changes.find((c) => c.kind === 'change' && c.itemId === modId);
  assert.ok(modChange && modChange.kind === 'change');
  assert.deepEqual(modChange.fields.map((f) => f.field).sort(), ['quantity', 'sell_price'], 'the engineer’s price is shown as overwritten, the new quantity too');
  assert.ok(!diff.changes.some((c) => (c.kind === 'change' || c.kind === 'remove') && c.itemId === 'hand1'), 'a hand-typed line is never touched');

  const plan = writePlan(diff, 'q1', state.sections, state.items, links, newId);
  assert.ok(plan.updates.find((u) => u.item_id === modId)!.patch.qty_formula === '', 'a new quantity clears a typed formula');
  assert.equal(plan.newSections.length, 0, 'Drone survey joins the existing Logistics section');
  state = applyTo(state.sections, state.items, plan);
  links = plan.links;
  assert.ok(state.items.some((i) => i.item_id === 'hand1'));
  const after = diffProposal(l2, links, state.items);
  assert.equal(after.changes.length, 0, 'applied, the proposal now matches the calculation');
  assert.ok(Math.abs(after.before.sell - sum(l2, 'sell')) < 0.01);
});

test('a BOM line deleted in the proposal comes back as an add, marked as deleted there', () => {
  n = 0;
  const p0 = writePlan(diffProposal(lines, {}, []), 'q1', [], [], {}, newId);
  const items = applyTo([], [], p0).items.filter((i) => i.item_id !== p0.links[lines[1].key]);
  const diff = diffProposal(lines, p0.links, items);
  assert.equal(diff.changes.length, 1);
  const c = diff.changes[0];
  assert.ok(c.kind === 'add' && c.wasDeleted && c.line.key === lines[1].key);
});

test('header changes: kWp, kW AC and PPN, merged into the specs', () => {
  const now = { status: 'draft', project_type: 'on_grid', ppn_pct: 11, system_specs: { kwp_dc: 3000, kw_ac: 2970, econ: { x: 1 } } };
  const diff = diffProposal([], {}, [], { now, want: proposalHeader(doc, res) });
  assert.deepEqual(diff.header, [{ field: 'kwp_dc', from: 3000, to: 3523.5 }]);
  assert.deepEqual(headerPatch(diff.header, now), { system_specs: { kwp_dc: 3523.5, kw_ac: 2970, econ: { x: 1 } } });
  const ppn = diffProposal([], {}, [], { now: { ...now, ppn_pct: 12, system_specs: { kwp_dc: 3523.5, kw_ac: 2970 } }, want: proposalHeader(doc, res) });
  assert.deepEqual(headerPatch(ppn.header, now), { ppn_pct: 11 });
});

test('quote numbers: a revision of a revision counts up', () => {
  assert.equal(nextRevisionNumber('Q-20261203-AB12'), 'Q-20261203-AB12-REV');
  assert.equal(nextRevisionNumber('Q-20261203-AB12-REV'), 'Q-20261203-AB12-REV2');
  assert.equal(nextRevisionNumber('Q-20261203-AB12-REV2'), 'Q-20261203-AB12-REV3');
  assert.match(newQuoteNumber('2026-12-03'), /^Q-20261203-[A-Z0-9]{1,4}$/);
});

test('linking an existing proposal matches lines only when the match is unique', async () => {
  const { matchExistingLines } = await import('./proposal.ts');
  const ls: ProposalLine[] = [
    { key: 'row:a', group: 'bos', section: 'Cable', description: 'Solar cable 6 mm²', brand: '', quantity: 1, unit: 'm', cost: 1, sell: 1, componentId: 'C1', note: '' },
    { key: 'row:b', group: 'bos', section: 'Cable', description: 'Solar cable 4 mm²', brand: '', quantity: 1, unit: 'm', cost: 1, sell: 1, componentId: null, note: '' },
    { key: 'row:c', group: 'bos', section: 'Cable', description: 'Gland', brand: '', quantity: 1, unit: 'pcs', cost: 1, sell: 1, componentId: 'C9', note: '' },
    { key: 'row:d', group: 'bos', section: 'Cable', description: 'Gland', brand: '', quantity: 1, unit: 'pcs', cost: 1, sell: 1, componentId: 'C9', note: '' },
  ];
  const it = (item_id: string, description: string, component_id: string | null, parent_item_id: string | null = null): LiveItem =>
    ({ item_id, section_id: 's', parent_item_id, component_id, description, brand: null, quantity: 1, unit: 'm', cost_price: 1, sell_price: 1, sort_order: 0 });
  const m = matchExistingLines(ls, [it('i1', 'PV cable', 'C1'), it('i2', '  solar CABLE 4 mm² ', null), it('i3', 'Gland', 'C9'), it('i4', 'Solar cable 4 mm²', null, 'i1')]);
  assert.deepEqual(m, { 'row:a': 'i1', 'row:b': 'i2' });   // C9 twice on the calculation side → not matched; the sub-line never
});

// ── Which lines differ from the BOM (owner, 2026-12-11: "note that it is changed from the original BoM") ──
test('a proposal just written from the BOM matches it line for line', () => {
  const plan = writePlan(diffProposal(lines, {}, []), 'q', [], [], {}, newId);
  const { items } = applyTo([], [], plan);
  const check = bomDeviations({ items: plan.links, written: writtenFor(lines, plan.links) }, items);
  assert.equal(check.fromBom.size, lines.length);
  assert.equal(check.changed.size, 0);
  assert.deepEqual(check.added, []);
  assert.deepEqual(check.removed, []);
});

test('a line edited in the proposal is noted with the BOM value and the new one; typed text counts as its number', () => {
  const plan = writePlan(diffProposal(lines, {}, []), 'q', [], [], {}, newId);
  const { items } = applyTo([], [], plan);
  const link = { items: plan.links, written: writtenFor(lines, plan.links) };
  const target = lines.find((l) => l.sell != null && l.quantity > 1)!;
  const id = plan.links[target.key];
  const edited = items.map((i) => i.item_id === id
    // The editor holds numbers as typed text; "1,234" style commas are read too.
    ? { ...i, quantity: String(target.quantity + 2), sell_price: String(target.sell), brand: 'Other brand' }
    : { ...i, quantity: String(i.quantity ?? ''), sell_price: i.sell_price == null ? '' : String(i.sell_price), cost_price: i.cost_price == null ? '' : String(i.cost_price) });
  const check = bomDeviations(link, edited);
  assert.deepEqual([...check.changed.keys()], [id], 'only the edited line, and an empty typed price equals a BOM line not priced yet');
  assert.deepEqual(check.changed.get(id)!.map((d) => [d.field, d.bom, d.now]), [
    ['brand', target.brand, 'Other brand'],
    ['quantity', target.quantity, target.quantity + 2],
  ]);
});

test('lines typed by hand, and BOM lines deleted in the proposal, are both listed', () => {
  const plan = writePlan(diffProposal(lines, {}, []), 'q', [], [], {}, newId);
  const { items } = applyTo([], [], plan);
  const gone = lines[0];
  const kept = items.filter((i) => i.item_id !== plan.links[gone.key]);
  const typed: LiveItem = { item_id: 'typed', section_id: kept[0].section_id, component_id: null, description: 'Extra scaffolding', brand: '', quantity: 1, unit: 'ls', cost_price: 5, sell_price: 6, sort_order: 99 };
  const check = bomDeviations({ items: plan.links, written: writtenFor(lines, plan.links) }, [...kept, typed]);
  assert.deepEqual(check.added, ['typed']);
  assert.deepEqual(check.removed.map((r) => [r.key, r.line?.description]), [[gone.key, gone.description]]);
  assert.equal(check.changed.size, 0);
});

test('after the BOM changes and Update runs, the new values are the reference — the note is about the proposal, not the BOM’s history', () => {
  const plan = writePlan(diffProposal(lines, {}, []), 'q', [], [], {}, newId);
  let { sections, items } = applyTo([], [], plan);
  const moved = lines.map((l, i) => i === 1 ? { ...l, quantity: l.quantity + 10 } : l);
  const plan2 = writePlan(diffProposal(moved, plan.links, items), 'q', sections, items, plan.links, newId);
  ({ sections, items } = applyTo(sections, items, plan2));
  assert.equal(bomDeviations({ items: plan2.links, written: writtenFor(moved, plan2.links) }, items).changed.size, 0);
  // Before the Update, the same proposal reads as different from the new BOM.
  const stale = bomDeviations({ items: plan.links, written: writtenFor(moved, plan.links) }, applyTo([], [], plan).items);
  assert.deepEqual([...stale.changed.keys()], [plan.links[lines[1].key]]);
});

test('a link to an existing proposal remembers the BOM values of the lines it matched', () => {
  const existing: LiveItem[] = [{ item_id: 'x1', section_id: 's', component_id: null, description: lines[0].description, brand: '', quantity: 999, unit: lines[0].unit, cost_price: lines[0].cost, sell_price: lines[0].sell, sort_order: 0 }];
  const links = matchExistingLines(lines, existing);
  const check = bomDeviations({ items: links, written: writtenFor(lines, links) }, existing);
  assert.deepEqual([...check.changed.keys()], ['x1']);
  assert.ok(check.changed.get('x1')!.some((d) => d.field === 'quantity' && d.now === 999));
});

test('an older link with no saved values compares with the fallback, and says nothing without one', () => {
  const plan = writePlan(diffProposal(lines, {}, []), 'q', [], [], {}, newId);
  const { items } = applyTo([], [], plan);
  const edited = items.map((i, n) => n === 0 ? { ...i, unit: 'set' } : i);
  assert.equal(bomDeviations({ items: plan.links }, edited, writtenFor(lines, plan.links)).changed.size, lines[0].unit === 'set' ? 0 : 1);
  assert.equal(bomDeviations({ items: plan.links }, edited).changed.size, 0);
});
