import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowState, barNumber, rowBars, deltaVsRef, cellVsRef, fmtDelta, matchTone, partTone } from './specCompare.ts';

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
