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
import { harvestCalcs, addSource, type PastCalc, type SourceItem, type SuggestionBook } from '@/lib/bomCalc/suggest';

interface Extra { customers: SourceItem[]; locations: SourceItem[]; library: SourceItem[]; units: SourceItem[] }
const NONE: Extra = { customers: [], locations: [], library: [], units: [] };

export function useBomSuggestions(ready: boolean, role: UserRole | null | undefined, calcId: string | null, liveDoc: unknown): SuggestionBook {
  const allowed = ready && !!role && canOpenPath(ROLE_PERMISSIONS[role], '/proposals/bom');
  const [calcs, setCalcs] = useState<PastCalc[]>([]);
  const [extra, setExtra] = useState<Extra>(NONE);

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    const supabase = createSupabaseClient();
    // The newest 300 calculations: enough history, a few MB at most.
    supabase.from('10.6_bom_calcs').select('calc_id, doc, updated_at').order('updated_at', { ascending: false }).limit(300)
      .then(({ data }) => {
        if (!alive) return;
        setCalcs(((data ?? []) as { calc_id: string; doc: unknown; updated_at: string | null }[])
          .map((r) => ({ calcId: String(r.calc_id), doc: r.doc, updatedAt: r.updated_at })));
      });
    Promise.all([
      supabase.from('20.0_customers').select('display_name, legal_name, is_active'),
      supabase.from('10.0_project_quotes').select('customer_name, location, updated_at').order('updated_at', { ascending: false }).limit(1000),
      supabase.from('10.4_description_library').select('entry_id, description, unit').is('archived_at', null).is('merged_into', null),
      supabase.from('v_epc_library_usage').select('entry_id, uses, last_used'),
    ]).then(([crm, quotes, lib, usage]) => {
      if (!alive) return;
      const customers: SourceItem[] = [];
      for (const c of (crm.data ?? []) as { display_name: string | null; legal_name: string | null; is_active: boolean | null }[]) {
        const name = (c.display_name || c.legal_name || '').trim();
        if (name && c.is_active !== false) customers.push({ value: name, source: 'crm', uses: 0 });
      }
      const locations: SourceItem[] = [];
      for (const q of (quotes.data ?? []) as { customer_name: string | null; location: string | null; updated_at: string | null }[]) {
        if (q.customer_name?.trim()) customers.push({ value: q.customer_name, source: 'proposal', last: q.updated_at });
        if (q.location?.trim()) locations.push({ value: q.location, source: 'proposal', last: q.updated_at });
      }
      const used = new Map(((usage.data ?? []) as { entry_id: string; uses: number | null; last_used: string | null }[]).map((u) => [u.entry_id, u]));
      const library: SourceItem[] = [];
      const units: SourceItem[] = [];
      for (const e of (lib.data ?? []) as { entry_id: string; description: string | null; unit: string | null }[]) {
        const desc = (e.description ?? '').trim();
        if (desc.length < 3) continue;
        const u = used.get(e.entry_id);
        library.push({ value: desc, source: 'library', uses: Number(u?.uses ?? 0), last: u?.last_used ?? null, unit: e.unit?.trim() || undefined });
        if (e.unit?.trim()) units.push({ value: e.unit, source: 'library', uses: Number(u?.uses ?? 0) });
      }
      setExtra({ customers, locations, library, units });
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
    book = addSource(book, 'bomUnit', extra.units);
    return book;
  }, [allowed, calcs, extra, live, calcId]);
}
