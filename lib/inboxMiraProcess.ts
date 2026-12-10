/**
 * Read one Inbox document with MIRA (reader = 'mira') and store her draft —
 * POST /api/inbox/:id/read (read again) of a document sent to MIRA before the
 * one upload box (2026-12-10; the Send to MIRA panel and its route are gone:
 * new documents are read by the Inbox reader, MIRA works through Ask MIRA). Runs AS THE CALLER: RLS limits MIRA rows
 * and files to owner + buy_admin (migrations/inbox_mira_import.sql).
 *
 *   file → text (lib/importText; OCR only for a scan)
 *        → MIRA (lib/miraClient: 120 s, checked, retried once)
 *        → the Inbox's own matcher (lib/inboxMatch buildProposal)
 *        → the editable draft (lib/importChecks draftFromImport)
 *
 * Every read, good or failed, is written to the audit log with MIRA's raw
 * reply. Nothing is written into quotes or POs here: only Save does that.
 * Server-only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildProposal } from './inboxMatch.ts';
import { lookups, INBOX_TABLE, INBOX_BUCKET } from './inboxProcess.ts';
import { extractText, ExtractError, type OcrFn, type TextMethod } from './importText.ts';
import { readWithMira, miraConfigFromEnv, MiraError, type MiraConfig } from './miraClient.ts';
import { toReadDocument, type ImportDocType } from './importSchema.ts';
import { draftFromImport } from './importChecks.ts';

export const AUDIT_TABLE = '43.1_inbox_audit';

export interface MiraItem {
  item_id: string; file_path: string; file_name: string; mime_type: string;
  file_sha256?: string | null; doc_type_requested: string | null;
}

/** One line in the audit log. Never throws: a failed log line is reported, not fatal to the read. */
export async function writeAudit(db: SupabaseClient, row: Record<string, unknown>): Promise<string | null> {
  const { error } = await db.from(AUDIT_TABLE).insert(row);
  if (error) { console.error('[inbox audit]', error.message); return error.message; }
  return null;
}

/** Join her replies for the log and the screen: first answer, then the retry. */
export const rawReplyText = (replies: string[]) => replies.map((r, i) => (replies.length > 1 ? `--- Answer ${i + 1} ---\n${r}` : r)).join('\n\n');

export async function processMiraItem(db: SupabaseClient, item: MiraItem, opts: { cfg?: MiraConfig; ocr?: OcrFn } = {}) {
  const docType: ImportDocType = item.doc_type_requested === 'po' ? 'po' : 'quote';
  const now = () => new Date().toISOString();
  let patch: Record<string, unknown>;
  let audit: Record<string, unknown> = { item_id: item.item_id, file_name: item.file_name, file_sha256: item.file_sha256 ?? null, doc_type: docType };
  let method: TextMethod | null = null;
  try {
    const cfg = opts.cfg ?? miraConfigFromEnv();
    const { data: blob, error } = await db.storage.from(INBOX_BUCKET).download(item.file_path);
    if (error || !blob) throw new ExtractError(`The stored file could not be opened${error ? `: ${error.message}` : ''}.`);
    const ext = await extractText(new Uint8Array(await blob.arrayBuffer()), item.mime_type, item.file_name, { ocr: opts.ocr });
    method = ext.method;
    const read = await readWithMira(cfg, ext.text, docType, { fileName: item.file_name, method: ext.method });
    audit = { ...audit, text_method: ext.method, tries: read.tries, raw_reply: rawReplyText(read.replies) };
    if (!read.ok) {
      patch = {
        status: 'failed', text_method: ext.method, source_text: ext.text, read_at: now(),
        error: 'MIRA’s answer did not pass the check, also after one retry. Her raw answer is below.',
        extracted: { mira_failed: true, mira_errors: read.errors, mira_raw: read.replies },
      };
      audit = { ...audit, event: 'read_failed', errors: read.errors };
    } else {
      const db0 = await lookups(db);
      const doc = toReadDocument(read.doc);
      const proposal = buildProposal(doc, { ...db0, inbox: (db0.inbox ?? []).filter((i) => i.item_id !== item.item_id) });
      const draft = draftFromImport(read.doc, db0);
      patch = {
        status: 'proposed', kind: doc.document_type, text_method: ext.method, source_text: ext.text, read_at: now(), error: null,
        extracted: { ...doc, draft, mira_raw: read.replies },
        proposal,
      };
      audit = { ...audit, event: 'read' };
    }
  } catch (e) {
    const known = e instanceof MiraError || e instanceof ExtractError;
    if (!known) console.error('[inbox mira read]', e instanceof Error ? e.message : e);
    const msg = known ? (e as Error).message : 'The document could not be read — try again.';
    patch = { status: 'failed', error: msg, read_at: now(), ...(method ? { text_method: method } : {}) };
    audit = { ...audit, event: 'read_failed', errors: [msg], text_method: method };
  }
  await writeAudit(db, audit);
  const { data, error } = await db.from(INBOX_TABLE).update(patch).eq('item_id', item.item_id).select('*').single();
  if (error) throw new Error(`The result could not be saved: ${error.message}`);
  return data;
}
