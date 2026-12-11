/**
 * The reads and writes behind "Create proposal" / "Update proposal" on a BOM
 * calculation (the rules are in lib/bomCalc/proposal.ts, pure and tested).
 *
 * Writes only 10.0 / 10.1 / 10.2 through the signed-in user's own client, so
 * the proposals' RLS decides: can_edit_quote() refuses a locked proposal for
 * everyone but the owner, and the BOM Calculator never even asks. A sent,
 * won or lost proposal is updated by copying it into a new draft revision
 * first, the way Duplicate › Revision does on the proposals list.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BomCalcDoc, BomCalcResult } from './bomCalc/index.ts';
import {
  proposalLines, proposalHeader, diffProposal, writePlan, headerPatch, matchExistingLines, writtenFor,
  type LiveHeader, type LiveItem, type LiveSection, type ProposalDiff, type ProposalLink,
} from './bomCalc/proposal.ts';
import { isProposalLocked } from './lifecycles.ts';
import { composeDescription, specsForType, type ProjectType, type SystemSpecs } from './projectSpec.ts';
import { newQuoteNumber, nextRevisionNumber } from './quoteNumbers.ts';

export interface LiveProposal {
  header: LiveHeader & Record<string, unknown> & { quote_id: string; quote_number: string; archived_at?: string | null };
  sections: (LiveSection & Record<string, unknown>)[];
  items: (LiveItem & Record<string, unknown>)[];
}

export interface UpdatePreview {
  live: LiveProposal;
  diff: ProposalDiff;
  /** Sent, won or lost: the update goes into a new revision. */
  locked: boolean;
  /** The number the revision would get. */
  revisionNumber: string | null;
}

const today = () => new Date().toISOString().slice(0, 10);

export async function loadProposal(supabase: SupabaseClient, quoteId: string): Promise<LiveProposal | null> {
  const [q, s, i] = await Promise.all([
    supabase.from('10.0_project_quotes').select('*').eq('quote_id', quoteId).maybeSingle(),
    supabase.from('10.1_quote_sections').select('*').eq('quote_id', quoteId).order('sort_order'),
    supabase.from('10.2_quote_items').select('*').eq('quote_id', quoteId).order('sort_order'),
  ]);
  if (q.error) throw q.error;
  if (s.error) throw s.error;
  if (i.error) throw i.error;
  if (!q.data) return null;
  return { header: q.data as LiveProposal['header'], sections: (s.data ?? []) as LiveProposal['sections'], items: (i.data ?? []) as LiveProposal['items'] };
}

export async function previewUpdate(supabase: SupabaseClient, doc: BomCalcDoc, res: BomCalcResult, link: ProposalLink): Promise<UpdatePreview | null> {
  const live = await loadProposal(supabase, link.quoteId);
  if (!live) return null;
  const diff = diffProposal(proposalLines(doc, res), link.items, live.items, { now: live.header, want: proposalHeader(doc, res) });
  const locked = isProposalLocked(live.header.status);
  return { live, diff, locked, revisionNumber: locked ? nextRevisionNumber(live.header.quote_number) : null };
}

/** Run writes a few at a time — one request per changed line, never hundreds at once. */
async function inBatches<T>(xs: T[], size: number, fn: (x: T) => PromiseLike<{ error: { message: string } | null }>) {
  for (let i = 0; i < xs.length; i += size) {
    const out = await Promise.all(xs.slice(i, i + size).map(fn));
    const bad = out.find((r) => r.error);
    if (bad?.error) throw new Error(bad.error.message);
  }
}

const strip = <T extends Record<string, unknown>>(row: T, ...keys: string[]) => {
  const out: Record<string, unknown> = { ...row };
  for (const k of keys) delete out[k];
  return out;
};

/**
 * Copy a proposal into a new draft revision (number -REV, -REV2…, dated
 * today) with every section and line, hand-typed ones included. Returns the
 * copy as a LiveProposal and the old → new line ids.
 */
async function copyAsRevision(supabase: SupabaseClient, live: LiveProposal): Promise<{ copy: LiveProposal; itemIds: Map<string, string> }> {
  const src = live.header;
  const quote_id = crypto.randomUUID();
  const header: Record<string, unknown> = {
    ...strip(src, 'quote_id', 'created_at', 'updated_at', 'sent_at', 'archived_at', 'archived_by_email', 'created_by_email', 'updated_by_email'),
    quote_id, quote_number: nextRevisionNumber(src.quote_number), quote_date: today(), status: 'draft',
  };
  const { error: qErr } = await supabase.from('10.0_project_quotes').insert(header);
  if (qErr) throw qErr;
  const secIds = new Map(live.sections.map((s) => [s.section_id, crypto.randomUUID()]));
  const sections = live.sections.map((s) => ({ ...strip(s, 'created_at'), section_id: secIds.get(s.section_id)!, quote_id })) as unknown as LiveProposal['sections'];
  if (sections.length) {
    const { error } = await supabase.from('10.1_quote_sections').insert(sections);
    if (error) throw error;
  }
  const itemIds = new Map(live.items.map((i) => [i.item_id, crypto.randomUUID()]));
  // Parents before their sub-lines, so the self-reference is satisfied in one batch.
  const items = [...live.items].sort((a, b) => Number(!!a.parent_item_id) - Number(!!b.parent_item_id)).map((i) => ({
    ...strip(i, 'created_at'), item_id: itemIds.get(i.item_id)!, quote_id, section_id: secIds.get(i.section_id)!,
    parent_item_id: i.parent_item_id ? itemIds.get(i.parent_item_id) ?? null : null,
  })) as unknown as LiveProposal['items'];
  if (items.length) {
    const { error } = await supabase.from('10.2_quote_items').insert(items);
    if (error) throw error;
  }
  return { copy: { header: { ...live.header, ...header } as LiveProposal['header'], sections, items }, itemIds };
}

export interface WriteResult { link: ProposalLink; revisedFrom: string | null }

/**
 * Apply an update the user has seen (preview) to the proposal, or to a new
 * revision of it when it is locked. The diff is recomputed against what is
 * written, so the plan always matches the proposal it lands in.
 */
export async function applyUpdate(supabase: SupabaseClient, doc: BomCalcDoc, res: BomCalcResult, link: ProposalLink, preview: UpdatePreview, by: string): Promise<WriteResult> {
  let live = preview.live;
  let links = link.items;
  let revisedFrom: string | null = null;
  if (preview.locked) {
    const { copy, itemIds } = await copyAsRevision(supabase, live);
    revisedFrom = live.header.quote_number;
    live = copy;
    links = Object.fromEntries(Object.entries(links).flatMap(([k, id]) => (itemIds.has(id) ? [[k, itemIds.get(id)!]] : [])));
  }
  const quoteId = live.header.quote_id;
  const lines = proposalLines(doc, res);
  const diff = diffProposal(lines, links, live.items, { now: live.header, want: proposalHeader(doc, res) });
  const plan = writePlan(diff, quoteId, live.sections, live.items, links, () => crypto.randomUUID());

  if (plan.newSections.length) {
    const { error } = await supabase.from('10.1_quote_sections').insert(plan.newSections.map((s) => ({ ...s, quote_id: quoteId })));
    if (error) throw error;
  }
  if (plan.inserts.length) {
    const { error } = await supabase.from('10.2_quote_items').insert(plan.inserts);
    if (error) throw error;
  }
  await inBatches(plan.updates, 8, (u) => supabase.from('10.2_quote_items').update(u.patch).eq('item_id', u.item_id));
  if (plan.deletes.length) {
    const { error } = await supabase.from('10.2_quote_items').delete().in('item_id', plan.deletes);
    if (error) throw error;
  }
  const hp: Record<string, unknown> = headerPatch(diff.header, live.header);
  if (hp.system_specs && live.header.project_type && live.header.project_type !== 'custom') {
    hp.project_description = composeDescription(live.header.project_type as ProjectType, hp.system_specs as SystemSpecs, String(live.header.location ?? ''));
  }
  // Every write also bumps updated_at, as the editor's save does (the 60-day shelf clock reads it).
  const { error: hErr } = await supabase.from('10.0_project_quotes').update({ ...hp, updated_at: new Date().toISOString() }).eq('quote_id', quoteId);
  if (hErr) throw hErr;
  return {
    link: { quoteId, quoteNumber: live.header.quote_number, at: new Date().toISOString(), by, items: plan.links, written: writtenFor(lines, plan.links) },
    revisedFrom,
  };
}

/** A new draft proposal from the calculation: header, the sections it needs, one line per priced row. */
export async function createProposal(supabase: SupabaseClient, doc: BomCalcDoc, res: BomCalcResult, by: string): Promise<WriteResult> {
  const hdr = proposalHeader(doc, res);
  const specs = specsForType('on_grid', { kwp_dc: hdr.kwpDc || null, kw_ac: hdr.kwAc || null });
  const location = doc.project.location?.trim() ?? '';
  const quote_id = crypto.randomUUID();
  const quote_number = newQuoteNumber(today());
  const { error: qErr } = await supabase.from('10.0_project_quotes').insert({
    quote_id, quote_number, quote_date: today(), status: 'draft',
    customer_name: doc.project.customer?.trim() ?? '', location,
    project_type: 'on_grid', system_specs: specs,
    project_description: composeDescription('on_grid', specs, location),
    ppn_pct: hdr.ppnPct,
  });
  if (qErr) throw qErr;
  const lines = proposalLines(doc, res);
  const plan = writePlan(diffProposal(lines, {}, []), quote_id, [], [], {}, () => crypto.randomUUID());
  if (plan.newSections.length) {
    const { error } = await supabase.from('10.1_quote_sections').insert(plan.newSections.map((s) => ({ ...s, quote_id })));
    if (error) throw new Error(`${quote_number} was created, but its sections were not: ${error.message}`);
  }
  if (plan.inserts.length) {
    const { error } = await supabase.from('10.2_quote_items').insert(plan.inserts);
    if (error) throw new Error(`${quote_number} was created, but its lines were not: ${error.message}`);
  }
  return { link: { quoteId: quote_id, quoteNumber: quote_number, at: new Date().toISOString(), by, items: plan.links, written: writtenFor(lines, plan.links) }, revisedFrom: null };
}

// ── Link to a proposal that already exists ──────────────────────────────────
export interface ExistingCandidate {
  quote_id: string; quote_number: string; customer_name: string; status: string; quote_date: string;
  /** Other calculations already linked to it (title), so a second link is seen. */
  linkedFrom: string[];
}

/** Proposals whose number or customer contains the text, newest first. Archived ones are left out. */
export async function findProposals(supabase: SupabaseClient, text: string, calcId: string): Promise<ExistingCandidate[]> {
  const q = text.trim().replace(/[%,()]/g, ' ').trim();
  if (q.length < 2) return [];
  const { data, error } = await supabase.from('10.0_project_quotes')
    .select('quote_id, quote_number, customer_name, status, quote_date, archived_at')
    .or(`quote_number.ilike.%${q}%,customer_name.ilike.%${q}%`)
    .is('archived_at', null)
    .order('quote_date', { ascending: false }).limit(12);
  if (error) throw error;
  const rows = (data ?? []) as (Omit<ExistingCandidate, 'linkedFrom'> & { archived_at: string | null })[];
  const ids = rows.map((r) => r.quote_id);
  const linked = new Map<string, string[]>();
  if (ids.length) {
    const { data: calcs } = await supabase.from('10.6_bom_calcs').select('calc_id, title, project_quote_id').in('project_quote_id', ids);
    for (const c of (calcs ?? []) as { calc_id: string; title: string | null; project_quote_id: string }[]) {
      if (c.calc_id === calcId) continue;
      linked.set(c.project_quote_id, [...(linked.get(c.project_quote_id) ?? []), c.title || 'Untitled calculation']);
    }
  }
  return rows.map((r) => ({ quote_id: r.quote_id, quote_number: r.quote_number, customer_name: r.customer_name, status: r.status, quote_date: r.quote_date, linkedFrom: linked.get(r.quote_id) ?? [] }));
}

/**
 * Link the calculation to an existing proposal WITHOUT writing to it: the
 * lines that match (lib/bomCalc/proposal matchExistingLines) become the
 * calculation's lines. The proposal changes only when the user then presses
 * Update and confirms what it shows.
 */
export async function linkExisting(supabase: SupabaseClient, doc: BomCalcDoc, res: BomCalcResult, quoteId: string, by: string): Promise<{ link: ProposalLink; matched: number; lines: number } | null> {
  const live = await loadProposal(supabase, quoteId);
  if (!live) return null;
  const lines = proposalLines(doc, res);
  const items = matchExistingLines(lines, live.items);
  return {
    // The BOM's values for the matched lines: until the first Update, the
    // proposal shows where it differs from them.
    link: { quoteId, quoteNumber: live.header.quote_number, at: new Date().toISOString(), by, items, written: writtenFor(lines, items) },
    matched: Object.keys(items).length, lines: lines.length,
  };
}
