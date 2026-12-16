/**
 * Compare-table helpers for /specs. The first picked item is the reference;
 * every other cell is read against it, the way a side-by-side spec sheet is.
 *
 * Direction ("is more better?") is NOT known for most fields, so a change is
 * shown as up or down against the reference, never as better or worse.
 */
import { simNumber } from './specSimilarity.ts';
import { displaySpecValue, isAnswered } from './specFields.ts';

export type RowState = 'empty' | 'same' | 'differs';

/** empty: nobody answered · same: every answer reads the same · differs: anything else. */
export function rowState(values: unknown[]): RowState {
  const answered = values.filter(isAnswered).map(displaySpecValue);
  if (answered.length === 0) return 'empty';
  return answered.length === values.length && new Set(answered).size === 1 ? 'same' : 'differs';
}

/**
 * A plain number for the row's bar, or null. Only a value that IS a number
 * ("1000", 1000, "1000 W") gets a bar: a range or a list ("12/24 auto",
 * "-40 to 60") would draw a bar for one end of it and mislead.
 */
export function barNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/,/g, '');
  if (!/^[≤≥<>~]?\s*-?\d+(\.\d+)?\s*[a-zA-Z%°]*$/.test(s)) return null;
  return simNumber(s);
}

/** Bar widths 0..1 for one row, against the row's largest |value|; null where no bar. */
export function rowBars(values: unknown[]): (number | null)[] {
  const nums = values.map(barNumber);
  const withNum = nums.filter((n): n is number => n !== null);
  if (withNum.length < 2) return values.map(() => null);
  const max = Math.max(...withNum.map(Math.abs));
  return nums.map((n) => (n === null || max === 0 ? null : Math.abs(n) / max));
}

/**
 * Change against the reference, as a share: 0.25 is 25 % more. null when
 * either side is not a plain number, or the reference is 0.
 */
export function deltaVsRef(ref: unknown, v: unknown): number | null {
  const a = barNumber(ref), b = barNumber(v);
  if (a === null || b === null || a === 0) return null;
  return (b - a) / Math.abs(a);
}

/** How a cell reads against the reference cell. */
export type CellVsRef = 'ref' | 'blank' | 'same' | 'other';
export function cellVsRef(isRef: boolean, ref: unknown, v: unknown): CellVsRef {
  if (isRef) return 'ref';
  if (!isAnswered(v)) return 'blank';
  return isAnswered(ref) && displaySpecValue(ref) === displaySpecValue(v) ? 'same' : 'other';
}

/** "+25%", "−8%", "0%" — whole percent, a real minus sign. */
export const fmtDelta = (d: number): string => {
  const p = Math.round(d * 100);
  return p > 0 ? `+${p}%` : p < 0 ? `−${Math.abs(p)}%` : '0%';
};

/** Colour band for a 0..100 match score, shared by Compare and Find similar. */
export const matchTone = (pct: number): 'high' | 'mid' | 'low' =>
  pct >= 85 ? 'high' : pct >= 65 ? 'mid' : 'low';

/** Colour band for one spec's 0..1 likeness. */
export const partTone = (s: number): 'high' | 'mid' | 'low' =>
  s >= 0.95 ? 'high' : s >= 0.7 ? 'mid' : 'low';
