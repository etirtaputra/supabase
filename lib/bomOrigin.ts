/**
 * Which EPC proposals were made from a BOM calculation (owner, 2026-12-11:
 * "just tag and filter"). No column of its own: a proposal is BOM-based when
 * a calculation in 10.6_bom_calcs links to it (project_quote_id), the link
 * the BOM Calculator writes on Create / Update / Link. Both tables are read
 * under can_view_epc(), so whoever sees the proposal sees the tag.
 *
 * The reads are here; the comparison of lines with the BOM is pure, in
 * lib/bomCalc/proposal.ts bomDeviations.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BomCalcDoc } from './bomCalc/index.ts';
import type { ProposalLink, WrittenLine } from './bomCalc/proposal.ts';

export interface BomSource { calcId: string; title: string }

/** The proposals list filter: everything, only BOM-based, or only the others. */
export type BomFilter = '' | 'bom' | 'manual';

/** quote_id → the calculations linked to it (newest first), from rows of 10.6_bom_calcs. */
export function sourcesByQuote(rows: { calc_id: string; title: string | null; project_quote_id: string | null }[]): Map<string, BomSource[]> {
  const out = new Map<string, BomSource[]>();
  for (const r of rows) {
    if (!r.project_quote_id) continue;
    out.set(r.project_quote_id, [...(out.get(r.project_quote_id) ?? []), { calcId: r.calc_id, title: (r.title ?? '').trim() || 'Untitled calculation' }]);
  }
  return out;
}

export function matchesBomFilter(filter: BomFilter, quoteId: string, sources: Map<string, BomSource[]>): boolean {
  if (filter === 'bom') return sources.has(quoteId);
  if (filter === 'manual') return !sources.has(quoteId);
  return true;
}

export async function fetchBomSources(supabase: SupabaseClient): Promise<Map<string, BomSource[]>> {
  const { data, error } = await supabase.from('10.6_bom_calcs')
    .select('calc_id, title, project_quote_id').not('project_quote_id', 'is', null)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return sourcesByQuote((data ?? []) as { calc_id: string; title: string | null; project_quote_id: string | null }[]);
}

export interface BomOrigin extends BomSource {
  /** The link the calculation keeps (which line came from which row, and what the BOM wrote). Null when it points elsewhere. */
  link: ProposalLink | null;
  /** For a link saved before `written` existed: the calculation's lines now. */
  fallback?: Record<string, WrittenLine>;
  /** Other calculations that also link to this proposal. */
  others: BomSource[];
}

/** The calculation behind one proposal, newest first when there are several. Null when it has none. */
export async function fetchBomOrigin(supabase: SupabaseClient, quoteId: string): Promise<BomOrigin | null> {
  const { data, error } = await supabase.from('10.6_bom_calcs')
    .select('calc_id, title, doc').eq('project_quote_id', quoteId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as { calc_id: string; title: string | null; doc: BomCalcDoc }[];
  if (!rows.length) return null;
  const top = rows.find((r) => r.doc?.proposal?.quoteId === quoteId) ?? rows[0];
  const link: ProposalLink | null = top.doc?.proposal?.quoteId === quoteId ? top.doc.proposal : null;
  let fallback: Record<string, WrittenLine> | undefined;
  if (link && !link.written && Object.keys(link.items ?? {}).length) {
    // Only for older links: load the calculation engine on demand.
    const [{ computeBomCalc }, { proposalLines, writtenFor }] = await Promise.all([
      import('./bomCalc/index.ts'), import('./bomCalc/proposal.ts'),
    ]);
    try { fallback = writtenFor(proposalLines(top.doc, computeBomCalc(top.doc)), link.items); } catch { fallback = undefined; }
  }
  const src = (r: { calc_id: string; title: string | null }): BomSource => ({ calcId: r.calc_id, title: (r.title ?? '').trim() || 'Untitled calculation' });
  return { ...src(top), link, fallback, others: rows.filter((r) => r !== top).map(src) };
}
