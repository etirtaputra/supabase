'use client';
/**
 * The six steps of a BOM calculation (lib/bomCalc/steps), in the order an
 * engineer designs. Each step says what it still has open — red for a
 * problem, amber for a warning or a row without a price, green when clear —
 * so the engineer sees where the work is without opening every page.
 */
import React from 'react';
import { useT } from '@/hooks/useT';
import { STEPS, type StepId, type StepState } from '@/lib/bomCalc/steps';

export function StepRail({ step, states, onStep }: {
  step: StepId; states: Record<StepId, StepState>; onStep: (s: StepId) => void;
}) {
  const { t, tf } = useT();
  return (
    <nav aria-label={t('Steps')} className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0 lg:sticky lg:top-4">
      {STEPS.map((s, i) => {
        const st = states[s.id];
        const open = st.errors + st.warns + st.unpriced;
        const on = s.id === step;
        const ring = st.errors ? 'border-red-400 text-red-300' : open ? 'border-amber-400 text-amber-300' : 'border-emerald-400 text-emerald-300 bg-emerald-500/10';
        const note = st.errors ? tf('{n} to fix', { n: st.errors })
          : st.warns ? tf('{n} to check', { n: st.warns })
          : st.unpriced ? tf('{n} to price', { n: st.unpriced }) : t('Clear');
        return (
          <button key={s.id} onClick={() => onStep(s.id)} title={t(s.hint)} aria-current={on ? 'step' : undefined}
            className={`shrink-0 lg:w-full flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${on ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-slate-900/40 hover:border-slate-600'}`}>
            <span className={`w-6 h-6 shrink-0 rounded-full border-2 grid place-items-center text-[11px] font-bold ${ring}`}>{!open ? '✓' : i + 1}</span>
            <span className="min-w-0">
              <span className={`block text-[12px] font-semibold whitespace-nowrap ${on ? 'text-white' : 'text-slate-300'}`}>{t(s.label)}</span>
              <span className={`block text-[10px] whitespace-nowrap ${st.errors ? 'text-red-300' : open ? 'text-amber-300/90' : 'text-slate-500'}`}>{note}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
