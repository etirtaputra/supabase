/**
 * The red or amber marks a field with an open problem carries on the BoM page,
 * and the light tint on the row that holds it (owner, 2026-12-15).
 *
 * The tint goes on the nearest table row, or else the nearest small box marked
 * `data-issue-box` (an inverter group, an AC segment, a tray run, a mounting set),
 * never the whole card (owner, 2026-12-15: "is it possible to just focus on the
 * specific row?"). A field in neither keeps only its own ring.
 *
 * The page runs `applyIssueMarks` after every render with the problems as they
 * are now, so the marks follow the figures: a fixed problem loses its mark and
 * its tint, a problem that changes level changes colour, and a problem that
 * comes back is marked again. A box takes the worst level inside it, so red wins
 * over amber.
 */

export type IssueMarkLevel = 'error' | 'warn';

/** The part of a DOM element the marks use, so tests can pass a plain object. */
export interface MarkEl {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  closest(selector: string): MarkEl | null;
}

export const FIELD_ATTR = 'data-issue-level';
export const BOX_ATTR = 'data-issue-box-level';
export const BOX_SELECTOR = 'tr, [data-issue-box]';

/** The worst level of a list of problems. */
export function worstLevel(levels: Iterable<IssueMarkLevel>): IssueMarkLevel {
  for (const l of levels) if (l === 'error') return 'error';
  return 'warn';
}

/** Set the marks for this render and clear the ones from the last render that no longer hold.
 *  `fields` maps each field with an open problem to its worst level. Returns the marked
 *  fields and boxes, to pass back in as `prev` next time. */
export function applyIssueMarks<E extends MarkEl>(
  fields: Map<E, IssueMarkLevel>,
  prev: { fields: Iterable<E>; boxes: Iterable<E> },
): { fields: Set<E>; boxes: Set<E> } {
  for (const el of prev.fields) if (!fields.has(el)) el.removeAttribute(FIELD_ATTR);
  const boxes = new Map<E, IssueMarkLevel>();
  for (const [el, lvl] of fields) {
    if (el.getAttribute(FIELD_ATTR) !== lvl) el.setAttribute(FIELD_ATTR, lvl);
    const box = el.closest(BOX_SELECTOR) as E | null;
    if (box && boxes.get(box) !== 'error') boxes.set(box, lvl);
  }
  for (const box of prev.boxes) if (!boxes.has(box)) box.removeAttribute(BOX_ATTR);
  for (const [box, lvl] of boxes) if (box.getAttribute(BOX_ATTR) !== lvl) box.setAttribute(BOX_ATTR, lvl);
  return { fields: new Set(fields.keys()), boxes: new Set(boxes.keys()) };
}
