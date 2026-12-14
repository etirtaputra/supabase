'use client';
/**
 * The six steps of a BOM calculation (lib/bomCalc/steps), in the order an
 * engineer designs. Each step says what it still has open — red for a
 * problem, amber for a warning or a row without a price, green when clear —
 * so the engineer sees where the work is without opening every page.
 *
 * Under the step on screen sit its parts (STEP_LINKS), so an engineer jumps
 * straight to the AC cable or the trays (owner, 2026-12-12: "the menu on the
 * left should have links to sub menu … so engineers can quickly jump to that
 * section"). The part in view is lit, and a part with a problem carries a dot.
 */
import React, { useEffect, useState } from 'react';
import { useT } from '@/hooks/useT';
import { STEPS, STEP_LINKS, type Issue, type StepId, type StepLink, type StepState } from '@/lib/bomCalc/steps';

export function StepRail({ step, states, issues, onStep, onLink }: {
  step: StepId; states: Record<StepId, StepState>;
  /** Open checks, for the dot beside each part. */
  issues: Issue[];
  onStep: (s: StepId) => void;
  /** Jump to one part of a step. */
  onLink: (l: StepLink & { step: StepId }) => void;
}) {
  const { t, tf } = useT();
  const links = STEP_LINKS[step];
  const inView = useInView(links);
  // A section's problems show on the first link to it in this step.
  const dot = (l: StepLink, n: number) => {
    if (l.step) return null;
    if (links.findIndex((x) => x.section === l.section && !x.step) !== n) return null;
    const mine = issues.filter((i) => i.section === l.section && i.tag !== 'unpriced');
    if (!mine.length) return null;
    return mine.some((i) => i.level === 'error') ? 'bg-red-400' : 'bg-amber-400';
  };
  return (
    <nav aria-label={t('Steps')} className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
      {STEPS.map((s, i) => {
        const st = states[s.id];
        const open = st.errors + st.warns + st.unpriced;
        const on = s.id === step;
        const ring = st.errors ? 'border-red-400 text-red-300' : open ? 'border-amber-400 text-amber-300' : 'border-emerald-400 text-emerald-300 bg-emerald-500/10';
        const note = st.errors ? tf('{n} to fix', { n: st.errors })
          : st.warns ? tf('{n} to check', { n: st.warns })
          : st.unpriced ? tf('{n} to price', { n: st.unpriced }) : t('All clear'); // not 'Clear': in Bahasa that is the button word Kosongkan
        return (
          <div key={s.id} className="shrink-0 lg:w-full">
            <button onClick={() => onStep(s.id)} title={t(s.hint)} aria-current={on ? 'step' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${on ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-800 bg-slate-900/40 hover:border-slate-600'}`}>
              <span className={`w-6 h-6 shrink-0 rounded-full border-2 grid place-items-center text-[11px] font-bold ${ring}`}>{!open ? '✓' : i + 1}</span>
              <span className="min-w-0">
                <span className={`block text-[12px] font-semibold leading-tight whitespace-nowrap lg:whitespace-normal ${on ? 'text-white' : 'text-slate-300'}`}>{t(s.label)}</span>
                <span className={`block text-[10px] whitespace-nowrap lg:whitespace-normal ${st.errors ? 'text-red-300' : open ? 'text-amber-300/90' : 'text-slate-500'}`}>{note}</span>
              </span>
            </button>
            {on && links.length > 1 && (
              <ul className="hidden lg:block mt-1 mb-1 ml-[21px] border-l border-slate-800 space-y-px">
                {links.map((l, n) => {
                  const lit = !l.step && inView === l.anchor;
                  const d = dot(l, n);
                  const away = l.step ? STEPS.findIndex((x) => x.id === l.step) + 1 : 0;
                  return (
                    <li key={l.anchor + (l.step ?? '')}>
                      <button onClick={() => onLink({ ...l, step: l.step ?? s.id })}
                        title={away ? tf('In step {n}', { n: away }) : t(l.label)}
                        className={`-ml-px w-full flex items-center gap-1.5 border-l pl-2.5 pr-1 py-[3px] text-left text-[11px] leading-tight transition-colors ${lit ? 'border-emerald-400 text-white' : 'border-transparent text-slate-400 hover:text-white hover:border-slate-500'}`}>
                        <span className="truncate">{t(l.label)}</span>
                        {away > 0 && <span className="shrink-0 text-[10px] text-slate-500">↗ {away}</span>}
                        {d && <span className={`shrink-0 ml-auto w-1.5 h-1.5 rounded-full ${d}`} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/** The anchor of the part on screen now: the last one whose top has passed the upper part of the window. */
function useInView(links: StepLink[]): string | null {
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      let cur: string | null = null;
      for (const l of links) {
        if (l.step) continue;
        const el = document.getElementById(l.anchor);
        if (el && el.getBoundingClientRect().top <= 140) cur = l.anchor;
      }
      setAt(cur ?? links.find((l) => !l.step)?.anchor ?? null);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    const first = setTimeout(read, 120);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      clearTimeout(first);
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [links]);
  return at;
}
