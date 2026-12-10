/**
 * POST /api/inbox/:id/read — read an Inbox document again (it failed, or the
 * catalogue changed since). Same reader and matcher as a new document, as the
 * caller. Spends one Claude read: authenticated, buy side only (RLS).
 * A document sent to MIRA (reader = 'mira') is read again by MIRA, and only
 * by the owner or a buy admin (lib/importAccess). A draft MIRA made in the
 * Ask MIRA chat (source = 'chat') has no request to repeat: its file is read
 * again by the Inbox reader, as any upload.
 */
import { NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { processInboxItem, INBOX_TABLE } from '@/lib/inboxProcess';
import { processMiraItem } from '@/lib/inboxMiraProcess';
import { canImport } from '@/lib/importAccess';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return fail(400, 'Not an inbox item');
  let caller;
  try { caller = await callerFromRequest(request); }
  catch (e) { return e instanceof AgentAuthError ? fail(e.status, e.message) : fail(500, 'Sign-in check failed'); }
  const { data: row } = await caller.client.from(INBOX_TABLE).select('item_id, file_path, file_name, mime_type, status, reader, source, doc_type_requested, file_sha256').eq('item_id', id).maybeSingle();
  if (!row) return fail(404, 'No such inbox item (or not visible to your role).');
  if (row.status === 'done') return fail(409, 'This document already became a deal.');
  if (row.reader === 'mira' && !canImport(caller.role)) return fail(403, 'Only the owner and buy admins can use MIRA imports.');
  try {
    if (row.reader === 'mira' && row.source !== 'chat' && row.doc_type_requested !== 'payment') return NextResponse.json({ item: await processMiraItem(caller.client, row) });
    return NextResponse.json({ item: await processInboxItem(caller.client, row) });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
