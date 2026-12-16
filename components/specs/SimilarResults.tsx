'use client';

/**
 * Find similar (app/specs): the model everything is measured against, then
 * every other item ranked by % match. Chips are coloured by how close each
 * spec is; ▲/▼ says whether the candidate is better or worse on a spec that
 * has a better end.
 */
import { Fragment, type ReactNode } from 'react';
import { isAnswered, displaySpecValue } from '@/lib/specFields';
import { dimValue, MIN_COVERAGE, type SimDim, type Similarity } from '@/lib/specSimilarity';
import { fmtDelta, matchTone, partTone, betterThan, isSizeField } from '@/lib/specCompare';
import { fmtPrice, KindTag, TONE_TEXT, TONE_CHIP, type SpecItem, type T, type TF } from './specUi';

export interface SimilarResultsProps {
  base: SpecItem;
  /** The specs that count (the ones switched off are already left out). */
  dims: SimDim[];
  ranked: { item: SpecItem; sim: Similarity }[];
  picked: string[];
  t: T;
  tf: TF;
  onTogglePick: (id: string) => void;
  onClearPicked: () => void;
  onComparePicked: () => void;
  onCompare: (id: string) => void;
  onOpen: (id: string) => void;
  /** Pick another model to measure against. */
  onChangeBase: () => void;
  /** The Show filter and the specs that count, shown under the measured model. */
  controls?: ReactNode;
}

export default function SimilarResults({
  base, dims, ranked, picked, t, tf, onTogglePick, onClearPicked, onComparePicked, onCompare, onOpen, onChangeBase, controls,
}: SimilarResultsProps) {
  const bp = base.price;
  return (
    <>
      {/* The model everything is measured against, with the specs that count. */}
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.05] p-3 sm:p-4">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
              {t('Measured against')}{base.kind === 'market' && ` · ${t('Competitor')}`}
            </p>
            <button onClick={() => onOpen(base.id)} className="text-left text-[15px] font-bold text-white hover:underline">
              {base.name}
            </button>
          </div>
          <p className="text-[15px] font-bold text-white tabular-nums">
            {bp ? fmtPrice(bp.n, bp.cur) : <span className="text-[12px] font-normal text-slate-500">{t('no price')}</span>}
          </p>
          <button onClick={onChangeBase}
            className="h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-800 text-[12px] text-slate-300 hover:text-white">
            {t('Change model')}
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-2">
          {dims.map((d) => {
            const raw = dimValue(base.view, d);
            const v = (d.norm && d.norm(raw)) || raw;
            return (
              <div key={d.key} className="min-w-0">
                <p className="text-[10px] text-slate-500 truncate">{d.label}</p>
                <p className={`text-[12px] truncate tabular-nums ${isAnswered(v) ? 'text-slate-200' : 'text-slate-700'}`} title={displaySpecValue(v)}>
                  {displaySpecValue(v)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {controls}

      {ranked.length === 0 ? (
        <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-500">{t('Nothing else in this category to compare with.')}</p>
      ) : (
        <div className="space-y-2">
          {picked.length > 0 && (
            <div className="sticky top-[4.5rem] z-20 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-slate-900/95 backdrop-blur px-3 py-2">
              <p className="text-[12px] text-slate-300 tabular-nums">{tf('{count} picked', { count: picked.length })}</p>
              <button onClick={onClearPicked} className="text-[11px] text-slate-500 hover:text-white">{t('Clear')}</button>
              <button onClick={onComparePicked}
                className="ml-auto px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold">
                {t('Compare with this model')}
              </button>
            </div>
          )}
          {ranked.map(({ item: c, sim }, i) => {
            const thin = sim.coverage < MIN_COVERAGE;
            const firstThin = thin && (i === 0 || ranked[i - 1].sim.coverage >= MIN_COVERAGE);
            const pct = Math.round(sim.score);
            const p = c.price;
            const gap = p && bp && p.cur === bp.cur && bp.n > 0 ? (p.n - bp.n) / bp.n : null;
            const scored = new Map(sim.parts.map((x) => [x.key, x]));
            const on = picked.includes(c.id);
            return (
              <Fragment key={c.id}>
                {firstThin && (
                  <p className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                    {t('Too few specs entered to judge')}
                  </p>
                )}
                <div className={`rounded-xl border bg-slate-900/40 p-3 flex gap-3 ${on ? 'border-emerald-500/50' : 'border-slate-800'} ${thin ? 'opacity-60' : ''}`}>
                  {/* The score is the headline, so it gets the left edge to itself. */}
                  <div className="w-16 shrink-0 text-center">
                    <p className={`text-[22px] leading-none font-extrabold tabular-nums ${TONE_TEXT[matchTone(pct)]}`}>
                      {sim.used ? `${pct}%` : '—'}
                    </p>
                    <p className="mt-1 text-[9.5px] text-slate-500 uppercase tracking-wide">{t('match')}</p>
                    <p className="mt-0.5 text-[9.5px] text-slate-600 tabular-nums">{sim.used}/{sim.of} {t('specs')}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                      <button onClick={() => onOpen(c.id)} className="min-w-0 flex-1 text-left text-[13px] font-semibold text-white hover:underline">
                        {c.kind === 'market' && <KindTag />}{c.name}
                      </button>
                      <div className="text-right shrink-0">
                        {p ? (
                          <p className="text-[13px] font-semibold text-slate-100 tabular-nums">
                            {fmtPrice(p.n, p.cur)}
                            {gap !== null && (
                              <span className={`ml-1.5 text-[11px] ${gap > 0 ? 'text-red-300' : 'text-emerald-300'}`}>{fmtDelta(gap)}</span>
                            )}
                          </p>
                        ) : <p className="text-[11px] text-slate-600">{t('no price')}</p>}
                      </div>
                    </div>
                    {/* Every spec that counts, coloured by how close it is to the model above. */}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {dims.map((d) => {
                        const part = scored.get(d.key);
                        if (!part) {
                          return (
                            <span key={d.key} className="px-1.5 py-0.5 rounded-md border border-slate-800 text-[10.5px] text-slate-600">
                              {d.label} —
                            </span>
                          );
                        }
                        const vs = isSizeField(d.key) ? null : betterThan(d.key, part.a, part.b);
                        return (
                          <span key={d.key}
                            title={`${d.label}: ${displaySpecValue(part.b)} (${t('measured model')}: ${displaySpecValue(part.a)}) · ${Math.round(part.score * 100)}%`}
                            className={`px-1.5 py-0.5 rounded-md border text-[10.5px] tabular-nums ${TONE_CHIP[partTone(part.score)]}`}>
                            <span className="opacity-70">{d.label}</span> {displaySpecValue(part.b)}
                            {vs === 'better' && <span className="ml-0.5 text-emerald-300" title={t('Better than the measured model')}>▲</span>}
                            {vs === 'worse' && <span className="ml-0.5 text-red-300" title={t('Worse than the measured model')}>▼</span>}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1.5">
                    <button onClick={() => onCompare(c.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white text-[11.5px] font-medium">
                      {t('Compare')}
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-500 cursor-pointer">
                      <input type="checkbox" checked={on} disabled={!on && picked.length >= 3}
                        onChange={() => onTogglePick(c.id)} className="accent-emerald-500" />
                      {t('Pick')}
                    </label>
                  </div>
                </div>
              </Fragment>
            );
          })}
          <p className="text-[10.5px] text-slate-600">
            {t('Green: same or very close. Amber: close. Red: far apart. Grey: not entered on one side. ▲ better, ▼ worse than the measured model.')}
          </p>
        </div>
      )}
    </>
  );
}
