/**
 * A stand-in for MIRA's API, for tests (owner, 2026-12-10: "A mock of Mira's
 * API for tests, so tests never call the real API").
 *
 * A local HTTP server on 127.0.0.1, a free port, serving the same contract:
 * POST /v1/chat/completions, model "hermes-agent", Bearer key. Each call takes
 * the next scripted step — a reply text, an HTTP status, or a delay — and the
 * server records every request so a test can check what was sent.
 *
 *   const mira = await startMiraMock({ key: 'test-key', steps: [{ reply: '{…}' }] });
 *   const cfg = { url: mira.url, key: 'test-key' };
 *   … await mira.close();
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MiraMockStep {
  /** Her answer text (choices[0].message.content). */
  reply?: string;
  /** Answer with this HTTP status instead (body is a JSON error). */
  status?: number;
  /** Wait this long before answering (ms). */
  delayMs?: number;
  /** Close the connection without an answer. */
  hangUp?: boolean;
  /** Refuse (HTTP 400) a request that carries a picture, like a text-only server would. */
  rejectImages?: boolean;
}

export interface MiraMockRequest { auth: string | null; body: { model?: string; messages?: { role: string; content: string | { type: string; text?: string; image_url?: { url: string } }[] }[] } & Record<string, unknown> }

export interface MiraMock {
  /** Base URL, like MIRA_API_URL: http://127.0.0.1:PORT/v1 */
  url: string;
  requests: MiraMockRequest[];
  close: () => Promise<void>;
}

export async function startMiraMock(opts: { key: string; steps: MiraMockStep[] }): Promise<MiraMock> {
  const requests: MiraMockRequest[] = [];
  let i = 0;
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    let body: MiraMockRequest['body'] = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { /* recorded as empty */ }
    const auth = req.headers.authorization ?? null;
    requests.push({ auth, body });
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return send(404, { error: { message: 'not found' } });
    if (auth !== `Bearer ${opts.key}`) return send(401, { error: { message: 'invalid api key' } });
    if (body.model !== 'hermes-agent') return send(400, { error: { message: 'unknown model' } });
    const step = opts.steps[Math.min(i, opts.steps.length - 1)] ?? { status: 500 };
    i++;
    if (step.delayMs) await new Promise((r) => setTimeout(r, step.delayMs));
    if (step.hangUp) { req.socket.destroy(); return; }
    if (step.status && step.status !== 200) return send(step.status, { error: { message: `mock status ${step.status}` } });
    const pictures = (body.messages ?? []).some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
    if (step.rejectImages && pictures) return send(400, { error: { message: 'image input is not supported' } });
    send(200, {
      id: `chatcmpl-mock-${i}`, object: 'chat.completion', model: 'hermes-agent',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: step.reply ?? '' } }],
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
