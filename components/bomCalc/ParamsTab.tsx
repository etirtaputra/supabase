'use client';
/**
 * Parameters — every setting of this calculation on one page, beside the
 * company's figure (Settings › BOM Calculator) and what it drives right now
 * (owner, 2026-12-03: "are the parameters interlinked? … general parameters
 * settings for projects?"). The same list as the Settings tab
 * (lib/bomCalc/params), so the two can never name different things.
 *
 * A figure that differs from the company's is marked, with one click back to
 * it — a wrong default (4 % instead of 3.5 %, one pit per inverter instead of
 * four) is what slips into a quote when nobody is looking.
 */
import React from 'react';
import Link from 'next/link';
import { useT } from '@/hooks/useT';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import { BOM_PARAMS, PARAM_GROUPS, coerceBomDefaults, differs, type BomDefaults } from '@/lib/bomCalc/params';
import { NumField, Card, SMALL_BTN, GRID_TABLE } from './Fields';

const round = (v: number) => Math.round(v * 10000) / 10000;

export function ParamsTab({ doc, res, defaults, edit, onGoTab, canEditDefaults }: {
  doc: BomCalcDoc; res: BomCalcResult; defaults: BomDefaults;
  edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void;
  onGoTab: (tab: string) => void;
  /** Owners can change the company figures (Settings is owner-only). */
  canEditDefaults: boolean;
}) {
  const { t, tf, lang } = useT();
  const company = coerceBomDefaults(defaults);
  const off = BOM_PARAMS.filter((p) => differs(p, doc, company));

  return (
    <Card title={t('Parameters')} action={off.length > 0 && (
      <button className={SMALL_BTN} onClick={() => edit((d) => off.reduce((acc, p) => p.set(acc, company[p.key]), d))}>
        {tf('Use the company figures for all {n}', { n: off.length })}
      </button>
    )}>
      <p className="text-[11px] text-slate-500 max-w-4xl">
        {t('Every setting of this calculation, the company figure beside it, and what it drives now. Amber = this calculation differs from the company.')}{' '}
        {canEditDefaults
          ? <Link href="/settings?tab=bom" className="text-sky-300 hover:text-sky-200">{t('Change the company figures')}</Link>
          : t('The company figures are set by an owner in Settings.')}
      </p>
      {off.length === 0 && <p className="text-xs text-emerald-300">{t('Every parameter matches the company figures.')}</p>}
      <div className="overflow-x-auto">
        <table className={`w-full text-xs min-w-[860px] ${GRID_TABLE}`}>
          <thead><tr className="text-[10px] uppercase tracking-wider text-slate-500">
            <th className="text-left py-1 pr-2 w-[30%]">{t('Parameter')}</th>
            <th className="text-right px-2 w-28">{t('This calculation')}</th>
            <th className="text-right px-2 w-28">{t('Company')}</th>
            <th className="text-left px-2">{t('What it drives now')}</th>
          </tr></thead>
          {PARAM_GROUPS.map((g) => {
            const ps = BOM_PARAMS.filter((p) => p.group === g.key);
            return (
              <tbody key={g.key} className="divide-y divide-slate-800/60">
                <tr><td colSpan={4} className="pt-3 pb-1">
                  <button onClick={() => onGoTab(g.tab)} className="text-[11px] font-bold uppercase tracking-wider text-sky-300 hover:text-sky-200">{lang === 'id' ? g.labelId : g.label} →</button>
                </td></tr>
                {ps.map((p) => {
                  const scale = p.percentOfOne ? 100 : 1;
                  const mine = p.get(doc);
                  const theirs = company[p.key];
                  const isOff = differs(p, doc, company);
                  const fx = p.effect?.(doc, res) ?? null;
                  return (
                    <tr key={p.key} className={`align-top ${isOff ? 'bg-amber-500/[0.06]' : ''}`}>
                      <td className="py-1.5 pr-2 text-slate-200">{lang === 'id' ? p.labelId : p.label}{p.unit && <span className="text-slate-500"> ({p.unit})</span>}</td>
                      <td className="px-2">
                        <NumField value={round(mine * scale)} className={isOff ? 'border-amber-500/60' : ''}
                          onChange={(v) => { if (v != null) edit((d) => p.set(d, Math.min(p.max, Math.max(p.min, v / scale)))); }} />
                      </td>
                      <td className="px-2 text-right tabular-nums whitespace-nowrap">
                        <span className={isOff ? 'text-amber-300' : 'text-slate-500'}>{round(theirs * scale)}</span>
                        {isOff && <button onClick={() => edit((d) => p.set(d, theirs))} className="block ml-auto text-[10px] text-sky-300 hover:text-sky-200">{t('use it')}</button>}
                      </td>
                      <td className="px-2 text-slate-400">{fx ? (lang === 'id' ? fx.id : fx.en) : <span className="text-slate-600">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    </Card>
  );
}
