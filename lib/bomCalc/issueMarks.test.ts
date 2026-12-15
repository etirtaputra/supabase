/**
 * The tint on a BoM card follows the live problems (owner, 2026-12-15: "make sure
 * the tint goes away once fixed, or goes back to the correct tint color if the
 * figure changes again").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyIssueMarks, worstLevel, BOX_ATTR, FIELD_ATTR, type IssueMarkLevel, type MarkEl } from './issueMarks.ts';

/** A stand-in for a DOM element: attributes plus a parent for closest(). */
class El implements MarkEl {
  attrs = new Map<string, string>();
  name: string;
  parent: El | null;
  row: boolean;
  constructor(name: string, parent: El | null = null, kind: 'box' | 'row' | null = null) {
    this.name = name; this.parent = parent; this.row = kind === 'row';
    if (kind === 'box') this.attrs.set('data-issue-box', '');
  }
  getAttribute(n: string) { return this.attrs.get(n) ?? null; }
  setAttribute(n: string, v: string) { this.attrs.set(n, v); }
  removeAttribute(n: string) { this.attrs.delete(n); }
  closest(sel: string): El | null {
    assert.equal(sel, 'tr, [data-issue-box]');
    if (this.row || this.attrs.has('data-issue-box')) return this;
    return this.parent ? this.parent.closest(sel) : null;
  }
}

function page() {
  // A card is never a box: only rows and small boxes take the tint.
  const card = new El('card');
  const group = new El('inverter group', card, 'box');
  const a = new El('field a', group);
  const b = new El('field b', group);
  const c = new El('field c', card);
  const row = new El('roof row', card, 'row');
  const d = new El('field d', row);
  const loose = new El('field outside any box');
  return { card, group, a, b, c, row, d, loose };
}

/** Run the page's marks over several renders, keeping state as the page does. */
function renders() {
  let prev = { fields: new Set<El>(), boxes: new Set<El>() };
  return (fields: [El, IssueMarkLevel][]) => { prev = applyIssueMarks(new Map(fields), prev); };
}

test('a field with a problem marks itself and tints the nearest box only', () => {
  const p = page(); const run = renders();
  run([[p.a, 'warn']]);
  assert.equal(p.a.getAttribute(FIELD_ATTR), 'warn');
  assert.equal(p.group.getAttribute(BOX_ATTR), 'warn');
  assert.equal(p.card.getAttribute(BOX_ATTR), null);
});

test('a field in a table row tints that row only, not the card', () => {
  const p = page(); const run = renders();
  run([[p.d, 'error']]);
  assert.equal(p.d.getAttribute(FIELD_ATTR), 'error');
  assert.equal(p.row.getAttribute(BOX_ATTR), 'error');
  assert.equal(p.card.getAttribute(BOX_ATTR), null);
  assert.equal(p.group.getAttribute(BOX_ATTR), null);
});

test('a field straight in a card keeps its ring and tints nothing', () => {
  const p = page(); const run = renders();
  run([[p.c, 'warn']]);
  assert.equal(p.c.getAttribute(FIELD_ATTR), 'warn');
  assert.equal(p.card.getAttribute(BOX_ATTR), null);
});

test('the tint goes away once the problem is fixed', () => {
  const p = page(); const run = renders();
  run([[p.a, 'error'], [p.d, 'warn']]);
  run([[p.d, 'warn']]);
  assert.equal(p.a.getAttribute(FIELD_ATTR), null);
  assert.equal(p.group.getAttribute(BOX_ATTR), null);
  assert.equal(p.row.getAttribute(BOX_ATTR), 'warn');
  run([]);
  for (const e of Object.values(p)) { assert.equal(e.getAttribute(FIELD_ATTR), null, e.name); assert.equal(e.getAttribute(BOX_ATTR), null, e.name); }
});

test('the tint changes colour when the figure changes, and comes back if the problem does', () => {
  const p = page(); const run = renders();
  run([[p.a, 'warn']]);
  run([[p.a, 'error']]);
  assert.equal(p.group.getAttribute(BOX_ATTR), 'error');
  run([[p.a, 'warn']]);
  assert.equal(p.group.getAttribute(BOX_ATTR), 'warn');
  assert.equal(p.a.getAttribute(FIELD_ATTR), 'warn');
  run([]);
  run([[p.a, 'error']]);
  assert.equal(p.group.getAttribute(BOX_ATTR), 'error');
});

test('red wins when one box holds a To fix and a To check, in either order', () => {
  for (const order of [[['a', 'error'], ['b', 'warn']], [['a', 'warn'], ['b', 'error']]] as const) {
    const p = page(); const run = renders();
    run(order.map(([k, l]) => [p[k], l]));
    assert.equal(p.group.getAttribute(BOX_ATTR), 'error');
    assert.equal(p.a.getAttribute(FIELD_ATTR), order[0][1]);
    assert.equal(p.b.getAttribute(FIELD_ATTR), order[1][1]);
  }
  const p = page(); const run = renders();
  run([[p.a, 'error'], [p.b, 'warn']]);
  run([[p.b, 'warn']]);
  assert.equal(p.group.getAttribute(BOX_ATTR), 'warn', 'fixing the red one leaves amber');
});

test('a field outside any box still gets its edge', () => {
  const p = page(); const run = renders();
  run([[p.loose, 'error']]);
  assert.equal(p.loose.getAttribute(FIELD_ATTR), 'error');
});

test('worstLevel picks red over amber', () => {
  assert.equal(worstLevel(['warn', 'error', 'warn']), 'error');
  assert.equal(worstLevel(['warn']), 'warn');
});
