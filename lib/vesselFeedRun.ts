/**
 * One run of the ETA feed (lib/vesselFeed.ts decides; this fetches and writes).
 * Called by the daily cron (/api/cron/vessel-eta) and by "Check now" on a
 * shipment (/api/purchasing/vessel-eta). Runs as the SERVICE ROLE, so the
 * history (5.6, by trigger) names FEED_ACTOR, never the person who pressed
 * the button — the ETA came from the ship, not from them.
 *
 * One VesselFinder call per run, every IMO in it (credits are charged per
 * vessel returned, not per call). Without VESSELFINDER_API_KEY nothing is
 * fetched and nothing is written: the run says so.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SHIPMENTS_TABLE, SHIPMENT_EVENTS_TABLE, poReceivedOn, sayEn, type Shipment } from './shipments.ts';
import {
  SHIPMENT_AIS_TABLE, FEED_ACTOR, feedable, verdict, parseVesselFinder, vesselFinderRequest, FeedReplyError,
  type AisFix, type VerdictKind,
} from './vesselFeed.ts';

export const VESSELFINDER_BASE = 'https://api.vesselfinder.com';

export interface FeedResult {
  configured: boolean;
  /** Shipments the feed could read (sea, IMO, not arrived). */
  checked: number;
  updated: number;
  /** Sea shipments still moving that have no IMO — the feed cannot find them. */
  missing_imo: string[];
  results: { shipment_id: string; imo: string; kind: VerdictKind | 'no_data'; note: string }[];
  error?: string;
}

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export async function runVesselFeed(db: SupabaseClient, opts: {
  apiKey: string | undefined; base?: string; shipmentId?: string; now?: Date; fetchImpl?: Fetch; dry?: boolean;
}): Promise<FeedResult> {
  const now = (opts.now ?? new Date()).toISOString();
  const res: FeedResult = { configured: Boolean(opts.apiKey), checked: 0, updated: 0, missing_imo: [], results: [] };

  let q = db.from(SHIPMENTS_TABLE).select('*').eq('mode', 'sea').is('ata', null).is('delivered_at', null);
  if (opts.shipmentId) q = q.eq('shipment_id', opts.shipmentId);
  const { data: rows, error } = await q;
  if (error) return { ...res, error: error.message };
  const ships = (rows ?? []) as Shipment[];

  // Goods already received end the trip, whatever the shipment row says.
  const poIds = [...new Set(ships.map((s) => s.po_id))];
  const { data: pos } = poIds.length
    ? await db.from('5.0_purchases').select('po_id, status, actual_received_date').in('po_id', poIds)
    : { data: [] as { po_id: string; status: string | null; actual_received_date: string | null }[] };
  const poById = new Map((pos ?? []).map((p) => [String(p.po_id), p]));
  const moving = ships.filter((s) => !poReceivedOn(s, poById.get(s.po_id)));

  res.missing_imo = moving.filter((s) => !/^\d{7}$/.test(s.vessel_imo ?? '')).map((s) => s.shipment_id);
  const todo = moving.filter(feedable);
  res.checked = todo.length;
  if (!todo.length) return res;
  if (!opts.apiKey) return { ...res, error: 'VesselFinder is not connected: VESSELFINDER_API_KEY is not set on this deployment.' };

  const imos = [...new Set(todo.map((s) => s.vessel_imo as string))];
  let fixes: AisFix[];
  try {
    const f: Fetch = opts.fetchImpl ?? ((u) => fetch(u, { cache: 'no-store' }));
    const r = await f(vesselFinderRequest(opts.base ?? VESSELFINDER_BASE, opts.apiKey, imos));
    const body = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : `HTTP ${r.status}`;
      return { ...res, error: `VesselFinder refused the request: ${msg}` };
    }
    fixes = parseVesselFinder(body);
  } catch (e) {
    // Never echo the URL: it carries the key.
    return { ...res, error: e instanceof FeedReplyError ? `VesselFinder: ${e.message}` : 'VesselFinder could not be reached.' };
  }
  const byImo = new Map(fixes.map((f) => [f.imo, f]));

  for (const s of todo) {
    const fix = byImo.get(s.vessel_imo as string);
    if (!fix) {
      const note = `VesselFinder has no position for IMO ${s.vessel_imo}.`;
      res.results.push({ shipment_id: s.shipment_id, imo: s.vessel_imo as string, kind: 'no_data', note });
      if (!opts.dry) await db.from(SHIPMENT_AIS_TABLE).upsert({ shipment_id: s.shipment_id, checked_at: now, imo: s.vessel_imo, applied: false, note,
        vessel_name: null, destination: null, locode: null, eta: null, position_at: null, lat: null, lon: null, speed: null });
      continue;
    }
    const v = verdict(s, fix, now);
    const note = sayEn(v.say) ?? '';
    res.results.push({ shipment_id: s.shipment_id, imo: fix.imo, kind: v.kind, note });
    if (opts.dry) continue;
    let applied = false;
    if (v.kind === 'apply' && v.eta) {
      // Guarded on the ETA it replaces: a person's edit since the read wins.
      const upd = db.from(SHIPMENTS_TABLE).update({ eta: v.eta, updated_by_email: FEED_ACTOR }).eq('shipment_id', s.shipment_id);
      const { data: changed, error: upErr } = await (s.eta ? upd.eq('eta', s.eta) : upd.is('eta', null)).select('shipment_id');
      applied = !upErr && (changed ?? []).length > 0;
      if (applied) {
        res.updated++;
        await db.from(SHIPMENT_EVENTS_TABLE).insert({ shipment_id: s.shipment_id, field: 'note', by_email: FEED_ACTOR,
          note: `Source: VesselFinder AIS — ${fix.name ?? 'the ship'} bound for ${fix.destination || fix.locode}, seen ${fix.position_at?.slice(0, 16).replace('T', ' ') ?? '?'} UTC.` });
      }
    }
    await db.from(SHIPMENT_AIS_TABLE).upsert({
      shipment_id: s.shipment_id, checked_at: now, imo: fix.imo, vessel_name: fix.name, destination: fix.destination, locode: fix.locode,
      eta: fix.eta, position_at: fix.position_at, lat: fix.lat, lon: fix.lon, speed: fix.speed, applied, note,
    });
  }
  return res;
}
