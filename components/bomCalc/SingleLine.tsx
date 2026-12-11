'use client';
/**
 * The plant as a single line: roofs → inverters → each AC cable segment →
 * grid. It is drawn from the same calculation, so it is never out of date.
 * Each box goes to the line it stands for. Red is an open problem (capacity
 * or voltage drop), amber a warning, green clear — the engineer sees at a
 * glance which part of the run to look at.
 */
import React from 'react';
import { useT } from '@/hooks/useT';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import type { Issue } from '@/lib/bomCalc/steps';
import { fmtN } from './LinkBits';

type Tone = 'error' | 'warn' | 'ok';
const TONE: Record<Tone, string> = {
  error: 'border-red-500/60 bg-red-500/10 text-red-100',
  warn: 'border-amber-500/50 bg-amber-500/5 text-amber-100',
  ok: 'border-emerald-500/30 bg-emerald-500/5 text-slate-200',
};

function Arrow() {
  return <div className="shrink-0 self-center text-slate-600 text-lg px-0.5" aria-hidden>→</div>;
}
const Col = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="shrink-0 space-y-1.5 min-w-[150px]">
    <div className="text-[9px] uppercase tracking-wider text-slate-500">{title}</div>
    {children}
  </div>
);
const Box = ({ tone, onClick, title, lines }: { tone: Tone; onClick: () => void; title: string; lines: string[] }) => (
  <button onClick={onClick} className={`block w-full text-left rounded-lg border px-2 py-1.5 hover:brightness-125 transition ${TONE[tone]}`}>
    <div className="text-[11px] font-semibold truncate max-w-[220px]">{title}</div>
    {lines.map((l, i) => <div key={i} className="text-[10px] opacity-80 tabular-nums truncate max-w-[220px]">{l}</div>)}
  </button>
);

export function SingleLine({ doc, res, issues, onRoof, onGroup, onSegment }: {
  doc: BomCalcDoc; res: BomCalcResult; issues: Issue[];
  onRoof: (id: string) => void; onGroup: (id: string) => void; onSegment: (id: string) => void;
}) {
  const { t, tf } = useT();
  const toneOf = (section: Issue['section'], where: string[]): Tone => {
    const mine = issues.filter((i) => i.section === section && where.includes(i.where) && i.tag !== 'unpriced');
    return mine.some((i) => i.level === 'error') ? 'error' : mine.length ? 'warn' : 'ok';
  };
  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-3">
      <div className="flex items-baseline gap-2 mb-2">
        <h3 className="text-sm font-bold text-white flex-1">{t('Single line')}</h3>
        <span className="text-[10px] text-slate-500">{t('Click a box to open its line. Red: a problem. Amber: a warning.')}</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Col title={tf('Roofs ({n})', { n: doc.roofs.length })}>
          {doc.roofs.map((r) => {
            const rr = res.dc.roofs.find((x) => x.id === r.id);
            return (
              <Box key={r.id} tone={toneOf('dc', [r.label])} onClick={() => onRoof(r.id)} title={r.label || t('Roof')}
                lines={[tf('{n} strings · {s} mm²', { n: r.strings, s: rr?.size ?? '—' }), rr?.vdPct != null ? tf('{v} % drop', { v: fmtN(rr.vdPct, 2) }) : '']} />
            );
          })}
        </Col>
        <Arrow />
        <Col title={t('Inverters')}>
          {doc.inverterGroups.map((g) => (
            <Box key={g.id} tone={toneOf('strings', [g.label, g.inverter.model].filter(Boolean) as string[])} onClick={() => onGroup(g.id)}
              title={`${g.count} × ${g.inverter.model || g.label || t('Inverter')}`}
              lines={[g.inverter.acKw ? tf('{p} kW AC each', { p: fmtN(g.inverter.acKw, 1) }) : '', tf('{n} strings each', { n: g.stringsEach })]} />
          ))}
        </Col>
        {doc.acSegments.map((s) => {
          const sr = res.ac.segments.find((x) => x.id === s.id);
          // designCurrentA already carries the 125 % factor (lib/bomCalc/ac.ts).
          const need = sr ? sr.designCurrentA : null;
          return (
            <React.Fragment key={s.id}>
              <Arrow />
              <Col title={t('AC cable')}>
                <Box tone={toneOf('ac', [s.label])} onClick={() => onSegment(s.id)} title={s.label || t('Segment')}
                  lines={[
                    sr ? `${s.circuits > 1 ? `${s.circuits} × ` : ''}${s.runs > 1 ? `${s.runs} × ` : ''}${sr.cable}` : '',
                    sr && sr.capacityA != null && need != null ? tf('{c} A of {n} A needed', { c: fmtN(sr.capacityA), n: fmtN(need) }) : t('No rating yet'),
                    sr?.vdPct != null ? tf('{v} % drop', { v: fmtN(sr.vdPct, 2) }) : '',
                  ]} />
              </Col>
            </React.Fragment>
          );
        })}
        <Arrow />
        <Col title={t('Grid')}>
          <div className="rounded-lg border border-slate-700 px-2 py-1.5 text-[11px] text-slate-300">
            {t('Connection point')}
            <div className="text-[10px] text-slate-500 tabular-nums">{fmtN(res.plantWp / 1000, 1)} kWp</div>
          </div>
        </Col>
      </div>
    </div>
  );
}
