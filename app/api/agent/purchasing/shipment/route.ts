import { NextRequest, NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { PIB_CATS } from '@/lib/poProgress';
import { groupSet } from '@/lib/lifecycles';
import { SHIPMENT_AIS_TABLE, verdict, type AisReading } from '@/lib/vesselFeed';
import {
  SHIPMENTS_TABLE, SHIPMENT_EVENTS_TABLE, planShipmentWrite, shipmentView, poReceivedOn, todayIso, emptyDraft, sayEn,
  type Shipment, type ShipmentEvent,
} from '@/lib/shipments';

/**
 * /api/agent/purchasing/shipment — an import's BL, vessel, ETA, customs and
 * delivery, for an agent. The door to Purchasing › Shipments.
 *
 * WHY (owner, 2026-12-05): *"update MIRA's runbook so she can record BL and
 * ETA"*. The screen cleans every value (container numbers, the IMO number,
 * dates) and derives the stage, the courier headline, the alerts and the next
 * step from the dates (lib/shipments.ts). An agent writing 5.5 straight
 * through PostgREST would skip the cleaning and compute the rest a second
 * time; here both run the same code.
 *
 * GET  ?po_number=… (or ?po_id=)   that PO's shipments, each as the tab shows it
 *      (none)                       every shipment still on the way
 *
 * POST { po_number | po_id,
 *        fields: { doc_number, bl_in_hand_at, eta, vessel, … }   only what you know
 *        source:  where the facts came from ("Telegram, Enrica, 5 Dec" /
 *                 "BL MEDUQ1234567 on Drive") — logged as a note in the history
 *        shipment_id?   which shipment, when the PO has several
 *        correct?       replace a date that already happened, or clear a field —
 *                       only after a person said the old value is wrong
 *        inbox_item_id? the Inbox BL this came from: linked, and marked done
 *        dry_run? }     true → the plan (create / update, every change), nothing written
 *
 * The history (5.6) is written by the database's trigger, and the latest ETA
 * is copied to the PO's estimated_delivery_date by another — never write
 * either by hand. Posts as the CALLER (RLS: buy-side writers), so every change
 * carries the agent's own name.
 */
export const dynamic = 'force-dynamic';

const PO_COLS = 'po_id, po_number, pi_number, status, actual_received_date, supplier_id';
interface PoRow { po_id: string | number; po_number: string | null; pi_number: string | null; status: string | null; actual_received_date: string | null; supplier_id: string | null }

async function findPo(client: Awaited<ReturnType<typeof callerFromRequest>>['client'], poId: unknown, poNumber: unknown) {
  let q = client.from('5.0_purchases').select(PO_COLS);
  if (poId != null && String(poId).trim()) q = q.eq('po_id', String(poId).trim());
  else {
    const num = String(poNumber ?? '').trim();
    if (!num) return { error: 'po_number (or po_id) is required.', status: 400 } as const;
    q = q.ilike('po_number', num.replace(/[\\%_]/g, (c) => `\\${c}`));
  }
  const { data, error } = await q.limit(2);
  if (error) return { error: error.message, status: 500 } as const;
  if (!data?.length) return { error: 'No such PO in ICAPROC. Check the number, character for character.', status: 404 } as const;
  if (data.length > 1) return { error: 'That number matches more than one PO — pass po_id.', status: 409 } as const;
  return { po: data[0] as unknown as PoRow } as const;
}

async function viewsFor(client: Awaited<ReturnType<typeof callerFromRequest>>['client'], shipments: Shipment[], pos: Map<string, PoRow>) {
  const ids = shipments.map((s) => s.shipment_id);
  const poIds = [...new Set(shipments.map((s) => s.po_id))];
  const [{ data: ev }, { data: costs }, { data: aisRows }] = await Promise.all([
    ids.length ? client.from(SHIPMENT_EVENTS_TABLE).select('*').in('shipment_id', ids).order('at') : Promise.resolve({ data: [] }),
    poIds.length ? client.from('6.0_po_costs').select('po_id, cost_category').in('po_id', poIds) : Promise.resolve({ data: [] }),
    ids.length ? client.from(SHIPMENT_AIS_TABLE).select('*').in('shipment_id', ids) : Promise.resolve({ data: [] }),
  ]);
  const ais = new Map(((aisRows ?? []) as AisReading[]).map((a) => [a.shipment_id, a]));
  const events = (ev ?? []) as ShipmentEvent[];
  const pibPaid = new Set(((costs ?? []) as { po_id: string; cost_category: string }[]).filter((c) => PIB_CATS.has(String(c.cost_category))).map((c) => String(c.po_id)));
  const today = todayIso();
  return shipments.map((s) => {
    const po = pos.get(String(s.po_id));
    const view = shipmentView(s, {
      today, poNumber: po?.po_number ?? null,
      events: events.filter((e) => e.shipment_id === s.shipment_id),
      poReceivedOn: poReceivedOn(s, po), pibPaid: pibPaid.has(String(s.po_id)),
    });
    // The ship's own word (VesselFinder, every morning) — purchasing runbook §11.
    const r = ais.get(s.shipment_id);
    const v = r && (r.position_at || r.destination || r.eta) ? verdict(s, r, r.checked_at) : null;
    return {
      ...view,
      eta_auto: s.eta_auto !== false,
      vessel_feed: r ? {
        checked_at: r.checked_at, destination: r.destination, locode: r.locode, ship_eta: r.eta, ship_seen_at: r.position_at,
        verdict: v?.kind ?? 'no_data', note: v ? sayEn(v.say) : r.note,
      } : null,
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const { client, email, role } = await callerFromRequest(request);
    const perms = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
    if (!perms?.buySide) return NextResponse.json({ error: 'Your role may not read purchasing.', actor: { email, role } }, { status: 403 });

    const url = new URL(request.url);
    const poId = url.searchParams.get('po_id');
    const poNumber = url.searchParams.get('po_number');
    if (poId || poNumber) {
      const found = await findPo(client, poId, poNumber);
      if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
      const { data, error } = await client.from(SHIPMENTS_TABLE).select('*').eq('po_id', found.po.po_id).order('created_at');
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const shipments = (data ?? []) as Shipment[];
      return NextResponse.json({
        po: found.po,
        shipments: await viewsFor(client, shipments, new Map([[String(found.po.po_id), found.po]])),
        ...(shipments.length ? {} : { note: 'No shipment is recorded for this PO yet. POST the facts you hold to create one.' }),
      });
    }

    // Every shipment still on the way (a few dozen a year — no paging needed; capped for safety).
    const { data, error } = await client.from(SHIPMENTS_TABLE).select('*').order('created_at', { ascending: false }).limit(1000);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const all = (data ?? []) as Shipment[];
    const poIds = [...new Set(all.map((s) => s.po_id))];
    const { data: poRows } = poIds.length ? await client.from('5.0_purchases').select(PO_COLS).in('po_id', poIds) : { data: [] };
    const pos = new Map(((poRows ?? []) as unknown as PoRow[]).map((p) => [String(p.po_id), p]));
    const moving = groupSet('shipment', 'moving');
    const views = (await viewsFor(client, all, pos)).filter((v) => moving.has(v.stage));
    return NextResponse.json({ on_the_way: views.length, shipments: views });
  } catch (e) {
    if (e instanceof AgentAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unexpected error' }, { status: 500 });
  }
}

interface InBody {
  po_number?: string;
  po_id?: string | number;
  shipment_id?: string;
  fields?: Record<string, unknown>;
  source?: string;
  correct?: boolean;
  inbox_item_id?: string;
  dry_run?: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const { client, email, role } = await callerFromRequest(request);
    const perms = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
    if (!perms?.buySide || !perms.canEdit) return NextResponse.json({ error: 'Your role may not write purchasing.', actor: { email, role } }, { status: 403 });

    const b = (await request.json().catch(() => ({}))) as InBody;
    const dryRun = b.dry_run === true;
    const source = String(b.source ?? '').trim();
    if (!source) return NextResponse.json({ error: 'source is required: where these facts came from — "Telegram, Enrica, 5 Dec", "BL MEDUQ1234567 on Drive". A fact without its source cannot be checked.' }, { status: 400 });
    if (!b.fields || !Object.keys(b.fields).length) return NextResponse.json({ error: 'fields is required: only the facts you hold, e.g. { "eta": "2026-12-12" }.' }, { status: 400 });

    const found = await findPo(client, b.po_id, b.po_number);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const po = found.po;
    const poMap = new Map([[String(po.po_id), po]]);

    const { data: rows, error: sErr } = await client.from(SHIPMENTS_TABLE).select('*').eq('po_id', po.po_id).order('created_at');
    if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 });
    const existing = (rows ?? []) as Shipment[];

    const plan = planShipmentWrite(existing, { shipment_id: b.shipment_id, fields: b.fields, correct: b.correct === true }, todayIso());
    if (!plan.ok) return NextResponse.json({ error: plan.error, ...(plan.shipments ? { shipments: plan.shipments } : {}) }, { status: plan.status });

    // The same BL on another PO: a consolidated shipment is real, a typo is not — say so.
    const warnings = [...plan.warnings];
    const num = plan.patch.doc_number;
    if (num) {
      const { data: twins } = await client.from(SHIPMENTS_TABLE).select('po_id, doc_number').ilike('doc_number', String(num).replace(/[\\%_]/g, (c) => `\\${c}`)).neq('po_id', po.po_id);
      if (twins?.length) warnings.push(`BL / AWB ${num} is also recorded on ${twins.length} other PO(s) — right only if one BL covers several orders.`);
    }

    const out = { po: { po_id: po.po_id, po_number: po.po_number }, action: plan.action, changes: plan.changes, warnings };
    if (dryRun || plan.action === 'none') {
      const preview = plan.target ? { ...plan.target, ...plan.patch } as Shipment
        : plan.action === 'create' ? { ...emptyDraft(String(po.po_id)), ...plan.patch, shipment_id: '(new)', created_at: new Date().toISOString() } as Shipment : null;
      return NextResponse.json({
        ...out, dry_run: dryRun, written: false,
        ...(plan.action === 'none' ? { note: 'Nothing to change — ICAPROC already holds these values.' } : {}),
        ...(preview ? { would_show: (await viewsFor(client, [preview], poMap))[0] } : {}),
      });
    }

    // ── Write ────────────────────────────────────────────────────────────────
    let saved: Shipment;
    if (plan.action === 'create') {
      const { data, error } = await client.from(SHIPMENTS_TABLE)
        .insert({ po_id: po.po_id, ...plan.patch, ...(b.inbox_item_id ? { inbox_item_id: b.inbox_item_id } : {}) })
        .select('*').single();
      if (error) return NextResponse.json({ error: `Not saved: ${error.message}` }, { status: 500 });
      saved = data as Shipment;
    } else {
      const { data, error } = await client.from(SHIPMENTS_TABLE).update(plan.patch).eq('shipment_id', plan.target!.shipment_id).select('*').single();
      if (error) return NextResponse.json({ error: `Not saved: ${error.message}` }, { status: 500 });
      saved = data as Shipment;
    }

    // Where the facts came from, in the history beside the changes the trigger logged.
    const { error: nErr } = await client.from(SHIPMENT_EVENTS_TABLE).insert({
      shipment_id: saved.shipment_id, field: 'note', note: `Source: ${source}`,
    });
    if (nErr) warnings.push(`Saved, but the source note was not: ${nErr.message}`);

    // An Inbox BL that became this shipment is done — as when a person saves it from the Inbox.
    if (b.inbox_item_id) {
      const { data: marked, error: iErr } = await client.from('43.0_inbox_items').update({
        status: 'done', done_at: new Date().toISOString(), done_by_email: email, po_id: po.po_id,
      }).eq('item_id', b.inbox_item_id).eq('status', 'proposed').select('item_id');
      if (iErr) warnings.push(`Saved, but the Inbox document was not marked done: ${iErr.message}`);
      else if (!marked?.length) warnings.push(`Inbox document ${b.inbox_item_id} was not marked done — it is not waiting as "proposed" (already done, dismissed, or another id).`);
    }

    return NextResponse.json({
      ...out, written: true, warnings,
      read_back: (await viewsFor(client, [saved], poMap))[0],
      actor: { email, role },
    });
  } catch (e) {
    if (e instanceof AgentAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unexpected error' }, { status: 500 });
  }
}
