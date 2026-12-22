/**
 * The agent document set, as data.
 *
 * WHY THIS EXISTS: the packs in `docs/agents/` carry a version and a date in
 * their filenames (owner's rule, 2026-09-06) so a copy in Google Drive can be
 * compared to the repo without opening it. That rule has one failure mode —
 * rename a pack, forget to update `INDEX.md`, and every agent prompt that says
 * "load the file the index names" now points at nothing. An agent that cannot
 * find its pack does not stop; it improvises, which is the exact failure the
 * packs exist to prevent.
 *
 * So the list lives here, `agentDocs.test.ts` fails the build if a named file
 * is missing or if `INDEX.md` does not name it, and `/api/agent/onboarding`
 * serves it. One list, three readers, no drift.
 */

export interface AgentDoc {
  /** Stable key an agent can ask for; never changes when the version bumps. */
  id: string;
  title: string;
  /** Path under `docs/agents/`. Carries the version and date. */
  file: string;
  /** Who needs it, and when. */
  audience: string;
  /** Read this before doing anything else. */
  first: boolean;
}

export const AGENT_DOCS: readonly AgentDoc[] = [
  {
    id: 'schema',
    title: 'ICAPROC schema map',
    file: 'ICAPROC-SCHEMA_v17_2026-12-08.md',
    audience: 'every agent, before its first query',
    first: true,
  },
  {
    id: 'purchasing-runbook',
    title: 'Purchasing runbook (buy side)',
    file: 'PURCHASING-RUNBOOK_v17_2026-12-08.md',
    audience: 'buy-side agents: the Inbox (supplier documents in, duplicates checked), new suppliers, quotes, POs, payments, goods received, landed cost, shipments (BL, ETA, customs, delivery — §11; the ETA from the ship, §11.5)',
    first: false,
  },
  {
    id: 'solar-design',
    title: 'Solar system and mounting design',
    file: 'MANDA-SOLAR-DESIGN_v5_2026-10-18.md',
    audience: 'engineering agents sizing arrays, strings and mounting',
    first: false,
  },
  {
    id: 'manda-boot',
    title: 'MANDA boot prompt',
    file: 'MANDA-BOOT-PROMPT_v5_2026-10-26.md',
    audience: "MANDA's own configuration",
    first: false,
  },
  {
    id: 'mira-boot',
    title: 'MIRA boot prompt',
    file: 'MIRA-BOOT-PROMPT_v3_2026-10-26.md',
    audience: "MIRA's own configuration",
    first: false,
  },
  {
    id: 'max-boot',
    title: 'MAX boot prompt',
    file: 'MAX-BOOT-PROMPT_v8_2026-10-26.md',
    audience: "MAX's own configuration",
    first: false,
  },
  {
    id: 'purchasing-sync',
    title: 'Purchasing sync: Drive, ICAPROC, Dolibarr, Basecamp',
    file: 'PURCHASING-SYNC-RUNBOOK_v14_2026-12-23.md',
    audience: 'MIRA: one order the same in all four places; acts where evidence is clear, fills gaps herself first, Drive names (files and folders, renamed to the convention whoever made them) and duplicates, one folder per order checked BEFORE any upload (§11.5, drive_order_folder.py), Indonesian checklist on every card, tags Enrica only for what needs a person; files the Inbox documents that became deals into their Drive order folder (§11.7); records a BL on Drive that ICAPROC does not hold as a shipment, and card step 5 follows ICAPROC\'s ETA; for Purchasing Import ICL orders reads the ICABOX folder linked in the to-do before it calls a document missing (§12)',
    first: false,
  },
  {
    id: 'mira-authority',
    title: 'MIRA authority table: alone, when asked, yes first, never',
    file: 'MIRA-AUTHORITY_v9_2026-12-23.md',
    audience: 'MIRA and the owner: one page of who decides — a transcription of the purchasing runbook, the sync runbook and her boot prompt, which stay the authority',
    first: false,
  },
  {
    id: 'spec-sources',
    title: 'Spec sources: datasheet, ICAPROC, websites — which number wins',
    file: 'SPEC-SOURCES-RUNBOOK_v1_2026-10-20.md',
    audience: 'MANDA (and any agent quoting a technical value): datasheet → ICAPROC → websites; engines compute from ICAPROC; mismatches reported, a person fixes ICAPROC',
    first: false,
  },
  {
    id: 'manda-project-notes',
    title: 'Project notes: Basecamp comments and technical reviews (MANDA)',
    file: 'MANDA-PROJECT-NOTES-RUNBOOK_v4_2026-11-28.md',
    audience: 'MANDA, before any Basecamp write and before a technical review for the engineers: draft then post on Eric\'s go, facts only in a comment (analysis stays in Telegram), one fact per line with its source tag, a question is a yes/no confirmation with her value in it, lists not <br> lines; the one place for her Basecamp rules (her memory keeps a pointer)',
    first: false,
  },
  {
    id: 'writing-style',
    title: 'How every agent writes and reports (ASD-STE100 English, plain Indonesian, result first)',
    file: 'WRITING-STYLE_v2_2026-10-25.md',
    audience: "every agent's SOUL.md — the same block for MIRA, MANDA and MAX",
    first: false,
  },
  {
    id: 'platform',
    title: 'Agent platform architecture',
    file: 'AGENT-PLATFORM_v3_2026-09-07.md',
    audience: 'the owner and whoever builds the next layer',
    first: false,
  },
] as const;

/** The endpoints an agent can call, and what each needs. */
export const AGENT_ENDPOINTS = [
  { method: 'GET', path: '/api/agent/onboarding', purpose: 'who am I, what may I see, what do I read' },
  { method: 'GET', path: '/api/agent/prices', purpose: 'the tier ladder per item — Tier-2/3 are COMPUTED, so this is the only place outside a browser that knows them' },
  { method: 'GET', path: '/api/agent/attention', purpose: 'every open signal, filtered to your role' },
  { method: 'GET', path: '/api/agent/attention/summary', purpose: 'counts and totals per signal, for a daily message' },
  { method: 'POST', path: '/api/agent/design/mounting', purpose: 'the v11 mounting engine, with catalogue and prices' },
  { method: 'POST', path: '/api/agent/design/system', purpose: 'the v9 system engine, with catalogue and prices' },
  { method: 'GET', path: '/api/agent/purchasing/progress', purpose: "each tracked PO's (track_progress) stage, by the milestone rules Deal Lookup's journey strip uses (the Progress tab that showed them retired 2026-12-08), and the Basecamp PROGRESS IMPOR column its card belongs in. ?po_number= or ?pi_number= for any PO. Buy-side roles" },
  { method: 'GET', path: '/api/agent/purchasing/rate', purpose: 'the exchange_rate to save a non-IDR PO with — the New Deal screen\'s own estimate (this supplier\'s latest rate in the currency, else any supplier\'s, else today\'s). ?supplier_id=&currency= or ?po_number=. Buy-side roles' },
  { method: 'POST', path: '/api/agent/purchasing/receive', purpose: "a PO's goods have ARRIVED — books them into stock at the Receive screen's own landed cost (you never state a cost), writes the GRN and moves the PO to Partially / Fully Received. A person gives you the warehouse and the arrival date; dry_run: true first. Never write 30.0 / 30.2 or the status by hand" },
  { method: 'GET', path: '/api/agent/purchasing/shipment', purpose: "where an import is — ?po_number= for that PO's shipments, none for every shipment on the way; each with Deal Lookup's own stage, headline, alerts, next step and VesselFinder link, plus eta_auto and vessel_feed (the morning VesselFinder reading and what it did to the ETA, runbook §11.5). Buy-side roles" },
  { method: 'POST', path: '/api/agent/purchasing/shipment', purpose: "record a shipment's BL, vessel, ETA, customs or delivery — only the facts you hold, with their source; dry_run: true first. What a BL prints you record yourself; a date that HAPPENED (BL in hand, arrived, SPPB, delivered) only from a person or a document stating it. Replacing such a date needs correct: true after a person said it is wrong. Never write 5.5 / 5.6 or the PO's estimated_delivery_date by hand" },
  { method: 'POST', path: '/api/agent/sales/mirror', purpose: 'record a sales order taken in another system (Dolibarr) — computes the totals the way the editor does, and posts NO stock' },
  { method: 'POST', path: '/api/agent/sales/stock', purpose: "a mirrored order's goods have LEFT — takes them off stock from where they are, once, priced at moving-average cost. dry_run: true first; action: 'reverse' to put them back (owner only)" },
] as const;

/**
 * Rules that are true for every agent regardless of role. Served with the
 * onboarding payload because a rule an agent has to remember from a document
 * it read last week is a rule it will break.
 */
export const AGENT_RULES = [
  'Before you write any status column, read `lifecycles` in /api/agent/onboarding: the values, what each means and the legal moves. Use the exact value (case matters: "Fully Received", "ordered"). The database refuses any other value — CHECK constraints on proposals, sales documents and delivery orders, enums on POs, PIs and price quotes. To COUNT (which POs are real orders, which goods are in), use the lifecycle\'s named `groups` — the same sets the screens use (a PO in `notAnOrder` is not a purchase; a Sent PO is `open` but not `placed`) — never a list of your own.',
  'Paid and delivered are DERIVED, never stored on the sales order: `sales_payment` and `sales_delivery` in `lifecycles` give the states and the rule (paid = receipts in 26.0_customer_receipts reach the total within Rp 0.5; "outstanding" = delivered and not fully paid). Never call an order paid from its status alone.',
  'An EPC proposal with AC power cables (NYY, NA2XY, N2XY, NYM…) must carry an earthing conductor (NYA kuning-hijau, BC) or a grounding system — `proposal_checks` in /api/agent/onboarding lists what the editor checks before Sent. Converting copper to aluminium changes the phase and neutral cables only; the earthing conductor stays.',
  'There is one product table: 3.0_components. batteries, pv_modules, hybrid_inverters, on_grid_inverters and solar_charge_controllers are abandoned and will answer with a fraction of the rows.',
  'Never ask for or accept a service-role key. It makes auth.uid() NULL, so every row you write is stamped "system" and you lose the attribution your account exists to give.',
  'Exclude archived_at IS NOT NULL from anything describing what is available now.',
  'Never re-implement a sizing or pricing rule. Call /api/agent/design/*; a second implementation drifts from the first in silence.',
  'Never write 30.1_stock_balances, 21.3_item_price_history or 22.3_sales_activity_log. They are trigger-maintained.',
  'On the buy side, write line items BEFORE stating a total. See the purchasing runbook: the total trigger reads whatever the total exceeds the lines by as freight.',
  'Never INSERT into 22.x-26.x directly. Nothing in the database computes subtotal/ppn_amount/grand_total, so a direct write leaves a header that disagrees with its own lines — no error, wrong only when someone invoices it. To record an order taken elsewhere, POST /api/agent/sales/mirror, which runs the same totals function the editor runs.',
  'The sales mirror records DOCUMENTS ONLY and posts no stock movement. When Dolibarr shows the goods have SHIPPED, POST /api/agent/sales/stock with the external_ref — dry_run: true first. Never on "ordered" alone: an order is not a shipment, and the ledger is append-only. A shortfall means ICAPROC holds less than was sold; report it, do not force it with allow_negative.',
  'Tier-2 and Tier-3 selling prices are NOT in any table. Only the net (3.0_components.selling_price_idr) and hand-pinned overrides (21.1_item_tier_prices) are stored; the rest is computed from the net by the markup chain. Read them from GET /api/agent/prices. An empty 21.1 means NO OVERRIDE, never no price.',
  'Say which table a figure came from. A number without its source cannot be checked.',
  'MANDA: before any write to Basecamp (a comment, an edit, a card step, a to-do, a move) and before a technical review for the engineers, read the document with id `manda-project-notes`. Draft in Telegram and post only after Eric says go. MIRA\'s Basecamp comments follow the purchasing sync runbook instead.',
  'A non-IDR PO is saved WITH its exchange_rate: GET /api/agent/purchasing/rate answers with the company rate (Settings › Exchange rates, source "benchmark") first; the PI\'s own stated rate wins over it. Never leave it null and never save 1: every total reads a missing rate as 1, so CNY 333,798 shows as IDR 333,798. The database refuses the insert without one. A PAYMENT carries the bank\'s rate from the slip, or none — never the PO\'s rate or the company rate, or the paid-vs-company comparison reads "paid at plan". Never write 9.1_fx_benchmark_rates or 9.2_fx_reference_rates: an agent login with the owner role is NOT refused by the database there, so this rule is the only guard. Ask the endpoint for every PO — the company rate can change by itself each morning.',
] as const;
