'use client';
/**
 * The payment half of the Inbox review page (owner, 2026-12-10: "MIRA can
 * also enter Payment, not only Quote or PO"). A payment proof, read by Claude
 * or entered by MIRA from the chat, becomes a payment draft (lib/paymentImport):
 * date, amount, currency, the bank's rate, the fee, the account it left from,
 * and the PO (or POs) it pays. Every field is editable; the flags say what to
 * look at and what stops Save. The page's Save sends the draft
 * (app/api/inbox/[id]/save → 6.0_po_costs).
 */
import React, { useMemo } from 'react';
import { useT } from '@/hooks/useT';
import { BAR_BOX, BAR_INPUT, BAR_SELECT, ROW_BTN, BAR_BTN_OFF } from '@/constants/controls';
import { accountLabelWithCompany, type BankAccount } from '@/lib/banks';
import {
  PAYMENT_CURRENCIES, PAYMENT_CATEGORIES, FEE_CATEGORIES, poLabel, remainingOn,
  type PaymentDraft, type PaymentAllocation, type PaymentLookups,
} from '@/lib/paymentImport';
import type { ImportFlag } from '@/lib/importChecks';
import NumInput from '@/components/inbox/NumInput';

const CAT_LABEL: Record<string, string> = {
  down_payment: 'Down payment', balance_payment: 'Balance payment', additional_balance_payment: 'Additional balance payment',
  full_amount_bank_fee: 'Full amount fee', telex_bank_fee: 'Telex fee', value_today_bank_fee: 'Value today fee',
  admin_bank_fee: 'Bank admin fee', inter_bank_transfer_fee: 'Inter-bank transfer fee',
};
const mark = (lvl?: 'block' | 'warn') => (lvl === 'block' ? ' !border-red-500/70' : lvl === 'warn' ? ' !border-amber-500/70' : '');
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('id-ID', { maximumFractionDigits: 2 }));

export default function PaymentReview({ draft, setDraft, db, suppliers, accounts, accountCompanies, flags }: {
  draft: PaymentDraft;
  setDraft: React.Dispatch<React.SetStateAction<PaymentDraft | null>>;
  db: PaymentLookups;
  suppliers: { supplier_id: string; supplier_name: string | null }[];
  accounts: BankAccount[];
  accountCompanies: Map<string, string>;
  flags: ImportFlag[];
}) {
  const { t, tf } = useT();
  const levelOf = (field: string): 'block' | 'warn' | undefined => {
    const f = flags.filter((x) => x.field === field);
    return f.some((x) => x.level === 'block') ? 'block' : f.length ? 'warn' : undefined;
  };
  const set = <K extends keyof PaymentDraft>(k: K, v: PaymentDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setLine = (i: number, patch: Partial<PaymentAllocation>) =>
    setDraft((d) => (d ? { ...d, allocations: d.allocations.map((a, j) => (j === i ? { ...a, ...patch } : a)) } : d));
  const addLine = () => setDraft((d) => (d ? { ...d, allocations: [...d.allocations, { po_id: null, category: 'balance_payment', amount: null }] } : d));
  const dropLine = (i: number) => setDraft((d) => (d ? { ...d, allocations: d.allocations.filter((_, j) => j !== i) } : d));

  // The POs to pick from: the supplier's first (when one is set), newest number last.
  const pos = useMemo(() => {
    const list = db.pos.filter((p) => !draft.supplier_id || String(p.supplier_id) === String(draft.supplier_id));
    return [...list].sort((a, b) => poLabel(a).localeCompare(poLabel(b)));
  }, [db.pos, draft.supplier_id]);
  const supName = (id: unknown) => suppliers.find((s) => String(s.supplier_id) === String(id))?.supplier_name ?? '';

  return (
    <>
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Payment date')}</span>
          <input type="date" value={draft.payment_date} onChange={(e) => set('payment_date', e.target.value)} className={`${BAR_INPUT} w-full${mark(levelOf('payment_date'))}`} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Amount paid')}</span>
          <NumInput label={t('Amount paid')} value={draft.amount} onChange={(n) => set('amount', n)} className={`${BAR_INPUT} w-full${mark(levelOf('amount'))}`} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Currency')}</span>
          <select value={draft.currency} onChange={(e) => set('currency', e.target.value)} className={`${BAR_SELECT} w-full${mark(levelOf('currency'))}`}>
            {!(PAYMENT_CURRENCIES as readonly string[]).includes(draft.currency) && <option value={draft.currency}>{draft.currency || '—'}</option>}
            {PAYMENT_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{draft.currency && draft.currency !== 'IDR' ? tf('Bank rate, IDR per {currency}', { currency: draft.currency }) : t('Bank rate (for a foreign-currency PO)')}</span>
          <NumInput label={t('Bank rate')} value={draft.bank_rate} onChange={(n) => set('bank_rate', n)} className={`${BAR_INPUT} w-full${mark(levelOf('bank_rate'))}`} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Supplier')}</span>
          <select value={draft.supplier_id ?? ''} onChange={(e) => set('supplier_id', e.target.value || null)} className={`${BAR_SELECT} w-full`}>
            <option value="">{draft.beneficiary ? tf('Not matched: {name}', { name: draft.beneficiary }) : t('Any supplier')}</option>
            {suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Bank account used')}</span>
          <select value={draft.bank_account_id ?? ''} onChange={(e) => set('bank_account_id', e.target.value || null)} className={`${BAR_SELECT} w-full${mark(levelOf('bank_account_id'))}`}>
            <option value="">{t('Pick an account')}</option>
            {accounts.map((a) => <option key={a.bank_account_id} value={a.bank_account_id}>{accountLabelWithCompany(a, accountCompanies)}</option>)}
          </select>
        </label>
        <label className="space-y-1 sm:col-span-2 lg:col-span-1">
          <span className="text-[11px] text-slate-500">{t('Bank reference')}</span>
          <input value={draft.reference} onChange={(e) => set('reference', e.target.value)} className={`${BAR_INPUT} w-full font-mono`} />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[11px] text-slate-500">{t('Notes')}</span>
          <input value={draft.notes} onChange={(e) => set('notes', e.target.value)} className={`${BAR_INPUT} w-full`} />
        </label>
      </div>

      {/* What it pays */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-3 space-y-2">
        <p className="text-slate-100 font-semibold px-1">{t('What it pays')}</p>
        {draft.allocations.map((a, i) => {
          const p = `allocations[${i}]`;
          const po = db.pos.find((x) => String(x.po_id) === String(a.po_id));
          const bal = po ? remainingOn(po, db.costs) : null;
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)_auto] items-start">
              <div>
                <select aria-label={t('PO')} value={a.po_id ?? ''} onChange={(e) => setLine(i, { po_id: e.target.value || null })} className={`${BAR_SELECT} w-full${mark(levelOf(`${p}.po_id`))}`}>
                  <option value="">{t('Pick the PO')}</option>
                  {po && !pos.includes(po) && <option value={String(po.po_id)}>{poLabel(po)}</option>}
                  {pos.map((x) => (
                    <option key={String(x.po_id)} value={String(x.po_id)}>
                      {poLabel(x)}{draft.supplier_id ? '' : ` · ${supName(x.supplier_id)}`}
                    </option>
                  ))}
                </select>
                {po && bal && (
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    {tf('Total {total} · paid {paid} · still owed {left}', { total: `${po.currency ?? ''} ${fmt(bal.total)}`, paid: fmt(bal.paid), left: fmt(bal.remaining) })}
                  </span>
                )}
              </div>
              <select aria-label={t('Kind of payment')} value={a.category} onChange={(e) => setLine(i, { category: e.target.value })} className={`${BAR_SELECT} w-full${mark(levelOf(`${p}.category`))}`}>
                {PAYMENT_CATEGORIES.map((c) => <option key={c} value={c}>{t(CAT_LABEL[c])}</option>)}
              </select>
              <NumInput label={tf('Amount, {currency}', { currency: draft.currency || '—' })} value={a.amount} onChange={(n) => setLine(i, { amount: n })} className={`h-9 px-2 ${BAR_BOX} text-white w-full${mark(levelOf(`${p}.amount`))}`} />
              {draft.allocations.length > 1
                ? <button type="button" onClick={() => dropLine(i)} aria-label={t('Remove line')} className="text-slate-500 hover:text-red-300 pt-2">✕</button>
                : <span />}
            </div>
          );
        })}
        <button type="button" onClick={addLine} className={`${ROW_BTN} px-3 ${BAR_BTN_OFF}`}>{t('+ Another PO')}</button>
      </div>

      {/* The bank fee */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 grid gap-3 sm:grid-cols-3">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Bank fee')}</span>
          <NumInput label={t('Bank fee')} value={draft.fee} onChange={(n) => set('fee', n)} className={`${BAR_INPUT} w-full`} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Fee currency')}</span>
          <select value={draft.fee_currency} onChange={(e) => set('fee_currency', e.target.value)} className={`${BAR_SELECT} w-full${mark(levelOf('fee_currency'))}`}>
            {!(PAYMENT_CURRENCIES as readonly string[]).includes(draft.fee_currency) && <option value={draft.fee_currency}>{draft.fee_currency || '—'}</option>}
            {PAYMENT_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">{t('Kind of fee')}</span>
          <select value={draft.fee_category} onChange={(e) => set('fee_category', e.target.value)} className={`${BAR_SELECT} w-full${mark(levelOf('fee_category'))}`}>
            {FEE_CATEGORIES.map((c) => <option key={c} value={c}>{t(CAT_LABEL[c] ?? c)}</option>)}
          </select>
        </label>
      </div>
    </>
  );
}
