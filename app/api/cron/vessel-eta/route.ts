import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { verifyCronSecret } from '@/lib/cronAuth';
import { runVesselFeed } from '@/lib/vesselFeedRun';

/**
 * GET /api/cron/vessel-eta — the ETA follows the ship (owner, 2026-12-07:
 * "make the ETA update automatically from VesselFinder").
 *
 * Every morning (vercel.json) one VesselFinder call reads every tracked
 * vessel still on the water (sea, IMO known, not arrived); a ship bound for
 * our port of discharge moves the shipment's ETA (lib/vesselFeed.ts says when
 * it may). The reading itself goes to 5.7_shipment_ais either way.
 *
 * Only the scheduler may call it (lib/cronAuth.ts, CRON_SECRET). Needs
 * VESSELFINDER_API_KEY on the deployment. SWITCHED OFF (owner, 2026-12-07:
 * "not willing to pay for vesselfinder api key"): without the key the run
 * stops here, quietly — no query, no reading, no failed cron in the logs.
 * Setting the key turns it back on from the next morning.
 * `?dry=1` reads and decides, writes nothing.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!verifyCronSecret(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!process.env.VESSELFINDER_API_KEY) {
    return NextResponse.json({ configured: false, skipped: 'VesselFinder is not connected (no VESSELFINDER_API_KEY) — nothing read, nothing written.' });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Supabase service key is not configured' }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const dry = new URL(request.url).searchParams.get('dry') === '1';
  const result = await runVesselFeed(db, { apiKey: process.env.VESSELFINDER_API_KEY, base: process.env.VESSELFINDER_API_URL || undefined, dry });
  return NextResponse.json({ dry, ...result }, { status: result.error && result.configured ? 502 : 200 });
}
