'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { createSupabaseClient } from '@/lib/supabase';
import { fmtIdr, fmtInt, fmtDay, parseDate } from '@/lib/formatters';
import { getSettings } from '@/lib/settings';
import FitText from '@/components/ui/FitText';
import { useT } from '@/hooks/useT';
import type { ActionItem, ActivityRow } from '@/lib/dashboard';
import type { PositionData, MotionRow } from '@/lib/position';
import type { ShortageAlert, ReorderAlert } from '@/lib/reorder';
import type { NewArrival, ArrivingSummary } from '@/lib/catalogSignals';
import { DELIVERED_DAYS, type ShipmentProgress } from '@/lib/shipmentProgress';
import { MODE_ICON, type Say } from '@/lib/shipments';
import { badgeMap } from '@/lib/lifecycles';
import { BoardTimeline, dealHref } from '@/components/ui/Shipments';
import type { RankBy, Leaderboard } from '@/lib/salesFacts';
import type { Feed } from '@/lib/recentFeeds';
import { leadDigest, type ShipVia, type SupplierLead } from '@/lib/supplierLeadTimes';
import type { RolePermissions } from '@/constants/roles';
import { useFxBenchmarks } from '@/hooks/useFxBenchmarks';
import { currentBenchmarks, benchmarkLog, type FxReference } from '@/lib/fxBenchmark';
import { BCA_CODES, followsAt, roundUpToHundred } from '@/lib/bcaRate';
import { personName } from '@/lib/quoteFlags';

/**
 * The Dashboard's widgets, lifted out of the page that renders them.
 *
 * They lived inside app/page.tsx, which made them unreachable to anything
 * else — including the component preview. Three of the last four faults the
 * owner reported were VISUAL (a colour that resolved to nothing, spacing that
 * inherited as the wrong unit, a column that did not line up); none of them
 * could be caught by a test, and none of these widgets could be rendered
 * anywhere a human might look at them before they shipped. Now they can.
 *
 * Every one takes its data as PROPS and fetches nothing — the page owns the
 * queries. That is what lets app/preview drive them with fabricated rows, no
 * database and no sign-in. NextStepCard is the single exception: it asks the
 * advisor API for its sentence, and says so on its own face when that fails.
 */

function fmtDate(d?: string | null) {
  const dt = parseDate(d);
  if (!dt) return '';
  return dt.toLocaleDateString(getSettings().dateLocaleInternal, { day: '2-digit', month: 'short' });
}

export function KpiTile({ label, value, sub, color, ring }: {
  label: string; value: string; sub: string; color: string; ring: string;
}) {
  return (
    <div className={`bg-slate-900/60 border border-slate-800/80 ring-1 ${ring} rounded-2xl p-4 xl:p-5`}>
      <p className="text-[10px] xl:text-[11px] font-semibold uppercase tracking-widest text-slate-500 mb-1.5">{label}</p>
      <p className={`text-2xl xl:text-3xl font-extrabold tabular-nums ${color} leading-none`}><FitText text={value} /></p>
      <p className="text-[11px] text-slate-600 mt-1.5">{sub}</p>
    </div>
  );
}

/** Where this role starts its day — text only, no emoji (owner's rule). */
export function QuickActions({ items }: { items: { href: string; label: string; accent: string }[] }) {
  const { t } = useT();
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl p-5">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 mb-3">{t('Quick Actions')}</p>
      <div className="space-y-2">
        {items.map(({ href, label, accent }) => (
          <Link key={href} href={href}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-800/30 hover:bg-slate-800/60 border border-transparent hover:border-slate-700 transition-colors group">
            <span className={`w-1.5 h-1.5 rounded-full ${DOT[accent]}`} />
            <span className="text-sm text-slate-300 group-hover:text-white transition-colors">{t(label)}</span>
            <span className="ml-auto text-slate-700 group-hover:text-slate-400 transition-colors">→</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

// ── Accent maps ───────────────────────────────────────────────────────────────
const DOT: Record<string, string> = {
  emerald: 'bg-emerald-400', violet: 'bg-violet-400', blue: 'bg-blue-400',
  amber: 'bg-amber-400', rose: 'bg-rose-400',
};

// Domain colours follow the app: buy = sky, sell = emerald, EPC = violet.
// Cash is amber — it is neither side, it is the thing both sides move.
const DOMAIN_DOT: Record<string, string> = {
  sell: 'bg-emerald-400', buy: 'bg-sky-400', cash: 'bg-amber-400', epc: 'bg-violet-400',
};
const DOMAIN_TEXT: Record<string, string> = {
  sell: 'text-emerald-300', buy: 'text-sky-300', cash: 'text-amber-300', epc: 'text-violet-300',
};


/**
 * The head of a list card: a title, an optional count, an optional link.
 *
 * FOUR panels had hand-copied this row, and all four broke the same way on a
 * phone (owner's screenshots, 2026-08-23): one flex line with no wrapping rule,
 * so the browser broke INSIDE the phrases — "Needs you / today", "4 / ITEMS",
 * "IDR / 2.816.173.107", "New / arrivals". A head that must wrap should wrap
 * BETWEEN its parts and never inside one, which is one rule, so it lives in
 * one place.
 */
function CardHead({ title, meta, right }: {
  title: string;
  meta?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap px-4 sm:px-5 py-3.5 border-b border-slate-800/70">
      <h2 className="text-sm font-bold text-white whitespace-nowrap">{title}</h2>
      {meta != null && meta !== '' && (
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 whitespace-nowrap">{meta}</span>
      )}
      {/* gap-x-3 — the SAME gap the rows below put between their last figure
          and their arrow, so a spacer placed here lands the head's total on
          exactly the column the rows use. */}
      {right && <div className="ml-auto flex items-baseline gap-x-3 whitespace-nowrap">{right}</div>}
    </div>
  );
}

/**
 * The queue is the point of the dashboard: what is stuck, what it is worth,
 * and one tap to the screen that unsticks it. Ranked by money, not recency.
 */
export function ActionQueue({ items, atStake }: { items: ActionItem[] | null; atStake: number }) {
  const { t, tf } = useT();
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('Needs you today')}
        meta={items && items.length > 0
          ? tf(items.length === 1 ? '{n} item' : '{n} items', { n: items.length })
          : ''}
        right={atStake > 0 && (
          <>
            <span className="flex items-baseline gap-2">
              <span className="text-[10px] uppercase tracking-widest text-slate-500">{t('At stake')}</span>
              <span className="text-sm font-extrabold tabular-nums text-amber-300">{fmtIdr(atStake)}</span>
            </span>
            {/* From `sm` up every row ends with a "→", so a total flush to the
                card's padding would sit further right than the figures it
                totals. This reserves the arrow's exact width — the arrow
                itself, hidden, rather than a guessed padding — so the money
                column shares one right edge whatever the font does to the
                glyph. Same fix as the customer list header, 2026-08-19.
                NOT on a phone: there the amount drops to its own line with no
                arrow beside it, so reserving the width pushed the total 24px
                inside the column it totals (owner's screenshot, 2026-08-24). */}
            <span aria-hidden className="hidden sm:inline flex-shrink-0 invisible">→</span>
          </>
        )}
      />

      {items === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-14 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">
          {t('Nothing is blocked — every confirmed order can ship, and no invoice or quotation is waiting on a chase.')}
        </p>
      ) : (
        <div className="divide-y divide-slate-800/50">
          {items.map((it) => (
            /* On a phone the money takes its own line under the title rather
               than squeezing it: "23 POs costing mo…" told you nothing, and a
               rupiah figure is the one thing here that must never be clipped.
               The `order` classes put it back beside the arrow from `sm` up,
               where the whole row fits — and BEFORE the arrow, which is what
               keeps this column under the header's At-stake total. */
            <Link key={it.key} href={it.href}
              className="flex items-center gap-x-3 gap-y-1 flex-wrap px-4 sm:px-5 py-3 hover:bg-slate-800/40 transition-colors group">
              <span className={`order-1 rounded-full flex-shrink-0 ${DOMAIN_DOT[it.domain]} ${it.tone === 'urgent' ? 'w-2 h-2' : 'w-1.5 h-1.5 opacity-60'}`} />
              <div className="order-2 min-w-0 flex-1">
                <p className={`text-[13px] font-semibold truncate ${it.tone === 'urgent' ? 'text-white' : 'text-slate-200'}`}>{tf(it.title, it.titleVars ?? {})}</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{tf(it.detail, it.detailVars ?? {})}</p>
              </div>
              {it.amount > 0 && (
                <span className={`order-4 sm:order-3 w-full sm:w-auto text-right sm:text-left pl-5 sm:pl-0 flex-shrink-0 text-sm font-extrabold tabular-nums whitespace-nowrap ${it.tone === 'urgent' ? 'text-amber-300' : DOMAIN_TEXT[it.domain]}`}>
                  {fmtIdr(it.amount)}
                </span>
              )}
              <span className="order-3 sm:order-4 flex-shrink-0 text-slate-700 group-hover:text-slate-400 transition-colors">→</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * What just landed — and what still cannot be sold.
 *
 * A newsfeed of arrivals would be pleasant and useless. The useful half is the
 * gap it exposes: goods sitting on the shelf that nobody has priced, so no
 * salesperson can quote them. That badge is the reason this panel exists.
 *
 * Deliberately free of money and suppliers, so a sell-side login sees exactly
 * what a buyer sees: what came in, how much of it, and when.
 */
export function NewArrivals({ rows, days }: { rows: NewArrival[] | null; days: number }) {
  const { t, tf } = useT();
  const fresh = rows?.filter((r) => r.brandNew).length ?? 0;
  const unpriced = rows?.filter((r) => r.needsPrice).length ?? 0;
  const SHOWN = 6;
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('New arrivals')}
        meta={rows && rows.length > 0
          ? [fresh > 0 ? tf('{n} new', { n: fresh }) : '',
             rows.length > fresh ? tf('{n} restocked', { n: rows.length - fresh }) : ''].filter(Boolean).join(' · ')
          : ''}
        right={(
          <Link href="/products?new=1" className="text-[11px] text-slate-500 hover:text-emerald-300 transition-colors">
            {t('Products →')}
          </Link>
        )}
      />

      {rows === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">
          {tf('Nothing has landed in the last {days} days. Settings › Defaults sets how long an item counts as new.', { days })}
        </p>
      ) : (
        <>
          <div className="divide-y divide-slate-800/50">
            {rows.slice(0, SHOWN).map((r) => (
              /* One shape at every width. On a phone this row used to wrap
                 wherever the item name happened to end — the New badge on line
                 one for a short name, on line two for a long one, so six rows
                 made six different shapes (owner's screenshot, 2026-08-23).
                 The zero-height `basis-full` spacer is a deliberate line break
                 below `sm`: the NAME gets the first line to itself, the badges
                 the second. Above `sm` the break is display:none and the row
                 is exactly what it always was. */
              <Link key={r.component_id} href={`/products?q=${encodeURIComponent(r.name)}`}
                className="flex items-center gap-x-2.5 gap-y-1 flex-wrap px-4 sm:px-5 py-2.5 hover:bg-slate-800/40 transition-colors group">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${r.brandNew ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                <span className="min-w-0 flex-1 sm:flex-none sm:max-w-[300px] text-[13px] font-semibold text-slate-100 group-hover:text-white truncate">{r.name}</span>
                <span aria-hidden className="basis-full h-0 sm:hidden" />
                {r.brandNew && (
                  <span className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25"
                    title={t('The first time we have ever taken this item into stock')}>
                    {t('New')}
                  </span>
                )}
                <span className="text-[11px] tabular-nums text-slate-400">{fmtInt(r.qty)}{r.unit ? ` ${r.unit}` : ''}</span>
                {r.needsPrice && (
                  <span className="text-[10px] font-bold text-amber-300"
                    title={t('It is on the shelf but has no selling price, so nobody can quote it')}>
                    {t('no selling price')}
                  </span>
                )}
                <span className="ml-auto flex-shrink-0 text-[10px] tabular-nums text-slate-500">
                  {r.daysAgo === 0 ? t('today') : tf('{n}d ago', { n: r.daysAgo })}
                </span>
              </Link>
            ))}
          </div>
          <div className="px-4 sm:px-5 py-2.5 border-t border-slate-800/70 flex items-center gap-3 flex-wrap">
            {unpriced > 0 ? (
              <span className="text-[11px] text-amber-300/90">
                {tf('{n} of {all} cannot be quoted yet — no selling price.', { n: unpriced, all: rows.length })}
              </span>
            ) : (
              <span className="text-[11px] text-slate-600">{t('Everything that landed has a price.')}</span>
            )}
            {rows.length > SHOWN && (
              <Link href="/products?new=1" className="ml-auto text-[11px] text-slate-500 hover:text-emerald-300 transition-colors">
                {tf('+{n} more →', { n: rows.length - SHOWN })}
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * What is on the water, and when it should land.
 *
 * The honesty is the design. A date the supplier stamped on the PO and a date
 * we ESTIMATED from that supplier's own history are not the same promise, so
 * the panel marks the estimates and counts the POs carrying no date at all.
 *
 * And it refuses to pretend about the awkward case: an open PO long past its
 * expected date with not one receipt booked against it is either a late
 * shipment or goods that arrived and were never received into the system. The
 * panel says so and points at the lookup rather than picking one — that count
 * is buy-side, because it is a purchasing question, not a sales one.
 */
export function ArrivingSoon({ data, buySide }: { data: ArrivingSummary | null; buySide: boolean }) {
  const { t, tf } = useT();
  const SHOWN = 5;
  const rows = data ? [...data.soon, ...data.late] : null;
  const when = (r: { expected: string | null; daysAway: number | null; overdue: boolean }) => {
    if (!r.expected) return t('no date');
    if (r.overdue) return tf('{n}d late', { n: Math.abs(r.daysAway ?? 0) });
    return r.daysAway === 0 ? t('today') : tf('in {n}d', { n: r.daysAway ?? 0 });
  };
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('Arriving soon')}
        meta={data && rows!.length > 0
          ? [tf(rows!.length === 1 ? '{n} item' : '{n} items', { n: rows!.length }),
             data.late.length > 0 ? tf('{n} late', { n: data.late.length }) : ''].filter(Boolean).join(' · ')
          : ''}
        right={buySide && (
          <Link href="/purchasing?tab=lookup" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">
            {t('Deal Lookup')} →
          </Link>
        )}
      />

      {data === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : rows!.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">
          {t('Nothing is on order — every purchase order has been received or closed.')}
        </p>
      ) : (
        <>
          <div className="divide-y divide-slate-800/50">
            {rows!.slice(0, SHOWN).map((r) => (
              <div key={r.component_id} className="flex items-center gap-x-2.5 gap-y-1 flex-wrap px-4 sm:px-5 py-2.5">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${r.overdue ? 'bg-amber-400' : 'bg-sky-400'}`} />
                <span className="min-w-0 flex-1 sm:flex-none sm:max-w-[280px] text-[13px] font-semibold text-slate-100 truncate">{r.name}</span>
                {/* The phone line break — see New arrivals above. */}
                <span aria-hidden className="basis-full h-0 sm:hidden" />
                <span className="text-[11px] tabular-nums text-slate-400">{fmtInt(r.qty)}{r.unit ? ` ${r.unit}` : ''}</span>
                {/* An estimate never wears the clothes of a promise. */}
                {r.source && r.source !== 'eta' && (
                  <span className="text-[10px] text-slate-500"
                    title={t('Estimated from this supplier’s own measured lead time — the supplier gave us no date')}>
                    {t('est.')}
                  </span>
                )}
                {buySide && r.pos.length > 0 && (
                  <span className="font-mono text-[10px] text-slate-600 truncate max-w-[140px]">{r.pos.join(' · ')}</span>
                )}
                <span className={`ml-auto flex-shrink-0 text-[11px] font-bold tabular-nums ${r.overdue ? 'text-amber-300' : 'text-sky-300'}`}>
                  {when(r)}
                </span>
              </div>
            ))}
          </div>
          <div className="px-4 sm:px-5 py-2.5 border-t border-slate-800/70 space-y-1">
            {data.posWithoutEta > 0 && (
              <p className="text-[11px] text-slate-600">
                {tf(data.openPos === 1
                  ? '{n} of {all} open PO carries no supplier date — those are estimates.'
                  : '{n} of {all} open POs carry no supplier date — those are estimates.',
                  { n: data.posWithoutEta, all: data.openPos })}
              </p>
            )}
            {buySide && data.stalePos > 0 && (
              <p className="text-[11px] text-amber-300/90">
                {data.oldestStaleDays != null
                  ? tf(data.stalePos === 1
                      ? '{n} PO is past due with nothing received, the oldest raised {days} days ago — late, or already here and never booked in.'
                      : '{n} POs are past due with nothing received, the oldest raised {days} days ago — late, or already here and never booked in.',
                      { n: data.stalePos, days: data.oldestStaleDays })
                  : tf(data.stalePos === 1
                      ? '{n} PO is past due with nothing received — late, or already here and never booked in.'
                      : '{n} POs are past due with nothing received — late, or already here and never booked in.',
                      { n: data.stalePos })}
              </p>
            )}
            {rows!.length > SHOWN && (
              <p className="text-[11px] text-slate-600">{tf('+{n} more on order.', { n: rows!.length - SHOWN })}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Where the goods are, at a glance — for PPIC and Sales, who ask it most
 * (owner, 2026-12-10). One row per container / BL / vessel, the same rows and
 * sentences as the On the way board in Deal Lookup (lib/shipmentProgress →
 * lib/shipmentBoard), so the two never disagree. Late first, then soonest
 * arrival. The strip on top counts POs per stage; the full board is one tap.
 *
 * Read-only on purpose: the buttons that move a shipment on live on the board,
 * where the warnings and the history sit beside them.
 */
const STAGE_BADGE = badgeMap('shipment');
const TONE_MAIN: Record<'ok' | 'warn' | 'bad', string> = { ok: 'text-slate-100', warn: 'text-slate-100', bad: 'text-red-300' };
const TONE_SUB: Record<'ok' | 'warn' | 'bad', string> = { ok: 'text-slate-500', warn: 'text-amber-300', bad: 'text-slate-500' };

export function ShipmentProgressCard({ data, today, shown = 6, shownDone = 5 }: { data: ShipmentProgress | null; today: string; shown?: number; shownDone?: number }) {
  const { t, tf } = useT();
  const say = (s: Say) => {
    if (!s.vars) return t(s.text);
    const v: Record<string, string | number> = {};
    for (const [k, x] of Object.entries(s.vars)) v[k] = typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) ? fmtDate(x) : x;
    return tf(s.text, v);
  };
  const ago = (iso: string | null) => {
    if (!iso) return '';
    const d = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
    return d <= 0 ? t('updated today') : d === 1 ? t('updated yesterday') : tf('updated {n} days ago', { n: d });
  };
  const goodsLine = (goods: ShipmentProgress['rows'][number]['goods'], n: number) => {
    const top = goods.slice(0, n);
    const more = goods.length - top.length;
    return top.length === 0 ? null : (
      <p className="text-[11px] text-slate-400 truncate">
        {top.map((g) => `${fmtInt(g.qty)}${g.unit ? ` ${g.unit}` : ''} × ${g.name}`).join(' · ')}
        {more > 0 && <span className="text-slate-600"> · {tf('+{n} more', { n: more })}</span>}
      </p>
    );
  };
  const poLine = (c: ShipmentProgress['rows'][number]['c']) => (
    <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12px] min-w-0">
      <span aria-hidden>{MODE_ICON[c.mode]}</span>
      {c.items.map((it, i) => (
        <span key={it.s.shipment_id} className="inline-flex items-baseline gap-1.5">
          {i > 0 && <span className="text-slate-600">+</span>}
          <Link href={dealHref(it.s.po_id, it.poNumber)} target="_blank" rel="noopener"
            className="font-mono font-semibold text-slate-200 hover:text-sky-300 transition-colors">{it.poNumber}</Link>
        </span>
      ))}
      {c.suppliers.length > 0 && <span className="text-slate-500 truncate">· {c.suppliers.join(' + ')}</span>}
    </p>
  );
  const nothing = !!data && data.rows.length === 0 && data.delivered.length === 0;
  const doneLabel = tf('Delivered in the last {n} days', { n: DELIVERED_DAYS });
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('Shipment progress')}
        meta={data && data.rows.length > 0
          ? [tf(data.rows.length === 1 ? '{n} shipment' : '{n} shipments', { n: data.rows.length }),
             tf(data.pos === 1 ? '{n} PO' : '{n} POs', { n: data.pos }),
             data.late > 0 ? tf('{n} late', { n: data.late }) : ''].filter(Boolean).join(' · ')
          : ''}
        right={
          <Link href="/purchasing?tab=lookup&ship=1" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">
            {t('On the way')} →
          </Link>
        }
      />

      {data === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : nothing ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">
          {t('Nothing is on the way — no shipment is being tracked right now.')}
        </p>
      ) : (
        <>
          {/* How many POs sit at each stage, then what came in lately — "where is everything" in one line. */}
          <div className="flex flex-wrap gap-1.5 px-4 sm:px-5 py-2.5 border-b border-slate-800/70">
            {data.byStage.map((st) => (
              <span key={st.id}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.pos > 0 ? STAGE_BADGE[st.id]?.cls ?? '' : 'bg-slate-800/40 text-slate-600'}`}>
                {t(STAGE_BADGE[st.id]?.label ?? st.id)}
                <span className="tabular-nums">{st.pos}</span>
              </span>
            ))}
            <span title={doneLabel}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${data.deliveredPos > 0 ? STAGE_BADGE.delivered?.cls ?? '' : 'bg-slate-800/40 text-slate-600'}`}>
              {t(STAGE_BADGE.delivered?.label ?? 'Delivered')}
              <span className="tabular-nums">{data.deliveredPos}</span>
              <span className="font-normal opacity-70">· {tf('{n} days', { n: DELIVERED_DAYS })}</span>
            </span>
          </div>

          {data.rows.length === 0 ? (
            <p className="px-5 py-4 text-xs text-slate-500">{t('Nothing is on the way — no shipment is being tracked right now.')}</p>
          ) : (
            <div className="divide-y divide-slate-800/50">
              {data.rows.slice(0, shown).map((r) => (
                // Facts on the left at a fixed width; the timeline takes the rest of the row.
                <div key={r.c.key} className="flex flex-col lg:flex-row lg:items-center gap-x-8 gap-y-2 px-4 sm:px-5 py-3">
                  <div className="min-w-0 lg:w-[420px] xl:w-[480px] lg:flex-shrink-0 space-y-0.5">
                    {poLine(r.c)}
                    <p className={`text-[13px] font-bold ${TONE_MAIN[r.tone]}`}>{say(r.main)}</p>
                    {r.sub && <p className={`text-[11px] ${TONE_SUB[r.tone]}`}>{say(r.sub)}</p>}
                    {goodsLine(r.goods, 2)}
                  </div>
                  <div className="min-w-0 flex-1 flex items-end gap-4">
                    <div className="min-w-0 flex-1"><BoardTimeline r={r.c} today={today} /></div>
                    <span className="hidden sm:block flex-shrink-0 text-[10px] text-slate-600 whitespace-nowrap">{ago(r.updatedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {data.rows.length > shown && (
            <div className="px-4 sm:px-5 py-2.5 border-t border-slate-800/70">
              <Link href="/purchasing?tab=lookup&ship=1" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">
                {tf('+{n} more on the way', { n: data.rows.length - shown })} →
              </Link>
            </div>
          )}

          {/* Delivered lately — one line each, newest first, so "did it come in?" is answered here too. */}
          {data.delivered.length > 0 && (
            <div className="border-t border-slate-800/70">
              <p className="px-4 sm:px-5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{doneLabel}</p>
              <div className="divide-y divide-slate-800/40">
                {data.delivered.slice(0, shownDone).map((d) => (
                  <div key={d.c.key} className="grid grid-cols-1 lg:grid-cols-[420px_minmax(0,1fr)] xl:grid-cols-[480px_minmax(0,1fr)] gap-x-8 gap-y-0.5 px-4 sm:px-5 py-2 items-baseline">
                    <div className="min-w-0 flex items-baseline gap-2">
                      <div className="min-w-0 flex-1">{poLine(d.c)}</div>
                      <span className="flex-shrink-0 text-[11px] font-semibold text-emerald-300">{tf('Delivered {date}', { date: fmtDate(d.on) })}</span>
                    </div>
                    <div className="min-w-0">{goodsLine(d.goods, 3)}</div>
                  </div>
                ))}
              </div>
              {data.delivered.length > shownDone && (
                <p className="px-4 sm:px-5 py-2 text-[11px] text-slate-600">{tf('+{n} more', { n: data.delivered.length - shownDone })}</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * How long suppliers take — the dashboard face of /suppliers/lead-times, from
 * the same digest the page heads with, so the two can never disagree.
 *
 * Sea, air and local are shown apart and never averaged together: a 66-day sea
 * median says nothing about an air order. The list is SUPPLIERS to look at,
 * not items — the late items themselves are Arriving soon's job.
 */
const VIA_NAME: Record<ShipVia, string> = { Sea: 'Sea', Air: 'Air', Local: 'Local' };
/**
 * A whole analysis screen as one dashboard panel — Spend & Cash's three views
 * (owner, 2026-10-23: "insights spend and cash should be part of dashboard").
 * The view inside is the same component the full screen draws, not a copy;
 * the head's link opens it at full width.
 */
export function InsightCard({ title, meta, href, children }: {
  title: string;
  meta?: string;
  href: string;
  children: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead title={title} meta={meta}
        right={<Link href={href} className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">{t('Full screen')} →</Link>} />
      <div className="p-4 sm:p-5 min-w-0 overflow-x-auto">{children}</div>
    </div>
  );
}

/**
 * Exchange rates — today's KlikBCA e-Rate, the rate rounded up, the company
 * rate it feeds, and the latest changes (owner, 2026-10-24: "Dashboard in
 * ICAPROC should display the daily currency rates, both the real rates and
 * rounded up rates. And log of changes (if any)"). Reads 9.2 (the morning
 * readings) and 9.1 (the company rate and its log); both are buy side only.
 */
export function FxRatesCard() {
  const { t, tf } = useT();
  const { rows } = useFxBenchmarks();
  const [readings, setReadings] = useState<FxReference[] | null>(null);
  useEffect(() => {
    let live = true;
    createSupabaseClient().from('9.2_fx_reference_rates').select('rate_date, currency, buy, sell, quoted_at')
      .order('rate_date', { ascending: false }).limit(20)
      .then(({ data }) => { if (live) setReadings((data ?? []) as FxReference[]); }, () => { if (live) setReadings([]); });
    return () => { live = false; };
  }, []);
  const current = currentBenchmarks(rows);
  const log = benchmarkLog(rows).slice(0, 5);
  const latest = (ccy: string) => (readings ?? []).filter((r) => r.currency === ccy);
  const setter = (source?: string | null, email?: string | null) =>
    (source === 'bca-erate' ? t('KlikBCA e-Rate (automatic)') : personName(email ?? ''));
  const currencies = Object.keys(BCA_CODES);
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead title={t('Exchange rates')}
        meta={(readings ?? [])[0]?.quoted_at ? `KlikBCA e-Rate · ${readings![0].quoted_at}` : ''}
        right={<Link href="/settings?tab=fx" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">{t('Exchange rates')} →</Link>} />
      {readings === null ? (
        <div className="p-4 sm:p-5"><div className="h-16 bg-slate-800/40 rounded-lg animate-pulse" /></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-slate-800/70">
          <div className="divide-y divide-slate-800/60">
            {currencies.map((c) => {
              const [today, before] = latest(c);
              const company = current.get(c);
              const sell = today ? Number(today.sell) : null;
              const move = sell != null && before ? (sell / Number(before.sell) - 1) * 100 : null;
              const rounded = sell != null ? roundUpToHundred(sell) : null;
              const apart = rounded != null && company ? (rounded / Number(company.rate) - 1) * 100 : null;
              return (
                <div key={c} className="px-4 sm:px-5 py-3 grid grid-cols-[2.25rem_1fr_1fr_1fr] items-baseline gap-x-3">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{c}</span>
                  <span className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">{t('e-Rate sell')}</span>
                    <span className="text-sm font-semibold text-slate-200 tabular-nums">{sell != null ? fmtInt(sell) : '—'}</span>
                    {move != null && Math.abs(move) >= 0.05 && (
                      <span className={`sm:ml-1.5 block sm:inline text-[11px] tabular-nums ${move > 0 ? 'text-red-300' : 'text-emerald-300'}`}>{move > 0 ? '▲' : '▼'} {Math.abs(move).toFixed(1)}%</span>
                    )}
                    {today?.buy != null && <span className="block text-[11px] text-slate-500 tabular-nums">{tf('buy {rate}', { rate: fmtInt(Number(today.buy)) })}</span>}
                  </span>
                  <span>
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">{t('Rounded up')}</span>
                    <span className="text-sm font-semibold text-slate-200 tabular-nums">{rounded != null ? fmtInt(rounded) : '—'}</span>
                  </span>
                  <span className="text-right min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">{t('Company rate')}</span>
                    <span className="text-base font-bold text-white tabular-nums">{company ? fmtInt(Number(company.rate)) : '—'}</span>
                    {apart != null && rounded != null && company && followsAt(rounded, Number(company.rate)) && (
                      <span className="block text-[11px] text-amber-300 tabular-nums">{tf('{pct}% apart', { pct: apart.toFixed(1) })}</span>
                    )}
                  </span>
                </div>
              );
            })}
            {(readings ?? []).length === 0 && (
              <p className="px-4 sm:px-5 py-3 text-[12px] text-slate-500">{t('No KlikBCA reading yet: the first one arrives with the morning check.')}</p>
            )}
          </div>
          <div className="border-t lg:border-t-0 border-slate-800/70">
            <p className="px-4 sm:px-5 pt-3 text-[10px] uppercase tracking-wider text-slate-500">{t('Changes to the company rate')}</p>
            {log.length === 0 ? (
              <p className="px-4 sm:px-5 py-3 text-[12px] text-slate-500">{t('No rate has been set yet.')}</p>
            ) : (
              <div className="pb-2">
                {log.map((r) => {
                  const rate = Number(r.rate);
                  const chg = r.previous ? (rate / r.previous - 1) * 100 : null;
                  return (
                    <div key={r.benchmark_id} className="px-4 sm:px-5 py-1.5 flex flex-wrap items-baseline gap-x-3 text-[12px]">
                      <span className="text-slate-500 tabular-nums w-16 shrink-0">{fmtDay(r.set_at)}</span>
                      <span className="font-semibold text-slate-300 w-9">{r.currency}</span>
                      <span className="font-semibold text-white tabular-nums">{fmtInt(rate)}</span>
                      <span className="text-slate-500 tabular-nums">
                        {r.previous == null ? t('first rate')
                          : <>{tf('was {rate}', { rate: fmtInt(r.previous) })} <span className={chg! > 0 ? 'text-red-300' : 'text-emerald-300'}>({chg! > 0 ? '+' : ''}{chg!.toFixed(1)}%)</span></>}
                      </span>
                      <span className={`ml-auto ${r.source === 'bca-erate' ? 'text-sky-300' : 'text-slate-400'}`}>{setter(r.source, r.set_by_email)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function LeadTimesCard({ data }: { data: { leads: SupplierLead[]; names: Map<string, string> } | null }) {
  const { t, tf } = useT();
  const days = (d: number) => (d === 1 ? t('1 day') : tf('{d} days', { d }));
  const via = (v: ShipVia | null) => t(v ? VIA_NAME[v] : 'Not set');
  const dg = data ? leadDigest(data.leads) : null;
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('Supplier lead times')}
        meta={dg && dg.received + dg.open > 0
          ? [tf('{n} received', { n: dg.received }), tf('{n} still open', { n: dg.open })].join(' · ')
          : ''}
        right={
          <Link href="/suppliers/lead-times" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">
            {t('Lead Times')} →
          </Link>
        }
      />

      {dg === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : dg.received + dg.open === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">{t('No purchase orders to measure yet.')}</p>
      ) : (
        <>
          <div className="px-4 sm:px-5 py-3 flex flex-wrap gap-2 border-b border-slate-800/50">
            {dg.byVia.map((b) => (
              <div key={b.via ?? 'none'} className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-1.5 min-w-[7rem]">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{via(b.via)}</div>
                <div className="text-sm font-semibold tabular-nums text-white">{b.stats ? days(b.stats.median) : '—'}</div>
                <div className="text-[10px] text-slate-500">{tf('{n} POs', { n: b.count })}</div>
              </div>
            ))}
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-1.5 min-w-[7rem]">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">{t('On time against the quote')}</div>
              <div className="text-sm font-semibold tabular-nums text-white">{dg.promised ? `${dg.onTime} / ${dg.promised}` : '—'}</div>
              <div className="text-[10px] text-slate-500">{t('POs whose quote stated a lead time')}</div>
            </div>
            <div className={`rounded-xl border px-3 py-1.5 min-w-[7rem] ${dg.lateOpen ? 'border-red-500/40 bg-red-500/5' : 'border-slate-800 bg-slate-900/40'}`}>
              <div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Open POs now late')}</div>
              <div className={`text-sm font-semibold tabular-nums ${dg.lateOpen ? 'text-red-300' : 'text-white'}`}>{dg.lateOpen}</div>
              <div className="text-[10px] text-slate-500">{t('past the quoted date, or past the supplier usual time')}</div>
            </div>
          </div>
          <div className="px-4 sm:px-5 pt-2.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">{t('Suppliers to look at first')}</div>
          <div className="divide-y divide-slate-800/50">
            {dg.watch.map((l) => {
              const late = l.promise ? l.promise.measured - l.promise.onTime : 0;
              return (
                <Link key={l.supplierId} href={`/suppliers/lead-times?supplier=${encodeURIComponent(l.supplierId)}`}
                  className="flex items-center gap-x-2.5 gap-y-1 flex-wrap px-4 sm:px-5 py-2.5 hover:bg-white/[0.02] transition-colors">
                  <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${l.overdue ? 'bg-red-400' : late ? 'bg-amber-400' : 'bg-sky-400'}`} />
                  <span className="min-w-0 flex-1 sm:flex-none sm:max-w-[280px] text-[13px] font-semibold text-slate-100 truncate">
                    {data!.names.get(l.supplierId) || t('Unknown supplier')}
                  </span>
                  <span aria-hidden className="basis-full h-0 sm:hidden" />
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {l.byVia.filter((b) => b.poToReceived).map((b) => `${via(b.via)} ${days(b.poToReceived!.median)}`).join(' · ') || tf('{n} still open', { n: l.open })}
                  </span>
                  <span className={`ml-auto flex-shrink-0 text-[11px] font-bold tabular-nums ${l.overdue ? 'text-red-300' : late ? 'text-amber-300' : 'text-slate-500'}`}>
                    {l.overdue ? tf('{n} late', { n: l.overdue })
                      : l.promise ? tf('{on} of {all} on time', { on: l.promise.onTime, all: l.promise.measured })
                      : tf('{n} POs', { n: l.completed + l.open })}
                  </span>
                </Link>
              );
            })}
          </div>
          {dg.odd + dg.noDate > 0 && (
            <p className="px-4 sm:px-5 py-2.5 border-t border-slate-800/70 text-[11px] text-slate-600">
              {tf('{n} POs have dates to fix, see Lead Times.', { n: dg.odd + dg.noDate })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * One kind of event, five deep — the narrow counterpart to the mixed activity
 * stream beside it.
 *
 * The stream answers "what has everyone been doing"; these answer "show me the
 * payments", which is a different question and a poor one to answer by
 * scrolling past everything else. Same rows, same links, different question.
 *
 * WHAT IT DOES NOT CONTAIN IS PART OF WHAT IT SAYS. A payments feed for a
 * sell-side reader holds customer receipts and nothing else, because supplier
 * payments are the buy price read backwards and buy-side only. A list headed
 * "Last payments" showing half the payments would read as all of them, so the
 * card names the directions it carries.
 */
export function FeedCard({ title, feed, href, empty, showMoney = false }: {
  title: string;
  feed: Feed | null;
  href: string;
  empty: string;
  showMoney?: boolean;
}) {
  const { t } = useT();
  const bothDirections = feed?.includes.includes('in') && feed?.includes.includes('out');
  const oneDirectionOnly = feed && !bothDirections && (feed.includes.includes('in') || feed.includes.includes('out'));
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden h-full flex flex-col">
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-800/70">
        <h2 className="text-sm font-bold text-white flex-1 min-w-0 truncate">{t(title)}</h2>
        <Link href={href} className="text-[11px] text-slate-500 hover:text-emerald-300 transition-colors whitespace-nowrap">
          {t('All')} →
        </Link>
      </div>

      {feed === null ? (
        <div className="p-4 space-y-2">
          {[...Array(4)].map((_, i) => <div key={i} className="h-8 bg-slate-800/40 rounded-lg animate-pulse" />)}
        </div>
      ) : feed.rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-slate-500 flex-1">{t(empty)}</p>
      ) : (
        <div className="divide-y divide-slate-800/50 flex-1">
          {feed.rows.map((r) => (
            <Link key={r.key} href={r.href}
              className="flex items-baseline gap-2 px-4 py-2 hover:bg-slate-800/40 transition-colors group">
              {/* Direction is the first thing read on a money row: emerald in,
                  rose out — the colours the rest of the app already uses. */}
              <span className={`w-1.5 h-1.5 rounded-full self-center flex-shrink-0 ${
                r.direction === 'in' ? 'bg-emerald-400' : r.direction === 'out' ? 'bg-rose-400' : 'bg-slate-600'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-semibold text-slate-200 group-hover:text-white truncate">{r.title}</span>
                <span className="block text-[10px] text-slate-500 truncate">
                  {r.sub}
                  {r.badge ? ` · ${r.badge}` : ''}
                </span>
              </span>
              <span className="flex-shrink-0 text-right">
                {showMoney && r.amount != null && (
                  <span className={`block text-[12px] font-extrabold tabular-nums ${
                    r.direction === 'out' ? 'text-rose-300' : 'text-emerald-300'}`}>
                    {fmtIdr(r.amount)}
                  </span>
                )}
                <span className="block text-[10px] tabular-nums text-slate-600">{fmtDate(r.at)}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Only where it changes the meaning: a feed carrying one direction of
          the money must not be read as carrying both. */}
      {oneDirectionOnly && (
        <p className="px-4 py-2 border-t border-slate-800/70 text-[10px] text-slate-600">
          {feed!.includes.includes('in')
            ? t('Money in only — supplier payments are buy-side.')
            : t('Money out only — customer receipts are not shown here.')}
        </p>
      )}
    </div>
  );
}

/**
 * A league table — the ten names that earned the most, and how much of the
 * whole they are.
 *
 * TWO MEASURES, ONE BOARD. Revenue and gross profit answer different
 * questions and routinely disagree: the biggest seller is often not the
 * biggest earner, and seeing that flip when you press Profit is the entire
 * value of putting them on one card. The choice is remembered per person.
 *
 * PROFIT IS NOT OFFERED TO EVERYONE. Gross profit is revenue minus what the
 * goods cost us, so the toggle appears only for a role that may see item
 * economics — and for anyone else the cost is never even fetched, so the board
 * ranks by revenue and says which measure it used rather than quietly serving
 * a different one.
 *
 * THE SHARE IS PART OF THE ANSWER. "Top 10" of four names says almost nothing;
 * the same four with "62% of everything delivered" says whether the business
 * rests on one customer. The bar is that share, not a bar for its own sake.
 */
export function TopBoard({ title, board, by, onPick, noun, period, canProfit, href }: {
  title: string;
  board: Leaderboard | null;
  by: RankBy;
  onPick: (b: RankBy) => void;
  noun: string;
  period: string;
  canProfit: boolean;
  href: string;
}) {
  const { t, tf } = useT();
  // The toggle needs BOTH: permission to see cost, and cost actually in hand.
  const profitOffered = canProfit && (board?.profitKnown ?? false);
  const measure = (r: { revenue: number; profit: number }) => (by === 'profit' ? r.profit : r.revenue);
  const windowLabel = period === 'all' ? t('all time') : tf('last {days} days', { days: period });
  // The plural lives in the noun itself, not glued on as an "s" — Indonesian
  // has no plural form to glue.
  const nounText = t(noun);

  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 sm:px-5 py-3.5 border-b border-slate-800/70 flex-wrap">
        <h2 className="text-sm font-bold text-white">{t(title)}</h2>
        <span className="text-[10px] uppercase tracking-widest text-slate-600">{windowLabel}</span>
        {profitOffered && (
          <div className="ml-auto flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-slate-900/60">
            {(['revenue', 'profit'] as RankBy[]).map((k) => (
              <button key={k} onClick={() => onPick(k)} aria-pressed={by === k}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                  by === k ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-500 hover:text-slate-200'}`}>
                {k === 'revenue' ? t('Revenue') : t('Profit')}
              </button>
            ))}
          </div>
        )}
        <Link href={href} className={`${profitOffered ? '' : 'ml-auto'} text-[11px] text-slate-500 hover:text-emerald-300 transition-colors whitespace-nowrap`}>
          {t('Details')} →
        </Link>
      </div>

      {board === null ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(4)].map((_, i) => <div key={i} className="h-7 bg-slate-800/40 rounded-lg animate-pulse" />)}
        </div>
      ) : board.rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-slate-500">
          {t('Nothing has been delivered in this period yet. A sale counts from the day the goods ship, not the day the order is signed.')}
        </p>
      ) : (
        <>
          <ol className="divide-y divide-slate-800/50">
            {board.rows.map((r, i) => {
              const v = measure(r);
              const negative = v < 0;
              return (
                <li key={r.key} className="relative px-4 sm:px-5 py-2">
                  {/* The share, drawn behind the row rather than beside it, so
                      the numbers stay on one line on a phone. */}
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-emerald-500/[0.07]"
                    style={{ width: `${Math.round(r.share * 100)}%` }} />
                  <div className="relative flex items-baseline gap-2.5">
                    <span className="text-[10px] font-bold tabular-nums text-slate-600 w-4 flex-shrink-0">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-slate-100 truncate">{r.name}</span>
                      <span className="block text-[10px] text-slate-500 truncate">
                        {r.sub}
                        {by === 'profit' && r.margin != null && ` · ${tf('{pct}% margin', { pct: r.margin.toFixed(0) })}`}
                        {r.estimated && ` · ${t('cost estimated')}`}
                      </span>
                    </span>
                    <span className={`flex-shrink-0 text-[13px] font-extrabold tabular-nums ${
                      negative ? 'text-rose-300' : by === 'profit' ? 'text-emerald-300' : 'text-slate-100'}`}>
                      {fmtIdr(v)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="px-4 sm:px-5 py-2.5 border-t border-slate-800/70 space-y-1">
            <p className="text-[11px] text-slate-600">
              {/* The denominator, always — a top ten of four is not a league
                  table, and saying so costs one line. */}
              {board.nameCount <= board.rows.length
                ? tf('All {n} {noun} that have sold in this period.', { n: board.nameCount, noun: nounText })
                : tf('Top {shown} of {n} {noun} that have sold.', { shown: board.rows.length, n: board.nameCount, noun: nounText })}
              {board.positiveTotal > 0 && ` ${tf('These carry {pct}% of the total.',
                { pct: Math.round(board.rows.reduce((s, r) => s + r.share, 0) * 100) })}`}
            </p>
            {!profitOffered && canProfit && (
              <p className="text-[11px] text-slate-600">{t('Ranked by revenue — the cost of these goods could not be read.')}</p>
            )}
            {board.anyEstimated && by === 'profit' && (
              <p className="text-[11px] text-amber-300/80">
                {t('Some of this profit uses today’s average cost, because those deliveries predate the stock ledger.')}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The warehouse's two alarms on the dashboard itself: Shortages = committed
 * orders that cannot ship today (red, /stock's exact rule), Reorder = items
 * whose live + incoming just crossed the reorder point (amber — demand rate ×
 * measured lead time says the next PO is due). Full detail stays on /stock;
 * this section is the daily glance.
 */
export function StockAlerts({ shortages, reorders }: { shortages: ShortageAlert[] | null; reorders: ReorderAlert[] | null }) {
  const { t, tf } = useT();
  const loading = shortages === null || reorders === null;
  const quiet = !loading && shortages.length === 0 && reorders.length === 0;
  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl overflow-hidden">
      <CardHead
        title={t('Stock alerts')}
        meta={!loading
          ? [shortages.length > 0 ? tf('{n} short', { n: shortages.length }) : '',
             reorders.length > 0 ? tf('{n} to reorder', { n: reorders.length }) : ''].filter(Boolean).join(' · ')
          : ''}
        right={(
          <Link href="/stock" className="text-[11px] text-slate-500 hover:text-sky-300 transition-colors">
            {t('Stock')} →
          </Link>
        )}
      />

      {loading ? (
        <div className="p-4 sm:p-5 space-y-2">
          {[...Array(2)].map((_, i) => <div key={i} className="h-12 bg-slate-800/40 rounded-xl animate-pulse" />)}
        </div>
      ) : quiet ? (
        <p className="px-5 py-6 text-center text-xs text-slate-500">
          {t('Nothing to flag — every committed order can ship, and no item is at its reorder point.')}
        </p>
      ) : (
        <div className="divide-y divide-slate-800/50">
          {/* Shortages first — these are blocking revenue TODAY */}
          {shortages.map((sh) => (
            <div key={`sh-${sh.component_id}`} className="px-4 sm:px-5 py-3">
              {/* Same phone shape as the arrival rows: the item gets the first
                  line, everything measuring it the second. */}
              <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 flex-shrink-0" />
                <span className="min-w-0 flex-1 sm:flex-none sm:max-w-[340px] text-[13px] font-semibold text-white truncate">{sh.name}</span>
                <span aria-hidden className="basis-full h-0 sm:hidden" />
                <span className="text-[11px] tabular-nums text-red-300 font-bold">
                  {tf('short {qty}', { qty: `${fmtInt(sh.short)}${sh.unit ? ` ${sh.unit}` : ''}` })}
                </span>
                <span className="text-[10px] tabular-nums text-slate-500">
                  {tf('have {have} · committed {committed}', { have: fmtInt(sh.physical), committed: fmtInt(sh.committed) })}
                </span>
                <span className="ml-auto flex flex-wrap gap-1.5">
                  {sh.orders.slice(0, 3).map((o) => (
                    <Link key={`${o.quote_id}-${o.number}`} href={`/sales/${o.quote_id}`}
                      title={tf('{customer} — waiting on {qty}', {
                        customer: o.customer || t('No customer'),
                        qty: `${fmtInt(o.qty)}${sh.unit ? ` ${sh.unit}` : ''}`,
                      })}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800/70 hover:bg-slate-700 transition-colors font-mono text-[10px] text-violet-300">
                      {o.number}
                    </Link>
                  ))}
                  {sh.orders.length > 3 && <span className="text-[10px] text-slate-600 self-center">+{sh.orders.length - 3}</span>}
                </span>
              </div>
            </div>
          ))}
          {/* Then the reorder points — the shortages that haven't happened yet */}
          {reorders.map((a) => (
            <div key={`ro-${a.component_id}`} className="px-4 sm:px-5 py-3">
              <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${a.urgent ? 'bg-red-400' : 'bg-amber-400 opacity-80'}`} />
                <span className="min-w-0 flex-1 sm:flex-none sm:max-w-[340px] text-[13px] font-semibold text-slate-200 truncate">{a.name}</span>
                <span aria-hidden className="basis-full h-0 sm:hidden" />
                <span className="text-[11px] tabular-nums text-amber-300 font-bold">
                  {tf('order ~{qty}', { qty: `${fmtInt(a.suggestedQty)}${a.unit ? ` ${a.unit}` : ''}` })}
                </span>
                {a.urgent && (
                  <span className="text-[10px] font-bold text-red-300 uppercase tracking-wide"
                    title={t('At the current demand rate, stock runs out before a PO raised today could arrive')}>
                    {t('stock-out before replenishment')}
                  </span>
                )}
                <span className="text-[10px] tabular-nums text-slate-500">
                  {(a.incoming > 0
                    ? tf('live {live} + {incoming} incoming · covers {cover}d · lead {lead}d', {
                        live: fmtInt(a.live), incoming: fmtInt(a.incoming),
                        cover: Math.round(a.coverDays), lead: Math.round(a.leadDays) })
                    : tf('live {live} · covers {cover}d · lead {lead}d', {
                        live: fmtInt(a.live), cover: Math.round(a.coverDays), lead: Math.round(a.leadDays) })
                  ) + (a.leadMeasured ? '' : ` ${t('(est.)')}`)}
                </span>
                <Link href="/purchasing?tab=quoting"
                  className="ml-auto text-[10px] px-2 py-0.5 rounded-lg bg-sky-500/10 text-sky-300 ring-1 ring-sky-500/25 hover:bg-sky-500/20 transition-colors whitespace-nowrap self-center">
                  {t('New PO →')}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One stream instead of five parallel feeds — a sales document no longer hides
 * behind a wall of purchase orders, and the space that bought pays for the
 * queue above.
 */
/**
 * The position strip — the four numbers that ARE the business before any list:
 * cash held, cash owed to us, cash we owe, and how many days one rupiah takes
 * to come back. Tiles gate individually by capability, exactly like the nav.
 */
export function PositionStrip({ data, perms }: { data: PositionData | null; perms: RolePermissions }) {
  const { t, tf } = useT();
  const loading = data === null;
  const dashOr = (ready: boolean, v: () => string) => (loading ? '—' : ready ? v() : '—');
  const d = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n)}d`);

  const tiles: { key: string; label: string; value: string; sub: React.ReactNode; color: string; ring: string }[] = [];

  if (perms.canViewBanks) {
    const cash = data?.cash;
    const idrEntry = cash?.byCurrency.find((c) => c.currency === 'IDR');
    const others = (cash?.byCurrency ?? []).filter((c) => c.currency !== 'IDR');
    tiles.push({
      key: 'cash', label: t('Cash'), color: 'text-amber-300', ring: 'ring-amber-500/20',
      value: dashOr(!!cash, () => (idrEntry || !others.length ? fmtIdr(idrEntry?.total ?? 0) : `${others[0].currency} ${fmtInt(others[0].total)}`)),
      sub: !cash ? (loading ? t('across all bank accounts') : t('unavailable right now')) : (
        <>{tf(cash.accounts === 1 ? '{n} account' : '{n} accounts', { n: cash.accounts })}
          {others.length > 0 && idrEntry ? ` · + ${others.map((c) => `${c.currency} ${fmtInt(c.total)}`).join(' · ')}` : ''}</>
      ),
    });
  }
  if (perms.sellSide) {
    const ar = data?.ar;
    tiles.push({
      key: 'ar', label: t('Owed to us'), color: 'text-emerald-300', ring: 'ring-emerald-500/20',
      value: dashOr(!!ar, () => fmtIdr(ar!.outstanding)),
      sub: !ar ? (loading ? t('open customer invoices') : t('unavailable right now'))
        : ar.openCount === 0 ? t('every invoice is settled') : (
        <>{tf(ar.openCount === 1 ? '{n} open invoice' : '{n} open invoices', { n: ar.openCount })}
          {ar.overdue > 0 && <span className="text-amber-400"> · {tf('{amount} overdue', { amount: fmtIdr(ar.overdue) })}</span>}</>
      ),
    });
  }
  if (perms.buySide) {
    const ap = data?.ap;
    const it = data?.inTransit;
    // Cash already gone on goods not yet in the warehouse — often prepaid imports,
    // which is exactly what pushes DPO negative. Shown beside "we owe", never in it.
    const transit = it && it.paidIdr > 0 ? (
      <span className="block text-slate-500 mt-0.5">
        {tf('{amount} on the water', { amount: fmtIdr(it.paidIdr) })}
        {it.overdueCount > 0 && <span className="text-amber-400"> · {tf('{n} overdue', { n: it.overdueCount })}</span>}
      </span>
    ) : null;
    tiles.push({
      key: 'ap', label: t('We owe'), color: 'text-sky-300', ring: 'ring-sky-500/20',
      value: dashOr(!!ap, () => fmtIdr(ap!.outstanding)),
      sub: !ap ? (loading ? t('unpaid across active POs') : t('unavailable right now')) : (
        <>
          {ap.openCount === 0 ? t('every active PO is paid') : (
            <>{tf(ap.openCount === 1 ? '{n} PO' : '{n} POs', { n: ap.openCount })}
              {ap.receivedOwed > 0 && <span className="text-amber-400"> · {tf('{amount} for goods received', { amount: fmtIdr(ap.receivedOwed) })}</span>}
              {ap.excludedNoRate > 0 ? ` · ${tf('{n} unrated excl.', { n: ap.excludedNoRate })}` : ''}</>
          )}
          {transit}
        </>
      ),
    });
  }
  if (perms.canViewEconomics) {
    const ccc = data?.ccc;
    // Why we cannot measure, in the words of the thing that would fix it. A
    // panel that says "needs delivered COGS" when five deliveries DID happen —
    // three of them booked with no unit cost — sends the reader looking in the
    // wrong place.
    const cannot = (c: NonNullable<typeof ccc>) =>
      c.outMoves === 0
        ? t('nothing delivered in the last 90d to measure against')
        : c.uncostedOutMoves > 0
          ? tf(c.outMoves === 1
              ? '{n} delivery in 90d, {uncosted} with no cost — too little to measure'
              : '{n} deliveries in 90d, {uncosted} with no cost — too little to measure',
              { n: c.outMoves, uncosted: c.uncostedOutMoves })
          : tf(c.outMoves === 1
              ? '{n} delivery in 90d — too little to measure'
              : '{n} deliveries in 90d — too little to measure',
              { n: c.outMoves });
    // A negative DPO means we paid before the goods arrived, which LENGTHENS
    // the cycle. "− DPO −23d" is arithmetically right and reads as a typo.
    const cycle = (c: NonNullable<typeof ccc>) =>
      c.dpo != null && c.dpo < 0
        ? tf('DIO {dio} + DSO {dso} + {prepaid} prepaid · 90-day basis',
            { dio: d(c.dio), dso: d(c.dso), prepaid: d(-c.dpo) })
        : tf('DIO {dio} + DSO {dso} − DPO {dpo} · 90-day basis',
            { dio: d(c.dio), dso: d(c.dso), dpo: d(c.dpo) });
    tiles.push({
      key: 'ccc', label: t('CCC · the runway'), color: 'text-slate-100', ring: 'ring-white/10',
      value: dashOr(!!ccc, () => (ccc!.ccc == null ? '—' : `${Math.round(ccc!.ccc)}d`)),
      sub: !ccc ? (loading ? t('cash out → cash back, in days') : t('unavailable right now'))
        : ccc.ccc == null ? cannot(ccc) : cycle(ccc),
    });
  }

  if (!tiles.length) return null;
  const cols = ({ 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' } as Record<number, string>)[tiles.length];
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 ${cols} gap-4 xl:gap-5`}>
      {/* `tile`, not `t` — the map parameter used to shadow the translator. */}
      {tiles.map((tile) => (
        <div key={tile.key} className={`bg-slate-900/60 border border-slate-800/80 ring-1 ${tile.ring} rounded-2xl p-4 xl:p-5`}>
          <p className="text-[10px] xl:text-[11px] font-semibold uppercase tracking-widest text-slate-500 mb-1.5">{tile.label}</p>
          <p className={`text-2xl xl:text-3xl font-extrabold tabular-nums ${tile.color} leading-none`}><FitText text={tile.value} /></p>
          <p className="text-[11px] text-slate-600 mt-1.5">{tile.sub}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * Month in motion — this month so far against the SAME days of last month
 * (the 9th compares to the 9th, never to a whole month), so the answer to
 * "are we ahead or behind?" is honest on any day of the month.
 */
export function MonthMotion({ rows }: { rows: MotionRow[] | null }) {
  const { t, tf } = useT();
  if (rows !== null && rows.length === 0) return null;
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl p-5">
      <div className="flex items-baseline gap-2.5 mb-3">
        <h2 className="text-sm font-bold text-white">{t('Month in motion')}</h2>
        <span className="text-[10px] uppercase tracking-widest text-slate-600">{t('vs same days last month')}</span>
      </div>
      {rows === null ? (
        <div className="space-y-1.5">{[...Array(3)].map((_, i) => <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse" />)}</div>
      ) : (
        <div className="space-y-1">
          {rows.map((r) => {
            const up = r.deltaPct != null && r.deltaPct >= 0;
            // Paid-out moving is neither win nor loss — it is just cash leaving on plan
            const tone = r.key === 'paid-out' ? 'text-slate-400'
              : r.deltaPct == null ? 'text-slate-500' : up ? 'text-emerald-400' : 'text-rose-400';
            return (
              <div key={r.key} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-800/20">
                <span className="text-xs font-semibold text-slate-300 w-[4.5rem] flex-shrink-0">{t(r.label)}</span>
                <span className="text-[13px] font-extrabold tabular-nums text-slate-100 truncate">{fmtIdr(r.now)}</span>
                <span className={`ml-auto flex-shrink-0 text-[11px] font-bold tabular-nums ${tone}`}
                  title={tf('Same days last month: {amount}', { amount: fmtIdr(r.prev) })}>
                  {r.deltaPct == null ? (r.now > 0 ? t('no base') : '—') : `${up ? '▲' : '▼'} ${Math.abs(Math.round(r.deltaPct))}%`}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The AI's read of the same numbers the page shows — ONE proposed step and its
 * economic consequence, cached for the day so the dashboard stays instant.
 * It only ever sees what this role's own tiles and queue already render.
 */
const NEXT_STEP_CACHE = 'icaproc_nextstep_v1';

export function NextStepCard({ position, queue, role }: { position: PositionData | null; queue: ActionItem[] | null; role: string }) {
  const { t } = useT();
  const supabase = createSupabaseClient();
  const [state, setState] = useState<{ s: 'idle' | 'loading' | 'done' | 'error'; text?: string }>({ s: 'idle' });
  const ready = position !== null && queue !== null;

  const load = useCallback(async (force: boolean) => {
    if (!ready) return;
    const today = new Date().toISOString().slice(0, 10);
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(NEXT_STEP_CACHE) ?? 'null') as { date: string; role: string; text: string } | null;
        if (c?.text && c.date === today && c.role === role) { setState({ s: 'done', text: c.text }); return; }
      } catch { /* stale cache is just re-asked */ }
    }
    setState({ s: 'loading' });
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('no session');
      const idrOf = (ccy: 'IDR') => position!.cash?.byCurrency.find((c) => c.currency === ccy)?.total ?? null;
      const res = await fetch('/api/next-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          position: {
            cashIdr: position!.cash ? (idrOf('IDR') ?? 0) : null,
            cashOther: position!.cash?.byCurrency.filter((c) => c.currency !== 'IDR'),
            arOutstanding: position!.ar?.outstanding, arOverdue: position!.ar?.overdue, arCount: position!.ar?.openCount,
            apOutstanding: position!.ap?.outstanding, apReceivedOwed: position!.ap?.receivedOwed, apCount: position!.ap?.openCount,
            ccc: position!.ccc?.ccc, dio: position!.ccc?.dio, dso: position!.ccc?.dso, dpo: position!.ccc?.dpo,
            stockValue: position!.ccc?.stockValue,
          },
          motion: position!.motion.map((m) => ({ label: m.label, now: m.now, prev: m.prev })),
          queue: (queue ?? []).map((q) => ({ title: q.title, detail: q.detail, amount: q.amount })),
        }),
      });
      const j = await res.json() as { suggestion?: string; error?: string };
      if (!res.ok || !j.suggestion) throw new Error(j.error || 'failed');
      try { localStorage.setItem(NEXT_STEP_CACHE, JSON.stringify({ date: today, role, text: j.suggestion })); } catch { /* private mode */ }
      setState({ s: 'done', text: j.suggestion });
    } catch { setState({ s: 'error' }); }
  }, [ready, position, queue, role]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready && state.s === 'idle') void load(false); }, [ready, state.s, load]);

  return (
    <div className="bg-slate-900/60 border border-slate-800/80 ring-1 ring-violet-500/20 rounded-2xl p-5">
      <div className="flex items-center gap-2.5 mb-2.5">
        <h2 className="text-sm font-bold text-white">{t('Next best step')}</h2>
        <span className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/25">AI</span>
        <button onClick={() => void load(true)} disabled={state.s === 'loading' || !ready}
          title={t('Ask again with today’s numbers')}
          className="ml-auto text-[11px] text-slate-500 hover:text-violet-300 transition-colors disabled:opacity-40">
          ↻ {t('refresh')}
        </button>
      </div>
      {state.s === 'done' ? (
        <p className="text-[13px] leading-relaxed text-slate-200">{state.text}</p>
      ) : state.s === 'error' ? (
        <p className="text-xs text-slate-500">{t('The advisor is unavailable right now — the queue above still ranks what matters by money at stake.')}</p>
      ) : (
        <div className="space-y-1.5">{[...Array(2)].map((_, i) => <div key={i} className="h-4 bg-slate-800/40 rounded-lg animate-pulse" />)}</div>
      )}
      <p className="text-[10px] text-slate-600 mt-2.5">{t('Reads the same numbers this page shows. It proposes — you decide.')}</p>
    </div>
  );
}

export function ActivityStream({ rows }: { rows: ActivityRow[] | null }) {
  const { t } = useT();
  return (
    <div className="bg-slate-900/40 border border-slate-800/80 ring-1 ring-white/5 rounded-2xl p-5 h-full">
      <div className="flex items-center gap-2.5 mb-3">
        <h2 className="text-sm font-bold text-white flex-1">{t('Latest activity')}</h2>
        <span className="text-[10px] uppercase tracking-widest text-slate-600">{t('across every module')}</span>
      </div>
      {rows === null ? (
        <div className="space-y-1.5">{[...Array(8)].map((_, i) => <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse" />)}</div>
      ) : rows.length === 0 ? (
        <p className="text-slate-600 text-xs italic py-8 text-center">{t('Nothing recent.')}</p>
      ) : (
        <div className="space-y-1">
          {rows.map((r) => (
            <Link key={r.key} href={r.href}
              className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-800/20 hover:bg-slate-800/50 transition-colors group">
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${DOMAIN_DOT[r.domain]}`} />
              {/* 5.5rem, not 4.5 (2026-08-25): the badge column was sized for
                  English, where the widest kind is "RECEIVED" at 60px. In
                  Indonesian "PENAWARAN" measures 77px (Rubik 10px/700,
                  tracking-wider) and there is no space in it to wrap on, so at
                  72px it ran out of its own box and over the title beside it.
                  The title truncates, so the 16px comes out of the truncation,
                  not out of the layout. */}
              <span className={`flex-shrink-0 w-[5.5rem] text-[10px] font-bold uppercase tracking-wider ${DOMAIN_TEXT[r.domain]}`}>{t(r.kind)}</span>
              <span className="text-xs font-semibold text-slate-100 group-hover:text-white transition-colors truncate">{r.title}</span>
              {/* A DB status falls back to itself until constants/enums.ts is translated. */}
              <span className="text-[11px] text-slate-500 truncate hidden sm:block">{t(r.sub)}</span>
              <span className="ml-auto flex-shrink-0 text-[10px] text-slate-500 tabular-nums">{fmtDate(r.at)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
