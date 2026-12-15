'use client';
/**
 * The plant as a single line: roofs → inverters → each AC cable segment →
 * grid, drawn from the same calculation, so it is never out of date.
 *
 * Compact (owner, 2026-12-11: "compact, easily readable, and intuitive"): it
 * is the header of the table under it, not a second copy of it. One line of
 * small boxes; on the Array step the roofs are named pills whose dot says
 * red (a problem), amber (a warning) or green, and the numbers stay in the
 * string-cable table below. A click scrolls to the line and lights it up;
 * hovering a pill or a row lights up the other.
 *
 * Fixed grid (owner, 2026-12-11: "could be neater and aligned. with fixed
 * grid?"): every box is one cell of an equal-width grid, the same height,
 * with its arrow in a fixed gutter on its right; a row that wraps ends on
 * an arrow that carries on to the next row. The roof pills are a grid of
 * their own, so their edges line up too.
 */
import React from 'react';
import { useT } from '@/hooks/useT';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import type { Issue } from '@/lib/bomCalc/steps';
import { fmtN } from './LinkBits';

export type Tone = 'error' | 'warn' | 'ok';
export const DOT: Record<Tone, string> = { error: 'bg-red-400', warn: 'bg-amber-400', ok: 'bg-emerald-400' };
const BOX: Record<Tone, string> = {
  error: 'border-red-500/60 bg-red-500/10 text-red-100',
  warn: 'border-amber-500/50 bg-amber-500/5 text-amber-100',
  ok: 'border-slate-700 bg-slate-900/60 text-slate-200',
};

/** Red, amber or green for one part, from the open problems placed on it (prices aside). */
export function toneOf(issues: Issue[], section: Issue['section'], where: string[]): Tone {
  const mine = issues.filter((i) => i.section === section && where.includes(i.where) && i.tag !== 'unpriced');
  return mine.some((i) => i.level === 'error') ? 'error' : mine.length ? 'warn' : 'ok';
}
const worst = (ts: Tone[]): Tone => (ts.includes('error') ? 'error' : ts.includes('warn') ? 'warn' : 'ok');

/** One grid cell: the box, then a fixed 20px gutter that holds the arrow to the next box. */
const Cell = ({ last, children }: { last?: boolean; children: React.ReactNode }) => (
  <div className="flex items-stretch min-w-0">
    <div className="flex-1 min-w-0">{children}</div>
    <span className="w-5 shrink-0 flex items-center justify-center text-slate-600 text-sm" aria-hidden>{last ? '' : '→'}</span>
  </div>
);
const NODE = 'w-full h-[38px] flex flex-col justify-center text-left rounded-lg border px-2 leading-tight';
const Node = ({ tone, onClick, title, sub, tip }: { tone: Tone; onClick: () => void; title: string; sub?: string; tip?: string }) => (
  <button type="button" onClick={onClick} title={tip ?? [title, sub].filter(Boolean).join(' · ')}
    className={`${NODE} hover:brightness-125 transition ${BOX[tone]}`}>
    <span className="flex items-center gap-1.5 w-full text-[11px] font-semibold"><span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[tone]}`} /><span className="truncate">{title}</span></span>
    <span className="block w-full pl-3 text-[10px] opacity-75 tabular-nums truncate">{sub || '\u00a0'}</span>
  </button>
);
/** Equal columns, as many as fit at 200px or more (the box plus its 20px arrow gutter). The roof pills use 180px + a 20px gap and 20px right padding, so their columns match the boxes. */
const GRID = 'grid gap-y-1.5 [grid-template-columns:repeat(auto-fill,minmax(200px,1fr))]';

export function SingleLine({ doc, res, issues, mode, hot, onHover, onRoof, onGroup, onSegment }: {
  doc: BomCalcDoc; res: BomCalcResult; issues: Issue[];
  /** 'array': roofs as pills over the string-cable table. 'cables': roofs as one box over the AC segments. */
  mode: 'array' | 'cables';
  /** The roof lit up from the table. */
  hot?: string | null;
  onHover?: (roofId: string | null) => void;
  onRoof: (id: string) => void; onGroup: (id: string) => void; onSegment: (id: string) => void;
}) {
  const { t, tf } = useT();
  const roofTones = doc.roofs.map((r) => toneOf(issues, 'dc', [r.label]));
  const roofStrings = doc.roofs.reduce((a, r) => a + r.strings, 0);
  const drops = res.dc.roofs.map((r) => r.vdPct).filter((v): v is number => v != null);
  const firstBad = doc.roofs[roofTones.indexOf('error')] ?? doc.roofs[roofTones.indexOf('warn')] ?? doc.roofs[0];

  return (
    <div data-issue-box="" className="rounded-xl border border-slate-800 bg-slate-950/40 px-2.5 py-2 space-y-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Single line')}</div>
      <div className={GRID}>
        <Cell>
          <Node tone={worst(roofTones)} onClick={() => firstBad && onRoof(firstBad.id)}
            title={tf('Roofs ({n})', { n: doc.roofs.length })}
            sub={[tf('{n} strings', { n: fmtN(roofStrings) }), drops.length ? tf('max {v} % drop', { v: fmtN(Math.max(...drops), 2) }) : ''].filter(Boolean).join(' · ')} />
        </Cell>
        {doc.inverterGroups.map((g) => (
          <Cell key={g.id}>
            <Node tone={toneOf(issues, 'strings', [g.label, g.inverter.model].filter(Boolean) as string[])} onClick={() => onGroup(g.id)}
              title={`${g.count} × ${g.inverter.model || g.label || t('Inverter')}`}
              sub={[g.inverter.acKw ? tf('{p} kW AC each', { p: fmtN(g.inverter.acKw, 1) }) : '', tf('{n} strings each', { n: g.stringsEach })].filter(Boolean).join(' · ')} />
          </Cell>
        ))}
        {doc.acSegments.map((s) => {
          const sr = res.ac.segments.find((x) => x.id === s.id);
          // designCurrentA already carries the 125 % factor (lib/bomCalc/ac.ts).
          const cable = sr ? `${s.circuits > 1 ? `${s.circuits} × ` : ''}${s.runs > 1 ? `${s.runs} × ` : ''}${sr.cable}` : '';
          const amps = sr && sr.capacityA != null ? tf('{c} A of {n} A needed', { c: fmtN(sr.capacityA), n: fmtN(sr.designCurrentA) }) : t('No rating yet');
          const drop = sr?.vdPct != null ? tf('{v} % drop', { v: fmtN(sr.vdPct, 2) }) : '';
          return (
            <Cell key={s.id}>
              <Node tone={toneOf(issues, 'ac', [s.label])} onClick={() => onSegment(s.id)} title={s.label || t('Segment')}
                sub={[cable, drop].filter(Boolean).join(' · ')} tip={[s.label, cable, amps, drop].filter(Boolean).join(' · ')} />
            </Cell>
          );
        })}
        <Cell last>
          <div className={`${NODE} border-slate-700 text-slate-300`}>
            <span className="w-full text-[11px] font-semibold truncate">{t('Grid')}</span>
            <span className="block w-full text-[10px] text-slate-500 tabular-nums truncate">{fmtN(res.plantWp / 1000, 1)} kWp</span>
          </div>
        </Cell>
      </div>
      {mode === 'array' && doc.roofs.length > 0 && (
        <div className="grid gap-x-5 gap-y-1.5 pr-5 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]" onMouseLeave={() => onHover?.(null)}>
          {doc.roofs.map((r, i) => {
            const rr = res.dc.roofs.find((x) => x.id === r.id);
            return (
              <button key={r.id} type="button" onClick={() => onRoof(r.id)} onMouseEnter={() => onHover?.(r.id)}
                title={[r.label, tf('{n} strings · {s} mm²', { n: r.strings, s: rr?.size ?? '—' }), rr?.vdPct != null ? tf('{v} % drop', { v: fmtN(rr.vdPct, 2) }) : ''].filter(Boolean).join(' · ')}
                className={`w-full h-6 flex items-center gap-1.5 rounded-md border px-2 text-left text-[10px] transition-colors ${hot === r.id ? 'border-sky-400/70 bg-sky-500/15 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[roofTones[i]]}`} />
                <span className="truncate">{r.label || t('Roof')}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
