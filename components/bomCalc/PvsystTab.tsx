'use client';
/**
 * PVsyst — the engineer's simulation beside this calculation (owner,
 * 2026-12-03: the engineers should focus on AutoCAD and PVsyst; the calculator
 * catches what drifts between them). Upload the report PDF once; the reader
 * (/api/bom/pvsyst) takes out the system, and lib/bomCalc/pvsyst compares it
 * with the design on every change — the mismatches also land in Checks.
 */
import React, { useRef, useState } from 'react';
import { useT } from '@/hooks/useT';
import { createSupabaseClient } from '@/lib/supabase';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import { designLosses, type PvsystReport } from '@/lib/bomCalc/pvsyst';
import { Card, SMALL_BTN, GRID_TABLE, COL_NAME, COL_TEXT, GRID_HEAD } from './Fields';

const n = (v: number | null | undefined, dp = 0) => (v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: dp }));

export function PvsystTab({ doc, res, edit }: { doc: BomCalcDoc; res: BomCalcResult; edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void }) {
  const { t, tf } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pv = doc.pvsyst ?? null;

  const read = async (file: File) => {
    setBusy(true); setError(null);
    try {
      const { data: { session } } = await createSupabaseClient().auth.getSession();
      if (!session?.access_token) throw new Error(t('Your session has expired — sign in again.'));
      const body = new FormData();
      body.append('file', file);
      const r = await fetch('/api/bom/pvsyst', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.report) throw new Error(j.error || `HTTP ${r.status}`);
      edit((d) => ({ ...d, pvsyst: { report: j.report as PvsystReport, fileName: j.fileName ?? file.name, readAt: new Date().toISOString(), by: 'reader' } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const picker = (
    <>
      <input ref={input} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} />
      <button className={SMALL_BTN} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? t('Reading the report…') : pv ? t('Read a newer report') : t('Read a PVsyst report (PDF)')}
      </button>
    </>
  );

  if (!pv) {
    return (
      <Card title="PVsyst" action={picker}>
        <p className="text-xs text-slate-400 max-w-3xl">{t('Upload the PVsyst simulation report for this project. The calculator reads the system out of it — modules, inverters, strings, losses, cable route, transformer — and checks it against this calculation every time something changes, so the yield and the Bill of Material describe the same plant.')}</p>
        {error && <p className="text-xs text-red-300">{error}</p>}
      </Card>
    );
  }

  const r = pv.report;
  const d = designLosses(doc, res.dc, res.ac);
  const inv = doc.acSegments.find((s) => s.circuits > 1 && s.voltageV < 1000);
  const mv = doc.acSegments.find((s) => s.voltageV >= 1000);
  const pvStrings = r.arrays.reduce((a, x) => a + x.strings * Math.max(1, x.inverters), 0);
  const rows: [string, string, string][] = [
    [t('Modules'), n(r.modulesTotal), n(res.dc.modules)],
    [t('System size (kWp)'), n(r.pnomKwp, 1), n(res.dc.wp / 1000, 1)],
    [t('Module'), `${r.module.model ?? '—'} · ${n(r.module.wp)} Wp`, `${doc.module.model || '—'} · ${n(doc.module.wp)} Wp`],
    [t('Inverters'), `${n(r.invertersTotal)} × ${r.inverter.model ?? '—'}`, doc.inverterGroups.map((g) => `${g.count} × ${g.inverter.model || '—'}`).join(', ') || '—'],
    [t('AC power (kW)'), n(r.kwacTotal), n(res.dc.acKw)],
    ['DC/AC', n(r.pnomRatio, 2), n(res.dc.dcAcRatio, 2)],
    [t('Strings'), r.arrays.length ? n(pvStrings) : '—', n(res.dc.strings)],
    [t('Modules per string'), [...new Set(r.arrays.map((a) => a.modulesPerString))].join(', ') || '—', [...new Set(doc.inverterGroups.map((g) => g.modulesPerString))].join(', ') || '—'],
    [t('DC wiring loss at STC'), r.dcWiringLossPct == null ? '—' : `${n(r.dcWiringLossPct, 2)} %`, d.dcPct == null ? '—' : `${n(d.dcPct, 2)} %`],
    [t('Inverter to transformer'), r.acLine ? `${n(r.acLine.lengthM)} m · ${r.acLine.section ?? '—'} · ${n(r.acLine.lossPct, 2)} %` : '—',
      d.acLvRouteM == null ? '—' : `${n(d.acLvRouteM)} m · ${inv ? `${inv.cableType} ${inv.sizeMm2} mm²` : '—'} · ${tf('{p} % drop at full output', { p: n(d.acLvPct, 2) })}`],
    [t('MV cable'), r.mvLine ? `${n(r.mvLine.lengthM)} m · ${r.mvLine.section ?? '—'}` : '—', mv ? `${n(mv.lengthM)} m · ${mv.cableType} ${mv.sizeMm2} mm²` : '—'],
    [t('Transformer'), r.transformerMva == null ? '—' : `${n(r.transformerMva, 2)} MVA`, '—'],
  ];
  const checks = res.checks.filter((c) => c.where === 'PVsyst');

  return (
    <Card title="PVsyst" action={<div className="flex items-center gap-2">{picker}
      <button className={SMALL_BTN} onClick={() => edit((x) => ({ ...x, pvsyst: null }))}>{t('Remove')}</button></div>}>
      <p className="text-[11px] text-slate-500">
        {pv.fileName} · {r.version ?? 'PVsyst'}{r.simulationDate ? ` · ${tf('simulated {d}', { d: r.simulationDate })}` : ''} · {pv.by === 'transcribed' ? t('transcribed by hand') : tf('read {d}', { d: new Date(pv.readAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) })}
      </p>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <ul className="space-y-1.5">
        {checks.map((c, i) => (
          <li key={i} className={`text-xs rounded-lg px-3 py-1.5 border ${c.level === 'error' ? 'border-red-500/30 bg-red-500/5 text-red-200' : c.level === 'warn' ? 'border-amber-500/30 bg-amber-500/5 text-amber-200' : 'border-slate-800 text-slate-400'}`}>
            {c.level === 'ok' ? '✓ ' : ''}{c.message}
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto">
        <table className={`w-full table-fixed text-xs min-w-[520px] ${GRID_TABLE}`}>
          <thead><tr className={GRID_HEAD}>
            <th className={`${COL_NAME} py-1`}>{t('Item')}</th><th className={COL_TEXT}>PVsyst</th><th className={COL_TEXT}>{t('This calculation')}</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.map(([k, a, b]) => (
              <tr key={k}><td className="py-1.5 px-1.5 text-slate-400">{k}</td><td className="px-1.5 tabular-nums text-slate-200">{a}</td><td className="px-1.5 tabular-nums text-slate-200">{b}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.production.p50Kwh != null && (
        <p className="text-[11px] text-slate-500">
          {tf('PVsyst yield: P50 {p50} kWh/year, P90 {p90} kWh/year, {spec} kWh/kWp, PR {pr} %.', { p50: n(r.production.p50Kwh), p90: n(r.production.p90Kwh), spec: n(r.production.specificKwhKwp), pr: n(r.production.prPct, 2) })}
        </p>
      )}
    </Card>
  );
}
