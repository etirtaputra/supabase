/**
 * specSimilarity — the find-similar score (owner, 2026-12-16).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_SPEC_FIELDS } from './specSchema.ts';
import {
  SIMILARITY_DIMS, similarity, rankSimilar, dimScore, simNumber, biggestGaps, MIN_COVERAGE, phaseClass,
} from './specSimilarity.ts';

test('every scored spec is a declared field of its category, or a known fallback', () => {
  for (const [cat, dims] of Object.entries(SIMILARITY_DIMS)) {
    const fields = new Set(CATEGORY_SPEC_FIELDS[cat as keyof typeof CATEGORY_SPEC_FIELDS] ?? []);
    for (const d of dims) assert.ok(fields.has(d.key), `${cat}.${d.key} is not declared`);
  }
});

test('the same model scores 100 %', () => {
  const s = { ups_topology: 'Online', rated_output_power_va: 3000, rated_output_power_w: 2700, phase: '1/1' };
  const r = similarity('ups', s, s);
  assert.equal(Math.round(r.score), 100);
  assert.equal(r.used, 4);
});

test('numbers fall in a straight line to 0 at the tolerance', () => {
  const d = { key: 'x', label: 'x', kind: 'number' as const, weight: 1, tol: 0.5 };
  assert.equal(dimScore(d, 1000, 1000), 1);
  assert.equal(dimScore(d, 1000, 750), 0.5);
  assert.equal(dimScore(d, 1000, 500), 0);
  assert.equal(dimScore(d, 1000, 100), 0);
});

test('a blank on either side is skipped, not counted as a miss', () => {
  const a = { ups_topology: 'Offline', rated_output_power_va: 1000 };
  const b = { ups_topology: 'Offline', rated_output_power_va: 1000, phase: '1/1' };
  const r = similarity('ups', a, b);
  assert.equal(Math.round(r.score), 100);
  assert.equal(r.used, 2);
  assert.ok(r.coverage < 1);
});

test('text: same words 100 %, shared words count part', () => {
  const d = { key: 't', label: 't', kind: 'text' as const, weight: 1 };
  assert.equal(dimScore(d, 'Online', 'online'), 1);
  assert.equal(dimScore(d, 'Offline', 'Online'), 0);
  assert.equal(dimScore(d, 'Online double conversion', 'Online'), 1 / 3);
});

test('older UPS spellings are read: ica_va, vendor_va', () => {
  const ours = { ica_va: 2300, ica_w: 1150, ups_topology: 'offline' };
  const theirs = { vendor_va: 2000, vendor_w: 1200, ups_topology: 'offline' };
  const r = similarity('ups', ours, theirs);
  assert.equal(r.used, 3);
  assert.ok(r.score > 70 && r.score < 100);
});

test('datasheet strings give their number', () => {
  assert.equal(simNumber('≤ 4'), 4);
  assert.equal(simNumber('160~250'), 250);
  assert.equal(simNumber('1,500'), 1500);
  assert.equal(simNumber('n/a'), null);
});

test('ranking: a thin 100 % sits below a solid 90 %', () => {
  const base = { battery_type: 'LiFePO4', nominal_voltage_v: 51.2, rated_capacity_ah: 100, energy_wh: 5120, mounting: 'Rack' };
  const thin = { id: 'thin', s: { battery_type: 'LiFePO4' } };
  const solid = { id: 'solid', s: { battery_type: 'LiFePO4', nominal_voltage_v: 51.2, rated_capacity_ah: 120, energy_wh: 6144, mounting: 'Rack' } };
  const far = { id: 'far', s: { battery_type: 'Lead-acid', nominal_voltage_v: 12, rated_capacity_ah: 7, energy_wh: 84, mounting: 'Floor' } };
  const r = rankSimilar('batteries', base, [thin, far, solid], (x) => x.s);
  assert.deepEqual(r.map((x) => x.item.id), ['solid', 'far', 'thin']);
  assert.ok(r[2].sim.coverage < MIN_COVERAGE);
});

test('switching a spec off drops it from the score', () => {
  const a = { ups_topology: 'Online', rated_output_power_va: 3000 };
  const b = { ups_topology: 'Offline', rated_output_power_va: 3000 };
  assert.ok(similarity('ups', a, b).score < 60);
  assert.equal(Math.round(similarity('ups', a, b, new Set(['ups_topology'])).score), 100);
});

test('biggest gaps name what pulls the score down', () => {
  const a = { ups_topology: 'Online', rated_output_power_va: 3000, phase: '1/1' };
  const b = { ups_topology: 'Offline', rated_output_power_va: 2900, phase: '1/1' };
  assert.equal(biggestGaps(similarity('ups', a, b))[0].label, 'Topology');
});

test('phase: read from how datasheets write it', () => {
  for (const v of ['1-phase in / 1-phase out', '1-phase', '230 L-N', '230 L/N/PE (datasheet: 220/230/240, L/N/PE)', 'single phase'])
    assert.equal(phaseClass(v), '1-phase', v);
  for (const v of ['3-phase', '400 3L+N', '400 3L/N/PE (datasheet: 220/380, 230/400)', '400 3W+(N)+PE', '800 3L+PE', 'Three phase'])
    assert.equal(phaseClass(v), '3-phase', v);
  assert.equal(phaseClass('1/1'), null);
});

test('phase scores all or nothing, and "differs on" shows the class', () => {
  const a = { system_type: 'Hybrid', rated_output_power_w: 6000, phase: '1-phase in / 1-phase out' };
  const same = similarity('inverter_charger', a, { ...a, phase: '1-phase' });
  assert.equal(Math.round(same.score), 100);
  const other = similarity('inverter_charger', a, { ...a, phase: '3-phase' });
  const p = other.parts.find((x) => x.key === 'phase');
  assert.equal(p?.score, 0);
  assert.equal(p?.a, '1-phase');
});

test('on-grid: phase from the AC voltage line, power from kVA when kW is blank', () => {
  const a = { rated_output_power_kw: 50, nominal_ac_voltage_vac: '400 3L+N', no_of_mppts: 4 };
  const b = { max_ac_apparent_power_kva: 50, nominal_ac_voltage_vac: '400 3L/N/PE (datasheet: 220/380)', no_of_mppts: 4 };
  const r = similarity('on_grid_inverter', a, b);
  assert.equal(r.used, 3);
  assert.equal(Math.round(r.score), 100);
  const single = similarity('on_grid_inverter', a, { ...a, nominal_ac_voltage_vac: '230 L-N' });
  assert.ok(single.score < 85);
});

test('solar categories score on enough specs to rank a full datasheet', () => {
  for (const cat of ['pv_module', 'on_grid_inverter', 'inverter_charger', 'solar_charge_controller'])
    assert.ok(SIMILARITY_DIMS[cat].length >= 8, cat);
});
