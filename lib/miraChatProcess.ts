/**
 * Ask MIRA — one turn of the chat, on the server (POST /api/inbox/mira/chat).
 * Runs AS THE CALLER: RLS keeps the chat, its files and MIRA's drafts to
 * owner + buy_admin (migrations/inbox_payments_mira_chat.sql).
 *
 *   the person's words + files (mira-chat bucket, their own folder)
 *     → files ready for her: pictures as pictures, others as their text + a 1-hour link
 *     → MIRA (lib/miraClient chatWithMira: pictures refused → once more as text)
 *     → her answer: words, and `icaproc-draft` blocks (lib/miraChat)
 *     → each block → an Inbox draft (reader 'mira', source 'chat') to review and save
 *     → both messages kept in 43.2_mira_chat; one audit line per draft
 *
 * Nothing is written into quotes, POs or payments here: only Save on the
 * review page does that. Server-only.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { buildProposal } from './inboxMatch.ts';
import { lookups, firstDraft, INBOX_TABLE, INBOX_BUCKET } from './inboxProcess.ts';
import { readableType } from './inboxRead.ts';
import { extractText, ExtractError, type OcrFn } from './importText.ts';
import { draftFromImport } from './importChecks.ts';
import { chatWithMira, miraConfigFromEnv, MiraError, type MiraConfig, type ChatMessage } from './miraClient.ts';
import { writeAudit } from './inboxMiraProcess.ts';
import {
  CHAT_BUCKET, CHAT_TABLE, CHAT_HISTORY, CHAT_MAX_IMAGE_BYTES, CHAT_MAX_FILE_CHARS, CHAT_IMAGE_TYPES,
  chatSystemPrompt, historyMessages, userTurn, parseChatReply, draftFile, draftLabel,
  type PreparedFile, type StoredChatMessage, type ChatDraft,
} from './miraChat.ts';

export interface ChatFileRef { path: string; name: string; mime: string; size: number }

export interface ChatTurnInput {
  userId: string;
  email: string | null;
  userName?: string | null;
  conversationId: string | null;
  text: string;
  files: ChatFileRef[];
}

export interface ChatDraftOut { item_id: string; label: string; kind: 'deal' | 'payment' }

export class ChatInputError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A file the person sent: theirs (their own folder), named, typed, sized. */
export function checkFileRefs(userId: string, files: unknown): ChatFileRef[] {
  if (files == null) return [];
  if (!Array.isArray(files)) throw new ChatInputError(400, 'files must be a list.');
  if (files.length > 10) throw new ChatInputError(400, 'Send at most 10 files in one message.');
  return files.map((f, i) => {
    const o = (f ?? {}) as Record<string, unknown>;
    const path = String(o.path ?? '');
    // Their own folder, no climbing out of it.
    if (!path.startsWith(`${userId}/`) || path.includes('..')) throw new ChatInputError(403, `File ${i + 1} is not one of yours.`);
    const size = Number(o.size);
    if (!Number.isFinite(size) || size < 0 || size > 20 * 1024 * 1024) throw new ChatInputError(413, `File ${i + 1} is over 20 MB.`);
    return { path, name: String(o.name ?? 'file').slice(0, 200) || 'file', mime: String(o.mime ?? '').toLowerCase().slice(0, 120), size };
  });
}

async function download(db: SupabaseClient, path: string): Promise<Uint8Array> {
  const { data, error } = await db.storage.from(CHAT_BUCKET).download(path);
  if (error || !data) throw new ChatInputError(404, `A file could not be opened${error ? `: ${error.message}` : ''}.`);
  return new Uint8Array(await data.arrayBuffer());
}

/** Text out of any file we can read; '' when there is none. Never throws. */
async function textOf(bytes: Uint8Array, mime: string, name: string, ocr?: OcrFn): Promise<string> {
  try {
    const kind = readableType(mime, name);
    if (kind) {
      const ext = await extractText(bytes, kind, name, ocr ? { ocr } : {});
      return ext.text.slice(0, CHAT_MAX_FILE_CHARS);
    }
    // Other text-like files (JSON, Markdown, XML, code): as they are.
    if (/^text\/|json|xml|yaml|markdown/.test(mime) || /\.(md|json|xml|ya?ml|log|tsv)$/i.test(name)) {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, CHAT_MAX_FILE_CHARS * 4)).slice(0, CHAT_MAX_FILE_CHARS);
    }
  } catch (e) {
    if (!(e instanceof ExtractError)) console.error('[mira chat file]', e instanceof Error ? e.message : e);
  }
  return '';
}

async function prepare(db: SupabaseClient, refs: ChatFileRef[], bytesOf: Map<string, Uint8Array>, textOnly: boolean, ocr?: OcrFn): Promise<PreparedFile[]> {
  return Promise.all(refs.map(async (f) => {
    const bytes = bytesOf.get(f.path) ?? await download(db, f.path);
    bytesOf.set(f.path, bytes);
    const { data: signed } = await db.storage.from(CHAT_BUCKET).createSignedUrl(f.path, 3600);
    const link = signed?.signedUrl ?? null;
    const isImage = CHAT_IMAGE_TYPES.includes(f.mime) && bytes.byteLength <= CHAT_MAX_IMAGE_BYTES;
    if (isImage && !textOnly) {
      return { name: f.name, mime: f.mime, size: bytes.byteLength, link, imageUrl: `data:${f.mime};base64,${Buffer.from(bytes).toString('base64')}` };
    }
    // OCR a picture only when it goes as text.
    const text = await textOf(bytes, f.mime, f.name, CHAT_IMAGE_TYPES.includes(f.mime) ? ocr : undefined);
    return { name: f.name, mime: f.mime, size: bytes.byteLength, link, text: text || null };
  }));
}

/** One Inbox draft from one block: the file it came from (or the words), the row, the audit line. */
async function saveDraft(db: SupabaseClient, d: ChatDraft, input: ChatTurnInput, reply: string, refs: ChatFileRef[], bytesOf: Map<string, Uint8Array>): Promise<ChatDraftOut> {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  // The document it came from, when the person sent one the Inbox can hold; else the chat itself.
  const src = draftFile(d, refs);
  const srcType = src ? readableType(src.mime, src.name) : null;
  let name: string, mime: string, bytes: Uint8Array;
  if (src && srcType) {
    name = src.name; mime = srcType;
    bytes = bytesOf.get(src.path) ?? await download(db, src.path);
  } else {
    name = `mira-chat-${now.toISOString().slice(0, 16).replace(/[:T]/g, '')}.txt`; mime = 'text/plain';
    bytes = new TextEncoder().encode(`Ask MIRA — ${now.toISOString()}\n${input.email ?? ''}\n\nYou:\n${input.text}\n\nMIRA:\n${reply}\n`);
  }
  const safe = name.replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `mira/chat/${ym}/${randomUUID()}-${safe}`;
  const up = await db.storage.from(INBOX_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`The draft's file could not be stored: ${up.error.message}`);

  const db0 = await lookups(db);
  const proposal = buildProposal(d.read, db0);
  const docType = d.kind === 'payment' ? 'payment' : d.docType;
  let extra: Record<string, unknown>;
  if (d.kind === 'deal') {
    const draft = draftFromImport(d.doc, db0);
    extra = { draft: d.docType === 'po' ? { ...draft, po_number: d.doc.doc_number ?? '' } : draft };
  } else {
    extra = await firstDraft(db, d.read, proposal, db0);
  }
  const { data: row, error } = await db.from(INBOX_TABLE).insert({
    received_by_email: input.email, source: 'chat', reader: 'mira', doc_type_requested: docType,
    note: `From the Ask MIRA chat: ${draftLabel(d)}`,
    file_path: path, file_name: name, mime_type: mime, file_bytes: bytes.byteLength, file_sha256: null,
    status: 'proposed', kind: d.read.document_type ?? 'other', read_at: now.toISOString(),
    extracted: { ...d.read, ...extra, mira_raw: [reply] }, proposal,
  }).select('item_id').single();
  if (error || !row) {
    await db.storage.from(INBOX_BUCKET).remove([path]);
    throw new Error(`The draft could not be recorded: ${error?.message ?? 'no row'}`);
  }
  await writeAudit(db, { item_id: row.item_id, event: 'read', file_name: name, doc_type: docType, tries: 1, raw_reply: reply });
  return { item_id: row.item_id as string, label: draftLabel(d), kind: d.kind };
}

/** One turn: send, answer, drafts, log. Returns what the screen shows. */
export async function chatTurn(db: SupabaseClient, input: ChatTurnInput, opts: { cfg?: MiraConfig; ocr?: OcrFn; today?: string } = {}) {
  const conversationId = input.conversationId && UUID.test(input.conversationId) ? input.conversationId : randomUUID();
  const text = (input.text ?? '').trim();
  if (!text && !input.files.length) throw new ChatInputError(400, 'Write a message or add a file.');
  if (text.length > 20_000) throw new ChatInputError(413, 'That message is too long. Send it as a file.');

  // History first: her API keeps no memory of its own. Only the caller's own
  // lines: the owner can read everyone's chats, but a chat stays one person's.
  const { data: past } = await db.from(CHAT_TABLE).select('role, content, files')
    .eq('conversation_id', conversationId).eq('created_by', input.userId).order('created_at', { ascending: false }).limit(CHAT_HISTORY);
  const history = historyMessages(((past ?? []) as StoredChatMessage[]).reverse());

  const { error: logErr, data: userRow } = await db.from(CHAT_TABLE).insert({
    conversation_id: conversationId, created_by: input.userId, created_by_email: input.email,
    role: 'user', content: text, files: input.files.length ? input.files : null,
  }).select('*').single();
  if (logErr || !userRow) {
    const denied = /row-level security/i.test(logErr?.message ?? '');
    throw new ChatInputError(denied ? 403 : 500, denied ? 'Your role cannot use Ask MIRA.' : `The message could not be kept: ${logErr?.message}`);
  }

  const bytesOf = new Map<string, Uint8Array>();
  const system: ChatMessage = { role: 'system', content: chatSystemPrompt({ today: opts.today ?? new Date().toISOString().slice(0, 10), userName: input.userName }) };
  let replyText = '', errorText: string | null = null, imagesSent = false;
  const drafts: ChatDraftOut[] = [];
  const draftErrors: string[] = [];
  try {
    const files = await prepare(db, input.files, bytesOf, false, opts.ocr);
    const messages = [system, ...history, userTurn(text, files)];
    const textOnly = async () => [system, ...history, userTurn(text, await prepare(db, input.files, bytesOf, true, opts.ocr), true)];
    const res = await chatWithMira(opts.cfg ?? miraConfigFromEnv(), messages, textOnly);
    imagesSent = res.imagesSent;
    const parsed = parseChatReply(res.reply);
    replyText = parsed.text;
    draftErrors.push(...parsed.errors);
    for (const d of parsed.drafts) {
      try { drafts.push(await saveDraft(db, d, input, res.reply, input.files, bytesOf)); }
      catch (e) { draftErrors.push(`${draftLabel(d)}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (!replyText && drafts.length) replyText = `I made ${drafts.length === 1 ? 'a draft' : `${drafts.length} drafts`} in the Inbox. Check and save ${drafts.length === 1 ? 'it' : 'them'} there.`;
    if (draftErrors.length) errorText = `Some entries could not become drafts: ${draftErrors.join(' ')}`;
  } catch (e) {
    const known = e instanceof MiraError || e instanceof ChatInputError;
    if (!known) console.error('[mira chat]', e instanceof Error ? e.message : e);
    errorText = known ? (e as Error).message : 'MIRA could not answer — try again.';
  }

  const { data: botRow, error: botErr } = await db.from(CHAT_TABLE).insert({
    conversation_id: conversationId, created_by: input.userId, created_by_email: input.email,
    role: 'assistant', content: replyText, draft_item_ids: drafts.length ? drafts.map((d) => d.item_id) : null, error: errorText,
  }).select('*').single();
  if (botErr) console.error('[mira chat log]', botErr.message);

  return {
    conversation_id: conversationId,
    messages: [userRow, botRow ?? { role: 'assistant', content: replyText, error: errorText, created_at: new Date().toISOString() }],
    drafts,
    images_sent: imagesSent,
  };
}
