'use client';
/**
 * A fix or resize idea as a small chip on the row it changes (owner,
 * 2026-12-11: "compact, easily readable, and intuitive without confusing the
 * engineer").
 *
 * "↓ 4 mm² −Rp 71.3 m" sits beside the cable size it would change. A click
 * opens the same preview the To fix list shows — the price change, the
 * problems it clears and adds, the BOM rows that move — and Apply is one
 * edit, so Undo takes it back. Nothing is applied from the chip itself.
 */
import React, { useMemo } from 'react';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import { previewFix, fixChipText, type Fix } from '@/lib/bomCalc/fixes';
import { fmtN } from './LinkBits';

export const signedRp = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtRp(Math.abs(n))}`;
/** "−Rp 71.3 m", "+Rp 1.00 bn". */
export const shortRp = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${fmtN(a / 1e9, 2)} bn` : a >= 1e6 ? `${fmtN(a / 1e6, 1)} m` : fmtN(a);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}Rp ${s}`;
};

/** The chips for one roof, segment or tray. */
export function FixChips({ doc, res, fixes, openId, onOpen }: {
  doc: BomCalcDoc; res: BomCalcResult; fixes: Fix[];
  openId: string | null; onOpen: (id: string | null) => void;
}) {
  const { t } = useT();
  if (!fixes.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {fixes.map((f) => {
        const c = fixChipText(doc, res, f);
        const on = openId === f.id;
        const tone = f.kind === 'fix'
          ? (on ? 'border-red-400/70 bg-red-500/15 text-red-100' : 'border-red-500/40 bg-red-500/5 text-red-200 hover:border-red-400/70')
          : (on ? 'border-sky-400/70 bg-sky-500/15 text-sky-100' : 'border-sky-500/30 text-sky-300 hover:border-sky-400/60');
        return (
          <button key={f.id} type="button" title={f.title} aria-expanded={on} onClick={() => onOpen(on ? null : f.id)}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] leading-4 whitespace-nowrap tabular-nums transition-colors ${tone}`}>
            {f.kind === 'fix' && <span className="font-semibold">{t('Fix')}</span>}
            <span>{c?.dir === 'down' ? '↓' : c?.dir === 'up' ? '↑' : '→'} {c?.to ?? f.chip ?? f.title}</span>
            <span className={f.incomplete ? 'text-amber-300' : f.delta < 0 ? 'text-emerald-300' : f.delta > 0 ? 'text-amber-300' : 'text-slate-500'}>
              {f.incomplete ? t('price to add') : Math.abs(f.delta) < 1 ? '' : shortRp(f.delta)}
            </span>
          </button>
        );
      })}
    </span>
  );
}

/** What a fix would do, before the click. */
export function FixPreview({ doc, res, fix, onApply, onClose }: {
  doc: BomCalcDoc; res: BomCalcResult; fix: Fix; onApply: (f: Fix) => void; onClose: () => void;
}) {
  const { t, tf } = useT();
  const p = useMemo(() => previewFix(doc, res, fix), [doc, res, fix]);
  return (
    <div className="rounded-lg border border-sky-500/25 bg-slate-950/80 p-2 space-y-1.5 text-[11px] text-slate-300 text-left whitespace-normal">
      <div className="text-slate-200 font-semibold">{fix.title}</div>
      <p className="text-slate-400">{fix.why}</p>
      <div className="tabular-nums">
        {t('Total')}: <span className="text-slate-500">{fmtRp(p.totalBefore)}</span> → <span className="text-white font-semibold">{fmtRp(p.totalAfter)}</span>
        <span className={p.totalAfter < p.totalBefore ? 'text-emerald-300' : 'text-amber-300'}> ({signedRp(p.totalAfter - p.totalBefore)})</span>
        {p.perWpBefore != null && p.perWpAfter != null && (
          <span className="text-slate-500"> · Rp/Wp {fmtN(p.perWpBefore)} → {fmtN(p.perWpAfter)}</span>
        )}
      </div>
      {p.cleared.length > 0 && <div className="text-emerald-300">{t('Clears')}: {p.cleared.map((c) => c.where).join(', ')}</div>}
      {p.added.length > 0 && (
        <div className="space-y-0.5">
          <div className="text-amber-300">{tf('Adds {n} to check', { n: p.added.length })}:</div>
          {p.added.slice(0, 5).map((a, i) => (
            <div key={i} className={`pl-2 ${a.level === 'error' ? 'text-red-300' : 'text-amber-200/90'}`}>{a.where} — {a.message}</div>
          ))}
          {p.added.length > 5 && <div className="pl-2 text-slate-500">{tf('and {n} more', { n: p.added.length - 5 })}</div>}
        </div>
      )}
      {p.newRows.length > 0 && <div className="text-amber-200/90">{t('New BOM rows, no price yet')}: {p.newRows.join(', ')}</div>}
      {p.rows.length > 0 && (
        <div className="space-y-0.5">
          <div className="text-slate-500">{t('BOM rows that move')}:</div>
          {p.rows.slice(0, 6).map((r) => (
            <div key={r.id} className="pl-2 tabular-nums">
              {r.description}: {fmtN(r.qtyBefore, r.qtyBefore % 1 ? 1 : 0)} → <span className="text-white">{fmtN(r.qtyAfter, r.qtyAfter % 1 ? 1 : 0)}</span>
              <span className="text-slate-500"> ({signedRp(r.totalAfter - r.totalBefore)})</span>
            </div>
          ))}
        </div>
      )}
      {p.notes.map((n, i) => <div key={i} className="text-amber-200/90">{n}</div>)}
      <div className="flex gap-2 pt-0.5">
        <button type="button" onClick={() => { onApply(fix); onClose(); }} className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:text-white font-semibold">{t('Apply')}</button>
        <button type="button" onClick={onClose} className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:text-white">{t('Not now')}</button>
        <span className="self-center text-slate-500">{t('Undo takes it back.')}</span>
      </div>
    </div>
  );
}
