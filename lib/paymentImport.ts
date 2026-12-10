/**
 * A payment proof in the Inbox becomes a payment on its PO (owner, 2026-12-10:
 * "MIRA can also enter Payment, not only Quote or PO").
 *
 * The plan from docs/HANDOFF §6 "Inbox: payment slips", now built:
 *   bank slip → read (date, amount, currency, bank rate, fee, beneficiary,
 *   reference) → match the PO (its number in the remark, else the supplier
 *   and an amount that fits what is still owed — lib/dealBalance) → payment
 *   kind (down payment / balance) at the BANK's rate (purchasing runbook
 *   rule 7) → duplicate check against 6.0_po_costs → the person checks it on
 *   the review page → Save writes 6.0_po_costs (and a payment_batches row when
 *   one transfer pays several POs, as Multi-PO payment does).
 *
 * Pure, no I/O: `paymentDraftFrom` builds the first draft, `paymentFlags` says
 * what to look at and what stops Save, `planPaymentWrite` says what Save
 * writes. Tested in lib/paymentImport.test.ts.
 */
import { PRINCIPAL_CATS, BANK_FEE_CATS } from '../constants/costCategories.ts';
import { matchByName } from './docMatch.ts';
import { poBalance, NOT_PAYABLE_PO_STATUS } from './dealBalance.ts';
import { groupSet } from './lifecycles.ts';
import type { ImportFlag } from './importChecks.ts';

export const PAYMENT_CURRENCIES = ['IDR', 'USD', 'CNY'] as const;
/** What a payment can be recorded as. overpayment_credit is money coming BACK — never from a slip we sent. */
export const PAYMENT_CATEGORIES = ['down_payment', 'balance_payment', 'additional_balance_payment'] as const;
export const FEE_CATEGORIES = [...BANK_FEE_CATS] as string[];
export const DEFAULT_FEE_CATEGORY = 'admin_bank_fee';

/** What the reader takes off a payment proof (lib/inboxRead `payment`). */
export interface ReadPayment {
  payment_date?: string | null;
  /** What the beneficiary receives, in `currency`. */
  amount?: number | null;
  currency?: string | null;
  /** What left our account, when the slip shows it in another currency (usually IDR). */
  debit_amount?: number | null;
  debit_currency?: string | null;
  /** IDR per one unit of `currency`, as the bank printed it. */
  bank_rate?: number | null;
  fee?: number | null;
  fee_currency?: string | null;
  payer_name?: string | null;
  payer_bank?: string | null;
  beneficiary_name?: string | null;
  beneficiary_bank?: string | null;
  reference?: string | null;
  remark?: string | null;
}

export interface PaymentAllocation {
  po_id: string | null;
  category: string;
  amount: number | null;
}

export interface PaymentDraft {
  payment_date: string;
  currency: string;
  amount: number | null;
  /** IDR per one unit of `currency`. Needed when the money sent is not IDR. */
  bank_rate: number | null;
  fee: number | null;
  fee_currency: string;
  fee_category: string;
  reference: string;
  beneficiary: string;
  supplier_id: string | null;
  bank_account_id: string | null;
  allocations: PaymentAllocation[];
  /** How the PO was found: its number on the slip, the supplier + amount, the supplier alone, or not at all. */
  matched_by: 'number' | 'amount' | 'supplier' | null;
  notes: string;
}

export interface PaymentPo {
  po_id: string | number;
  po_number?: string | null;
  pi_number?: string | null;
  supplier_id?: string | number | null;
  company_id?: string | number | null;
  currency?: string | null;
  total_value?: number | string | null;
  exchange_rate?: number | string | null;
  status?: string | null;
}

export interface PaymentCost {
  cost_id?: string | null;
  po_id: string | number;
  cost_category: string;
  amount?: number | string | null;
  currency?: string | null;
  exchange_rate?: number | string | null;
  payment_date?: string | null;
  notes?: string | null;
}

export interface PaymentAccount {
  bank_account_id: string;
  company_id?: string | null;
  is_default_payment?: boolean | null;
  is_active?: boolean | null;
}

export interface PaymentLookups {
  pos: PaymentPo[];
  costs: PaymentCost[];
  suppliers: { supplier_id: string | number; supplier_name: string | null }[];
  accounts?: PaymentAccount[];
}

const s = (v: unknown) => (v == null ? '' : String(v)).trim();
const num = (v: unknown): number | null => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };
const key = (v: unknown) => s(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
const round = (n: number, dp: number) => { const f = 10 ** dp; return Math.round(n * f) / f; };
const VOID_POS = groupSet('purchase_order', 'void');

/** A label a buyer recognises: the PO number, else the PI number. */
export const poLabel = (p: PaymentPo | undefined | null): string => (p ? s(p.po_number) || s(p.pi_number) || String(p.po_id) : '');

/** Rounding allowed between two amounts in one currency: one rupiah, or one cent. */
export const amountTolerance = (currency: string | null | undefined): number => (s(currency).toUpperCase() === 'IDR' ? 1 : 0.01);

/** The bank's rate: as printed, else what left our account ÷ what the supplier got. */
export function bankRate(p: ReadPayment): number | null {
  const printed = num(p.bank_rate);
  if (printed && printed > 0) return printed;
  const amount = num(p.amount);
  const debit = num(p.debit_amount);
  const ccy = s(p.currency).toUpperCase();
  if (amount && amount > 0 && debit && debit > 0 && s(p.debit_currency).toUpperCase() === 'IDR' && ccy && ccy !== 'IDR') {
    return round(debit / amount, 4);
  }
  return null;
}

/** POs whose number is printed in the slip's reference, remark or anywhere else the reader listed. */
export function posByNumber(texts: (string | null | undefined)[], pos: PaymentPo[]): PaymentPo[] {
  const hay = texts.map(key).filter(Boolean);
  if (!hay.length) return [];
  return pos.filter((p) => {
    const nums = [p.po_number, p.pi_number].map(key).filter((k) => k.length >= 4);
    return nums.some((k) => hay.some((h) => h.includes(k)));
  });
}

/** What is still owed on a PO, in the PO's currency, after the principal already paid. */
export const remainingOn = (po: PaymentPo, costs: PaymentCost[]) => poBalance(po, costs);

/** Down payment when nothing is paid yet and this does not settle it; else balance; after a balance, an additional balance. */
export function guessCategory(po: PaymentPo, costs: PaymentCost[], amountInPoCcy: number | null): string {
  const mine = costs.filter((c) => String(c.po_id) === String(po.po_id) && PRINCIPAL_CATS.has(c.cost_category));
  if (mine.some((c) => c.cost_category === 'balance_payment')) return 'additional_balance_payment';
  if (!mine.length) {
    const total = num(po.total_value) ?? 0;
    if (amountInPoCcy != null && total > 0 && amountInPoCcy < total * 0.98) return 'down_payment';
  }
  return 'balance_payment';
}

/** This payment in the PO's currency, when that can be known without guessing a rate. */
function inPoCurrency(amount: number | null, currency: string, rate: number | null, po: PaymentPo): number | null {
  if (amount == null) return null;
  const poCcy = s(po.currency).toUpperCase() || 'IDR';
  if (poCcy === currency) return amount;
  const r = rate ?? num(po.exchange_rate);
  if (!r) return null;
  if (currency === 'IDR') return amount / r;
  if (poCcy === 'IDR') return amount * r;
  return null;
}

/** The first draft of a payment, matched to its PO(s) as far as the slip allows. */
export function paymentDraftFrom(read: { payment?: ReadPayment | null; references?: string[] | null; summary?: string | null; supplier_name?: string | null }, db: PaymentLookups): PaymentDraft {
  const p = read.payment ?? {};
  const currency = s(p.currency).toUpperCase();
  const amount = num(p.amount);
  const rate = bankRate(p);
  const beneficiary = s(p.beneficiary_name) || s(read.supplier_name);
  const sup = matchByName(beneficiary, db.suppliers, (r) => r.supplier_name);
  const live = db.pos.filter((x) => !VOID_POS.has(s(x.status)));

  let matched: PaymentPo[] = posByNumber([p.reference, p.remark, ...(read.references ?? []), read.summary], live);
  let by: PaymentDraft['matched_by'] = matched.length ? 'number' : null;
  if (!matched.length && sup) {
    const open = live
      .filter((x) => String(x.supplier_id ?? '') === String(sup.supplier_id) && !NOT_PAYABLE_PO_STATUS.has(s(x.status)))
      .map((x) => ({ po: x, left: remainingOn(x, db.costs).remaining }))
      .filter((x) => x.left > 0);
    const fits = open.filter((x) => {
      const a = inPoCurrency(amount, currency, rate, x.po);
      return a != null && Math.abs(a - x.left) <= Math.max(amountTolerance(x.po.currency), x.left * 0.02);
    });
    if (fits.length === 1) { matched = [fits[0].po]; by = 'amount'; }
    else if (open.length === 1) { matched = [open[0].po]; by = 'supplier'; }
  }

  let allocations: PaymentAllocation[];
  if (matched.length === 1) {
    const po = matched[0];
    allocations = [{ po_id: String(po.po_id), category: guessCategory(po, db.costs, inPoCurrency(amount, currency, rate, po)), amount }];
  } else if (matched.length > 1) {
    // One transfer for several POs: split by what is still owed when that adds up to the transfer; else the person splits it.
    const lefts = matched.map((po) => ({ po, left: s(po.currency).toUpperCase() === currency ? remainingOn(po, db.costs).remaining : null }));
    const sum = lefts.reduce((a, x) => a + (x.left ?? NaN), 0);
    const fits = amount != null && Number.isFinite(sum) && Math.abs(sum - amount) <= Math.max(amountTolerance(currency), amount * 0.01);
    allocations = lefts.map(({ po, left }) => ({
      po_id: String(po.po_id),
      category: guessCategory(po, db.costs, fits ? left : null),
      amount: fits ? left : null,
    }));
  } else {
    allocations = [{ po_id: null, category: 'balance_payment', amount }];
  }

  const firstPo = matched[0];
  const accounts = (db.accounts ?? []).filter((a) => a.is_active !== false);
  const own = firstPo?.company_id ? accounts.filter((a) => String(a.company_id ?? '') === String(firstPo.company_id)) : [];
  const account = own.find((a) => a.is_default_payment) ?? own[0] ?? accounts.find((a) => a.is_default_payment) ?? null;

  const fee = num(p.fee);
  return {
    payment_date: s(p.payment_date),
    currency,
    amount,
    bank_rate: rate,
    fee: fee && fee > 0 ? fee : null,
    fee_currency: s(p.fee_currency).toUpperCase() || 'IDR',
    fee_category: DEFAULT_FEE_CATEGORY,
    reference: s(p.reference),
    beneficiary,
    // The PO's supplier when the slip named the PO; else the beneficiary's name, matched.
    supplier_id: firstPo?.supplier_id != null ? String(firstPo.supplier_id) : sup ? String(sup.supplier_id) : null,
    bank_account_id: account ? String(account.bank_account_id) : null,
    allocations,
    matched_by: by,
    notes: s(p.remark),
  };
}

const say = (f: ImportFlag[], field: string, level: ImportFlag['level'], text: string, vars?: ImportFlag['vars']) =>
  f.push(vars ? { field, level, text, vars } : { field, level, text });

/** The flags that stop Save — pure on the draft, so the server checks them again. */
export function paymentBlocks(d: PaymentDraft): ImportFlag[] {
  const f: ImportFlag[] = [];
  if (!d.payment_date) say(f, 'payment_date', 'block', 'No payment date — type it in.');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(d.payment_date)) say(f, 'payment_date', 'block', 'Write the date as YYYY-MM-DD.');
  if (!d.currency) say(f, 'currency', 'block', 'No currency — set it.');
  else if (!(PAYMENT_CURRENCIES as readonly string[]).includes(d.currency)) say(f, 'currency', 'block', 'ICAPROC stores IDR, USD and CNY only — convert or pick one of them.');
  if (d.amount == null || !(d.amount > 0)) say(f, 'amount', 'block', 'No amount paid — type it in.');
  if (d.currency && d.currency !== 'IDR' && !(Number(d.bank_rate) > 0)) say(f, 'bank_rate', 'block', 'A payment in {currency} needs the bank’s rate to IDR.', { currency: d.currency });
  if (!d.allocations.length) say(f, 'allocations', 'block', 'Pick the PO this payment is for.');
  d.allocations.forEach((a, i) => {
    const row = i + 1;
    if (!a.po_id) say(f, `allocations[${i}].po_id`, 'block', d.allocations.length > 1 ? 'Line {row}: pick the PO.' : 'Pick the PO this payment is for.', { row });
    if (!(PAYMENT_CATEGORIES as readonly string[]).includes(a.category)) say(f, `allocations[${i}].category`, 'block', 'Line {row}: pick down payment or balance.', { row });
    if (a.amount == null || !(a.amount > 0)) say(f, `allocations[${i}].amount`, 'block', 'Line {row}: type the amount for this PO.', { row });
  });
  const ids = d.allocations.map((a) => a.po_id).filter(Boolean);
  if (new Set(ids).size !== ids.length) say(f, 'allocations', 'block', 'The same PO is picked twice — put it on one line.');
  if (d.amount != null && d.allocations.length > 1 && d.allocations.every((a) => a.amount != null)) {
    const sum = d.allocations.reduce((a, x) => a + (x.amount ?? 0), 0);
    if (Math.abs(sum - d.amount) > amountTolerance(d.currency)) {
      say(f, 'allocations', 'block', 'The PO lines add up to {sum}, the payment is {amount}.', { sum: round(sum, 2), amount: d.amount });
    }
  }
  if (d.fee != null && d.fee > 0) {
    if (!(PAYMENT_CURRENCIES as readonly string[]).includes(d.fee_currency)) say(f, 'fee_currency', 'block', 'Set the currency of the bank fee.');
    else if (d.fee_currency !== 'IDR' && d.fee_currency !== d.currency) say(f, 'fee_currency', 'block', 'A fee in {currency} needs to be in IDR or in the payment’s currency.', { currency: d.fee_currency });
    else if (d.fee_currency !== 'IDR' && !(Number(d.bank_rate) > 0)) say(f, 'bank_rate', 'block', 'A payment in {currency} needs the bank’s rate to IDR.', { currency: d.fee_currency });
    if (!FEE_CATEGORIES.includes(d.fee_category)) say(f, 'fee_category', 'block', 'Pick what kind of bank fee this is.');
  }
  return f;
}

/** Everything a person should look at before Save, and what stops it. */
export function paymentFlags(d: PaymentDraft, db: Pick<PaymentLookups, 'pos' | 'costs'>): ImportFlag[] {
  const f = paymentBlocks(d);
  if (!d.bank_account_id) say(f, 'bank_account_id', 'warn', 'Pick the account the money left from.');
  if (d.matched_by === 'supplier') say(f, 'allocations', 'warn', 'Matched by the supplier only — check it is the right PO.');
  if (d.matched_by === 'amount') say(f, 'allocations', 'warn', 'Matched by the supplier and the amount — check it is the right PO.');
  const refKey = key(d.reference);
  d.allocations.forEach((a, i) => {
    const po = db.pos.find((p) => String(p.po_id) === String(a.po_id));
    if (!po) return;
    const label = poLabel(po);
    const poCcy = s(po.currency).toUpperCase() || 'IDR';
    if (NOT_PAYABLE_PO_STATUS.has(s(po.status))) say(f, `allocations[${i}].po_id`, 'warn', '{po} is {status} — check that it should be paid.', { po: label, status: s(po.status) });
    if (d.currency && poCcy !== d.currency) {
      if (d.currency === 'IDR' && !(Number(d.bank_rate) > 0)) say(f, 'bank_rate', 'warn', '{po} is in {ccy}. Type the bank’s rate, or its booked rate is used.', { po: label, ccy: poCcy });
    }
    const bal = remainingOn(po, db.costs);
    const mine = inPoCurrency(a.amount, d.currency, num(d.bank_rate), po);
    if (mine != null && mine - bal.remaining > Math.max(amountTolerance(poCcy), bal.total * 0.005)) {
      say(f, `allocations[${i}].amount`, 'warn', 'This is more than is still owed on {po} ({left}).', { po: label, left: `${poCcy} ${round(bal.remaining, 2).toLocaleString('en-US')}` });
    }
    // The same payment already recorded: same PO and currency, about the same amount, within ten days — or the same bank reference.
    const dup = db.costs.find((c) => {
      if (String(c.po_id) !== String(po.po_id) || !PRINCIPAL_CATS.has(c.cost_category)) return false;
      if (refKey.length >= 5 && key(c.notes).includes(refKey)) return true;
      const amt = num(c.amount);
      if (amt == null || a.amount == null || s(c.currency).toUpperCase() !== d.currency) return false;
      if (Math.abs(amt - a.amount) > Math.max(amountTolerance(d.currency), a.amount * 0.005)) return false;
      if (!c.payment_date || !d.payment_date) return true;
      return Math.abs(Date.parse(c.payment_date) - Date.parse(d.payment_date)) <= 10 * 86_400_000;
    });
    if (dup) say(f, `allocations[${i}].po_id`, 'warn', 'A payment like this is already recorded on {po} ({date}). Check it is not the same one.', { po: label, date: s(dup.payment_date) || '—' });
  });
  return f;
}

export interface PaymentWrite {
  /** Only when one transfer pays several POs (as Multi-PO payment does). */
  batch: Record<string, unknown> | null;
  costs: Record<string, unknown>[];
}

/** Split `total` over shares (summing to 1), rounded per currency, the last share taking the rounding. */
function split(total: number, shares: number[], currency: string): number[] {
  const dp = currency === 'IDR' ? 0 : 2;
  const out = shares.map((sh) => round(total * sh, dp));
  const diff = round(total - out.reduce((a, x) => a + x, 0), dp);
  if (out.length) out[out.length - 1] = round(out[out.length - 1] + diff, dp);
  return out;
}

/** What Save writes into 6.0_po_costs (+ payment_batches). Refuses while any flag blocks. */
export function planPaymentWrite(d: PaymentDraft): { errors: ImportFlag[] } | { errors: []; write: PaymentWrite } {
  const errors = paymentBlocks(d);
  if (errors.length) return { errors };
  const rate = num(d.bank_rate);
  const note = [d.reference, d.notes].map(s).filter(Boolean).join(' · ') || null;
  const many = d.allocations.length > 1;
  const batch = many ? {
    batch_date: d.payment_date,
    total_amount: d.amount,
    currency: d.currency,
    bank_reference: s(d.reference) || null,
    bank_account_id: d.bank_account_id,
    notes: s(d.notes) || null,
  } : null;
  const common = { payment_date: d.payment_date, notes: note, bank_account_id: d.bank_account_id };
  const costs: Record<string, unknown>[] = d.allocations.map((a) => ({
    po_id: a.po_id,
    cost_category: a.category,
    amount: a.amount,
    currency: d.currency,
    // The bank's rate is the rate this transfer got (runbook rule 7); a rupiah payment keeps one only when it was typed.
    exchange_rate: rate && rate > 0 ? rate : null,
    ...common,
  }));
  if (d.fee != null && d.fee > 0) {
    const total = d.allocations.reduce((a, x) => a + (x.amount ?? 0), 0);
    const shares = d.allocations.map((a) => (total > 0 ? (a.amount ?? 0) / total : 1 / d.allocations.length));
    split(d.fee, shares, d.fee_currency).forEach((amt, i) => {
      if (!(amt > 0)) return;
      costs.push({
        po_id: d.allocations[i].po_id,
        cost_category: d.fee_category,
        amount: amt,
        currency: d.fee_currency,
        exchange_rate: d.fee_currency !== 'IDR' && rate && rate > 0 ? rate : null,
        ...common,
      });
    });
  }
  return { errors: [], write: { batch, costs } };
}

/** What changed between the first draft and what was saved — for the audit log. */
export function diffPayment(before: PaymentDraft, after: PaymentDraft): { field: string; from: unknown; to: unknown }[] {
  const out: { field: string; from: unknown; to: unknown }[] = [];
  const keys: (keyof PaymentDraft)[] = ['payment_date', 'currency', 'amount', 'bank_rate', 'fee', 'fee_currency', 'fee_category', 'reference', 'supplier_id', 'bank_account_id', 'notes'];
  for (const k of keys) if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) out.push({ field: k, from: before[k] ?? null, to: after[k] ?? null });
  if (JSON.stringify(before.allocations) !== JSON.stringify(after.allocations)) out.push({ field: 'allocations', from: before.allocations, to: after.allocations });
  return out;
}
