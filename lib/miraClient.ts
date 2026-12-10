/**
 * MIRA's API (the owner's Hermes agent, OpenAI-compatible) — server only.
 *
 *   POST {MIRA_API_URL}/chat/completions, model "hermes-agent",
 *   header "Authorization: Bearer {MIRA_API_KEY}".
 *
 * The URL and key come from server env vars and never leave the server: no
 * NEXT_PUBLIC_ name, never logged, never echoed in an error. A call waits at
 * most 120 s. `readWithMira` validates her answer (lib/importSchema), retries
 * ONCE with the errors, and returns every raw reply for the audit log and for
 * the review screen when both tries fail.
 *
 * Tests run against lib/dev/miraMock.ts — never the real API.
 */
import { miraSystemPrompt, miraUserPrompt, parseMiraReply, type ImportDoc, type ImportDocType } from './importSchema.ts';

export const MIRA_MODEL = 'hermes-agent';
export const MIRA_TIMEOUT_MS = 120_000;

export type MiraErrorCode = 'not_configured' | 'timeout' | 'unreachable' | 'http' | 'empty';

export class MiraError extends Error {
  code: MiraErrorCode;
  status?: number;
  constructor(code: MiraErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'MiraError';
    this.code = code;
    this.status = status;
  }
}

export interface MiraConfig { url: string; key: string; timeoutMs?: number; fetchImpl?: typeof fetch }

/** From MIRA_API_URL / MIRA_API_KEY. Throws a plain message when either is missing — never prints the key. */
export function miraConfigFromEnv(env: Record<string, string | undefined> = process.env): MiraConfig {
  const url = (env.MIRA_API_URL ?? '').trim().replace(/\/+$/, '');
  const key = (env.MIRA_API_KEY ?? '').trim();
  if (!url || !key) throw new MiraError('not_configured', `MIRA is not set up on the server (${!url ? 'MIRA_API_URL' : 'MIRA_API_KEY'} is missing). Ask the owner to set it in Vercel.`);
  if (!/^https?:\/\//.test(url)) throw new MiraError('not_configured', 'MIRA_API_URL must start with https://');
  return { url, key };
}

/** A part of a chat message, OpenAI style: text, or a picture as a data URL. */
export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string | ChatPart[] }

export const hasImages = (messages: ChatMessage[]) =>
  messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));

/** One chat call. Returns her text; throws MiraError with a message a buyer can act on. */
export async function askMira(cfg: MiraConfig, messages: ChatMessage[]): Promise<string> {
  const f = cfg.fetchImpl ?? fetch;
  const ctl = new AbortController();
  const ms = cfg.timeoutMs ?? MIRA_TIMEOUT_MS;
  const timer = setTimeout(() => ctl.abort(), ms);
  let res: Response;
  try {
    res = await f(`${cfg.url}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: MIRA_MODEL, messages, temperature: 0, stream: false }),
      signal: ctl.signal,
    });
  } catch {
    clearTimeout(timer);
    if (ctl.signal.aborted) throw new MiraError('timeout', `MIRA did not answer within ${Math.round(ms / 1000)} s. Try again, or check that her server is running.`);
    throw new MiraError('unreachable', 'MIRA could not be reached. Check that her server is running.');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // The body is read below only when the status is OK.
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? ' The API key is not accepted — check MIRA_API_KEY.' : res.status >= 500 ? ' Her server had a problem.' : '';
    throw new MiraError('http', `MIRA answered with an error (HTTP ${res.status}).${hint}`, res.status);
  }
  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : Array.isArray(content)
    ? content.map((p) => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text) : '')).join('')
    : '';
  if (!text.trim()) throw new MiraError('empty', 'MIRA answered, but her answer was empty.');
  return text;
}

export type MiraRead =
  | { ok: true; doc: ImportDoc; replies: string[]; tries: number }
  | { ok: false; errors: string[]; replies: string[]; tries: number };

/** Ask, validate, retry once with the errors, give up with every raw reply. */
export async function readWithMira(cfg: MiraConfig, text: string, docType: ImportDocType, meta: { fileName?: string | null; method?: string | null } = {}): Promise<MiraRead> {
  const messages: ChatMessage[] = [
    { role: 'system', content: miraSystemPrompt(docType) },
    { role: 'user', content: miraUserPrompt(text, meta) },
  ];
  const replies: string[] = [];
  const first = await askMira(cfg, messages);
  replies.push(first);
  const p1 = parseMiraReply(first, docType);
  if (p1.ok) return { ok: true, doc: p1.doc, replies, tries: 1 };

  const retry: ChatMessage[] = [
    ...messages,
    { role: 'assistant', content: first },
    { role: 'user', content: `That answer cannot be used:\n- ${p1.errors.join('\n- ')}\nAnswer again with ONLY the JSON object in the schema, nothing else. Use null for what you cannot read.` },
  ];
  const second = await askMira(cfg, retry);
  replies.push(second);
  const p2 = parseMiraReply(second, docType);
  if (p2.ok) return { ok: true, doc: p2.doc, replies, tries: 2 };
  return { ok: false, errors: p2.errors, replies, tries: 2 };
}

/**
 * One turn of the Ask MIRA chat (owner, 2026-12-10: "in the chat i can
 * usually paste image and upload any files into the telegram chat. Can i do
 * the same?"). Pictures go as pictures. If her API refuses them (HTTP 400,
 * 413, 415 or 422 — not every OpenAI-compatible server takes images), the
 * same turn is sent once more as `textOnly`: the picture's text and a link.
 */
export async function chatWithMira(cfg: MiraConfig, messages: ChatMessage[], textOnly: () => Promise<ChatMessage[]>): Promise<{ reply: string; imagesSent: boolean }> {
  try {
    return { reply: await askMira(cfg, messages), imagesSent: hasImages(messages) };
  } catch (e) {
    const refused = e instanceof MiraError && e.code === 'http' && [400, 413, 415, 422].includes(Number(e.status));
    if (!refused || !hasImages(messages)) throw e;
    return { reply: await askMira(cfg, await textOnly()), imagesSent: false };
  }
}
