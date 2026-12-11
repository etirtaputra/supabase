'use client';

/**
 * The BOM tag on EPC proposals (owner, 2026-12-11): "just tag and filter. If
 * a line item is changed, it should just note that it is changed from the
 * original BOM … to keep things flexible, no engineer sign-off".
 *
 *   BomTag      — the chip on the proposals list
 *   BomStrip    — the line above a proposal's sections: which calculation, how many lines differ
 *   BomLineMark — the note on one line that differs from the BOM, or was added by hand
 *
 * Notes only. Nothing here blocks an edit, a save or a send.
 */
import Link from 'next/link';
import { useT } from '@/hooks/useT';
import type { BomCheck, Deviation, DeviationField } from '@/lib/bomCalc/proposal';
import type { BomOrigin, BomSource } from '@/lib/bomOrigin';

const FIELD_LABEL: Record<DeviationField, string> = {
  description: 'Description', brand: 'Brand', quantity: 'Qty', unit: 'Unit',
  cost_price: 'Cost', sell_price: 'Sell price', component_id: 'Catalogue item',
};

const show = (v: string | number | null): string => {
  if (v == null || v === '') return '—';
  if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return v;
};

/** One line per field: "Qty: BOM 118 → now 120". */
export function deviationText(devs: Deviation[], t: (en: string) => string, tf: (en: string, v: Record<string, string | number>) => string): string {
  return devs.map((d) => d.field === 'component_id'
    ? t('Catalogue item differs from the BOM')
    : tf('{field}: BOM {bom} → now {now}', { field: t(FIELD_LABEL[d.field]), bom: show(d.bom), now: show(d.now) })).join('\n');
}

export function BomTag({ sources, card }: { sources: BomSource[]; card: boolean }) {
  const { tf } = useT();
  return (
    <span className={`${card ? 'px-2 rounded-full text-[10px]' : 'px-1.5 rounded text-[9px]'} py-0.5 font-semibold whitespace-nowrap flex-shrink-0 bg-teal-500/15 text-teal-300`}
      title={tf('Made from the BOM calculation: {names}', { names: sources.map((s) => s.title).join(', ') })}>
      BOM
    </span>
  );
}

export function BomStrip({ origin, check, onGo }: { origin: BomOrigin; check: BomCheck | null; onGo: (itemId: string) => void }) {
  const { t, tf } = useT();
  const changed = check ? [...check.changed.keys()] : [];
  const added = check?.added.length ?? 0;
  const removed = check?.removed ?? [];
  const clean = !!check && !changed.length && !added && !removed.length;
  return (
    <div className="bg-slate-900/40 border border-teal-500/25 rounded-2xl px-4 py-2.5 text-[12px] text-slate-400 space-y-1">
      <div>
        <span className="mr-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-500/15 text-teal-300">BOM</span>
        {t('Written from the BOM calculation')}{' '}
        {[origin, ...origin.others].map((c, i) => (
          <span key={c.calcId}>
            {i > 0 && ', '}
            <Link href={`/proposals/bom/${c.calcId}`} className="text-emerald-300 hover:text-emerald-200 font-semibold">{c.title || t('Untitled')} ↗</Link>
          </span>
        ))}
        {' — '}{t('changes there reach this proposal only through Update proposal, after they have been reviewed.')}
      </div>
      {check && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {clean && <span>{t('Every line matches the BOM')}</span>}
          {changed.length > 0 && (
            <button type="button" onClick={() => onGo(changed[0])} className="text-amber-300 hover:text-amber-200"
              title={t('Go to the first line that differs from the BOM')}>
              {tf('{n} lines changed from the BOM', { n: changed.length })}
            </button>
          )}
          {added > 0 && <span>{tf('{n} lines not in the BOM', { n: added })}</span>}
          {removed.length > 0 && (
            <span title={removed.map((r) => r.line?.description || r.key).join('\n')}>
              {tf('{n} BOM lines removed', { n: removed.length })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** The note on one line. Nothing for a line that still matches the BOM. */
export function BomLineMark({ itemId, check }: { itemId: string; check: BomCheck | null }) {
  const { t, tf } = useT();
  if (!check) return null;
  const devs = check.changed.get(itemId);
  if (devs) {
    return (
      <span className="text-[9px] font-bold leading-none px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 whitespace-nowrap cursor-help"
        title={`${t('Changed from the BOM')}\n${deviationText(devs, t, tf)}`}>
        ≠ BOM
      </span>
    );
  }
  if (!check.fromBom.has(itemId)) {
    return (
      <span className="text-[9px] font-bold leading-none px-1 py-0.5 rounded bg-slate-500/15 text-slate-400 whitespace-nowrap cursor-help"
        title={t('Added in the proposal, not in the BOM')}>
        {t('Not in BOM')}
      </span>
    );
  }
  return null;
}
