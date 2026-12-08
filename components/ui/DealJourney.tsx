'use client';
/**
 * A purchase deal's journey on screen (owner, 2026-12-08) — the rules are in
 * lib/dealJourney.ts; this only draws them.
 *
 *   JourneyStepper  the full strip at the top of an opened deal, styled after
 *                   the sales order's milestones (components/ui/SalesMilestones)
 *   JourneyBar      its preview on the deal card: one segment per step, the
 *                   balance segment filled as far as it is paid
 *
 * PHONES (owner: "remember that this also needs to be shown in mobile"): the
 * stepper wraps to two even rows (six and five for an import) instead of
 * scrolling sideways, so every step is on screen at once; the bar is a fixed width that fits beside the money on
 * a 360 px screen. The ticks a person sets (CI, PL, docs checked, hard copy)
 * are one row of buttons dressed from constants/controls.ts — a 44 px target
 * on a phone, not a chip under a dot.
 */
import { useT } from '@/hooks/useT';
import { fmtDate } from '@/lib/formatters';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON } from '@/constants/controls';
import type { Journey, JourneyStep, StepState, TickField } from '@/lib/dealJourney';
import type { Say } from '@/lib/shipments';

/** A step's line in words, dates in the app's own format. */
function useSay() {
  const { tf } = useT();
  return (s: Say | null): string => {
    if (!s) return '';
    const vars = Object.fromEntries(Object.entries(s.vars ?? {}).map(([k, v]) => [k, k === 'date' ? fmtDate(String(v)) : v]));
    return tf(s.text, vars);
  };
}

const SEGMENT: Record<StepState, string> = {
  done: 'bg-emerald-500',
  implied: 'bg-emerald-500/40',
  skipped: 'bg-slate-600/50',
  alert: 'bg-red-500',
  partial: 'bg-slate-700',
  todo: 'bg-slate-700',
};

const MARK: Record<StepState, string> = { done: '✓', implied: '✓', skipped: '–', alert: '!', partial: '', todo: '' };

/** The card's preview: one segment per step, so the eye reads distance, not numbers. */
export function JourneyBar({ j, label = true, className = '', barClass = 'w-24 sm:w-32' }: { j: Journey; label?: boolean; className?: string; barClass?: string }) {
  const { t } = useT();
  const say = useSay();
  const tip = j.steps.map((s, i) => {
    const mark = MARK[s.state] || (i === j.current ? '→' : '·');
    const sub = say(s.sub);
    return `${mark} ${t(s.label)}${sub ? ` — ${sub}` : ''}`;
  }).join('\n');
  // How far it has got: the furthest step reached, ticked — never the next
  // step, which beside a bar reads as if it were already done.
  const alert = j.steps.find((s) => s.state === 'alert');
  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`} title={tip}>
      {label && (alert || j.furthest) && (
        <span className={`text-[10px] whitespace-nowrap ${alert ? 'text-red-300' : j.current < 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
          {alert ? `! ${t(alert.label)}` : `✓ ${t(j.furthest!.label)}`}
        </span>
      )}
      <span className={`flex items-center gap-[2px] flex-shrink-0 ${barClass}`} aria-label={tip}>
        {j.steps.map((s, i) => (
          <span key={s.id} className={`relative h-1.5 flex-1 rounded-[2px] overflow-hidden ${SEGMENT[s.state]} ${i === j.current && s.state === 'todo' ? 'ring-1 ring-amber-400/60' : ''}`}>
            {s.state === 'partial' && (
              <span className="absolute inset-y-0 left-0 bg-amber-400" style={{ width: `${Math.max(15, Math.round((s.fill ?? 0.5) * 100))}%` }} />
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

const DOT: Record<StepState, string> = {
  done: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
  implied: 'bg-emerald-500/10 border-dashed border-emerald-500/40 text-emerald-400/70',
  skipped: 'bg-slate-900 border-slate-700 text-slate-500',
  alert: 'bg-red-500/15 border-red-500/60 text-red-300',
  partial: 'bg-amber-500/15 border-amber-500/60 text-amber-300',
  todo: 'bg-slate-900 border-slate-700 text-slate-600',
};
const TEXT: Record<StepState, string> = {
  done: 'text-emerald-300', implied: 'text-emerald-400/70', skipped: 'text-slate-500',
  alert: 'text-red-300', partial: 'text-amber-300', todo: 'text-slate-600',
};

/** Phone row width: at most five per row (six labels do not fit 390px), rows
 *  as even as they go — 10 steps → 5 + 5, 11 → 4 + 4 + 3. */
const PER_ROW: Record<number, string> = { 3: 'basis-1/3', 4: 'basis-1/4', 5: 'basis-1/5' };
const perRow = (n: number): number => Math.max(3, n <= 5 ? n : Math.ceil(n / Math.ceil(n / 5)));

function Step({ s, i, current, row }: { s: JourneyStep; i: number; current: number; row: number }) {
  const { t } = useT();
  const say = useSay();
  const here = i === current && s.state === 'todo';
  const dot = here ? 'bg-amber-500/15 border-amber-500/60 text-amber-300' : DOT[s.state];
  const text = here ? 'text-amber-300' : TEXT[s.state];
  const sub = say(s.sub);
  const prevBehind = i > 0;
  return (
    // Phones: two even rows, every step on screen. sm+: one row.
    <div className={`${PER_ROW[row]} sm:basis-0 sm:flex-1 min-w-0 px-0.5 pb-2 sm:pb-0 flex flex-col items-center relative`}>
      {prevBehind && (
        // The line into this dot. Hidden where a phone row starts.
        <div className={`absolute top-[9px] right-1/2 w-full h-0.5 ${i % row === 0 ? 'hidden sm:block' : ''} ${s.state === 'todo' && !here ? 'bg-slate-800' : 'bg-emerald-500/30'}`} />
      )}
      <div className={`relative z-10 w-[18px] h-[18px] rounded-full flex items-center justify-center text-[9px] font-bold border ${dot}`}>
        {MARK[s.state] || i + 1}
      </div>
      <p className={`mt-1 w-full text-center text-[10px] font-semibold leading-tight line-clamp-2 ${text}`} title={t(s.label)}>{t(s.label)}</p>
      {s.docs ? (
        <span className="mt-0.5 flex flex-wrap justify-center gap-0.5">
          {s.docs.map((d) => (
            <span key={d.id} title={d.on ? `${d.label}${d.at ? ` · ${d.id === 'bl' ? d.at : fmtDate(d.at)}` : ''}` : d.label}
              className={`px-1 rounded text-[9px] font-mono leading-[14px] border ${d.on ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10' : 'border-slate-700 text-slate-500'}`}>
              {d.label}
            </span>
          ))}
        </span>
      ) : null}
      {sub && <p className="w-full truncate text-center text-[9px] text-slate-500 leading-relaxed" title={sub}>{sub}</p>}
    </div>
  );
}

/**
 * The full strip. `onTick` (when the person may edit) offers the four ticks
 * nothing else in ICAPROC can know; `busy` names the one being saved.
 */
export function JourneyStepper({ j, title, ticks, onTick, busy, action }: {
  j: Journey;
  /** The one money step to take next — "Log balance", "Log PIB / OPS" — opening
   *  Payments with this PO in hand (the Progress board's button, 2026-12-08). */
  action?: { label: string; onClick: () => void } | null;
  title?: string | null;
  /** Current value of each stored tick — on when set. */
  ticks?: Partial<Record<TickField, boolean>>;
  onTick?: (field: TickField, on: boolean) => void;
  busy?: TickField | null;
}) {
  const { t } = useT();
  const shown: { field: TickField; label: string }[] = j.kind === 'import' ? [
    { field: 'ci_received_at', label: 'CI received' },
    { field: 'pl_received_at', label: 'PL received' },
    { field: 'docs_checked_at', label: 'Docs checked' },
    { field: 'hard_copy_received_at', label: 'Hard copy received' },
  ] : [];
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 px-2 sm:px-3 pt-3 pb-2 sm:pb-3">
      {title && <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">{title}</p>}
      <div className="flex flex-wrap items-start">
        {j.steps.map((s, i) => <Step key={s.id} s={s} i={i} current={j.current} row={perRow(j.steps.length)} />)}
      </div>
      {((onTick && shown.length > 0) || action) && (
        <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
          {action && (
            <button type="button" onClick={(e) => { e.stopPropagation(); action.onClick(); }}
              className={`${BAR_BTN} px-3 ${BAR_BTN_ON}`}>{t(action.label)} →</button>
          )}
          {onTick && shown.length > 0 && <span className="text-[11px] text-slate-500 basis-full sm:basis-auto">{t('Tick what has arrived:')}</span>}
          {onTick && shown.map(({ field, label }) => {
            const on = Boolean(ticks?.[field]);
            return (
              <button key={field} type="button" disabled={busy === field} aria-pressed={on}
                onClick={(e) => { e.stopPropagation(); onTick(field, !on); }}
                title={on ? t('Ticked — press again to undo') : undefined}
                className={`${BAR_BTN} px-3 ${on ? BAR_BTN_ON : BAR_BTN_OFF} disabled:opacity-50`}>
                {on ? '✓ ' : ''}{t(label)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
