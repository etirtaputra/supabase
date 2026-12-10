/**
 * Ask MIRA — the chat in the Inbox (owner, 2026-12-10: "the user can also chat
 * with her to check on something or do something like checking to see the
 * channel in basecamp and input the data there into ICAPROC", and "in the chat
 * i can usually paste image and upload any files … Can i do the same?").
 *
 *   GET  /api/inbox/mira/chat                     → the caller's conversations (newest first)
 *   GET  /api/inbox/mira/chat?conversation=<id>   → one conversation's messages
 *   POST /api/inbox/mira/chat  {conversation_id?, text, files:[{path,name,mime,size}]}
 *        → one turn: her answer, and the Inbox drafts made from it
 *
 * Files are uploaded by the browser straight to the private `mira-chat` bucket,
 * in the caller's own folder (<user id>/<conversation>/…); this route only
 * takes their paths. Authorization: Bearer <access_token>. Owner and buy_admin
 * only (lib/importAccess; the database says the same).
 *
 * MIRA is called only from the server, with MIRA_API_URL / MIRA_API_KEY.
 * She does not write from the chat: an entry comes back as an Inbox draft
 * that a person reviews and saves.
 */
import { NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { canImport } from '@/lib/importAccess';
import { CHAT_TABLE } from '@/lib/miraChat';
import { chatTurn, checkFileRefs, ChatInputError } from '@/lib/miraChatProcess';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function who(request: Request) {
  const caller = await callerFromRequest(request);
  if (!canImport(caller.role)) throw new ChatInputError(403, 'Only the owner and buy admins can use Ask MIRA.');
  if (!caller.userId) throw new ChatInputError(401, 'Sign in again.');
  return caller as typeof caller & { userId: string };
}

function failFrom(e: unknown) {
  if (e instanceof AgentAuthError) return fail(e.status, e.message);
  if (e instanceof ChatInputError) return fail(e.status, e.message);
  console.error('[mira chat route]', e instanceof Error ? e.message : e);
  return fail(500, 'Something went wrong — try again.');
}

export async function GET(request: Request) {
  try {
    const caller = await who(request);
    const db = caller.client;
    const conversation = new URL(request.url).searchParams.get('conversation');
    if (conversation) {
      if (!UUID.test(conversation)) return fail(400, 'Unknown conversation.');
      const { data, error } = await db.from(CHAT_TABLE).select('*').eq('conversation_id', conversation).order('created_at').limit(500);
      if (error) return fail(500, error.message);
      return NextResponse.json({ messages: data ?? [] });
    }
    // The caller's own conversations: first words and last time.
    const { data, error } = await db.from(CHAT_TABLE).select('conversation_id, role, content, created_at')
      .eq('created_by', caller.userId).order('created_at', { ascending: false }).limit(1000);
    if (error) return fail(500, error.message);
    const byId = new Map<string, { conversation_id: string; title: string; last_at: string }>();
    for (const m of data ?? []) {
      const c = byId.get(m.conversation_id) ?? { conversation_id: m.conversation_id, title: '', last_at: m.created_at };
      if (m.role === 'user' && m.content) c.title = String(m.content).slice(0, 80);   // oldest user line wins (rows are newest first)
      byId.set(m.conversation_id, c);
    }
    return NextResponse.json({ conversations: [...byId.values()].slice(0, 50) });
  } catch (e) { return failFrom(e); }
}

export async function POST(request: Request) {
  try {
    const caller = await who(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return fail(400, 'Send JSON: {conversation_id?, text, files?}.');
    const files = checkFileRefs(caller.userId, body.files);
    const out = await chatTurn(caller.client, {
      userId: caller.userId, email: caller.email || null,
      conversationId: typeof body.conversation_id === 'string' ? body.conversation_id : null,
      text: String(body.text ?? ''), files,
    });
    return NextResponse.json(out);
  } catch (e) { return failFrom(e); }
}
