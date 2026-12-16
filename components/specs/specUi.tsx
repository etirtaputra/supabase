/**
 * Small shared pieces of the Tech Specs screens (app/specs): the price format,
 * the competitor tag, and the one colour language for "how close".
 */
import { fmtInt } from '@/lib/formatters';

export const fmtPrice = (n: number, cur: string) =>
  cur === 'IDR' ? `Rp ${fmtInt(n)}` : `${cur} ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** Marks a competitor's model wherever it sits beside ours. */
export function KindTag() {
  return (
    <span className="mr-1.5 align-middle inline-block px-1.5 py-px rounded border border-sky-500/40 bg-sky-500/10 text-sky-300 text-[9.5px] font-semibold uppercase tracking-wide">
      Competitor
    </span>
  );
}

export const TONE_TEXT = { high: 'text-emerald-300', mid: 'text-amber-200', low: 'text-slate-400' } as const;
export const TONE_BADGE = {
  high: 'bg-emerald-500/15 text-emerald-300', mid: 'bg-amber-500/15 text-amber-200', low: 'bg-slate-700/60 text-slate-300',
} as const;
export const TONE_CHIP = {
  high: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  mid: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  low: 'border-red-500/30 bg-red-500/10 text-red-200',
} as const;

export interface PriceSeen { n: number; cur: string; where: string | null }

/** One item as the Compare and Find similar views need it. */
export interface SpecItem {
  id: string;
  kind: 'ours' | 'market';
  name: string;
  /** Raw specifications, for similarity (it reads older spellings too). */
  specs: Record<string, unknown> | null;
  /** Specifications as the form shows them: old spellings folded in. */
  view: Record<string, unknown>;
  price: PriceSeen | null;
}

export type T = (en: string) => string;
export type TF = (en: string, vars: Record<string, string | number>) => string;
