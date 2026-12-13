'use client';
/**
 * The last step: is this calculation ready to quote, and — only if the
 * engineer chooses — the EPC proposal it becomes.
 *
 * The list never blocks (lib/bomCalc/steps readiness). A second engineer can
 * sign it off; with a problem still open the sign-off needs a short reason,
 * and a later change to the total shows that the sign-off is old.
 *
 * The proposal is optional (owner, 2026-12-11: "prepare to link and create an
 * EPC proposal with it (if the user choose to do so)"): create a new one,
 * update the linked one, or link one that already exists. Linking writes
 * nothing to the proposal; only Update, after its preview, does.
 */
import React, { useState } from 'react';
import { createSupabaseClient } from '@/lib/supabase';
import { useT } from '@/hooks/useT';
import { fmtRp } from '@/lib/formatters';
import Celebrate from '@/components/ui/Celebrate';
import { BAR_BTN, BAR_BTN_OFF, BAR_INPUT } from '@/constants/controls';
import type { BomCalcDoc, BomCalcResult } from '@/lib/bomCalc';
import { readiness, type Issue } from '@/lib/bomCalc/steps';
import type { ProposalLink } from '@/lib/bomCalc/proposal';
import { findProposals, linkExisting, type ExistingCandidate } from '@/lib/bomProposalWrite';
import { ProposalButton } from './ProposalButton';
import { Card } from './Fields';
import { ScenariosCard } from './ScenariosCard';

export function ReviewStep({ doc, res, issues, userEmail, calcId, edit, onLinked, onGo }: {
  doc: BomCalcDoc; res: BomCalcResult; issues: Issue[]; userEmail: string; calcId: string;
  edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void;
  onLinked: (link: ProposalLink) => Promise<boolean>;
  onGo: (i: Issue) => void;
}) {
  const { t, tf } = useT();
  const items = readiness(doc, res, issues);
  const allDone = items.every((i) => i.done);
  const errors = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level !== 'error' && i.tag !== 'unpriced');
  const review = doc.review ?? null;
  const [note, setNote] = useState('');
  const [signing, setSigning] = useState(false);
  const mustNote = errors.length + warns.length > 0;

  const signOff = () => {
    if (mustNote && !note.trim()) return;
    edit((d) => ({ ...d, review: {
      by: userEmail, at: new Date().toISOString(), note: note.trim(),
      openAtSignOff: { errors: errors.length, warns: warns.length }, total: res.totals.total,
    } }));
    setSigning(false); setNote('');
  };

  return (
    <div className="space-y-4">
      {allDone && <Celebrate key={`${review?.at ?? ''}`} pieces={70} ms={2000} />}
      <Card title={t('Ready to quote?')}>
        <p className="text-[11px] text-slate-500">{t('Nothing here blocks you. Each line says what is still open, so the quote goes out on purpose.')}</p>
        <ul className="space-y-1.5">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2 text-xs">
              <span className={`w-5 h-5 shrink-0 rounded-full grid place-items-center text-[11px] font-bold ${i.done ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>{i.done ? '✓' : '!'}</span>
              <span className={i.done ? 'text-slate-300' : 'text-white'}>{t(i.label)}</span>
              <span className="text-slate-500">· {i.detail}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2 border-t border-slate-800 space-y-2">
          {review && (
            <div className={`text-[11px] rounded-lg border px-2.5 py-1.5 ${Math.abs(review.total - res.totals.total) < 1 ? 'border-emerald-500/30 text-emerald-200' : 'border-amber-500/30 text-amber-200'}`}>
              {tf('Signed off by {who} on {when} at {total}.', { who: review.by.split('@')[0], when: new Date(review.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), total: fmtRp(review.total) })}
              {review.note && <span className="text-slate-400"> {t('Note')}: {review.note}</span>}
              {Math.abs(review.total - res.totals.total) >= 1 && <span> {tf('The total is now {total}, so sign it off again.', { total: fmtRp(res.totals.total) })}</span>}
            </div>
          )}
          {!signing ? (
            <button onClick={() => setSigning(true)} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{review ? t('Sign off again') : t('I checked it: sign off')}</button>
          ) : (
            <div className="space-y-1.5">
              {mustNote && <p className="text-[11px] text-amber-200">{tf('{e} problems and {w} warnings are still open. Write why they are accepted.', { e: errors.length, w: warns.length })}</p>}
              <div className="flex flex-wrap gap-2">
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={mustNote ? t('Why it is accepted') : t('Note (optional)')}
                  className={`${BAR_INPUT} flex-1 min-w-[240px]`} />
                <button onClick={signOff} disabled={mustNote && !note.trim()} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3 disabled:opacity-40`}>{t('Sign off')}</button>
                <button onClick={() => setSigning(false)} className="text-[11px] text-slate-500 hover:text-white px-2">{t('Cancel')}</button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card id="card-open-problems" title={tf('Open problems ({n})', { n: errors.length + warns.length })}>
        {errors.length + warns.length === 0 && <p className="text-xs text-emerald-300">{t('Nothing to fix.')}</p>}
        <ul className="space-y-1.5">
          {[...errors, ...warns].map((c, i) => (
            <li key={i}>
              <button onClick={() => onGo(c)} className={`w-full text-left text-xs rounded-lg px-3 py-1.5 border ${c.level === 'error' ? 'border-red-500/30 bg-red-500/5 text-red-200' : 'border-amber-500/30 bg-amber-500/5 text-amber-200'}`}>
                <span className="font-semibold">{c.where}</span> — {c.message}
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <ScenariosCard doc={doc} res={res} edit={edit} />

      <ProposalPanel doc={doc} res={res} errors={errors.length} userEmail={userEmail} calcId={calcId} onLinked={onLinked} />
    </div>
  );
}

function ProposalPanel({ doc, res, errors, userEmail, calcId, onLinked }: {
  doc: BomCalcDoc; res: BomCalcResult; errors: number; userEmail: string; calcId: string;
  onLinked: (link: ProposalLink) => Promise<boolean>;
}) {
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const link = doc.proposal ?? null;
  const [want, setWant] = useState(!!link);
  const [finding, setFinding] = useState(false);
  const [text, setText] = useState(doc.project.customer ?? '');
  const [found, setFound] = useState<ExistingCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const search = async () => {
    setBusy(true); setMsg(null);
    try { setFound(await findProposals(supabase, text, calcId)); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const pick = async (c: ExistingCandidate) => {
    setBusy(true); setMsg(null);
    try {
      const r = await linkExisting(supabase, doc, res, c.quote_id, userEmail);
      if (!r) { setMsg(t('That proposal could not be read.')); setBusy(false); return; }
      if (await onLinked(r.link)) {
        setMsg(tf('Linked to {q}. {m} of {n} lines matched by catalogue item or description. Nothing in the proposal changed yet: press Update proposal to see what would change.', { q: c.quote_number, m: r.matched, n: r.lines }));
        setFinding(false); setFound(null);
      }
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };

  return (
    <Card id="card-epc-proposal" title={t('EPC proposal')}>
      {!want ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[11px] text-slate-400 flex-1 min-w-[240px]">{t('When the calculation is ready, it can become an EPC proposal, or update one. This is optional.')}</p>
          <button onClick={() => setWant(true)} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Make a proposal from it')}</button>
        </div>
      ) : (
        <div className="space-y-3">
          {link ? (
            <p className="text-[11px] text-slate-400">{tf('Linked to proposal {q}. {n} lines are linked.', { q: link.quoteNumber, n: Object.keys(link.items).length })}</p>
          ) : <p className="text-[11px] text-slate-400">{t('Create a new proposal from this calculation, or link one that already exists.')}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <ProposalButton doc={doc} res={res} errors={errors} userEmail={userEmail} onLinked={onLinked} />
            {!link && <button onClick={() => setFinding((v) => !v)} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3`}>{t('Link an existing proposal')}</button>}
          </div>
          {finding && !link && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
                  placeholder={t('Proposal number or customer')} className={`${BAR_INPUT} flex-1 min-w-[220px]`} />
                <button onClick={search} disabled={busy || text.trim().length < 2} className={`${BAR_BTN} ${BAR_BTN_OFF} px-3 disabled:opacity-40`}>{t('Find')}</button>
              </div>
              {found && found.length === 0 && <p className="text-[11px] text-slate-500">{t('No proposal found.')}</p>}
              {found && found.length > 0 && (
                <ul className="divide-y divide-slate-800/70 rounded-lg border border-slate-800">
                  {found.map((c) => (
                    <li key={c.quote_id} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-[11px]">
                      <span className="text-white font-semibold">{c.quote_number}</span>
                      <span className="text-slate-400 flex-1 min-w-[140px] truncate">{c.customer_name} · {c.quote_date} · {c.status}</span>
                      {c.linkedFrom.length > 0 && <span className="text-amber-300">{tf('Already linked from {t}', { t: c.linkedFrom.join(', ') })}</span>}
                      <button onClick={() => pick(c)} disabled={busy} className="px-2 py-0.5 rounded-md border border-emerald-500/40 text-emerald-300 hover:text-white disabled:opacity-40">{t('Link')}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {msg && <p className="text-[11px] text-slate-300">{msg}</p>}
        </div>
      )}
    </Card>
  );
}
