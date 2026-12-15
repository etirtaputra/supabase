'use client';
/**
 * Suggestions for the BOM Calculator's text fields (lib/bomCalc/suggest.ts):
 * read once when the page opens, then kept in step with the calculation on
 * screen. A source that fails (row-level security, offline) only means fewer
 * suggestions; the page never waits for them.
 *
 * Loads nothing for a role that cannot open the calculator: Sales must never
 * see what engineers typed, and none of these sources is a supplier table.
 */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createSupabaseClient } from '@/lib/supabase';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { canOpenPath } from '@/constants/navigation';
import type { UserRole } from '@/constants/roles';
import { libNorm } from '@/lib/libraryMatch';
import { harvestCalcs, addSource, type PastCalc, type SourceItem, type SuggestionBook } from '@/lib/bomCalc/suggest';

interface Extra { customers: SourceItem[]; locations: SourceItem[]; library: SourceItem[]; lines: SourceItem[]; units: SourceItem[] }
const NONE: Extra = { customers: [], locations: [], library: [], lines: [], units: [] };

export function useBomSuggestions(ready: boolean, role: UserRole | null | undefined, calcId: string | null, liveDoc: unknown): SuggestionBook {
  const allowed = ready && !!role && canOpenPath(ROLE_PERMISSIONS[role], '/proposals/bom');
  const [calcs, setCalcs] = useState<PastCalc[]>([]);
  const [extra, setExtra] = useState<Extra>(NONE);

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    const supabase = createSupabaseClient();
    // The newest 300 calculations: enough history, a few MB at most.
    supabase.from('10.6_bom_calcs').select('calc_id, title, doc, updated_at').order('updated_at', { ascending: false }).limit(300)
      .then(({ data }) => {
        if (!alive) return;
        setCalcs(((data ?? []) as { calc_id: string; title: string | null; doc: unknown; updated_at: string | null }[])
          .map((r) => ({ calcId: String(r.calc_id), doc: r.doc, updatedAt: r.updated_at, title: r.title })));
      });
    Promise.all([
      supabase.from('20.0_customers').select('display_name, legal_name, is_active'),
      supabase.from('10.0_project_quotes').select('quote_id, quote_number, customer_name, location, updated_at').order('updated_at', { ascending: false }).limit(1000),
      supabase.from('10.4_description_library').select('entry_id, description, brand, unit').is('archived_at', null).is('merged_into', null),
      supabase.from('v_epc_library_usage').select('entry_id, uses, last_used'),
      // Past EPC proposal lines, as EPC Proposal's own item list offers them
      // (owner, 2026-12-15): the newest 1,000 lines. No supplier column is read.
      supabase.from('10.2_quote_items').select('quote_id, description, brand, unit, component_id, created_at').order('created_at', { ascending: false }).limit(1000),
    ]).then(([crm, quotes, lib, usage, items]) => {
      if (!alive) return;
      const customers: SourceItem[] = [];
      for (const c of (crm.data ?? []) as { display_name: string | null; legal_name: string | null; is_active: boolean | null }[]) {
        const name = (c.display_name || c.legal_name || '').trim();
        if (name && c.is_active !== false) customers.push({ value: name, source: 'crm', uses: 0 });
      }
      const locations: SourceItem[] = [];
      // Each proposal by its number and customer, to say where a past line was used.
      const quoteName = new Map<string, string>();
      for (const q of (quotes.data ?? []) as { quote_id: string; quote_number: string | null; customer_name: string | null; location: string | null; updated_at: string | null }[]) {
        const name = ['EPC', q.quote_number?.trim(), q.customer_name?.trim()].filter(Boolean).join(' ');
        if (name !== 'EPC') quoteName.set(String(q.quote_id), name);
        if (q.customer_name?.trim()) customers.push({ value: q.customer_name, source: 'proposal', last: q.updated_at });
        if (q.location?.trim()) locations.push({ value: q.location, source: 'proposal', last: q.updated_at });
      }
      const used = new Map(((usage.data ?? []) as { entry_id: string; uses: number | null; last_used: string | null }[]).map((u) => [u.entry_id, u]));
      const library: SourceItem[] = [];
      const units: SourceItem[] = [];
      for (const e of (lib.data ?? []) as { entry_id: string; description: string | null; brand: string | null; unit: string | null }[]) {
        const desc = (e.description ?? '').trim();
        if (desc.length < 3) continue;
        const u = used.get(e.entry_id);
        library.push({ value: desc, source: 'library', uses: Number(u?.uses ?? 0), last: u?.last_used ?? null, unit: e.unit?.trim() || undefined, brand: e.brand?.trim() || undefined });
        if (e.unit?.trim()) units.push({ value: e.unit, source: 'library', uses: Number(u?.uses ?? 0) });
      }
      // One entry per wording, newest line first, counted once per line.
      const lines = new Map<string, SourceItem>();
      for (const l of (items.data ?? []) as { quote_id: string | null; description: string | null; brand: string | null; unit: string | null; component_id: string | null; created_at: string | null }[]) {
        const desc = (l.description ?? '').trim();
        const key = libNorm(desc);
        if (desc.length < 3 || !key) continue;
        const where = l.quote_id ? quoteName.get(String(l.quote_id)) : undefined;
        const hit = lines.get(key);
        if (hit) {
          hit.uses = (hit.uses ?? 0) + 1;
          if (where && !hit.usedIn?.includes(where)) hit.usedIn = [...(hit.usedIn ?? []), where];
          continue;
        }
        lines.set(key, { value: desc, source: 'proposal', uses: 1, last: l.created_at, unit: l.unit?.trim() || undefined,
          brand: l.brand?.trim() || undefined, componentId: l.component_id ? String(l.component_id) : null, usedIn: where ? [where] : undefined });
      }
      setExtra({ customers, locations, library, lines: [...lines.values()], units });
    }, () => { /* fewer suggestions, nothing else */ });
    return () => { alive = false; };
  }, [allowed]);

  const live = useDeferredValue(liveDoc);
  return useMemo(() => {
    if (!allowed) return {};
    let book = harvestCalcs(calcs, live ? { doc: live, at: '9999-12-31' } : null, calcId);
    book = addSource(book, 'customer', extra.customers);
    book = addSource(book, 'location', extra.locations);
    book = addSource(book, 'bomDescription', extra.library);
    book = addSource(book, 'bomDescription', extra.lines);
    book = addSource(book, 'bomUnit', extra.units);
    return book;
  }, [allowed, calcs, extra, live, calcId]);
}
