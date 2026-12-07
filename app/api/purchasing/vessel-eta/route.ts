import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { runVesselFeed } from '@/lib/vesselFeedRun';

/**
 * POST /api/purchasing/vessel-eta { shipment_id? } — "Check now" on a
 * shipment's tracker: the daily VesselFinder read, for one shipment (or all
 * moving ones), on demand. Buy-side editors only — it spends VesselFinder
 * credits. The write is the SERVICE ROLE's so the history names the ship's
 * feed, not the person who pressed the button (lib/vesselFeedRun.ts).
 */
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let caller;
  try { caller = await callerFromRequest(request); }
  catch (e) { return e instanceof AgentAuthError ? NextResponse.json({ error: e.message }, { status: e.status }) : NextResponse.json({ error: 'Sign-in check failed' }, { status: 500 }); }
  const perms = ROLE_PERMISSIONS[caller.role as keyof typeof ROLE_PERMISSIONS];
  if (!perms?.buySide || !perms.canEdit) return NextResponse.json({ error: 'Your role may not update purchasing.' }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { shipment_id?: unknown };
  const shipmentId = typeof body.shipment_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.shipment_id) ? body.shipment_id : undefined;
  if (body.shipment_id !== undefined && !shipmentId) return NextResponse.json({ error: 'shipment_id must be a shipment uuid.' }, { status: 400 });

  // The caller must be able to SEE the shipment before the service role touches it.
  if (shipmentId) {
    const { data } = await caller.client.from('5.5_shipments').select('shipment_id').eq('shipment_id', shipmentId).maybeSingle();
    if (!data) return NextResponse.json({ error: 'No such shipment.' }, { status: 404 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Supabase service key is not configured' }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await runVesselFeed(db, { apiKey: process.env.VESSELFINDER_API_KEY, base: process.env.VESSELFINDER_API_URL || undefined, shipmentId });
  return NextResponse.json(result, { status: result.error ? (result.configured ? 502 : 503) : 200 });
}
