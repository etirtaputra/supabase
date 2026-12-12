/**
 * Duplicate a line of the BoM Calculator (owner, 2026-12-12: "duplicate rows
 * … so engineers dont need to retype"). The copy goes right under the
 * original with a new id and keeps every value: catalogue link, brand,
 * remarks, margin, install, a BOM row's link mode. A copy is a new line, so
 * a BOM row's "checked against the drawings" mark does not come with it.
 *
 * Pure functions, no I/O.
 */
import type { BomRow } from './bom.ts';
import type { TrayRun } from './raceway.ts';

/** The list with a copy of item `id` put right after it. No such item: the list unchanged. */
export function dupAfter<T extends { id: string }>(list: T[], id: string, copy: (x: T) => T): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return list;
  return [...list.slice(0, i + 1), copy(list[i]), ...list.slice(i + 1)];
}

/** A BOM row's copy: same values and link, new id, not yet checked against the drawings. */
export function copyBomRow(r: BomRow, id: string): BomRow {
  const { confirmed: _c, ...rest } = r;
  return { ...rest, id };
}

/** A tray run's copy: its cables come along, each with a new id. */
export function copyTray(t: TrayRun, newId: (p: string) => string): TrayRun {
  return { ...t, id: newId('t'), cables: t.cables.map((c) => ({ ...c, id: newId('c'), source: { ...c.source } })) };
}

/**
 * Rows priced from an item (works or O&M) carry its cost key. Copying the
 * item copies those rows too, right under them, keyed to the new item, so the
 * copy is never left unpriced.
 */
export function dupLinkedRows(rows: BomRow[], oldKey: string, newKey: string, newRowId: () => string): BomRow[] {
  const out: BomRow[] = [];
  for (const r of rows) {
    out.push(r);
    if (r.costKey === oldKey) out.push({ ...copyBomRow(r, newRowId()), costKey: newKey });
  }
  return out;
}
