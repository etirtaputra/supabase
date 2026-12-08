/**
 * A purchase deal's journey — one milestone strip from the supplier's PI to the
 * goods on our shelf (owner, 2026-12-08: *"create a milestone progress including
 * the Quote Received, PO sent, like the ones in Progress, DP Paid, Balance Paid,
 * including the Documents like PL, CI, BL, until the Shipment Progress into one
 * cohesive milestone progress … just like the progress milestone in sales
 * orders. This way we instantly visually get an idea on how far the orders have
 * progressed."*).
 *
 * NOTHING HERE IS A NEW SOURCE OF TRUTH. Every step is read off an answer
 * another file already gives, so Deal Lookup, the Progress board and the
 * shipment tracker cannot disagree about the same PO:
 *
 *   PI received · PO sent · DP paid · Docs checked · Hard copy · PIB & OPS
 *                     ← lib/poProgress.ts milestonesReached (the Progress board)
 *   Balance paid      ← lib/dealBalance.ts poBalance (the deal card's "Paid")
 *   CI · PL           ← 5.0_purchases.ci_received_at / pl_received_at — the
 *                       only two facts nothing else held; a person ticks them
 *                       (migrations/po_documents.sql)
 *   BL / AWB          ← a shipment carrying its document number (5.5)
 *   Loaded · Departed · Arrived
 *                     ← lib/shipments.ts stageOf (the shipment tracker); Loaded =
 *                       in the container, not sailed, usually before the BL
 *                       (owner, 2026-12-08) — sea and air only
 *   Received          ← lib/poProgress.ts goodsReceived (the stock ledger)
 *
 * The strip is a CHECKLIST, not a state machine — the Progress board learned
 * that first (poProgress `furthest`): most POs are paid in one go and never
 * have a DP, so a step that did not apply is shown as skipped, never as a
 * blocker. And receipt implies the paperwork (goods do not clear customs
 * without their papers) but never the customs MONEY: a received import with no
 * PIB recorded is flagged, as the board flags it.
 *
 * Pure: no fetch, no React. Tested in lib/dealJourney.test.ts.
 */
import { milestonesReached, goodsReceived, pibExpected, type ProgressPo } from './poProgress.ts';
import { poBalance, type BalanceCost } from './dealBalance.ts';
import { stageOf, poReceivedOn, transitFraction, departed, docName, loadsFirst, STAGE_ORDER, type Shipment, type StageId, type Say } from './shipments.ts';
import type { POCost } from '../types/database.ts';

export type StepId =
  | 'pi' | 'po' | 'dp' | 'loaded' | 'balance' | 'docs' | 'hard_copy'
  | 'departed' | 'arrived' | 'pib' | 'received';

/**
 * done     reached
 * partial  under way: part paid, some documents in, the ship at sea
 * skipped  did not apply (no DP on a PO paid in one go)
 * implied  not ticked, but a later fact settles it (goods received → papers)
 * alert    should have happened and has not (customs money on received goods)
 * todo     not yet
 */
export type StepState = 'done' | 'partial' | 'skipped' | 'implied' | 'alert' | 'todo';

/** A document under the Documents step: CI, PL, BL (AWB by air). */
export interface DocChip {
  id: 'ci' | 'pl' | 'bl';
  label: string;
  on: boolean;
  /** When it was ticked / which document it is. */
  at: string | null;
  /** Ticked by a person here (CI, PL); the BL comes from the shipment. */
  tickable: boolean;
}

export interface JourneyStep {
  id: StepId;
  label: string;
  state: StepState;
  /** One short line under the label (a number, a date, a percentage). */
  sub: Say | null;
  /** 0..1, for a partial step's share of its segment (paid %, sea passage). */
  fill?: number;
  docs?: DocChip[];
}

export interface Journey {
  steps: JourneyStep[];
  /** Index of the first step still to do — the one the strip highlights. */
  current: number;
  /** Steps that count as behind us (done, skipped, implied). */
  doneCount: number;
  /** The furthest step reached, for the one-word summary on the card. */
  furthest: JourneyStep | null;
  /** Imports run the whole strip; a domestic supply skips papers and customs. */
  kind: 'import' | 'domestic' | 'quote';
}

/**
 * The step a journey is waiting for, or null when nothing is left. `current`
 * is −1 once every step is behind us — read it through here, never as
 * `steps[current]` (2026-12-08: the "Waiting for …" filter did, and every
 * finished PO took Deal Lookup down in production).
 */
export function nextStepId(j: Journey | null | undefined): StepId | null {
  if (!j || j.current < 0) return null;
  return j.steps[j.current]?.id ?? null;
}

export const STEP_LABEL: Record<StepId, string> = {
  pi: 'PI received', po: 'PO sent', dp: 'DP paid', loaded: 'Loaded', balance: 'Balance paid',
  docs: 'Documents', hard_copy: 'Hard copy', departed: 'Departed',
  arrived: 'Arrived', pib: 'PIB & OPS paid', received: 'Received',
};

/** The two stored document ticks this strip added (migrations/po_documents.sql). */
export type DocTickField = 'ci_received_at' | 'pl_received_at';
/** Every stored tick a person can set from the strip. */
export type TickField = DocTickField | 'docs_checked_at' | 'hard_copy_received_at';

export interface JourneyPo extends ProgressPo {
  ci_received_at?: string | null;
  pl_received_at?: string | null;
}

const BEHIND: ReadonlySet<StepState> = new Set(['done', 'skipped', 'implied']);
const say = (text: string, vars?: Record<string, string | number>): Say => ({ text, vars });
const day = (iso?: string | null): string | null => (iso ? iso.slice(0, 10) : null);

/**
 * The journey of one PO.
 *
 * `costs` and `shipments` may hold other POs' rows; only this PO's are read.
 * `today` is YYYY-MM-DD (Jakarta's day, from the screen).
 */
export function journeyOf(po: JourneyPo, costs: POCost[], shipments: Shipment[], today: string): Journey {
  const pid = String(po.po_id);
  const mine = costs.filter((c) => String(c.po_id) === pid);
  const ships = shipments.filter((s) => String(s.po_id) === pid);
  const r = milestonesReached(po, mine);
  const received = goodsReceived(po);
  const partlyReceived = po.status === 'Partially Received';
  const pb = poBalance(po as Parameters<typeof poBalance>[0], mine as BalanceCost[]);
  const paidFrac = pb.total > 0 ? Math.max(0, Math.min(1, pb.paid / pb.total)) : 0;
  const settled = pb.total > 0 && pb.settled;

  const isImport = pibExpected(po);
  const shipped = isImport || ships.length > 0;
  const kind: Journey['kind'] = isImport ? 'import' : 'domestic';

  // Where each shipment is, ranked on the tracker's own order.
  const recvOn = (s: Shipment) => poReceivedOn(s, po as { actual_received_date?: string | null; status?: string | null });
  const stages = ships.map((s) => ({ s, stage: stageOf(s, recvOn(s)) }));
  const rank = (st: StageId) => STAGE_ORDER.indexOf(st);
  const atLeast = (st: StageId) => stages.filter((x) => rank(x.stage) >= rank(st));
  const all = (xs: unknown[]) => ships.length > 0 && xs.length === ships.length;
  const loads = shipped && (ships.length ? ships.some(loadsFirst) : isImport);

  const steps: JourneyStep[] = [];
  const step = (id: StepId, state: StepState, sub: Say | null, extra: Partial<JourneyStep> = {}) =>
    steps.push({ id, label: STEP_LABEL[id], state, sub, ...extra });

  // ── The order ─────────────────────────────────────────────────────────────
  step('pi', r.pi_received ? 'done' : received ? 'implied' : 'todo',
    po.pi_number ? say('{ref}', { ref: po.pi_number }) : po.pi_date ? say('{date}', { date: po.pi_date }) : null);

  step('po', r.po_sent ? 'done' : po.status === 'Draft' ? 'partial' : received ? 'implied' : 'todo',
    po.status === 'Draft' ? say('Draft') : po.po_number ? say('{ref}', { ref: po.po_number }) : null);

  // ── The money ─────────────────────────────────────────────────────────────
  const dpRow = mine.filter((c) => String(c.cost_category) === 'down_payment')
    .sort((a, b) => String(a.payment_date ?? '').localeCompare(String(b.payment_date ?? '')))[0];
  step('dp', r.dp_paid ? 'done' : settled || received ? 'skipped' : 'todo',
    r.dp_paid ? (dpRow?.payment_date ? say('{date}', { date: day(dpRow.payment_date)! }) : null)
      : settled ? say('No DP') : null);

  // ── Loaded (sea / air): in the container, the ship not sailed ─────────────
  if (loads) {
    const inBox = atLeast('loaded');
    const firstLoad = ships.map((s) => s.loaded_at).filter(Boolean).sort()[0] ?? null;
    step('loaded',
      all(inBox) ? 'done' : inBox.length ? 'partial' : received ? 'implied' : 'todo',
      firstLoad ? say('{date}', { date: day(firstLoad)! }) : null);
  }

  step('balance', settled ? 'done' : paidFrac > 0 ? 'partial' : 'todo',
    settled ? say('Paid in full') : paidFrac > 0 ? say('{pct}% paid', { pct: Math.round(paidFrac * 100) }) : null,
    { fill: settled ? 1 : paidFrac });

  // ── The papers (imports) ──────────────────────────────────────────────────
  if (isImport) {
    const blShip = ships.find((s) => s.doc_number);
    const docs: DocChip[] = [
      { id: 'ci', label: 'CI', on: Boolean(po.ci_received_at), at: day(po.ci_received_at), tickable: true },
      { id: 'pl', label: 'PL', on: Boolean(po.pl_received_at), at: day(po.pl_received_at), tickable: true },
      { id: 'bl', label: docName(blShip?.mode ?? ships[0]?.mode ?? 'sea'), on: Boolean(blShip), at: blShip?.doc_number ?? null, tickable: false },
    ];
    const inCount = docs.filter((d) => d.on).length;
    step('docs',
      r.docs_checked ? 'done' : received ? 'implied' : inCount > 0 ? 'partial' : 'todo',
      r.docs_checked ? say('Checked {date}', { date: day(po.docs_checked_at)! })
        : inCount > 0 ? say('{n} of 3 received', { n: inCount }) : null,
      { docs, fill: inCount / 3 });

    const blInHand = ships.map((s) => s.bl_in_hand_at).filter(Boolean).sort()[0] ?? null;
    step('hard_copy',
      r.hard_copy ? 'done' : received ? 'implied' : blInHand ? 'partial' : 'todo',
      r.hard_copy ? say('{date}', { date: day(po.hard_copy_received_at)! })
        : blInHand ? say('BL in hand {date}', { date: day(blInHand)! }) : null);
  }

  // ── The voyage ────────────────────────────────────────────────────────────
  if (shipped) {
    const gone = atLeast('departed');
    const there = atLeast('arrived');

    const firstDep = gone.map((x) => departed(x.s)?.date).filter(Boolean).sort()[0] ?? null;
    const etd = ships.map((s) => s.etd).filter(Boolean).sort()[0] ?? null;
    step('departed',
      all(gone) ? 'done' : gone.length ? 'partial' : received ? 'implied' : 'todo',
      firstDep ? say('{date}', { date: firstDep }) : etd ? say('ETD {date}', { date: etd }) : null);

    const firstAta = there.map((x) => x.s.ata ?? recvOn(x.s)).filter(Boolean).sort()[0] ?? null;
    const atSea = stages.filter((x) => x.stage === 'departed');
    const eta = atSea.map((x) => x.s.eta).filter(Boolean).sort()[0] ?? ships.map((s) => s.eta).filter(Boolean).sort()[0] ?? null;
    const voyage = atSea.length ? transitFraction(atSea[0].s, today) : null;
    step('arrived',
      all(there) ? 'done' : there.length ? 'partial' : atSea.length ? 'partial' : received ? 'implied' : 'todo',
      all(there) && firstAta ? say('{date}', { date: day(firstAta)! })
        : eta ? say('ETA {date}', { date: eta }) : null,
      { fill: all(there) ? 1 : there.length ? there.length / ships.length : voyage ?? 0 });
  }

  // ── Customs money (imports) — never implied by receipt ────────────────────
  if (isImport) {
    step('pib', r.pib_paid ? 'done' : received && settled ? 'alert' : 'todo',
      r.pib_paid ? null : received && settled ? say('Not recorded') : null);
  }

  // ── On our shelf ──────────────────────────────────────────────────────────
  step('received', received ? 'done' : partlyReceived ? 'partial' : 'todo',
    received && po.actual_received_date ? say('{date}', { date: day(po.actual_received_date)! })
      : partlyReceived ? say('Partly received') : null,
    { fill: received ? 1 : partlyReceived ? 0.5 : 0 });

  return finish(steps, kind);
}

/**
 * A deal that is still only a supplier's quote: the first step is behind us,
 * the rest is the road ahead. No PO means no money, papers or ship to read.
 */
export function quoteJourney(ref: string | null): Journey {
  const steps: JourneyStep[] = [
    { id: 'pi', label: STEP_LABEL.pi, state: 'done', sub: ref ? say('{ref}', { ref }) : null },
    ...(['po', 'dp', 'balance', 'received'] as StepId[]).map((id) => ({ id, label: STEP_LABEL[id], state: 'todo' as StepState, sub: null })),
  ];
  return finish(steps, 'quote');
}

function finish(steps: JourneyStep[], kind: Journey['kind']): Journey {
  // The step to do next is the first one PAST the furthest reached — the
  // Progress board's rule (poProgress nextAction): a PO sent and paid without
  // a PI number on file is not "waiting for its PI".
  let last = -1;
  steps.forEach((s, i) => { if (BEHIND.has(s.state)) last = i; });
  const ahead = steps.findIndex((s, i) => i > last && !BEHIND.has(s.state));
  const current = ahead >= 0 ? ahead : steps.findIndex((s) => !BEHIND.has(s.state));
  const furthest = [...steps].reverse().find((s) => s.state === 'done') ?? null;
  return { steps, current, doneCount: steps.filter((s) => BEHIND.has(s.state)).length, furthest, kind };
}

/** Share of the strip behind us, partial steps counted by their fill. */
export function progressOf(j: Journey): number {
  if (!j.steps.length) return 0;
  const sum = j.steps.reduce((acc, s) => acc + (BEHIND.has(s.state) ? 1 : s.state === 'partial' ? (s.fill ?? 0.5) : 0), 0);
  return sum / j.steps.length;
}

/**
 * The PO a deal card speaks for: the one FURTHEST BEHIND. A deal is as far
 * along as its slowest order — a split shipment whose second half has not
 * sailed is not "arrived".
 */
export function laggard<T>(items: { j: Journey; item: T }[]): { j: Journey; item: T } | null {
  if (!items.length) return null;
  return [...items].sort((a, b) => progressOf(a.j) - progressOf(b.j))[0];
}
