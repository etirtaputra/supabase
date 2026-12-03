/**
 * Reads a PVsyst simulation report (PDF) into a PvsystReport for the BOM
 * calculator's cross-check (lib/bomCalc/pvsyst). Server-only: it spends the
 * company's Anthropic key, so only the authenticated /api/bom/pvsyst route
 * calls it. Same model, client and failure handling as the Inbox reader
 * (lib/inboxRead) — a decline or a cut-off answer is a clear failure the
 * engineer can retry, never a half-read report.
 */
import Anthropic from '@anthropic-ai/sdk';
import { INBOX_MODEL, ReadFailure } from './inboxRead.ts';
import { PVSYST_PROMPT, coercePvsyst, type PvsystReport } from './bomCalc/pvsyst.ts';

export async function readPvsyst(bytes: Uint8Array): Promise<{ report: PvsystReport; usage: { input: number; output: number } }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new ReadFailure('The report reader is not configured on this deployment.');
  const client = new Anthropic();
  let res: Anthropic.Message;
  try {
    res = await client.messages.create({
      model: INBOX_MODEL,
      max_tokens: 8000,
      messages: [{ role: 'user', content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(bytes).toString('base64') } },
        { type: 'text', text: PVSYST_PROMPT },
      ] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new ReadFailure('The reader is busy — try again in a minute.');
    if (e instanceof Anthropic.BadRequestError) throw new ReadFailure(`The reader could not open this file: ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new ReadFailure(`The reader failed (${e.status ?? 'network'}) — try again.`);
    throw e;
  }
  const stop = res.stop_reason as string | null;
  if (stop === 'refusal') throw new ReadFailure('The reader declined this report.');
  if (stop === 'max_tokens') throw new ReadFailure('The report answer was cut off — try again.');
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z <= a) throw new ReadFailure('The reader did not return the report.');
  let raw: unknown;
  try { raw = JSON.parse(text.slice(a, z + 1)); } catch { throw new ReadFailure('The reader\'s answer could not be understood — try again.'); }
  const report = coercePvsyst(raw);
  if (report.modulesTotal == null && !report.arrays.length) throw new ReadFailure('This does not look like a PVsyst simulation report — no PV array was found in it.');
  return { report, usage: { input: res.usage.input_tokens, output: res.usage.output_tokens } };
}
