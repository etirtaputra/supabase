/**
 * POST /api/inbox/import — send a supplier quote or PO to MIRA (owner,
 * 2026-12-10: Document Import, "Add to Inbox").
 *
 * Multipart form: `doc_type` ('quote' | 'po'), and either `file` (PDF, JPEG,
 * PNG, WebP, .xlsx, .csv; ≤ 20 MB) or `text` (pasted). Authorization: Bearer
 * <access_token>. Owner and buy_admin only (lib/importAccess; the database
 * says the same in can_import_documents()).
 *
 * Stores the file (pasted text as a .txt) under mira/ in the private `inbox`
 * bucket, records the Inbox row (reader = 'mira'), writes the audit line, then
 * reads it (lib/inboxMiraProcess): text → MIRA → checked draft. Nothing goes
 * into quotes or POs here — only Save on the review screen does that.
 *
 * MIRA is called only from the server, with MIRA_API_URL / MIRA_API_KEY.
 */
import { NextResponse } from 'next/server';
import { createHash, randomUUID } from 'node:crypto';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { canImport } from '@/lib/importAccess';
import { fileKind, XLSX_MIME } from '@/lib/importText';
import { INBOX_TABLE, INBOX_BUCKET } from '@/lib/inboxProcess';
import { processMiraItem, writeAudit } from '@/lib/inboxMiraProcess';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PASTE = 500_000;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

const CANONICAL_MIME = { pdf: 'application/pdf', xlsx: XLSX_MIME, csv: 'text/csv', text: 'text/plain' } as const;

export async function POST(request: Request) {
  let caller;
  try { caller = await callerFromRequest(request); }
  catch (e) { return e instanceof AgentAuthError ? fail(e.status, e.message) : fail(500, 'Sign-in check failed'); }
  if (!canImport(caller.role)) return fail(403, 'Only the owner and buy admins can send documents to MIRA.');
  const db = caller.client;

  const form = await request.formData().catch(() => null);
  const docType = String(form?.get('doc_type') ?? '');
  if (docType !== 'quote' && docType !== 'po') return fail(400, 'Pick the type: Quote or PO.');

  const file = form?.get('file');
  const pasted = String(form?.get('text') ?? '');
  let bytes: Uint8Array;
  let name: string;
  let mime: string;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return fail(413, 'That file is over 20 MB.');
    const kind = fileKind(file.type, file.name);
    if (!kind) return fail(415, 'Send a PDF, a picture (JPG, PNG, WebP), an Excel file (.xlsx) or a CSV — or paste the text.');
    mime = kind === 'image' ? (file.type || 'image/jpeg').toLowerCase() : CANONICAL_MIME[kind];
    name = file.name || `document.${kind}`;
    bytes = new Uint8Array(await file.arrayBuffer());
  } else if (pasted.trim()) {
    if (pasted.length > MAX_PASTE) return fail(413, 'That text is too long. Send the file instead.');
    bytes = new TextEncoder().encode(pasted);
    name = `pasted-${docType}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.txt`;
    mime = 'text/plain';
  } else {
    return fail(400, 'Add a file or paste the text.');
  }

  const sha = createHash('sha256').update(bytes).digest('hex');
  const md5 = createHash('md5').update(bytes).digest('hex');
  const { data: same } = await db.from(INBOX_TABLE).select('*').eq('file_sha256', sha).limit(1).maybeSingle();
  if (same) return NextResponse.json({ item: same, duplicate: true });

  const now = new Date();
  const safe = name.replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `mira/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}-${safe}`;
  const up = await db.storage.from(INBOX_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) {
    const denied = /row-level security|not authorized|unauthorized/i.test(up.error.message);
    return fail(denied ? 403 : 500, denied ? 'Your role cannot add supplier documents.' : `The file could not be stored: ${up.error.message}`);
  }

  const { data: row, error } = await db.from(INBOX_TABLE).insert({
    received_by_email: caller.email || null, source: 'upload', reader: 'mira', doc_type_requested: docType,
    file_path: path, file_name: name, mime_type: mime, file_bytes: bytes.byteLength, file_sha256: sha, file_md5: md5,
  }).select('*').single();
  if (error || !row) {
    await db.storage.from(INBOX_BUCKET).remove([path]);
    if (error?.code === '23505') {
      const { data: first } = await db.from(INBOX_TABLE).select('*').eq('file_sha256', sha).maybeSingle();
      if (first) return NextResponse.json({ item: first, duplicate: true });
    }
    return fail(error && /row-level security/i.test(error.message) ? 403 : 500, error?.message ?? 'The document could not be recorded.');
  }
  await writeAudit(db, { item_id: row.item_id, event: 'imported', file_name: name, file_sha256: sha, doc_type: docType });

  try {
    const item = await processMiraItem(db, row);
    return NextResponse.json({ item, duplicate: false });
  } catch (e) {
    return NextResponse.json({ item: row, duplicate: false, warning: e instanceof Error ? e.message : String(e) });
  }
}
