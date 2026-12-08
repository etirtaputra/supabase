# ICAPROC — the schema, for agents

> **Read this before your first query. Never guess a table name.**
>
> Written 2026-09-06, revised 2026-09-07, 2026-09-09, 2026-09-11, 2026-09-19,
> 2026-10-09, 2026-10-11, 2026-10-23 and 2026-10-24, against `main` @ the commit that carries it. Row counts are from
> those days and drift; the NAMES and the RULES are what matter.
>
> **v17 (2026-12-08, later) — no table or column changed.** The Purchasing ›
> **Progress** tab is gone: its board folded into Deal Lookup (the journey
> strip, the "Waiting for …" filter, and "PIB & OPS not recorded" under Needs
> action — that alarm now covers EVERY received import, not only tracked
> POs). `5.0_purchases.track_progress` stays and means what it meant to you:
> the POs `GET /api/agent/purchasing/progress` lists by default (and the
> Basecamp cards follow); on screen it reads "Tracked by MIRA". When you
> tell a person where to look, never say "the Progress board".
>
> **v16 (2026-12-08) adds one column: `5.5_shipments.loaded_at`** (date) —
> the goods are loaded in the container (sea) or with the forwarder (air) and
> have not sailed; usually before the BL. It is a milestone like `atd`, kept
> in the history by `log_shipment_change`, and gives the stage **Loaded**
> between booked and departed (sea / air only).
>
> **v15 (2026-12-07) adds one table and one column: `5.7_shipment_ais`**
> (the last VesselFinder reading per shipment — destination, LOCODE, the
> ship's ETA, when it was seen, whether it moved the ETA; written only by the
> server's morning job) **and `5.5_shipments.eta_auto`** (true = that job may
> move the shipment's ETA when the ship is bound for our port). The screen is
> Deal Lookup now; the Shipments tab is gone. Read both through
> `GET /api/agent/purchasing/shipment` (purchasing runbook §11.5).
>
> **v14 (2026-12-05) adds two tables, `5.5_shipments` and
> `5.6_shipment_events`** — import shipment tracking (Purchasing › Shipments).
> One row per shipment of a PO (`po_id`; a split order has two): mode, BL /
> AWB number and date, BL type, `bl_in_hand_at`, vessel + IMO, voyage,
> containers, ports, ETD/ATD/ETA/ATA, DO, PIB, customs lane, SPPB, free time,
> delivered. The stage is DERIVED from those dates (lifecycle `shipment`),
> never stored. `5.6` is the history, written by a trigger. A second trigger
> copies the latest ETA into `5.0_purchases.estimated_delivery_date`. Write
> through `/api/agent/purchasing/shipment` only (purchasing runbook §11).
> Buy side only.
>
> **v13 (2026-11-28) changes one rule, the morning rate job.** It now moves
> the company rate whenever the KlikBCA e-Rate sell, rounded up to the next
> hundred, differs from the rate in force by **100 or more** (it was "more than
> 1.5%"). Owner: *"change to whenever it changes by 100"*. Nothing else changed.
>
> **v12 (2026-11-22) adds one table, `43.0_inbox_items`** — the Inbox: one row
> per supplier document that came in (a person's upload or an agent's), what was
> read from it (`extracted`), what ICAPROC proposes (`proposal`), what it became
> (`quote_id`, `po_id`) and where its file is (`filed_at`, `drive_url`,
> `file_cleared_at`). The file itself is in the private storage bucket `inbox`.
> Do NOT write the table directly: use `POST /api/inbox` and
> `POST /api/agent/inbox/:id` (purchasing runbook §8). Buy side only.
>
> **v11 (2026-10-24) corrects §5 on `9.1_fx_benchmark_rates`.** Its rows CAN
> be edited (rate and note, by an owner; the database stamps `edited_at` and
> `edited_by_email`), and a server job adds rows by itself each morning
> (`source = 'bca-erate'`; a typed one is `'manual'`). v10 said "never edited,
> owner writes only". An agent with the `owner` role is NOT refused by the
> database — only the rule stops it.
>
> **v10 (2026-10-23) adds three tables.** `9.1_fx_benchmark_rates` — the
> COMPANY exchange rate per currency, as a log (newest row per currency = the
> current rate); a new PO starts from it, and each paid PO is compared with
> the rate in force on its PO date. `9.2_fx_reference_rates` — the bank's
> published buy/sell rates each morning, written only by a scheduled job.
> `10.7_quote_item_flags` — a proposal line waiting on a price or a technical
> answer. All three are READ-ONLY for agents. §2, §5 and §9 list them.
>
> **v9 (2026-10-11) adds one table, `10.6_bom_calcs`** — the BOM Calculator
> (beta) at `/proposals/bom`: an engineer's EPC costing, one row per
> calculation, the whole calculation in one `doc` jsonb (inputs only). It sits
> BESIDE the EPC proposals and never feeds them. §2 and §9 list it. Read-only
> for agents: there is no API for it yet, and its numbers are recomputed by the
> app from `doc`, so a figure read straight out of the jsonb is an input, not a
> total.
>
> **v8 (2026-10-09) adds the deal context — §5f.** A supplier quote now records
> WHERE it came from (`source_channel`, `source_at`, `source_contact`,
> `received_by` on `4.0` and `5.0`), and every quote and PO line records WHY it
> was asked for or ordered (`reason`, `reason_note` and one link on `4.1` and
> `5.1`). `pi_number` goes back to meaning the supplier's document number: a
> chat note ("WA Wendy to Eric 2026-10-07 16:55") is no longer typed into it.
>
> **v7 closes the gap that made this file guessable.** Seventeen tables existed
> in the database and were named nowhere here, so an agent that needed one had no
> honest option left but to invent it — the single thing this file tells you never
> to do. **§9 is now a census of EVERY table.** If a table is not in §9, it does
> not exist: say that, and stop. v7 also adds §5d (the money tables) and §5e
> (settings), and names the Settings row §3.1 had been pointing at without
> identifying.
>
> **v6 added §3.1, still the most important section for anyone answering a
> question about price.** A tier price you cannot find in a table is not a missing
> price — it is a COMPUTED one. Read §3.1 before you report any tier as empty.
>
> Why this file exists: on 2026-09-06 an agent queried `batteries`, got 3 rows,
> and reported it as the catalogue. The real figure is 27. The table names here
> are not guessable — no one invents `3.0_components` — so guessing produces
> confident, wrong answers instead of errors.

>
> Part of the ICAPROC agent packs — `docs/agents/INDEX.md` names the current
> version of each. If this file is not the one the index names, it is stale.

---

## 0. Five tables that will lie to you

**Never read these. They are abandoned leftovers, kept only because dropping
them has not been authorised yet.**

| Dead table | Rows it shows | The truth |
|---|---|---|
| `batteries` | 3 | 27 in `3.0_components` |
| `pv_modules` | 5 | 13 |
| `hybrid_inverters` | 7 | 48 |
| `on_grid_inverters` | — | 23 |
| `solar_charge_controllers` | — | 72 |

There is **one** product table: `3.0_components`. If an answer about products
did not come from it, the answer is wrong.

---

## 1. The catalogue — `3.0_components` (~1,005 rows)

Everything about an item: identity, specs, price, stock links.

| Column | Meaning |
|---|---|
| `component_id` | the key everything else joins on |
| `internal_description` | **OUR** name. The only name a customer may see. |
| `supplier_model` | the supplier's code. **Never customer-facing.** |
| `brand` | buy-side sensitive; hidden from sell-side roles in the app |
| `category` | enum, see below |
| `specifications` | `jsonb` — the spec fields (see the design pack) |
| `norm_value` | capacity in the category's base unit (Wp, Wh, W, A) |
| `selling_price_idr` | list price; **null or 0 means unpriced, not free** |
| `archived_at` | **NOT NULL = retired.** Exclude it from anything current. |
| `quote_cost_mode` | `'hidden'` = never offer on a customer document |

**`category` enum** (`ac_cable`, `switchgear` and `monitoring` were split out of
`accessories` on 2026-09-06):

```
pv_module · on_grid_inverter · inverter_charger · power_inverter
batteries · portable_power · solar_charge_controller · mounting
pv_cable · ac_cable · switchgear · monitoring · accessories
solar_pump_inverter · ups · stabilizer · ev_charger
standing_cabinet · wallmount_cabinet · non_stock
```

`non_stock` is project one-offs and cable tray — not a shoppable aisle.

**Offerable = not archived AND not `quote_cost_mode = 'hidden'`.** Both, always.
Asking only one of them is how a retired module kept appearing in the mounting
designer for two days.

---

## 2. EPC projects — the `10.x` family

| Table | Rows | What |
|---|---|---|
| `10.0_project_quotes` | 44 | the proposal header |
| `10.1_quote_sections` | 488 | sections within a proposal |
| `10.2_quote_items` | 1,441 | line items |
| `10.3_quote_activity` | 571 | the audit log |
| `10.4_description_library` | 0 | reusable line descriptions for the EPC quote editor |
| `10.5_quote_notes` | 7 | internal notes on a quote — **`cleared_at IS NULL` = still open** |
| `10.6_bom_calcs` | 0 | BOM Calculator (beta): one engineer's costing per row, `doc` jsonb = inputs only (lib/bomCalc). **Not a proposal** and not linked to one unless `project_quote_id` says so; totals are recomputed by the app, never stored |
| `10.7_quote_item_flags` | 0 | a proposal line WAITING on someone (`kind` = `price` or `technical`, `assignee_email`); open until cleared by hand. Who/when stamped by the database. Read-only for agents |

Header columns worth knowing: `quote_number`, `quote_date`, `customer_name`,
`project_description` (the capacity is prose in here, not a number column),
`project_type`, `status`, `created_by_email`.

**THE REVISION RULE.** A quote number with a `-REV` / `-REV2` suffix
**supersedes its base**, and the highest REV is the current one. They are
separate rows, all still present.

> Worked example, 2026-09-06: `Q-20260705-6SZ3` MidPlaza 1.81 MWp (sent),
> `-REV` 1.26 MWp (draft), `-REV2` **1.63 MWp** (draft). Reporting "largest =
> 1.81 MWp" is true of the original and misleading about the deal. Always say
> which revision, and whether a later one exists.

---

## 3. Sell side

| Table | What |
|---|---|
| `20.0_customers` (489) · `20.1_customer_contacts` | CRM |
| `20.2_customer_links` (0) | one customer related to another, with a free-text `note` |
| `21.0_price_tiers` · `21.1_item_tier_prices` (463) | tier pricing — **read §3.1, these do not hold what you think** |
| `21.2_margin_profiles` (2) | named margin bands — `loss_leader` 10–15%, `value_capture` 20–25% |
| `22.0_sales_quotes` (11) → `22.1_sales_quote_items` (33) | **`_items`, NOT `_line_items`** |
| `22.2_sales_description_library` (1) | reusable sales line descriptions; `section` is NOT NULL |
| `24.0_delivery_orders` → `24.1_delivery_order_items` | DO |
| `25.0_sales_invoices` → `25.1_sales_invoice_items` | AR |
| `26.0_customer_receipts` | payments in |
| `27.0_aftersales_cases` → `27.1_aftersales_parts` (4) → `27.2_aftersales_updates` | service desk; `27.1` is parts per case, with an `action` |
| `28.0_support_letters` → `28.1_support_letter_items` | Surat Dukungan |

### 3.1 TIER PRICES ARE MOSTLY NOT STORED. Read this before answering.

**The failure this section exists to prevent happened on 2026-09-11.** An agent
was asked to copy eight DEYE items into another system "including the selling
prices and the tiers". It queried correctly, found a Tier-1 price on each, found
nothing for Tier-2 and Tier-3, and reported:

> *"All 8 items only have T1 set — T2/T3 are empty in ICAPROC itself."*

**That was right about the database and wrong about the business.** Every one of
those items has a Tier-2 and a Tier-3 price. The sales desk quotes them daily.
They are on the screen. They are not in any table.

Here is the actual model:

| What | Where | Stored? |
|---|---|---|
| **Net price = Tier-1** | `3.0_components.selling_price_idr` | **YES** |
| A tier somebody PINNED by hand | `21.1_item_tier_prices.override_price_idr` | **YES** |
| **Every other tier** | nowhere | **NO — computed** |

Each tier marks UP from the one below it:
`tier[i] = tier[i-1] ÷ (1 − step%)`, rounded up to the price step in Settings —
which is `40.0_settings`, key `defaultTierStepPct` (§5e), currently `5`.
The step lives in `21.0_price_tiers.default_discount_pct` (a legacy column name
— it is a MARKUP step, not a discount), and the first active tier is the net,
whose step is ignored. An override replaces that tier's price outright AND
becomes the base the next tier chains from.

Concretely, `DEYE BOS-A-Pack7.68` on 2026-09-11: Tier-1 26,000,000, **zero rows
in `21.1`**, and the screen shows Tier-2 27,369,000 and Tier-3 28,810,000.

**So: an empty `21.1` means NO OVERRIDE. It never means no price.**

#### How to get a tier price

```
GET https://icaproc.com/api/agent/prices
GET https://icaproc.com/api/agent/prices?search=deye%20bos-a
GET https://icaproc.com/api/agent/prices?component_id=<uuid>
Header: Authorization: Bearer <access_token>
```

It runs the SAME function the Selling Prices grid runs (`computeTierChain`),
server-side, and returns every active tier per item with a `source` of `net`,
`override` or `chain` — so you can tell a negotiated price from a computed one.
It answers as the caller: a role that may not see selling prices is told so,
rather than handed an empty list it would go on to describe as "unpriced".

**Do not re-implement the chain.** Not in SQL, not in your own arithmetic, not
"×1.05 should be close enough". Rounding, the step per tier and the override
rule all live in one function, and a second implementation is wrong the day
somebody changes a step in Settings — silently, in your favour, in a number a
customer is quoted.

---

`22.0_sales_quotes` carries one row through the whole lifecycle — `status`
walks `draft → validated → sent → accepted → ordered → invoiced → preparing →
delivered`, and the SO/INV/DO numbers are stamped onto the same row by a
trigger as it passes each milestone.

> ### Read the sell side. Do not write it — not yet.
>
> `22.1_sales_quote_items` carries **no triggers at all** (checked against
> `pg_trigger`, 2026-09-07). `22.0_sales_quotes` stores `subtotal`,
> `ppn_amount` and `grand_total` as plain columns, and the only thing that
> computes them is the sales editor in the browser (`app/sales/[id]/page.tsx`:
> sum the non-section lines, add PPN, write all three).
>
> So inserting a quote item over the API changes nothing on the header. The
> document keeps its old total and looks perfectly normal — no error, no
> mismatch flagged anywhere — until someone invoices it. The same is true of
> `24.0_delivery_orders`: it posts nothing to `30.0_stock_movements`, so a
> delivery written directly leaves the stock ledger claiming goods that have
> left the building.
>
> This is why the sell-side write verbs are not built yet. It is not a
> permissions gap you can work around by having the right role; the result
> would be quietly wrong, which is worse than refused.

## 4. Stock

`30.0_stock_movements` (174, append-only ledger) · `30.1_stock_balances` (138,
trigger-maintained) · `30.2_goods_receipts` · `30.3_warehouses` ·
`30.4_serial_numbers` · `30.5_landed_true_up_queue` (0)

Balances are **derived**. Never write them; post a movement.

`30.5_landed_true_up_queue` is the work list behind the `landed_cost_open`
signal in §5c: one row per PO whose landed cost still has to be re-struck, with
`attempts`, `last_attempt_at` and an `outcome`. Empty is the healthy state — it
means nothing is waiting, not that the feature is switched off.

## 5. Buy side — not every agent's business

`1.0_companies` · `2.0_suppliers` (37) · `4.0_price_quotes` (137) →
`4.1_price_quote_line_items` (927) · `5.0_purchases` (226) →
`5.1_purchase_line_items` (651) · `6.0_po_costs` (341) ·
`7.0_competitor_prices` · `8.0_component_links` (37) ·
`9.0_exchange_rate_history` · `9.1_fx_benchmark_rates` · `9.2_fx_reference_rates` ·
`payment_batches` (14) · `5.5_shipments` → `5.6_shipment_events`

**Exchange rates — three tables, three different facts:**
- `9.1_fx_benchmark_rates` — the **company rate** per currency (USD, CNY), set
  by the owner in Settings › Exchange rates, or by the morning job. The log IS
  the table: the current rate is the newest row per currency (`set_at`); "our
  rate on 13 Oct" is the newest row on or before that day. `source` says who
  set it: `manual` (a person) or `bca-erate` (the job at 08:30 WIB, which adds
  a row when the KlikBCA e-Rate sell, rounded up to the next hundred, differs
  from the rate in force by 100 or more — since 2026-11-28; before, 1.5%). An owner may correct a row's `rate` and
  `note`; `set_at`, `set_by_email` and `source` never change, and the edit is
  stamped in `edited_at` / `edited_by_email`. A new PO's `exchange_rate`
  starts from it (`GET /api/agent/purchasing/rate`, `source: "benchmark"`);
  a saved PO keeps its own rate. **Agents never write it — and an agent login
  with the `owner` role is not refused by the database, so the rule is the only
  guard.**
- `9.2_fx_reference_rates` — what KlikBCA e-Rate published each morning
  (`rate_date`, `currency`, `buy`, `sell`, `quoted_at`), one row per currency
  per Jakarta day. Written only by the server job. Read-only.
- `9.0_exchange_rate_history` — an old record of rates actually paid per PO
  (18 rows). The app does not use it. Do not quote it as a current rate.

The rate a PO was PAID at is not stored anywhere: it is computed from its
`6.0_po_costs` payments (`lib/fxBenchmark.ts`, `paidRate`). That is why a
payment row carries the BANK's rate from the slip and never the PO's.

`8.0_component_links` relates two catalogue items — `component_id_a` to
`component_id_b` — under a `link_type`: **`brand_equivalent`** (17, the same
thing from another brand), **`normalized`** (14, comparable once you divide by
`norm_value_a` / `norm_value_b` in `normalization_unit`) and **`successor`** (6,
this item replaces that one). A successor link is the reason an archived item
still matters: it says what to quote instead.

**Shipments — `5.5_shipments` → `5.6_shipment_events` (2026-12-05).** Where
an import's goods are. Milestones are dates (`loaded_at` loaded in the container, `atd` departed, `ata` arrived,
`sppb_at` released by customs, `delivered_at` at our warehouse); the stage is
worked out from them — ask `GET /api/agent/purchasing/shipment`, which returns
the stage, the courier headline, the alerts and the next step, rather than
working them out yourself. `5.6` is written by the trigger `log_shipment_change`
(field, old → new, who, when); people and agents add only `field = 'note'`
rows. The trigger `shipment_eta_to_po` writes `5.0_purchases.
estimated_delivery_date` = the latest ETA of the PO's shipments: for a PO with
a shipment, that column is the ETA, and nobody writes it by hand.

**The ETA from the ship — `5.7_shipment_ais` (2026-12-07).** Every morning
the server asks VesselFinder for each sea shipment with a `vessel_imo` that
has not arrived, keeps the reading here (one row per shipment, replaced each
morning: `destination`, `locode`, `eta` the ship broadcasts, `position_at`,
`speed`, `applied`, `note`) and, when the ship is bound for the shipment's
`port_discharge` and `5.5.eta_auto` is true, writes the ETA into `5.5.eta` as
"VesselFinder (automatic)" — the history and the PO's date follow by trigger.
Nobody else writes `5.7`.

`payment_batches` is one bank payment covering several PO costs, joined to
`41.0_bank_accounts`. It has no table-number prefix because it predates the
convention; it is buy-side money and belongs with §5d.

**Since 2026-09-06 the database enforces this**, not just the app: writing any
of these needs `owner`, `buy_admin`, `data_entry` or `finance`. A Project
Engineer login is refused. Reads are still open to any signed-in user — that is
the next thing to tighten, so treat supplier costs as confidential regardless
of whether a query happens to succeed.

---

## 5a. Totals: which are derived, and how the derivation bites

Four total columns, three different mechanisms. Getting this wrong has cost
real money twice, so it is written out in full.

| Column | Who computes it | What you do |
|---|---|---|
| `5.0_purchases.total_value` | trigger `recalculate_po_total()` on the LINE ITEMS | write the lines first, state the total after — or omit it |
| `4.0_price_quotes.total_value` | **nobody** — the New Deal form computes `items + freight` and writes it | state it, or the quote has no total |
| `22.0_sales_quotes.subtotal / ppn_amount / grand_total` | **nobody** — the sales editor computes all three | don't write these documents yet (§3) |
| `30.1_stock_balances` | trigger, from the movement ledger | never write it (§6) |

### The PO trigger keeps freight, and it measures against what exists

`recalculate_po_total()` fires on `5.1_purchase_line_items`. It does not
replace the total with the line sum — it preserves whatever the total exceeds
the lines by, because that difference is the freight the supplier bills on top:

```
delta       = total_value − (line-item sum BEFORE this change)
total_value = (line-item sum AFTER this change) + delta
```

Which is correct, and has one sharp edge. **State a total on a PO that has no
lines yet and the delta is measured against zero** — the whole stated total is
read as freight, and the first line insert then stacks the goods on top of it.
The total lands at exactly twice the goods.

That is not hypothetical: `PO-149-MBS-08-2026` read IDR 1.619.460 against IDR
809.730 of line items, and `EB.42277` / `EB.42324` the same (owner,
2026-08-24). An agent reproduced it independently on 2026-09-07 — a PO stated
at 1,724,385 with no lines, then lines summing 1,553,500, landing at 3,277,885
— and concluded that *editing any field* on a PO doubles the total. It does
not. `5.0_purchases` carries no total-touching trigger; the damage happens at
insert and the first line-item write is only what reveals it.

**The rule: lines first, total last.** Then the delta is measured against real
goods, freight survives every later edit, and nothing about touching
`document_url` or `status` is dangerous. `app/purchasing/page.tsx` does exactly
this (`stampPoTotal`, written after the line inserts); the purchasing runbook
carries it as rule #1.

**The rule does not transfer to `4.0_price_quotes`.** That table has no total
trigger — only `copy_sku_trigger` on its line items, which fills descriptions.
Omit `total_value` there and it stays null forever.

---

## 5b. Start here after you sign in

```
GET /api/agent/onboarding
Header: Authorization: Bearer <access_token>
```

One call. It answers AS YOU and returns your email and role, the signal kinds
you may see and the ones you may not, the endpoints available to you, the
documents to read with their **current filenames**, and the standing rules.

Read it at the start of every session. The document filenames carry a version
and a date, so a pack you were handed weeks ago may no longer be the current
one — this endpoint is generated from the same registry the repository tests,
so it cannot name a file that does not exist.

## 5c. What needs attention — ask the API, don't invent the query

Two read-only endpoints on `https://icaproc.com`. Send your access token; they
answer AS YOU, so what you get back is exactly what your role may see.

```
GET /api/agent/attention/summary
GET /api/agent/attention?severity=high&kind=po_late,stock_short&limit=50
Header: Authorization: Bearer <access_token>
```

Every response carries `visible_kinds` and `hidden_kinds` for your role.
**Report against those, never against an empty list.** "No overdue invoices"
and "AR is outside what I can see" are different claims, and only one of them
is honest when `ar_overdue` is in `hidden_kinds`.

The eight signals: `ar_overdue` · `po_late` · `quote_quiet` · `below_cost` ·
`stock_short` · `unpriced` · `no_specs` · `landed_cost_open`. Each row gives `severity`
(high/medium/low), `subject`, `detail`, `amount_idr`, `age_days`, and
`ref_table` + `ref_id` to drill into.

Use these rather than writing your own aggregate over `25.0` and `26.0`: the
rules are maintained in one place, and a hand-rolled version will disagree
with the one the owner sees.

**`landed_cost_open` is the one to escalate, not just report** (added
2026-09-09). It fires when an IMPORT has been received and the supplier paid,
but no PIB / OPS charge was ever entered against the PO. Those charges are part
of landed cost: until they exist, the moving-average cost of everything that
container brought in is understated, so COGS is understated and gross profit on
every one of those items reads too high — on the P&L, on the item hub, in any
margin you quote. A missing payment row is a wrong margin, not untidy data.

Currency decides whether a customs bill is owed at all: 28 of 30 received
foreign-currency POs carry PIB, against 3 of 25 IDR ones, so the signal only
looks at non-IDR orders. Two POs were sitting in this state when it shipped —
`EB.41206` (378 days) and `PIO-2025019` (328 days), neither of them on the
Progress board, which only showed POs with `track_progress`. Since 2026-12-08
the board is gone and the alarm is Deal Lookup's "PIB & OPS not recorded"
(Needs action), over every received import.

### Designing — call the engine, never re-derive it

```
GET  /api/agent/design/mounting     the rail lengths, mount types, panel
                                    presets and mounting systems to choose from
POST /api/agent/design/mounting     { panelCount, panelLengthMm, panelWidthMm,
                                      railLengthMm, numberOfRows?, panelSpacingMm?,
                                      panelThicknessMm?, mountType?, orientation?,
                                      customerId?, series?, railProfile? }
POST /api/agent/design/system       { systemType, panelComponentId, customerId?,
                                      gridVA?/gridPhase?/dcAcRatio?    (on-grid)
                                      loads[]/autonomyDays?/pshHours?  (off-grid)
                                      minCellTempC?, rows?, railLengthMm?, … }
```

These run **the same v11 and v7/v8 engines the Design Mounting and Design
System screens run**, resolved against the same catalogue at the same
customer's tier. If a number here disagrees with the screen, one of them is
broken — there is no second implementation to blame. **Never compute a bill of
materials yourself**, and never re-derive a string length: post to the engine.

What comes back, and what you must carry into any report:
- `lines` — the resolved bill of materials, each with `resolved`, `candidates`
  and a `warning` where the catalogue could not satisfy the role.
- `strings` — `rule`, `minCellTempC`, `vocAtMinTempV`, `maxSeriesLength`,
  `flatRuleMaxSeriesLength`. **A string length without its rule and temperature
  is not a report** (see the solar design pack §5).
- `notes` — every engine warning plus unresolved / unpriced / short counts.
  Dropping these drops the engineering.
- `pricing.tierCode` — which tier priced it.

The candidate pool is the catalogue filtered to OFFERABLE and design-ready
items, so an item that is archived, Cost-Basis Hidden, or missing the specs its
category needs cannot enter a design. You cannot pass in a module of your own
invention; `panelComponentId` must be a real catalogue row.

---

## 5d. Money — the `41.x` family

Added to this file on 2026-09-19. It existed for weeks and was documented
nowhere, which is how an agent ends up reporting that ICAPROC does not track
bank accounts. It does.

| Table | Rows | What |
|---|---|---|
| `41.0_bank_accounts` | 5 | the company's accounts — `bank_name`, `account_name`, `account_number`, `currency`, `opening_balance` |
| `41.1_bank_transactions` | 0 | money in and out, `direction` + `amount` + `txn_date`, against one account |
| `41.2_bank_names` | 17 | the picklist of Indonesian banks; `is_active` and `sort_order` drive the dropdown |
| `payment_batches` | 14 | a batch payment out, linked to `bank_account_id` (§5) |

`41.0_bank_accounts` carries `is_default_payment` and `is_default_receipt` —
exactly one account should be true for each, and they are how a form picks the
account without asking. `41.1_bank_transactions` being empty means the ledger
has not been used yet, **not** that payments do not happen: those are in
`26.0_customer_receipts` (in) and `payment_batches` / `6.0_po_costs` (out).
Do not report cash position from `41.1`.

**Treat all of §5d as confidential.** Account numbers are not a thing to repeat
into a chat, a document, or an email, whatever the question was.

## 5e. Settings, and the two tables that both look like settings

| Table | Rows | What |
|---|---|---|
| `40.0_settings` | 14 | **the real one** — one row per `key`, `value` is `jsonb` |
| `40.1_import_batches` | 0 | audit of spreadsheet imports: `entity`, `filename`, created/updated/skipped/error counts |
| `app_settings` | — | **legacy. Do not read it.** It is not what the app uses. |

The keys in `40.0_settings` that change answers:

| Key | Value today | Why it matters |
|---|---|---|
| `defaultTierStepPct` | `5` | **the markup step §3.1 chains tiers with** |
| `defaultCustomerTier` | `"tier-3"` | the tier a customer gets when none is set |
| `epcCostBufferPct` | `5` | buffer added to EPC costs |
| `quoteValidityDays` | `7` | how long a quote is good for |
| `slowMoverDays` | `90` | the age at which stock is called slow-moving |

Read the key rather than hard-coding the number. `defaultTierStepPct` is the
one that silently changes a price you quoted (§3.1), and the day somebody moves
it from 5 to 6, any answer carrying a memorised 5 becomes wrong with no error
anywhere.

---

## 5f. Deal context — where a quote came from, why each line exists (2026-10-09)

Rules and labels live in `lib/dealContext.ts`; the columns in
`migrations/deal_context.sql`. All are nullable — old rows have none, and none
may be guessed for them.

**Header — `4.0_price_quotes` and `5.0_purchases`:**

| Column | Type | Allowed / meaning |
|---|---|---|
| `source_channel` | text, CHECKED | `whatsapp` · `wechat` · `email` · `phone` · `meeting` · `price_list` · `website` · `other` — anything else is refused |
| `source_at` | timestamptz | when the message or document ARRIVED (not when it was typed in). Store an instant; the app shows it in Jakarta time (UTC+7) |
| `source_contact` | text | the supplier's person who sent it ("Joe", "Jasmine") |
| `received_by` | text | our person who received it ("Wendy") |
| `pi_number` | text | the supplier's PI / quote number ONLY. When there is none, the app writes `"<Channel> · <contact> · YYYY-MM-DD HH:mm"` (e.g. `WhatsApp · Joe · 2026-10-09 09:15`) so every deal still has a name |

**Lines — `4.1_price_quote_line_items` and `5.1_purchase_line_items`:**

| Column | Meaning |
|---|---|
| `reason` (CHECKED) | `stock` · `project` · `customer_order` · `replacement` · `warranty` · `new_product` · `price_check` · `other`. **`5.1` refuses `price_check`** — nobody orders to check a price |
| `reason_project_quote_id` | FK → `10.0_project_quotes.quote_id`; only with `reason = project` |
| `reason_sales_quote_id` | FK → `22.0_sales_quotes.quote_id` (the sales order); only with `reason = customer_order` |
| `reason_replaces_component_id` | FK → `3.0_components.component_id` (the OLD model); only with `reason = replacement` |
| `reason_note` | free text, one short line |

A link that does not match the reason is a stale pick, not data: the app
writes it as null. When a PO is raised from a stored quote, each line keeps its
quote line's reason (a `price_check` becomes null). A `replacement` line can
also record `8.0_component_links` `successor` (old → new) — once, never twice.

On 2026-10-09 the 52 quotes whose `pi_number` held a chat/email note were
converted into these columns (36 WhatsApp, 10 WeChat, 6 Email); their
`pi_number` text was left as it was.

---

## 6. What no one may write

Maintained solely by `SECURITY DEFINER` triggers. Attempts are denied, and that
is deliberate — it is what makes the audit trail worth having:

`21.3_item_price_history` · `22.3_sales_activity_log` · `30.1_stock_balances`

---

## 7. Your identity is in your token

Sign in with the **anon key + your password**. Every data call then carries
your JWT, and 14 audit triggers read your identity from it:

```sql
SELECT email INTO actor FROM user_profiles WHERE id = auth.uid();
actor := COALESCE(actor, 'system');
NEW.created_by_email := actor;    -- overwrites whatever you send
```

You cannot forge that name and cannot forget it.

**Never ask for or accept a service-role key.** It bypasses row-level security
entirely and makes `auth.uid()` NULL, so every row you write is stamped
`'system'` and the append-only logs in §6 stop being append-only. Losing
attribution is the point of the account, not a side effect.

---

## 8. Habits that would have prevented every mistake so far

1. **Name the table with the number.** "3 batteries" was wrong because of the
   table, not the query. Say where a figure came from.
2. **A name you guessed is not a name.** §9 is every table there is. If a name
   is not in §9, it does not exist — say that, and stop. On 2026-09-19 an agent
   needed margin profiles, found nothing in this file, tried `margin_profiles`
   (404), then `21.2_margin_profiles` (200), and reached it on the second guess.
   It also probed `information_schema.tables` (404) trying to discover a schema
   it was holding a document about. The second guess landing is luck; §9 is so
   that it never has to.
3. **Check for a later revision** before calling anything the biggest, latest
   or current (§2).
4. **Exclude `archived_at IS NOT NULL`** from anything describing what is
   available now.
5. **An error says where a failure surfaced, not where it lives.** A 500 naming
   the database is a claim to test, not a diagnosis — and the cheapest test is
   usually "can anything else reach this system right now?"
6. **Label a hypothesis as a hypothesis.** "The auth endpoint returned 500,
   cause unknown" is a report. "The project is paused" was a guess that cost an
   hour.
7. **A rule you derived from an incident is a guess about the mechanism.** You
   saw what happened; you did not see why. Write down the observation and the
   rule separately, so the next reader can correct one without losing the
   other. The PO-total rule in §5a is the case in point: the remedy an agent
   reached for was safe, the mechanism it inferred was wrong, and the wrong
   mechanism would have made every later agent afraid to edit a PO at all.
8. **Your notes are not the packs.** Write what you learn — it is how a wrong
   belief gets caught — but keep it in your own output folder. A pack is
   written from the shipping code downward and the code wins every
   disagreement; notes are written from experience upward and record your
   mistakes with the same confidence as your successes.
9. **A number that is not in a table may still exist.** §3.1 is the case that
   taught this: tier prices are computed, not stored, and "the table is empty"
   was a true sentence that produced a false report. Before you call anything
   missing, ask whether the app DERIVES it — and if it does, find the endpoint
   that derives it for you rather than reading the parts and guessing the whole.

---

## 9. Every table, once

**This is the whole database — 60 tables, read from `information_schema` on
2026-09-19, plus `10.6_bom_calcs` added 2026-10-11 and `9.1_fx_benchmark_rates`,
`9.2_fx_reference_rates` and `10.7_quote_item_flags` added by 2026-10-23, and
`43.0_inbox_items` added 2026-11-22, and `5.5_shipments`, `5.6_shipment_events` added 2026-12-05, and `5.7_shipment_ais` added 2026-12-07.** It exists so that "I could not find a table for X" is always a
checkable claim. Nothing outside this list exists; if you need something that
is not here, the answer is that ICAPROC does not store it yet.

Counts drift. Names do not.

### Buy side — §5

| Table | § | Note |
|---|---|---|
| `1.0_companies` | 5 | our own legal entities |
| `2.0_suppliers` | 5 | 37 |
| `4.0_price_quotes` → `4.1_price_quote_line_items` | 5, 5a, 5f | **no total trigger**; source + line reason (§5f) |
| `5.0_purchases` → `5.1_purchase_line_items` | 5, 5a, 5f | **lines first, total last**; no `price_check` reason on `5.1` |
| `6.0_po_costs` | 5 | freight, PIB, OPS — landed cost |
| `5.5_shipments` → `5.6_shipment_events` | 5 | import shipment tracking: BL, vessel, ETA, customs, delivery; history by trigger; latest ETA → the PO's `estimated_delivery_date`; `eta_auto` lets the morning VesselFinder job move the ETA; **write through the API only** (purchasing runbook §11) |
| `5.7_shipment_ais` | 5 | the last VesselFinder reading per shipment; **server-written only**; read through the shipment API (purchasing runbook §11.5) |
| `43.0_inbox_items` | 5 | the Inbox — supplier documents in, proposed deals out; **write through the API only** (purchasing runbook §8) |
| `7.0_competitor_prices` | 5 | |
| `8.0_component_links` | 5 | `brand_equivalent` · `normalized` · `successor` |
| `9.0_exchange_rate_history` | 5 | old paid rates per PO; unused by the app |
| `9.1_fx_benchmark_rates` | 5 | **the company rate** per currency, as a log; newest row = current; `source` manual / bca-erate. Agents never write it |
| `9.2_fx_reference_rates` | 5 | KlikBCA e-Rate buy/sell each morning; server job only |
| `payment_batches` | 5, 5d | no number prefix; predates the convention |

### Catalogue — §1

| Table | § | Note |
|---|---|---|
| `3.0_components` | 1 | **the one product table.** ~1,005 rows |

### EPC project quotes — §2

| Table | § | Note |
|---|---|---|
| `10.0_project_quotes` → `10.1_quote_sections` → `10.2_quote_items` | 2 | **mind the `-REV` rule** |
| `10.3_quote_activity` | 2 | audit log |
| `10.4_description_library` | 2 | reusable descriptions |
| `10.5_quote_notes` | 2 | `cleared_at IS NULL` = open |
| `10.6_bom_calcs` | 2 | BOM Calculator (beta) — inputs only; not a proposal |
| `10.7_quote_item_flags` | 2 | a proposal line waiting on a price or a technical answer |

### Sell side — §3

| Table | § | Note |
|---|---|---|
| `20.0_customers` → `20.1_customer_contacts` | 3 | 489 customers |
| `20.2_customer_links` | 3 | customer ↔ customer |
| `21.0_price_tiers` · `21.1_item_tier_prices` | 3.1 | **tiers are mostly COMPUTED** |
| `21.2_margin_profiles` | 3 | `loss_leader` · `value_capture` |
| `21.3_item_price_history` | 6 | **never write** |
| `22.0_sales_quotes` → `22.1_sales_quote_items` | 3 | `_items`, not `_line_items` |
| `22.2_sales_description_library` | 3 | |
| `22.3_sales_activity_log` | 6 | **never write** |
| `24.0_delivery_orders` → `24.1_delivery_order_items` | 3 | posts nothing to stock |
| `25.0_sales_invoices` → `25.1_sales_invoice_items` | 3 | AR |
| `26.0_customer_receipts` | 3 | payments in |
| `27.0_aftersales_cases` → `27.1_aftersales_parts` → `27.2_aftersales_updates` | 3 | service desk |
| `28.0_support_letters` → `28.1_support_letter_items` | 3 | Surat Dukungan |

There is **no `23.x`**. The numbering jumps 22 → 24 by design; a sales order is
not its own table, it is `22.0_sales_quotes` carrying an SO number (§3).

### Stock — §4

| Table | § | Note |
|---|---|---|
| `30.0_stock_movements` | 4 | append-only ledger |
| `30.1_stock_balances` | 4, 6 | **derived — never write** |
| `30.2_goods_receipts` · `30.3_warehouses` · `30.4_serial_numbers` | 4 | |
| `30.5_landed_true_up_queue` | 4, 5c | empty = healthy |

### Settings and money — §5d, §5e

| Table | § | Note |
|---|---|---|
| `40.0_settings` | 5e | **the real settings** |
| `40.1_import_batches` | 5e | import audit |
| `41.0_bank_accounts` · `41.1_bank_transactions` · `41.2_bank_names` | 5d | **confidential** |

### Not yours to read

Infrastructure and dead weight. Reading them produces wrong answers, not errors.

| Table | Why |
|---|---|
| `batteries` · `pv_modules` · `hybrid_inverters` · `on_grid_inverters` · `solar_charge_controllers` | **§0 — they lie.** Use `3.0_components` |
| `app_settings` | legacy; `40.0_settings` is the live one (§5e) |
| `allowed_emails` | who may hold an account, and at what role |
| `user_profiles` | identity behind `auth.uid()` (§7) |
| `materialized_view_refresh_log` | database plumbing |
