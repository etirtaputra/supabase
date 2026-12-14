'use client';
/**
 * Price scenarios on the Review step (lib/bomCalc/scenarios): margins per line
 * for A, B, C…, the energy each is judged on, and side by side what each
 * quotes — total, Rp/Wp, gross margin, Rp/kWh. The cheapest is the floor for
 * an open bid. "Use for proposal" writes a scenario's margins into the
 * calculation; until then nothing in the BOM changes.
 *
 * Cost and margin show here only: this screen is the engineers' and the
 * owner's, and nothing from it goes to a proposal export.
 */
import React, { useMemo, useState } from 'react';
import { useT } from '@/hooks/useT';
import { fmtMoneyCell } from '@/lib/formatters';
import { BAR_BTN, BAR_BTN_OFF } from '@/constants/controls';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import {
  marginLines, priceScenario, nextScenario, applyScenario, inUse, lowest, emptyScenarioSet, defaultEnergy,
  type MarginScenario, type ScenarioSet, type EnergyBasis,
} from '@/lib/bomCalc/scenarios';
import { Card, NumField, COL_NUM } from './Fields';

/** The row label column: wide enough for "Total excl. PPN, IDR" on a laptop screen, then truncated with the full name on hover. */
const LABEL_W = 'w-[clamp(170px,15vw,260px)] max-w-[clamp(170px,15vw,260px)]';

const pct = (m: number) => Math.round(m * 10000) / 100;
const BASES: EnergyBasis[] = ['p50', 'p90', 'guaranteed', 'other'];
const BASIS_LABEL: Record<EnergyBasis, string> = { p50: 'PVsyst P50', p90: 'PVsyst P90', guaranteed: 'Guaranteed', other: 'Other' };

export function ScenariosCard({ doc, res, edit }: {
  doc: BomCalcDoc; res: BomCalcResult;
  edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void;
}) {
  const { t, tf } = useT();
  const set: ScenarioSet = doc.scenarios ?? emptyScenarioSet();
  const lines = useMemo(() => marginLines(doc, res), [doc, res]);
  const results = useMemo(() => set.list.map((sc) => priceScenario(doc, res, sc, set)), [doc, res, set]);
  const low = lowest(results);
  const [setAll, setSetAll] = useState<Record<string, number | null>>({});

  const save = (fn: (s: ScenarioSet) => ScenarioSet) => edit((d) => ({ ...d, scenarios: fn(d.scenarios ?? emptyScenarioSet()) }));
  const setSc = (id: string, p: Partial<MarginScenario>) => save((s) => ({ ...s, list: s.list.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const setMargin = (id: string, key: string, v: number | null) =>
    save((s) => ({ ...s, list: s.list.map((x) => {
      if (x.id !== id) return x;
      const margins = { ...x.margins };
      if (v == null) delete margins[key]; else margins[key] = v / 100;
      return { ...x, margins };
    }) }));
  const add = () => save((s) => ({ ...s, list: [...s.list, nextScenario(s, lines, doc)] }));
  const remove = (id: string) => save((s) => ({ ...s, list: s.list.filter((x) => x.id !== id), finalId: s.finalId === id ? null : s.finalId }));
  const allTo = (id: string) => {
    const v = setAll[id];
    if (v == null) return;
    save((s) => ({ ...s, list: s.list.map((x) => (x.id === id ? { ...x, margins: Object.fromEntries(lines.map((l) => [l.key, v / 100])) } : x)) }));
  };
  const pickFinal = (sc: MarginScenario) => {
    if (!window.confirm(tf('Use the margins of scenario {n} for this calculation and its proposal? The BOM margins change to these.', { n: sc.name }))) return;
    edit((d) => ({ ...applyScenario(d, sc), scenarios: { ...(d.scenarios ?? emptyScenarioSet()), finalId: sc.id } }));
  };

  if (set.list.length === 0) {
    return (
      <Card id="card-price-scenarios" title={t('Price scenarios')}>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[11px] text-slate-400 flex-1 min-w-[240px]">{t('Compare the quote at other margins and energy figures (A 10 %, B 9 %, C 8 %…), see the lowest price for an open bid, and pick the one the proposal uses.')}</p>
          <button onClick={add} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Start with the margins now')}</button>
        </div>
      </Card>
    );
  }

  /** One width for every number column (Fields COL_NUM, the grid all BoM tables share): inputs, headers and totals share its right edge. */
  const th = `${COL_NUM} py-1 font-semibold`;
  const scCol = COL_NUM;
  const cell = 'px-1.5 py-0.5 text-right tabular-nums';
  /** The label column stays at the left while the scenarios scroll under it on a small screen. One cell per row
   *  (no colSpan), so every row's label sticks at the same edge and covers the same columns. */
  const lab = `${LABEL_W} px-1.5 sticky left-0 z-10 bg-slate-900`;
  const final = set.list.find((s) => s.id === set.finalId) ?? null;
  const finalNow = final ? inUse(lines, final) : false;

  return (
    <Card id="card-price-scenarios" title={t('Price scenarios')}
      action={<button onClick={add} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`} title={t('Copies the last scenario, every margin 1 point lower')}>{t('+ Scenario (−1 pt)')}</button>}>
      {final && (
        <p className={`text-[11px] ${finalNow ? 'text-emerald-300' : 'text-amber-300'}`}>
          {finalNow ? tf('The calculation and proposal use scenario {n}.', { n: final.name })
            : tf('Scenario {n} was used for the proposal, but the BOM margins changed since. Press Use for proposal again to go back to it.', { n: final.name })}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="text-[11px] w-auto">
          <thead className="text-slate-400">
            <tr className="border-b border-slate-800">
              <th className={`${lab} py-1 text-left font-semibold`}>Margin %</th>
              <th className={th}>{t('Cost, IDR')}</th>
              <th className={th}>{t('Now')}</th>
              {set.list.map((sc) => (
                <th key={sc.id} className={`${scCol} py-1 font-semibold align-top`}>
                  <div className="flex items-center justify-end gap-1">
                    <button className="text-slate-500 hover:text-red-300" title={t('Remove')} onClick={() => remove(sc.id)}>×</button>
                    <input value={sc.name} onChange={(e) => setSc(sc.id, { name: e.target.value })} className="w-16 bg-transparent text-right text-white font-bold outline-none border-b border-transparent focus:border-slate-600" />
                  </div>
                  {set.finalId === sc.id && <div className={`text-[10px] ${finalNow ? 'text-emerald-300' : 'text-amber-300'}`}>Final</div>}
                  {low && low.id === sc.id && set.list.length > 1 && <div className="text-[10px] text-sky-300">{t('Lowest')}</div>}
                </th>
              ))}
            </tr>
            <tr className="border-b border-slate-800">
              <td className={`${lab} py-0.5 text-slate-500`}>{t('One margin for every line')}</td>
              <td colSpan={2} />
              {set.list.map((sc) => (
                <td key={sc.id} className={`${scCol} py-0.5`}>
                  <div className="flex items-center justify-end gap-1">
                    <button className="text-slate-400 hover:text-white disabled:opacity-30" disabled={setAll[sc.id] == null} onClick={() => allTo(sc.id)}>{t('Set')}</button>
                    <NumField className="!w-16" value={setAll[sc.id] ?? null} placeholder="%" onChange={(v) => setSetAll((m) => ({ ...m, [sc.id]: v }))} />
                  </div>
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} className="border-b border-slate-800/50">
                <td className={`${lab} py-0.5 truncate ${l.kind === 'row' ? 'pl-4 text-slate-400' : 'text-slate-200'}`} title={l.label}>{l.label}</td>
                <td className={`${cell} text-slate-500`}>{fmtMoneyCell(l.cost)}</td>
                <td className={`${cell} text-slate-400`}>{pct(l.margin)}</td>
                {set.list.map((sc) => {
                  const m = sc.margins[l.key];
                  return (
                    <td key={sc.id} className={`${scCol} py-0.5`}>
                      <NumField className="!w-16 block ml-auto" value={m == null ? null : pct(m)} placeholder={String(pct(l.margin))} onChange={(v) => setMargin(sc.id, l.key, v)} />
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-y border-slate-700">
              <td className={`${lab} py-1 text-slate-200`}>
                {t('Energy a year, kWh')}
                {doc.pvsyst && <span className="block text-slate-500">P50 {fmtMoneyCell(doc.pvsyst.report.production.p50Kwh ?? 0)} · P90 {fmtMoneyCell(doc.pvsyst.report.production.p90Kwh ?? 0)}</span>}
              </td>
              <td colSpan={2} />
              {set.list.map((sc) => (
                <td key={sc.id} className={`${scCol} py-0.5 space-y-0.5`}>
                  <select value={sc.basis} className="w-full bg-slate-800 border border-slate-700 rounded text-[10px] text-slate-300 text-right"
                    onChange={(e) => {
                      const basis = e.target.value as EnergyBasis;
                      const p = doc.pvsyst?.report.production;
                      const kwh = basis === 'p50' ? p?.p50Kwh ?? sc.kwhYear : basis === 'p90' ? p?.p90Kwh ?? sc.kwhYear : sc.kwhYear;
                      setSc(sc.id, { basis, kwhYear: kwh ?? null });
                    }}>
                    {BASES.map((b) => <option key={b} value={b}>{b === 'p50' || b === 'p90' ? BASIS_LABEL[b] : t(BASIS_LABEL[b])}</option>)}
                  </select>
                  <NumField className="!w-full block" value={sc.kwhYear} placeholder={String(defaultEnergy(doc).kwhYear ?? '')} onChange={(v) => setSc(sc.id, { kwhYear: v })} />
                </td>
              ))}
            </tr>
            <ResultRow label={t('Total excl. PPN, IDR')} strong results={results} lowId={low?.id} fmt={(r) => fmtMoneyCell(r.total)} />
            <ResultRow label={t('Total incl. PPN, IDR')} results={results} fmt={(r) => fmtMoneyCell(r.totalInclPpn)} />
            <ResultRow label="Rp/Wp" results={results} fmt={(r) => (r.perWp == null ? '—' : r.perWp.toLocaleString('en-US', { maximumFractionDigits: 0 }))} />
            <ResultRow label={t('Gross margin, IDR')} results={results} fmt={(r) => fmtMoneyCell(r.grossMargin)} />
            <ResultRow label={t('Gross margin %')} results={results} fmt={(r) => (r.grossMarginPct == null ? '—' : `${r.grossMarginPct.toFixed(2)} %`)} />
            <ResultRow label={t('Against now, IDR')} results={results} fmt={(r) => `${r.deltaVsNow > 0 ? '+' : ''}${fmtMoneyCell(r.deltaVsNow)}`} />
            <ResultRow label={t('Rp/kWh, first year')} results={results} fmt={(r) => (r.rpPerKwhYear1 == null ? '—' : r.rpPerKwhYear1.toLocaleString('en-US', { maximumFractionDigits: 0 }))} />
            <ResultRow label={tf('Rp/kWh over {y} years', { y: set.years })} results={results} fmt={(r) => (r.rpPerKwhLife == null ? '—' : r.rpPerKwhLife.toLocaleString('en-US', { maximumFractionDigits: 0 }))} />
            <tr>
              <td className={`${lab} py-1`} />
              <td colSpan={2} />
              {set.list.map((sc) => (
                <td key={sc.id} className={`${scCol} py-1`}>
                  {set.finalId === sc.id && finalNow
                    ? <span className="text-[10px] text-emerald-300">{t('In use')}</span>
                    : <button onClick={() => pickFinal(sc)} className="w-full px-1.5 py-0.5 rounded-md border border-emerald-500/40 text-emerald-300 hover:text-white leading-tight">{t('Use for proposal')}</button>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
        <span>{t('Years')}</span>
        <NumField className="!w-14" value={set.years} onChange={(v) => save((s) => ({ ...s, years: Math.max(1, Math.round(v ?? 25)) }))} />
        <span>{t('Energy drop a year, %')}</span>
        <NumField className="!w-14" value={set.degradationPct} onChange={(v) => save((s) => ({ ...s, degradationPct: Math.max(0, v ?? 0) }))} />
        <span className="text-slate-500 flex-1 min-w-[220px]">{t('Rp/kWh = total excl. PPN ÷ energy, without financing or O&M. Installation is sold at cost, so only material carries margin.')}</span>
      </div>
    </Card>
  );
}

function ResultRow({ label, results, fmt, strong, lowId }: {
  label: string; results: ReturnType<typeof priceScenario>[]; fmt: (r: ReturnType<typeof priceScenario>) => string; strong?: boolean; lowId?: string;
}) {
  return (
    <tr className="border-b border-slate-800/50">
      <td className={`${LABEL_W} px-1.5 py-0.5 sticky left-0 z-10 bg-slate-900 ${strong ? 'text-white font-semibold' : 'text-slate-300'}`} title={label}><div className="truncate">{label}</div></td>
      <td colSpan={2} />
      {results.map((r) => (
        <td key={r.id} className={`${COL_NUM} py-0.5 whitespace-nowrap ${strong ? (r.id === lowId && results.length > 1 ? 'text-sky-300 font-semibold' : 'text-white font-semibold') : 'text-slate-300'}`}>{fmt(r)}</td>
      ))}
    </tr>
  );
}
