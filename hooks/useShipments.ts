'use client';
/**
 * The tracked shipments (5.5_shipments), for Deal Lookup (row line,
 * tracker, "On the way") and the Progress board's cards. One small table — every row, no paging needed for
 * years (a few dozen imports a year); fetchAllRows keeps it honest past 1,000.
 */
import { useCallback, useEffect, useState } from 'react';
import { createSupabaseClient } from '@/lib/supabase';
import { fetchAllRows, type PageResult } from '@/lib/fetchAllRows';
import { SHIPMENTS_TABLE, type Shipment } from '@/lib/shipments';

async function loadShipments(): Promise<Shipment[]> {
  const supabase = createSupabaseClient();
  const { rows } = await fetchAllRows<Shipment>((f, t) =>
    supabase.from(SHIPMENTS_TABLE).select('*').order('created_at', { ascending: false }).range(f, t) as unknown as PromiseLike<PageResult<Shipment>>);
  return rows.map((r) => ({ ...r, containers: r.containers ?? [] }));
}

export function useShipments(enabled: boolean): { shipments: Shipment[] | null; reload: () => Promise<void> } {
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const reload = useCallback(async () => { setShipments(await loadShipments()); }, []);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void loadShipments().then((rows) => { if (alive) setShipments(rows); });
    return () => { alive = false; };
  }, [enabled]);
  return { shipments, reload };
}
