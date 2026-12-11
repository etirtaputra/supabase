'use client';
/**
 * The problems and the one-click fixes, always beside the work
 * (lib/bomCalc/steps placeChecks, lib/bomCalc/fixes).
 *
 * Each problem says where it is and goes there in one click. Where the
 * calculation found a change that clears it, the problem carries a Fix. Below
 * the problems, "Resize ideas" lists cables and trays that could go a size
 * down (cheaper, still within the limits) or up (less loss, at a price shown).
 *
 * Nothing is applied before the engineer has seen the preview: the price
 * change, the problems it clears, the problems it adds and the BOM rows that
 * move. Apply is one edit, so Undo takes it back.
 */
import React, { useMemo, useState } from 'react';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import type { Issue, StepId } from '@/lib/bomCalc/steps';
import { STEPS } from '@/lib/bomCalc/steps';
import { previewFix, type Fix } from '@/lib/bomCalc/fixes';
import { fmtN } from './LinkBits';

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtRp(Math.abs(n))}`;
const short = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${fmtN(a / 1e9, 2)} bn` : a >= 1e6 ? `${fmtN(a / 1e6, 1)} m` : fmtN(a);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}Rp ${s}`;
};

export function IssuesPanel({ doc, res, issues, fixes, step, onGo, onApply }: {
  doc: BomCalcDoc; res: BomCalcResult; issues: Issue[]; fixes: Fix[];
  /** The step on screen: its problems come first. */
  step: StepId;
  onGo: (i: Issue) => void;
  onApply: (f: Fix) => void;
}) {
  const { t, tf } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [scope, setScope] = useState<'step' | 'all'>('step');
  const [showWarns, setShowWarns] = useState(false);
  const fixFor = useMemo(() => {
    const m = new Map<string, Fix[]>();
    for (const f of fixes) if (f.kind === 'fix') m.set(`${f.section}|${f.where}`, [...(m.get(`${f.section}|${f.where}`) ?? []), f]);
    return m;
  }, [fixes]);
  const ideas = fixes.filter((f) => f.kind === 'optimise');
  const stepLabel = STEPS.find((s) => s.id === step)?.label ?? '';
  const shown = scope === 'step' ? issues.filter((i) => i.step === step) : issues;
  const errors = shown.filter((i) => i.level === 'error');
  const warns = shown.filter((i) => i.level !== 'error');
  const preview = useMemo(() => {
    const f = fixes.find((x) => x.id === open);
    return f ? { f, p: previewFix(doc, res, f) } : null;
  }, [open, fixes, doc, res]);

  const fixRow = (f: Fix) => (
    <div className="mt-1.5">
      <button onClick={() => setOpen(open === f.id ? null : f.id)}
        className={`w-full text-left rounded-lg border px-2 py-1 text-[11px] transition-colors ${open === f.id ? 'border-sky-400/60 bg-sky-500/10 text-sky-200' : 'border-sky-500/30 text-sky-300 hover:border-sky-400/60'}`}>
        <span className="font-semibold">{f.kind === 'fix' ? t('Fix') : t('Idea')}:</span> {f.title}
        <span className={`float-right tabular-nums ${f.delta < 0 ? 'text-emerald-300' : f.delta > 0 ? 'text-amber-300' : 'text-slate-500'}`}>
          {f.incomplete ? t('price to add') : Math.abs(f.delta) < 1 ? '' : short(f.delta)}
        </span>
      </button>
      {open === f.id && preview?.f.id === f.id && (
        <div className="mt-1 rounded-lg border border-sky-500/25 bg-slate-950/60 p-2 space-y-1.5 text-[11px] text-slate-300">
          <p className="text-slate-400">{f.why}</p>
          <div className="tabular-nums">
            {t('Total')}: <span className="text-slate-500">{fmtRp(preview.p.totalBefore)}</span> → <span className="text-white font-semibold">{fmtRp(preview.p.totalAfter)}</span>
            <span className={preview.p.totalAfter < preview.p.totalBefore ? 'text-emerald-300' : 'text-amber-300'}> ({signed(preview.p.totalAfter - preview.p.totalBefore)})</span>
            {preview.p.perWpBefore != null && preview.p.perWpAfter != null && (
              <span className="text-slate-500"> · Rp/Wp {fmtN(preview.p.perWpBefore)} → {fmtN(preview.p.perWpAfter)}</span>
            )}
          </div>
          {preview.p.cleared.length > 0 && (
            <div className="text-emerald-300">{t('Clears')}: {preview.p.cleared.map((c) => c.where).join(', ')}</div>
          )}
          {preview.p.added.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-amber-300">{tf('Adds {n} to check', { n: preview.p.added.length })}:</div>
              {preview.p.added.slice(0, 5).map((a, i) => (
                <div key={i} className={`pl-2 ${a.level === 'error' ? 'text-red-300' : 'text-amber-200/90'}`}>{a.where} — {a.message}</div>
              ))}
              {preview.p.added.length > 5 && <div className="pl-2 text-slate-500">{tf('and {n} more', { n: preview.p.added.length - 5 })}</div>}
            </div>
          )}
          {preview.p.newRows.length > 0 && (
            <div className="text-amber-200/90">{t('New BOM rows, no price yet')}: {preview.p.newRows.join(', ')}</div>
          )}
          {preview.p.rows.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-slate-500">{t('BOM rows that move')}:</div>
              {preview.p.rows.slice(0, 6).map((r) => (
                <div key={r.id} className="pl-2 tabular-nums">
                  {r.description}: {fmtN(r.qtyBefore, r.qtyBefore % 1 ? 1 : 0)} → <span className="text-white">{fmtN(r.qtyAfter, r.qtyAfter % 1 ? 1 : 0)}</span>
                  <span className="text-slate-500"> ({signed(r.totalAfter - r.totalBefore)})</span>
                </div>
              ))}
            </div>
          )}
          {preview.p.notes.map((n, i) => <div key={i} className="text-amber-200/90">{n}</div>)}
          <div className="flex gap-2 pt-0.5">
            <button onClick={() => { onApply(f); setOpen(null); }} className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:text-white font-semibold">{t('Apply')}</button>
            <button onClick={() => setOpen(null)} className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:text-white">{t('Not now')}</button>
            <span className="self-center text-slate-500">{t('Undo takes it back.')}</span>
          </div>
        </div>
      )}
    </div>
  );

  const item = (i: Issue) => (
    <li className={`rounded-lg border px-2.5 py-1.5 ${i.level === 'error' ? 'border-red-500/30 bg-red-500/5' : i.tag === 'unpriced' ? 'border-slate-700 bg-slate-900/40' : 'border-amber-500/25 bg-amber-500/5'}`}>
      <button onClick={() => onGo(i)} className="w-full text-left">
        <span className={`text-[11px] font-semibold ${i.level === 'error' ? 'text-red-200' : 'text-amber-200'}`}>{i.where}</span>
        <span className="text-[10px] text-sky-400/90 float-right">{t('Go')} →</span>
        <span className="block text-[11px] text-slate-400 leading-snug">{i.message}</span>
      </button>
      {(fixFor.get(`${i.section}|${i.where}`) ?? []).map((f) => <React.Fragment key={f.id}>{fixRow(f)}</React.Fragment>)}
    </li>
  );

  return (
    <aside className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-white flex-1">{t('To fix')}</h3>
        <div className="flex rounded-lg border border-slate-700 overflow-hidden text-[11px]">
          {(['step', 'all'] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)} className={`px-2 py-0.5 ${scope === s ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}>
              {s === 'step' ? t('This step') : tf('All ({n})', { n: issues.length })}
            </button>
          ))}
        </div>
      </div>
      {scope === 'step' && <p className="text-[10px] text-slate-500 -mt-2">{t(stepLabel)}</p>}

      {errors.length === 0 && warns.length === 0 && (
        <p className="text-[11px] text-emerald-300">{scope === 'step' ? t('Nothing open in this step.') : t('Nothing to fix.')}</p>
      )}
      {errors.length > 0 && <ul className="space-y-1.5">{errors.map((i, n) => <React.Fragment key={`e${n}`}>{item(i)}</React.Fragment>)}</ul>}
      {warns.length > 0 && (
        <div className="space-y-1.5">
          <button onClick={() => setShowWarns((v) => !v)} className="text-[11px] text-amber-300 hover:text-amber-200">
            {showWarns ? '▾' : '▸'} {tf('Warnings and rows to price ({n})', { n: warns.length })}
          </button>
          {(showWarns || errors.length === 0) && <ul className="space-y-1.5">{warns.map((i, n) => <React.Fragment key={`w${n}`}>{item(i)}</React.Fragment>)}</ul>}
        </div>
      )}

      {ideas.length > 0 && (
        <div className="pt-2 border-t border-slate-800 space-y-1">
          <h4 className="text-xs font-bold text-white">{tf('Resize ideas ({n})', { n: ideas.length })}</h4>
          <p className="text-[10px] text-slate-500">{t('Cables and trays that could go a size down (cheaper, still within the limits) or up (less loss). Each is checked by the calculation first.')}</p>
          {ideas.slice(0, 8).map((f) => (
            <div key={f.id}>
              <div className="text-[10px] text-slate-400 mt-1.5">{f.where}</div>
              {fixRow(f)}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
