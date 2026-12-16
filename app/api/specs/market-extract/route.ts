/**
 * Market Intel fast entry — read a competitor listing with MIRA.
 *
 *   POST /api/specs/market-extract  {category, url?, text?}
 *        → {draft: {brand, model, series, description, price, currency, seller, specifications},
 *           fetched: boolean, note?: string}
 *
 * The link is opened from the server only when it is https on a marketplace
 * host (lib/marketExtract MARKET_HOSTS), redirects included. Marketplaces
 * often refuse servers, so pasted page text always works and is preferred
 * when both are sent. MIRA writes nothing: the draft fills the Tech Specs
 * form, and a person reviews it and saves.
 *
 * Authorization: Bearer <access_token>. Catalogue editors and buy-side
 * writers, the same roles the database lets write 7.1_market_products.
 */
import { NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { askMira, miraConfigFromEnv, MiraError } from '@/lib/miraClient';
import { CATEGORY_SPEC_FIELDS } from '@/lib/specSchema';
import {
  marketUrl, pageToText, extractSystemPrompt, extractUserPrompt, parseExtractReply,
} from '@/lib/marketExtract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const ROLES = ['owner', 'buy_admin', 'sell_admin', 'warehouse', 'aftersales', 'data_entry', 'finance'];
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Open a marketplace page, following at most 3 redirects that stay on marketplace hosts. */
async function readPage(start: URL): Promise<string | null> {
  let url: URL | null = start;
  for (let hop = 0; hop < 4 && url; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12_000);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: 'manual', signal: ctl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ICAPROC market intel)', Accept: 'text/html' },
      });
    } catch { clearTimeout(timer); return null; }
    clearTimeout(timer);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      url = loc ? marketUrl(new URL(loc, url).toString()) : null;
      continue;
    }
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 2_000_000);
    const text = pageToText(html);
    // A page that is only a script shell has no product in it.
    return text.length > 200 ? text : null;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const caller = await callerFromRequest(request);
    if (!ROLES.includes(caller.role)) return fail(403, 'Your role cannot enter market intel.');
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const category = typeof body?.category === 'string' ? body.category : '';
    if (!(category in CATEGORY_SPEC_FIELDS)) return fail(400, 'Pick a category first.');
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    const pasted = typeof body?.text === 'string' ? body.text.trim().slice(0, 24_000) : '';
    if (!rawUrl && !pasted) return fail(400, 'Paste a marketplace link or the page text.');

    let text = pasted;
    let fetched = false;
    let note: string | undefined;
    const url = rawUrl ? marketUrl(rawUrl) : null;
    if (rawUrl && !url) note = 'I only open Tokopedia, Shopee, Lazada, Blibli, Bukalapak and TikTok links, so I read the pasted text.';
    if (!text && url) {
      const page = await readPage(url);
      if (page) { text = page; fetched = true; }
    }
    if (!text) {
      return fail(422, rawUrl && url
        ? 'The marketplace did not let me read that page. Open it, select all the text (Ctrl+A, Ctrl+C), and paste it here.'
        : 'Paste the page text too.');
    }

    let reply: string;
    try {
      reply = await askMira(miraConfigFromEnv(), [
        { role: 'system', content: extractSystemPrompt(category) },
        { role: 'user', content: extractUserPrompt({ url: url?.toString() ?? null, text }) },
      ]);
    } catch (e) {
      if (e instanceof MiraError) return fail(502, e.message);
      throw e;
    }
    try {
      return NextResponse.json({ draft: parseExtractReply(category, reply), fetched, note });
    } catch (e) {
      return fail(502, e instanceof Error ? e.message : 'MIRA\'s answer could not be read.');
    }
  } catch (e) {
    if (e instanceof AgentAuthError) return fail(e.status, e.message);
    console.error('[market-extract]', e instanceof Error ? e.message : e);
    return fail(500, 'Something went wrong — try again.');
  }
}
