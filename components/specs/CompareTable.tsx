'use client';

/**
 * Compare (app/specs): items side by side, EloShapes-style. The first column
 * is the reference; every other cell reads against it. Where a field has a
 * better end (higher efficiency, lower weight), the best value in the row is
 * marked green.
 */
import { Fragment, useState } from 'react';
import { fieldMeta, fieldsInGroup, groupsFor, isAnswered, displaySpecValue } from '@/lib/specFields';
import { similarity, similarityDims } from '@/lib/specSimilarity';
import {
  rowState, rowBars, deltaVsRef, cellVsRef, fmtDelta, matchTone, bestCells, betterOf, type RowState,
} from '@/lib/specCompare';
import { fmtPrice, TONE_BADGE, type SpecItem, type T, type TF } from './specUi';

export interface CompareTableProps {
  category: string;
  categoryLabel: string;
  fields: readonly string[];
  items: SpecItem[];
  t: T;
  tf: TF;
  onRemove: (id: string) => void;
  onMakeReference: (id: string) => void;
  onFindSimilar: (id: string) => void;
  onOpen: (id: string) => void;
  onChangeItems: () => void;
}

export default function CompareTable({
  category, categoryLabel, fields, items, t, tf, onRemove, onMakeReference, onFindSimilar, onOpen, onChangeItems,
}: CompareTableProps) {
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  /** Most datasheets answer a third of the fields: rows nobody answered are noise. */
  const [hideEmpty, setHideEmpty] = useState(true);

  const ref = items[0];
  const cols = items.length;
  const hasDims = similarityDims(category).length > 0;

  const groups = groupsFor(fields).map((group) => ({
    group,
    rows: fieldsInGroup(fields, group).map((key) => {
      const vals = items.map((c) => c.view[key]);
      return { key, vals, state: rowState(vals), bars: rowBars(vals), best: bestCells(key, vals) };
    }),
  }));
  const all = groups.flatMap((g) => g.rows);
  const nDiff = all.filter((r) => r.state === 'differs').length;
  const nSame = all.filter((r) => r.state === 'same').length;
  const nEmpty = all.filter((r) => r.state === 'empty').length;
  const show = (s: RowState) => (s !== 'empty' || !hideEmpty) && (s === 'differs' || !onlyDifferences);

  // The cheapest column, when every priced column is in one currency.
  const priced = items.map((c) => c.price);
  const curs = new Set(priced.filter(Boolean).map((p) => p!.cur));
  const cheapest = curs.size === 1 && priced.filter(Boolean).length >= 2
    ? Math.min(...priced.filter(Boolean).map((p) => p!.n)) : null;

  return (
    <>
      {/* One line of totals, then the view switches. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[12px] text-slate-400 tabular-nums">
          <span className="text-amber-200 font-semibold">{tf('{count} differ', { count: nDiff })}</span>
          <span className="text-slate-600"> · </span>
          <span className="text-slate-300 font-semibold">{tf('{count} the same', { count: nSame })}</span>
          <span className="text-slate-600"> · </span>
          <span className="text-slate-500">{tf('{count} empty for all', { count: nEmpty })}</span>
        </p>
        <div className="flex rounded-lg border border-slate-700 overflow-hidden">
          {([[false, 'All specs'], [true, 'Only differences']] as [boolean, string][]).map(([k, label]) => (
            <button key={label} onClick={() => setOnlyDifferences(k)}
              className={`h-8 px-2.5 text-[12px] font-medium transition-colors ${onlyDifferences === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
              {t(label)}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-2 text-[12px] text-slate-400">
          <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)}
            className="accent-emerald-500" />
          {t('Hide empty rows')}
        </label>
        <button onClick={onChangeItems}
          className="ml-auto text-[12px] text-slate-400 hover:text-white px-2.5 py-1 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors">
          {t('Change items')}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-xs border-collapse table-fixed" style={{ minWidth: `${11 + cols * 13}rem` }}>
          <colgroup>
            <col style={{ width: '11rem' }} />
            {items.map((c) => <col key={c.id} />)}
          </colgroup>
          <thead>
            {/* Each column is a card: what it is, what it costs, how close it is to the first. */}
            <tr className="bg-slate-900 align-top">
              <th className="sticky left-0 z-10 bg-slate-900 text-left px-3 py-3 font-normal">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{categoryLabel}</p>
                <p className="mt-1 text-[10.5px] leading-snug text-slate-500">{t('First column is the reference. The others show the change against it.')}</p>
              </th>
              {items.map((c, i) => {
                const p = c.price;
                const gap = i > 0 && p && ref.price && p.cur === ref.price.cur && ref.price.n > 0 ? (p.n - ref.price.n) / ref.price.n : null;
                const sim = i > 0 && hasDims ? similarity(category, ref.specs, c.specs) : null;
                const pct = sim && sim.used ? Math.round(sim.score) : null;
                const isCheapest = cheapest !== null && p?.n === cheapest;
                return (
                  <th key={c.id} className={`text-left px-3 py-3 font-normal border-l border-slate-800 ${i === 0 ? 'bg-emerald-500/[0.06]' : ''}`}>
                    <div className="flex items-start gap-1">
                      <span className={`text-[9.5px] font-semibold uppercase tracking-wide ${i === 0 ? 'text-emerald-300' : c.kind === 'market' ? 'text-sky-300' : 'text-slate-500'}`}>
                        {i === 0 ? t('Reference') : c.kind === 'market' ? t('Competitor') : t('Ours')}
                        {i === 0 && ` · ${c.kind === 'market' ? t('Competitor') : t('Ours')}`}
                      </span>
                      <button onClick={() => onRemove(c.id)} title={t('Remove from comparison')}
                        className="ml-auto -mt-1 w-5 h-5 rounded-md text-slate-500 hover:text-white hover:bg-slate-700/70 leading-none text-[13px]">×</button>
                    </div>
                    <button onClick={() => onOpen(c.id)} title={c.name}
                      className="mt-0.5 block text-left text-[12.5px] font-semibold text-white leading-snug line-clamp-2 hover:underline">
                      {c.name}
                    </button>
                    <p className={`mt-1.5 text-[14px] font-bold tabular-nums ${isCheapest ? 'text-emerald-300' : 'text-white'}`}>
                      {p ? fmtPrice(p.n, p.cur) : <span className="text-[11px] font-normal text-slate-600">{t('no price')}</span>}
                      {isCheapest && <span className="ml-1.5 text-[9.5px] font-semibold uppercase tracking-wide">{t('lowest')}</span>}
                    </p>
                    {p?.where && <p className="text-[10px] text-slate-500 truncate">{p.where}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 min-h-[1.25rem]">
                      {pct !== null && (
                        <span className={`px-1.5 py-px rounded-md text-[11px] font-bold tabular-nums ${TONE_BADGE[matchTone(pct)]}`}
                          title={tf('Based on {count} specs', { count: `${sim!.used}/${sim!.of}` })}>
                          {pct}% {t('match')}
                        </span>
                      )}
                      {gap !== null && (
                        <span className={`text-[10.5px] tabular-nums ${gap > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                          {fmtDelta(gap)} {t('price')}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {i > 0 && (
                        <button onClick={() => onMakeReference(c.id)}
                          className="px-2 py-0.5 rounded-md border border-slate-700 text-[10.5px] text-slate-400 hover:text-white hover:bg-slate-800">
                          {t('Make reference')}
                        </button>
                      )}
                      <button onClick={() => onFindSimilar(c.id)}
                        className="px-2 py-0.5 rounded-md border border-slate-700 text-[10.5px] text-slate-400 hover:text-white hover:bg-slate-800">
                        {t('Find similar')}
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
            {/* Wins per column: how many rows each holds the best value in. */}
            <tr className="bg-slate-900/80 border-t border-slate-800">
              <td className="sticky left-0 z-10 bg-slate-900 px-3 py-1.5 text-[10.5px] text-slate-400">{t('Rows with the best value')}</td>
              {items.map((c, i) => {
                const wins = all.filter((r) => r.best[i]).length;
                return (
                  <td key={c.id} className={`px-3 py-1.5 border-l border-slate-800 text-[11px] tabular-nums ${wins ? 'text-emerald-300 font-semibold' : 'text-slate-600'}`}>
                    {tf('{count} specs', { count: wins })}
                  </td>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {groups.map(({ group, rows }) => {
              const shown = rows.filter((r) => show(r.state));
              if (shown.length === 0) return null;
              const differ = rows.filter((r) => r.state === 'differs').length;
              return (
                <Fragment key={group}>
                  <tr className="bg-slate-900/70 border-t border-slate-800">
                    <td className="sticky left-0 z-10 bg-slate-900 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                      {group}
                    </td>
                    <td colSpan={cols} className="px-3 py-1.5 text-[10px] text-slate-500 tabular-nums">
                      {differ > 0 ? tf('{count} differ', { count: differ }) : t('all the same')}
                    </td>
                  </tr>
                  {shown.map(({ key, vals, state, bars, best }) => {
                    const meta = fieldMeta(key);
                    const dir = betterOf(key);
                    return (
                      <tr key={key} className="border-t border-slate-800/50 hover:bg-white/[0.02]">
                        <td className="sticky left-0 z-10 bg-chrome px-3 py-1.5 text-slate-400 align-top">
                          {meta.label}
                          {meta.unit && <span className="text-slate-600"> ({meta.unit})</span>}
                          {dir && (
                            <span className="ml-1 text-[10px] text-slate-600" title={dir === 'higher' ? t('Higher is better') : t('Lower is better')}>
                              {dir === 'higher' ? '↑' : '↓'}
                            </span>
                          )}
                        </td>
                        {vals.map((v, i) => {
                          const how = cellVsRef(i === 0, ref.view[key], v);
                          const d = how === 'other' ? deltaVsRef(ref.view[key], v) : null;
                          const tone = best[i] ? 'text-emerald-300 font-semibold'
                            : how === 'blank' || !isAnswered(v) ? 'text-slate-700'
                            : how === 'same' ? 'text-slate-500'
                            : how === 'ref' ? (state === 'differs' ? 'text-white font-semibold' : 'text-slate-300')
                            : 'text-amber-200 font-semibold';
                          return (
                            <td key={items[i].id}
                              className={`px-3 py-1.5 align-top tabular-nums border-l border-slate-800/60 ${best[i] ? 'bg-emerald-500/[0.07]' : i === 0 ? 'bg-emerald-500/[0.03]' : ''}`}>
                              <span className={tone}>{displaySpecValue(v)}</span>
                              {best[i] && <span className="ml-1 text-[10px] text-emerald-400" title={t('Best in this row')}>✓</span>}
                              {d !== null && Math.abs(d) >= 0.005 && (
                                <span className="ml-1.5 text-[10px] text-sky-300 font-semibold">{fmtDelta(d)}</span>
                              )}
                              {bars[i] !== null && (
                                <span className="mt-1 block h-1 rounded-full bg-slate-800 overflow-hidden">
                                  <span className={`block h-full rounded-full ${best[i] ? 'bg-emerald-500/80' : 'bg-slate-500/70'}`}
                                    style={{ width: `${Math.max(4, bars[i]! * 100)}%` }} />
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[10.5px] text-slate-600">
        {t('Green ✓: best value in the row (↑ higher is better, ↓ lower is better). Amber: not the same as the reference. Blue %: more or less than the reference. Grey: the same.')}
      </p>
    </>
  );
}
