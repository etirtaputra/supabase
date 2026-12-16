import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rowState, barNumber, rowBars, deltaVsRef, cellVsRef, fmtDelta, matchTone, partTone, betterOf, rankNumber, bestCells, betterThan, isSizeField,
} from './specCompare.ts';

test('rowState: empty, same, differs', () => {
  assert.equal(rowState([null, '', undefined]), 'empty');
  assert.equal(rowState(['IP68', 'IP68']), 'same');
  assert.equal(rowState(['IP68', 'IP67']), 'differs');
  // One blank beside an answer is a difference worth seeing.
  assert.equal(rowState(['IP68', null]), 'differs');
});

test('barNumber: plain numbers only, not ranges or lists', () => {
  assert.equal(barNumber(1000), 1000);
  assert.equal(barNumber('1,000 W'), 1000);
  assert.equal(barNumber('≤13'), 13);
  assert.equal(barNumber('12/24 auto'), null);
  assert.equal(barNumber('-40 to 60'), null);
  assert.equal(barNumber('130W/12V; 260W/24V'), null);
  assert.equal(barNumber(null), null);
});

test('rowBars: scaled to the largest; no bars with fewer than two numbers', () => {
  assert.deepEqual(rowBars([10, 20, null]), [0.5, 1, null]);
  assert.deepEqual(rowBars([10, 'IP68']), [null, null]);
});

test('deltaVsRef and fmtDelta', () => {
  assert.equal(deltaVsRef(20, 30), 0.5);
  assert.equal(deltaVsRef(0, 30), null);
  assert.equal(deltaVsRef('12/24', 24), null);
  assert.equal(fmtDelta(0.5), '+50%');
  assert.equal(fmtDelta(-0.084), '−8%');
  assert.equal(fmtDelta(0.001), '0%');
});

test('cellVsRef', () => {
  assert.equal(cellVsRef(true, 'a', 'a'), 'ref');
  assert.equal(cellVsRef(false, 'a', null), 'blank');
  assert.equal(cellVsRef(false, 'IP68', 'IP68'), 'same');
  assert.equal(cellVsRef(false, 'IP68', 'IP67'), 'other');
  assert.equal(cellVsRef(false, null, 'IP67'), 'other');
});

test('tones', () => {
  assert.equal(matchTone(90), 'high');
  assert.equal(matchTone(70), 'mid');
  assert.equal(matchTone(40), 'low');
  assert.equal(partTone(1), 'high');
  assert.equal(partTone(0.8), 'mid');
  assert.equal(partTone(0.2), 'low');
});


test('betterOf: known directions, none for plain voltages and sizes', () => {
  assert.equal(betterOf('max_efficiency_percent'), 'higher');
  assert.equal(betterOf('self_consumption_ma'), 'lower');
  assert.equal(betterOf('nominal_voltage_v'), null);
  assert.equal(betterOf('dimensions_mm'), null);
});

test('rankNumber: IP digits and coefficient size', () => {
  assert.equal(rankNumber('ip_rating', 'IP65'), 65);
  assert.equal(rankNumber('ip_rating', 'none'), null);
  assert.equal(rankNumber('temp_coeff_pmax_percent_per_c', -0.29), 0.29);
  assert.equal(rankNumber('weight_kg', '1.2'), 1.2);
});

test('bestCells: picks the better end, skips ties and unranked rows', () => {
  assert.deepEqual(bestCells('max_efficiency_percent', [98.6, 97.9, null]), [true, false, false]);
  assert.deepEqual(bestCells('weight_kg', [1.2, 0.74, 0.74]), [false, true, true]);
  assert.deepEqual(bestCells('ip_rating', ['IP68', 'IP67']), [true, false]);
  assert.deepEqual(bestCells('temp_coeff_pmax_percent_per_c', [-0.35, -0.29]), [false, true]);
  assert.deepEqual(bestCells('weight_kg', [1, 1]), [false, false]);
  assert.deepEqual(bestCells('nominal_voltage_v', [12, 48]), [false, false]);
  assert.deepEqual(bestCells('weight_kg', [1, null]), [false, false]);
});

test('betterThan reads the direction of the field', () => {
  assert.equal(betterThan('efficiency_ac_mode_percent', 90, 94), 'better');
  assert.equal(betterThan('weight_kg', 20, 25), 'worse');
  assert.equal(betterThan('nominal_output_voltage_vac', 220, 230), null);
  assert.equal(betterThan('weight_kg', 20, 20), null);
  assert.equal(betterThan('ip_rating', 'IP20', 'IP65'), 'better');
});

test('bestCells: values within 2% tie; percentages and IP steps do not', () => {
  assert.deepEqual(bestCells('weight_kg', [1.2, 1.18, 1.18]), [false, false, false]);
  assert.deepEqual(bestCells('rated_discharge_current_a', [20, 6.6, 6.6]), [true, false, false]);
  assert.deepEqual(bestCells('ip_rating', ['IP68', 'IP67', 'IP68']), [true, false, true]);
  assert.equal(betterThan('weight_kg', 1.2, 1.18), null);
  assert.equal(isSizeField('rated_output_power_va'), true);
});
