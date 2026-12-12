'use client';
/**
 * The problems and the one-click fixes (lib/bomCalc/steps placeChecks,
 * lib/bomCalc/fixes), in a drawer that opens from a count badge (owner,
 * 2026-12-11: the layout must be "compact, easily readable, and intuitive").
 *
 * Closed, the work gets the full width and the badge still says how much is
 * open. Open, each problem says where it is and goes there in one click;
 * where the calculation found a change that clears it, the problem carries a
 * Fix chip with the same preview as on the row. Resize ideas sit on their own
 * cable and tray rows (components/bomCalc/FixChip); here they are only named,
 * so an engineer on another step can jump to them.
 *
 * The link goes both ways (owner, 2026-12-12: "if the user clicks the field
 * it should also show the link to the summary"). Go keeps the drawer open on
 * a wide screen and marks the problem it went from; a field with a problem
 * carries a red or amber edge, and clicking into it shows IssueTip, which
 * opens the drawer on that problem.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/hooks/useT';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import type { Issue, StepId } from '@/lib/bomCalc/steps';
import { STEPS, issueKey } from '@/lib/bomCalc/steps';
import { fixChipText, type Fix } from '@/lib/bomCalc/fixes';
import { FixChips, FixPreview, shortRp } from './FixChip';

/** The count badge that opens the drawer: problems · warnings · not priced · resize ideas. */
export function ToFixButton({ errors, warns, unpriced, ideas, open, onClick, className = '' }: {
  errors: number; warns: number; unpriced: number; ideas: number; open: boolean; onClick: () => void; className?: string;
}) {
  const { t, tf } = useT();
  const clear = !errors && !warns && !unpriced;
  return (
    <button type="button" onClick={onClick} aria-expanded={open}
      title={clear ? t('Nothing to fix.') : tf('{e} problems · {w} warnings · {u} not priced', { e: errors, w: warns, u: unpriced })}
      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${open ? 'border-sky-500/50 bg-sky-500/10' : errors ? 'border-red-500/40 bg-red-500/5 hover:border-red-400/60' : 'border-slate-800 bg-slate-900/40 hover:border-slate-600'} ${className}`}>
      <span className="text-[12px] font-semibold text-white flex-1 whitespace-nowrap">{t('To fix')}</span>
      {clear && <span className="text-[11px] text-emerald-300">✓</span>}
      {errors > 0 && <span className="min-w-[20px] text-center rounded-full bg-red-500/80 text-white text-[10px] font-bold px-1.5 tabular-nums">{errors}</span>}
      {warns > 0 && <span className="min-w-[20px] text-center rounded-full bg-amber-500/80 text-slate-950 text-[10px] font-bold px-1.5 tabular-nums">{warns}</span>}
      {unpriced > 0 && <span className="min-w-[20px] text-center rounded-full bg-slate-600 text-white text-[10px] font-bold px-1.5 tabular-nums">{unpriced}</span>}
      {ideas > 0 && <span className="min-w-[20px] text-center rounded-full border border-sky-500/50 text-sky-300 text-[10px] font-bold px-1.5 tabular-nums" title={tf('Resize ideas ({n})', { n: ideas })}>↕{ideas}</span>}
    </button>
  );
}

/** The drawer itself: fixed at the right edge, over the page, closed by ×, Esc or Go. */
export function IssuesDrawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <aside aria-label={t('To fix')} aria-hidden={!open}
      className={`fixed top-0 right-0 z-40 h-full w-full sm:w-[380px] border-l border-slate-700 bg-slate-950/95 backdrop-blur shadow-2xl shadow-black/60 overflow-y-auto p-3 transition-transform duration-200 ${open ? 'translate-x-0' : 'translate-x-full pointer-events-none'}`}>
      {open && children}
    </aside>
  );
}

export function IssuesPanel({ doc, res, issues, fixes, step, selected, onGo, onApply, onGoFix, onClose }: {
  doc: BomCalcDoc; res: BomCalcResult; issues: Issue[]; fixes: Fix[];
  /** The step on screen: its problems come first. */
  step: StepId;
  /** The problem last gone to, or picked from its field (issueKey). `n` changes on every pick, so a second pick scrolls again. */
  selected: { key: string; n: number } | null;
  onGo: (i: Issue) => void;
  onApply: (f: Fix) => void;
  /** Go to the row a resize idea sits on, with its preview open. */
  onGoFix: (f: Fix) => void;
  onClose: () => void;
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
  const openFix = fixes.find((f) => f.id === open) ?? null;

  // A problem picked from its field: show it even when it is in another
  // step or among the folded warnings, and bring it into view.
  const listRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(0);
  if (selected && selected.n !== seen) {
    setSeen(selected.n);
    const it = issues.find((i) => issueKey(i) === selected.key);
    if (it && it.step !== step) setScope('all');
    if (it && it.level !== 'error') setShowWarns(true);
  }
  useEffect(() => {
    if (!selected) return;
    const tm = setTimeout(() => {
      listRef.current?.querySelector(`[data-issue-key="${CSS.escape(selected.key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(tm);
  }, [selected]);

  const item = (i: Issue) => {
    const mine = fixFor.get(`${i.section}|${i.where}`) ?? [];
    const key = issueKey(i);
    const on = selected?.key === key;
    return (
      <li data-issue-key={key} aria-current={on ? 'true' : undefined}
        className={`rounded-lg border px-2.5 py-1.5 scroll-my-2 ${on ? 'ring-2 ring-sky-400/80' : ''} ${i.level === 'error' ? 'border-red-500/30 bg-red-500/5' : i.tag === 'unpriced' ? 'border-slate-700 bg-slate-900/40' : 'border-amber-500/25 bg-amber-500/5'}`}>
        <button onClick={() => onGo(i)} className="w-full text-left">
          <span className={`text-[11px] font-semibold ${i.level === 'error' ? 'text-red-200' : 'text-amber-200'}`}>{i.where}</span>
          <span className="text-[10px] text-sky-400/90 float-right">{t('Go')} →</span>
          <span className="block text-[11px] text-slate-400 leading-snug">{i.message}</span>
        </button>
        {mine.length > 0 && (
          <div className="mt-1 space-y-1">
            <FixChips doc={doc} res={res} fixes={mine} openId={open} onOpen={setOpen} />
            {openFix && mine.includes(openFix) && <FixPreview doc={doc} res={res} fix={openFix} onApply={onApply} onClose={() => setOpen(null)} />}
          </div>
        )}
      </li>
    );
  };

  return (
    <div ref={listRef} className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-white flex-1">{t('To fix')}</h3>
        <div className="flex rounded-lg border border-slate-700 overflow-hidden text-[11px]">
          {(['step', 'all'] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)} className={`px-2 py-0.5 ${scope === s ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}>
              {s === 'step' ? t('This step') : tf('All ({n})', { n: issues.length })}
            </button>
          ))}
        </div>
        <button onClick={onClose} title={t('Close (Esc)')} aria-label={t('Close (Esc)')} className="text-slate-400 hover:text-white text-lg leading-none px-1">×</button>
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
        <div className="pt-2 border-t border-slate-800 space-y-1.5">
          <h4 className="text-xs font-bold text-white">{tf('Resize ideas ({n})', { n: ideas.length })}</h4>
          <p className="text-[10px] text-slate-500">{t('Each sits as a chip on its own cable or tray row. Click one to go there.')}</p>
          <div className="flex flex-wrap gap-1">
            {ideas.map((f) => {
              const c = fixChipText(doc, res, f);
              return (
                <button key={f.id} onClick={() => onGoFix(f)} title={f.title}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-sky-500/50 hover:text-white">
                  <span className="truncate max-w-[140px]">{f.where}</span>
                  <span className="text-sky-300 tabular-nums whitespace-nowrap">{c?.dir === 'down' ? '↓' : c?.dir === 'up' ? '↑' : '→'} {c?.to}</span>
                  <span className={`tabular-nums whitespace-nowrap ${f.delta < 0 ? 'text-emerald-300' : 'text-amber-300'}`}>{Math.abs(f.delta) < 1 ? '' : shortRp(f.delta)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The way back from a field to its problem: while the engineer is in a field
 * that has a problem, a bar docked at the edge of the window names it, in
 * full, with a link that opens it in the To fix drawer. It used to sit over
 * the field and hid the value (owner, 2026-12-12: "this is overlapping"); now
 * it never covers the field or the cells beside it. The page docks it at the
 * bottom, or at the top when the field itself is near the bottom.
 */
export function IssueTip({ issues, dock, right = 8, onOpen }: {
  issues: Issue[];
  dock: 'top' | 'bottom';
  /** Room kept free on the right, e.g. for the open drawer. */
  right?: number;
  onOpen: (i: Issue) => void;
}) {
  const { t, tf } = useT();
  if (issues.length === 0) return null;
  const shown = issues.slice(0, 3);
  return (
    <div data-issue-tip="" role="status" onMouseDown={(e) => e.preventDefault()}
      style={{ left: 8, right, [dock]: 8 }}
      className="fixed z-30 flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-[720px] rounded-lg border border-slate-700 bg-slate-950/95 backdrop-blur shadow-2xl shadow-black/60 px-2.5 py-1.5 space-y-1">
        {shown.map((i, n) => {
          const err = i.level === 'error';
          return (
            <button key={n} type="button" onClick={() => onOpen(i)}
              className={`w-full flex items-start gap-1.5 text-left text-[11px] leading-snug hover:text-white ${err ? 'text-red-200' : 'text-amber-200'}`}>
              <span aria-hidden className="shrink-0">{err ? '●' : '▲'}</span>
              <span className="flex-1 min-w-0 whitespace-normal break-words">{i.message}</span>
              <span className="shrink-0 text-sky-300 whitespace-nowrap">{t('Show in list')} →</span>
            </button>
          );
        })}
        {issues.length > shown.length && (
          <p className="text-[10px] text-slate-400">{tf('{n} problems here', { n: issues.length })}</p>
        )}
      </div>
    </div>
  );
}
