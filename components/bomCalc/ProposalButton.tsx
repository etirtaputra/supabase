'use client';
/**
 * "Create proposal" / "Update proposal" on a BOM calculation (owner,
 * 2026-12-03: snapshot with an update button). Nothing is written until the
 * user has seen what will change: a new proposal shows its size and total, an
 * update lists every line it adds, changes or removes. Rules:
 * lib/bomCalc/proposal.ts; reads and writes: lib/bomProposalWrite.ts.
 */
import React, { useState } from 'react';
import Link from 'next/link';
import { createSupabaseClient } from '@/lib/supabase';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import { badgeMap } from '@/lib/lifecycles';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON } from '@/constants/controls';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import { proposalLines, type ItemField, type ProposalLink } from '@/lib/bomCalc/proposal';
import { createProposal, previewUpdate, applyUpdate, type UpdatePreview, type WriteResult } from '@/lib/bomProposalWrite';
import { fmtN } from './LinkBits';

const STATUS = badgeMap('epc_proposal');
const FIELD_LABEL: Record<ItemField, string> = {
  description: 'Description', brand: 'Brand', quantity: 'Qty', unit: 'Unit',
  cost_price: 'Cost', sell_price: 'Sell price', component_id: 'Catalogue item',
};
const fmtQty = (n: number) => (Number.isInteger(n) ? fmtN(n) : fmtN(n, 2));
const HEADER_LABEL = { kwp_dc: 'kWp DC', kw_ac: 'kW AC', ppn_pct: 'PPN %' } as const;

type Mode = null | { kind: 'create' } | { kind: 'update'; preview: UpdatePreview | null; loading: boolean };

export function ProposalButton({ doc, res, errors, userEmail, onLinked }: {
  doc: BomCalcDoc; res: BomCalcResult; errors: number; userEmail: string;
  /** Save the calculation with this link (the page writes 10.6). */
  onLinked: (link: ProposalLink) => Promise<boolean>;
}) {
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<WriteResult | null>(null);
  const link = doc.proposal ?? null;

  const money = (v: number | string | null) => (v == null || v === '' ? '—' : typeof v === 'number' ? fmtRp(v) : v);
  const fieldVal = (f: ItemField, v: string | number | null) =>
    f === 'cost_price' || f === 'sell_price' ? money(v) : f === 'quantity' ? (v == null ? '—' : fmtQty(Number(v))) : f === 'component_id' ? (v ? t('linked') : '—') : String(v ?? '') || '—';

  const openUpdate = async () => {
    if (!link) return;
    setErr(null); setDone(null);
    setMode({ kind: 'update', preview: null, loading: true });
    try {
      const preview = await previewUpdate(supabase, doc, res, link);
      setMode({ kind: 'update', preview, loading: false });
    } catch (e) {
      setErr((e as Error).message); setMode({ kind: 'update', preview: null, loading: false });
    }
  };

  const run = async (fn: () => Promise<WriteResult>) => {
    setBusy(true); setErr(null);
    try {
      const out = await fn();
      const saved = await onLinked(out.link);
      if (!saved) setErr(tf('{number} was written, but this calculation could not be saved with the link. Save it, then press Update to check.', { number: out.link.quoteNumber }));
      setDone(out); setMode(null);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  const lines = mode?.kind === 'create' ? proposalLines(doc, res) : [];
  const preview = mode?.kind === 'update' ? mode.preview : null;
  const diff = preview?.diff;
  const nChanges = diff ? diff.changes.length + diff.header.length : 0;

  return (
    <>
      {link ? (
        <span className="inline-flex items-center gap-1.5">
          <Link href={`/proposals/${link.quoteId}`} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`} title={t('Open the proposal this calculation wrote')}>
            {link.quoteNumber} ↗
          </Link>
          <button onClick={openUpdate} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Update proposal')}</button>
        </span>
      ) : (
        <button onClick={() => { setErr(null); setDone(null); setMode({ kind: 'create' }); }} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Create proposal')}</button>
      )}

      {done && !mode && (
        <span className="text-[11px] text-emerald-300">
          {done.revisedFrom
            ? tf('Written to {number}, a new revision of {from}.', { number: done.link.quoteNumber, from: done.revisedFrom })
            : tf('Written to {number}.', { number: done.link.quoteNumber })}
        </span>
      )}
      {err && !mode && <span className="text-[11px] text-red-300">{err}</span>}

      {mode && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 overflow-y-auto" onClick={() => !busy && setMode(null)}>
          <div className="w-full max-w-3xl mt-10 rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3 text-xs text-slate-300" onClick={(e) => e.stopPropagation()}>
            {mode.kind === 'create' && (
              <>
                <h2 className="text-sm font-bold text-white">{t('Create a proposal from this calculation')}</h2>
                <p>{tf('A draft EPC proposal with {n} lines in {s} sections — {total} excl. PPN, the same as this calculation.', {
                  n: lines.length, s: new Set(lines.map((l) => `${l.group}|${l.section}`)).size, total: fmtRp(res.totals.total),
                })}</p>
                <p className="text-slate-400">{t('Material lines carry their cost and selling price; installation goes under Services › Installation, one line per category. Rows with quantity 0 stay out.')}</p>
                {lines.some((l) => l.sell == null) && <p className="text-amber-300">{tf('{n} lines are not priced yet. They go in without a price, so the proposal flags them too.', { n: lines.filter((l) => l.sell == null).length })}</p>}
                {errors > 0 && <p className="text-amber-300">{tf('This calculation still has {n} problems (Checks tab). The proposal will carry them.', { n: errors })}</p>}
                <p className="text-slate-500">{t('Later changes here reach the proposal only through Update proposal, after you have seen them.')}</p>
              </>
            )}

            {mode.kind === 'update' && (
              <>
                <h2 className="text-sm font-bold text-white">{tf('Update {number}', { number: link?.quoteNumber ?? '' })}</h2>
                {mode.loading && <p className="text-slate-500">{t('Reading the proposal…')}</p>}
                {!mode.loading && !preview && !err && (
                  <p className="text-amber-300">{t('The proposal this calculation wrote no longer exists. Create a new one instead.')}</p>
                )}
                {preview && diff && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[11px] ${STATUS[String(preview.live.header.status)]?.cls ?? ''}`}>{STATUS[String(preview.live.header.status)]?.label ?? String(preview.live.header.status)}</span>
                      <span className="text-slate-400">{tf('Lines from this calculation: {before} → {after} (selling price, excl. PPN)', { before: fmtRp(diff.before.sell), after: fmtRp(diff.after.sell) })}</span>
                    </div>
                    {preview.locked && nChanges > 0 && (
                      <p className="text-amber-300">{tf('{number} is locked ({status}), so it stays exactly as it is. The update goes into a new draft revision, {rev}, with every line copied, hand-typed ones too.', {
                        number: preview.live.header.quote_number, status: STATUS[String(preview.live.header.status)]?.label ?? '', rev: preview.revisionNumber ?? '',
                      })}</p>
                    )}
                    {nChanges === 0 && <p className="text-emerald-300">{tf('{number} already matches this calculation. Nothing to update.', { number: preview.live.header.quote_number })}</p>}
                    {diff.header.length > 0 && (
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">{t('Project')}</div>
                        {diff.header.map((h) => <div key={h.field}>{HEADER_LABEL[h.field]}: <span className="text-slate-500">{h.from == null ? '—' : fmtN(h.from, 2)}</span> → <span className="text-white">{fmtN(h.to, 2)}</span></div>)}
                      </div>
                    )}
                    {(['add', 'change', 'remove'] as const).map((k) => {
                      const cs = diff.changes.filter((c) => c.kind === k);
                      if (!cs.length) return null;
                      const head = k === 'add' ? tf('Added ({n})', { n: cs.length }) : k === 'change' ? tf('Changed ({n})', { n: cs.length }) : tf('Removed ({n})', { n: cs.length });
                      return (
                        <div key={k}>
                          <div className={`text-[10px] uppercase tracking-wider mb-1 ${k === 'remove' ? 'text-red-300' : k === 'add' ? 'text-emerald-300' : 'text-amber-300'}`}>{head}</div>
                          <ul className="space-y-1 max-h-64 overflow-y-auto pr-1">
                            {cs.map((c) => c.kind === 'add' ? (
                              <li key={c.line.key}><span className="text-white">{c.line.description}</span> · {fmtQty(c.line.quantity)} {c.line.unit} · {money(c.line.sell)}
                                <span className="text-slate-500"> — {c.line.section}</span>
                                {c.wasDeleted && <span className="text-amber-300"> · {t('deleted in the proposal earlier')}</span>}</li>
                            ) : c.kind === 'change' ? (
                              <li key={c.line.key}><span className="text-white">{c.line.description}</span>
                                {c.fields.map((f) => <span key={f.field} className="block pl-3 text-slate-400">{t(FIELD_LABEL[f.field])}: <span className="text-slate-500 line-through">{fieldVal(f.field, f.from)}</span> → <span className="text-white">{fieldVal(f.field, f.to)}</span></span>)}</li>
                            ) : (
                              <li key={c.key}><span className="text-white line-through">{c.item.description}</span> · {fmtQty(Number(c.item.quantity ?? 0))} {c.item.unit} · {money(c.item.sell_price)}</li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                    {nChanges > 0 && <p className="text-slate-500">{t('Lines typed in the proposal by hand are not touched. A line moved to another section stays where it is.')}</p>}
                  </>
                )}
              </>
            )}

            {err && <div className="px-3 py-2 bg-red-500/10 border border-red-500/25 rounded-lg text-red-300">{err}</div>}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button onClick={() => setMode(null)} disabled={busy} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Cancel')}</button>
              {mode.kind === 'create' && (
                <button disabled={busy} onClick={() => run(() => createProposal(supabase, doc, res, userEmail))} className={`${BAR_BTN} ${BAR_BTN_ON} px-3 disabled:opacity-40`}>
                  {busy ? t('Writing…') : t('Create proposal')}
                </button>
              )}
              {mode.kind === 'update' && !mode.loading && !preview && (
                <button disabled={busy} onClick={() => run(() => createProposal(supabase, doc, res, userEmail))} className={`${BAR_BTN} ${BAR_BTN_ON} px-3 disabled:opacity-40`}>
                  {busy ? t('Writing…') : t('Create a new proposal')}
                </button>
              )}
              {preview && link && nChanges > 0 && (
                <button disabled={busy} onClick={() => run(() => applyUpdate(supabase, doc, res, link, preview, userEmail))} className={`${BAR_BTN} ${BAR_BTN_ON} px-3 disabled:opacity-40`}>
                  {busy ? t('Writing…') : preview.locked ? tf('Create revision {rev}', { rev: preview.revisionNumber ?? '' }) : tf('Apply {n} changes', { n: nChanges })}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
