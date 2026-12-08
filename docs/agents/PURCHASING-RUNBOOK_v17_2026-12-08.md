# ICAPROC Purchasing Runbook (buy side)

> Part of the ICAPROC agent packs — `docs/agents/INDEX.md` names the current
> version of each. If this file is not the one the index names, it is stale.
>
> **v17, 2026-12-08** — a new milestone, **Loaded** (`loaded_at`): the
> goods are in the container (sea) or with the forwarder (air) but have not
> sailed — usually days before the BL exists. Owner, after a supplier wrote
> *"The container loaded on Dec 5th, we will update to you about the ETD"*:
> *"before BL received we need a milestone where the items already loaded on
> container but not shipped yet."* §11 stage list and §11.1 table gain it.
> Record it from the supplier's or forwarder's loading notice, or a person.
> A departure implies it — never backfill `loaded_at` on a shipment that has
> already sailed. Courier and land shipments have no Loaded step.
>
> **v16, 2026-12-07** — the morning feed is SWITCHED OFF. Owner: *"not
> willing to pay for vesselfinder api key."* §11.5 stays written down but
> nothing in it happens: no reading is made, `vessel_feed` is `null` on every
> shipment, and no ETA changes by itself. The ETA comes from a document or a
> person, as before v15. **Drop from v15:** "record the IMO every time" and
> "report 'ETA cannot update by itself — no IMO'" — record `vessel_imo` when
> the document shows it, like any other field, and never chase it. Still
> true: you never read VesselFinder yourself to set a date.
>
> **v15, 2026-12-07** — the ETA FOLLOWS THE SHIP. Owner: *"make the ETA
> update automatically from VesselFinder."* Every morning ICAPROC asks
> VesselFinder where each ship is, by its **IMO number**, and when the ship
> is bound for the shipment's port of discharge it writes the ETA the ship
> broadcasts (history: "VesselFinder (automatic)"). New **§11.5**. What it
> means for you: (1) the IMO is now the most useful thing on a BL, so record
> it every time; (2) the shipment read carries `vessel_feed` and `eta_auto`;
> (3) a forwarder ETA you write for a ship the feed reads is replaced the next
> morning; when the forwarder's date is the better one (a transshipment), a
> PERSON turns automatic ETA off on the screen — ask them. You still never
> read VesselFinder yourself to set a date. Nothing else changed.
>
> **v14, 2026-12-07** — the SCREEN moved, nothing else. Owner: *"is there a
> way to just combine the Deal Lookup with the Shipment?"* The Shipments tab
> is gone. A shipment now lives in its deal: **Purchasing › Deal Lookup** —
> each deal row carries a 🚢 line while its goods move, the opened deal has a
> **Shipment** section (the tracker, edit, history, + Track a shipment), and
> the **🚢 On the way** chip lists every import still moving. §11 names the new
> screen. The endpoint, its fields and every rule are unchanged.
>
> **v13, 2026-12-05** — SHIPMENTS. ICAPROC now tracks each import the way a
> courier page does (Purchasing › Shipments: BL, vessel, ETA, customs,
> delivery). Owner: *"update MIRA's runbook so she can record BL and ETA."*
> New **§11 — a shipment: the BL, the ETA, customs, delivery**, through
> `/api/agent/purchasing/shipment` (read, and write with a dry run). What a BL
> or AWB prints, you record yourself; a date that HAPPENED (BL in hand,
> arrived, PIB, SPPB, delivered) only from a person or a document that states
> it. A BL is never sent to the Inbox by you. Nothing else changed.
>
> **v12, 2026-11-30** — a third gap. MIRA was asked to record the arrival of
> PO-067-ISL-10-2026, found no procedure for a goods receipt, worked a stock
> cost out from one earlier receipt, and stopped to ask — correctly: her
> number was right for that PO and her rule was wrong for an import or a
> part-paid order. New **§10 — goods received**, through
> `POST /api/agent/purchasing/receive`, which runs the Receive screen's own
> cost rule. You never state a stock cost. Nothing else changed.
>
> **v11, 2026-11-28** — one fact: the company rate now follows the KlikBCA
> e-Rate whenever the rounded figure moves by **100 or more** (it was 1.5%), so it
> can change on more mornings than before. Rule 7 says it; nothing else changed.
>
> **v10, 2026-11-24** — two gaps the owner hit on the same day. (1) He sent two
> of OUR OWN POs with *"help me input these PO"* and the first went to the Inbox:
> *"i thought MIRA can just write without going Inbox?"* Rule 8 now says it
> plainly — a request to input / enter / create IS the ask, and our own PO is
> never an Inbox document. (2) A quote came from a supplier ICAPROC did not hold
> and this runbook had no procedure: *"why the new pack cannot create new
> supplier?"* New **§9 — a new supplier**: you add it yourself from the
> supplier's own document, after a duplicate check. Nothing else changed.
>
> **v9, 2026-11-22** — the INBOX. Owner: *"Yes i love the zero-entry ERP, path
> of least resistance"* and, on who creates a deal: *"Inbox, plus she may
> create"*. A supplier's PI, quote or PO now goes INTO the Inbox
> (`POST /api/inbox`); ICAPROC reads it, matches it, checks it for duplicates and
> proposes the deal, and a person saves it. You create a deal yourself only when
> someone asks you to on Telegram — and then you check first and link the Inbox
> copy (rule 8, §8). Owner: *"how will the Inbox and MIRA check for duplicates?
> This is important."* — §8.3.
>
> **v8, 2026-10-24** — a correction to v7, no new procedure. v7 said the
> database refuses an agent's write to `9.1_fx_benchmark_rates`. It does NOT
> refuse MIRA: her login has the `owner` role, and the table lets owners add
> and correct rates. The rule is unchanged — never write it — but it is held
> by this document, not by the database. Also: the company rate can now change
> by itself each morning (the KlikBCA e-Rate check), so ask the endpoint for
> every PO; never reuse a rate you were given earlier. Rule 7 changed.
>
> **v7, 2026-10-23 (later the same day)** — the COMPANY RATE. The owner sets one
> exchange rate per currency (USD, CNY) in Settings › Exchange rates
> (`9.1_fx_benchmark_rates`). A new PO starts from it: the rate endpoint now
> answers with it first (`source: "benchmark"`), payment history only when no
> company rate is set. A saved PO keeps its rate; a new company rate never
> changes an old PO. And a PAYMENT now records the bank's rate from the slip,
> never the PO's: each paid PO is compared with the company rate. Rule 7, §4,
> §5 and both contracts changed.
>
> **v6, 2026-10-23** — a non-IDR PO is saved WITH its `exchange_rate` (rule 7).
> The New Deal screen estimates an empty Exch Rate in the browser; an agent
> writing the row never ran that code, so EB.42538, PIO-2026020 and PIO-2026021
> (KSTAR, CNY) were saved with none and read as CNY 1 = IDR 1. The rate now
> comes from the PI or the bank, else `GET /api/agent/purchasing/rate`, and the
> database refuses the insert without one. Rule 7, §4 and the §4 contract changed.
>
> **v5, 2026-10-09** — a stock-only supplier: every line from EPSIVO (Dongguan
> Epsivo Electric) has the reason "Stock / restock" (owner's rule). §3 changed.
>
> **v4, 2026-10-09** — project-only suppliers: every line from ANUGRAH, ESA,
> JJLAPP, LAPP, PERSADA or SUPREME, and every JEMBO-brand item from any supplier,
> has the reason "For a project" (owner's rule). Rule 6 and §3 changed.
>
> **v3, 2026-10-09** — the deal context: a quote records WHERE it came from
> (Source · Date & time received · Supplier contact · Our contact), "Quote Ref"
> is now "Document No." and holds only the supplier's document number, and every
> line records WHY it was asked for or ordered. §3 and §4 changed; rule 6 added.
>
> **v2, 2026-09-07** — moved into `docs/agents/` and versioned; §4 now carries
> the mechanism behind the lines-before-totals rule and the price-quote
> exception to it; the offerable rule added to §2. Everything else is as
> written on 2026-08-29.

Six procedures, in the order the work happens. Each is written twice: the click-path a
person follows, and the contract an agent must honour. Both describe the same save.

**When the app and this document disagree, the app is right.** Report it; this file gets
fixed. Every field, order and constraint below was read from the shipping code and the
live schema on 28 Aug 2026 (`app/purchasing/page.tsx`, `components/forms/NewDealForm.tsx`,
`components/ui/ComponentEditor.tsx`, `constants/enums.ts`, and the Postgres enums and
triggers). The three doubled POs, the Rp 45 trillion row and the missing `created_at` are
recorded incidents, not hypotheticals.

---

## Rules that override everything else

An agent that remembers nothing else from this document must still obey these eight.

1. **Lines before totals.** Never write `5.0_purchases.total_value` before
   `5.1_purchase_line_items` rows exist. See §4.
2. **`currency == 'IDR'` means the amount is already rupiah**, even when an
   `exchange_rate` is present. Never multiply. See §5.
3. **A near-match is a question for a human, never an auto-merge.** Only an exact
   `lower(trim(supplier_model))` match counts as "this component already exists". See §1.
4. **Never invent a PO total.** `5.0_purchases.total_value` is derived; omitting it yields
   the correct answer. **This does not extend to `4.0_price_quotes.total_value`** — that
   column has no trigger behind it. Omit it there and the quote has no total at all. See §4.
5. **New Deal creates; it does not edit.** Amendments to a saved document go through
   Deal Lookup. See §7.
6. **Record the context; never invent it.** Every quote gets its source (channel, time,
   who sent it, who received it) when you know it. Every line gets a reason only when
   the request says why — or when the owner's supplier rules cover it (§3). A guessed
   reason is worse than none — it is read later as fact in a negotiation. See §3.
7. **Exchange rates: a PO takes the COMPANY rate, a payment takes the BANK's rate.**
   - A non-IDR PO is saved WITH its `exchange_rate`. Ask
     `GET /api/agent/purchasing/rate?supplier_id=…&currency=…` and save its `rate`. It
     runs the New Deal screen's own rule: the company rate for that currency
     (`source: "benchmark"`, set by the owner in Settings › Exchange rates), else this
     supplier's latest rate, else any supplier's, else today's market rate. Only when the
     PI itself states a rate do you save that one instead — and say so in your report.
   - Never leave it null and never save 1: every total reads a missing rate as 1, so
     CNY 333,798 showed as IDR 333,798. The database refuses it, naming the endpoint.
   - A saved PO keeps its rate. A new company rate never changes an old PO — never
     "update" old POs to it.
   - A payment (`6.0_po_costs`) records the rate printed on the bank slip, or none.
     Never copy the PO's rate or the company rate into a payment: the paid rate is
     compared with the company rate, and a copied rate makes that comparison say
     "paid exactly at plan". See §5.
   - Ask the endpoint for EVERY PO. The company rate can change by itself each morning
     (a server job follows the KlikBCA e-Rate, rounded up to the hundred, whenever it
     moves by 100 or more), so a rate you were given yesterday may well be stale.
   - Never write `9.1_fx_benchmark_rates` or `9.2_fx_reference_rates` — not to add a
     rate, not to correct one. **The database will NOT stop you**: your login has the
     `owner` role, and owners may add and edit company rates. Only Eric sets them.
     A rate you think is wrong is a finding for Eric.

8. **A supplier document that arrives WITHOUT an instruction goes into the Inbox;
   a document you were ASKED to enter, you enter.** Three cases, in this order:
   - **You were asked.** "input", "enter", "create", "masukkan", "buatkan", "help me
     input these PO" — from a person on Telegram, about a document they sent. That
     request IS the ask. Create the deal yourself (§3 / §4). Do not send it to the
     Inbox first, and do not ask "shall I create it?" again.
   - **It is OUR OWN PO** — a document on ICA / MBS / ISL / ICL letterhead,
     addressed TO the supplier (`EB.42658`, `PIO-016-ISL-09-2026`). It is not a
     supplier document and never goes to the Inbox (the Inbox answers "this does
     not look like a supplier document" and matches no line). Find the quote it
     belongs to (§1: same supplier, same lines), create the PO on that quote (§4),
     and report every difference between the PO and the quote — a price, a
     quantity, a model name, a freight line the quote did not have.
   - **Nobody asked** — a supplier PI or quote forwarded with no words, an email, a
     Drive link. Send the FILE to `POST /api/inbox` with `source=agent` (§8.1),
     report what came back, and stop: "waiting in the Inbox for a person".

   Before ANY create, ask `GET /api/agent/inbox?doc=<PI, quote or PO no.>&supplier_id=<id>`
   (§8.3). A `same` hit: do not create it — answer with the deal that exists. A
   `revision` hit: it is a revised PI — Deal Lookup changes the existing deal; ask
   Eric. An `inbox` hit: create the deal, then link that Inbox document to it
   (§8.4), so it does not stay open as a twin. A supplier ICAPROC does not hold:
   §9 first, then the deal.

## Escalate to a human, do not guess

- A near-duplicate component (similar but not identical model).
- A payment whose currency and exchange rate you cannot reconcile.
- A PO revision where it is unclear whether to amend in place or supersede.
- Any total that does not equal `items + freight` after a save.
- Anything this document does not cover.

---

## 1. Has this supplier quoted us this item before?

**Screen:** Item Editor · `/items`

### Do this
1. Open **Item Editor**.
2. Set the **All Suppliers** filter to the supplier you are buying from. The list drops to
   items that have appeared on *that supplier's* PIs and POs.
3. Type the supplier's model number into the search box.
4. Nothing found? Widen it — clear the supplier filter and search the model alone. The item
   may exist under a different supplier, in which case you reuse it rather than creating a
   second copy.
5. Still nothing? It is genuinely new. Go to §2.

The **Duplicates** filter shows every model that already collides with another — worth a
glance before adding anything.

### Contract
```
# Does supplier S already have a component matching M?
read  3.0_components             -> supplier_model, internal_description
join  4.1_price_quote_line_items -> 4.0_price_quotes.supplier_id
join  5.1_purchase_line_items    -> 5.0_purchases.supplier_id

match lower(trim(supplier_model))
      # exactly what the app's own check uses.
      # NOT ILIKE, NOT fuzzy.

emit  exact -> reuse this component_id
      other -> same model, different supplier: reuse
      none  -> proceed to section 2
      near  -> STOP. Ask a human. Never create.
```

### Why supplier-scoped, and not just a search
993 items are in the catalogue and models repeat across suppliers. The supplier filter is
built from the documents each item has actually appeared on, so it answers the real
question — *have we traded this with them* — rather than *does this string exist somewhere*.

### Note for API clients
The duplicate check is implemented in React, not in the database. An agent writing directly
to PostgREST does not hit it and must run this lookup itself before every component insert.

### Buying an archived item is fine; offering one is not
`archived_at IS NOT NULL` means retired. It is still a legitimate match for this lookup —
history is history, and a PO that receives stock against a retired code is correct. But an
item is **offerable** only when `archived_at IS NULL` *and* `quote_cost_mode <> 'hidden'`.
Two modules leaked into the designer on 2026-09-06 because a picker checked only the second
half. Where the app asks that question it uses `isOfferable()` in `lib/itemVisibility.ts`;
where you ask it, ask both halves.

---

## 2. Add a new component

**Screen:** Item Editor · **Add Component**

### Do this
1. Do §1 first. Always.
2. Press **Add Component**. An inline form opens with one blank row — it takes as many rows
   as you need, so a whole datasheet goes in at once.
3. Fill **Model** and **Description**. A row is not counted as ready until both are there;
   the header tallies "*n* of *m* ready".
4. Expand the row for brand, category, unit, specifications, datasheet URL and norm value.
5. Watch for the amber **Possible duplicate** under the model field. It appears live, while
   you type, when the model already exists. Stop and go back to §1.
6. Save.

### Contract
```
write 3.0_components

required
  supplier_model        # the SUPPLIER's SKU
  internal_description  # OUR customer-facing name

optional
  brand · category · unit · specifications
  datasheet_url · norm_value

refuse if
  lower(trim(supplier_model)) already exists
  # the UI warns; an agent must hard-stop
```

### These two fields are not interchangeable
`supplier_model` is what the supplier calls it. `internal_description` is what the customer
sees on a quotation. Sales renders the description and never the SKU — putting the
supplier's part number in the description leaks it onto customer documents.

### You cannot audit this later
`3.0_components` carries `updated_at` but **no `created_at`**. There is no way to ask when
an item was added or how many were added last month. Be deliberate at entry, because the
record of it is thin.

---

## 3. New Deal — quote only

**Screen:** Purchasing · `/purchasing?tab=quoting` · mode **Quote only**

A supplier has sent a price. Nothing is committed and no money moves — you are recording an
offer so it can be compared, accepted, or left to expire.

| Field | Required | What goes in it |
|---|---|---|
| Supplier | yes | Who quoted. |
| Addressed To | yes | Which of our companies the quote is made out to. |
| Date | yes | The quote's own date, not today. |
| Document No. | — | The supplier's PI or quote number **only**. Leave it empty for a chat, a call or a meeting — the app writes the reference from the source (`WhatsApp · Joe · 2026-10-09 09:15`). Do NOT type a chat note here any more ("WA Wendy to Eric …"). |
| Source | — | Where the quote arrived: WhatsApp · WeChat · Email · Phone call · Meeting / visit · Price list / PDF · Supplier website · Other. |
| Date & time received | — | When the message or document arrived — the timestamp on the chat or email, Jakarta time. Defaults to now. |
| Supplier contact | — | The supplier's person who sent it (Joe, Jasmine, Tacy…). |
| Our contact | — | Our person who received it (Wendy, Eric…). Defaults to the person signed in. |
| Currency | yes | The currency the supplier quoted in. |
| Freight Cost | — | Supplier-quoted freight. Accepts `=` formulas. Carried onto the PO if one is raised. |
| Status | — | Defaults to `Open`. Also: Accepted · Replaced · Rejected · Expired. |
| Lead Time | — | As quoted. |
| Replaces Quote | — | If this supersedes an earlier quote, link it here. |
| Document Folder | — | See §6. |

### Then the lines
1. Pick the component. The supplier's own description auto-fills; edit it if their wording
   differs.
2. Quantity, unit price. Line currency defaults from the header.
3. A fresh blank row always waits at the end — keep going until the quote is complete.
4. **Why** (under each line): pick the reason, and what it points at.
5. Save once. Header and lines go together.

### Why each line — the reasons

| Reason | Pick also | Use it when |
|---|---|---|
| Stock / restock | — | to keep it on the shelf |
| For a project | the EPC proposal | it is for a project quote (e.g. PT Hon Chuan) |
| For a customer order | the sales order | a customer already ordered it |
| Replaces an old model | the OLD item | the new item takes over from an old one. Tick "Mark as successor" to record it in the catalogue too |
| Warranty / after-sales | — | a unit for a customer's claim |
| New product / trial | — | trying a new brand or model |
| Price check only | — | comparing the market, no plan to buy. **Quotes only — never on a PO** |
| Other | — | anything else — say what in the note |

Each line also takes a short **note** ("customer needs it before Lebaran").
"Why — all lines" sets one reason on every line at once.

**Leave the reason empty when nobody said why.** Ask the person who sent the request;
do not infer "stock" because no project was named.

**Exception — project-only suppliers (owner, 2026-10-09).** These are always for a
project. Write `reason = project` on every line, quote and PO:

| Supplier code | Supplier |
|---|---|
| `ANUGRAH` | PT Anugrah Megateratai |
| `ESA` | PT Energi Surya Anugerah |
| `JJLAPP` | PT JJLAPP Cable Indonesia |
| `LAPP` | PT Lapp Kabel Indonesia |
| `PERSADA` | PT Persada Permata Mandiri |
| `SUPREME` | PT Supreme Power |

Also every item whose `3.0_components.brand` is **JEMBO**, from any supplier (Jembo is
bought through PERSADA, GLOBAL and SINARMONAS; other items from GLOBAL and SINARMONAS
are not covered). New Deal fills this in by itself ("For a project · Auto"). Add the
project link (`reason_project_quote_id`) only when the request names the project. If the
person says a line is for something else, their word wins. The 149 quote lines and 58 PO lines
already on file were marked the same day, with `reason_note` "Aturan pemilik 2026-10-09:
pemasok/merek ini selalu untuk proyek" — so a `project` line with that note and no project
link came from the rule, not from a request.

**Exception — stock-only supplier (owner, 2026-10-09):** "For all Dongguan Epsivo's PI
or PO they are for Stock." Write `reason = stock` on every line from `EPSIVO` (Dongguan
Epsivo Electric Co., Ltd.), quote and PO. New Deal fills it in ("Stock / restock · Auto").
The 31 quote lines and 19 PO lines already on file were marked the same day, with
`reason_note` "Aturan pemilik 2026-10-09: pemasok ini selalu untuk stok". The supplier
decides before the brand.

The rules live in `lib/dealContext.ts` (`PROJECT_ONLY_SUPPLIER_CODES`,
`PROJECT_ONLY_BRANDS`, `STOCK_ONLY_SUPPLIER_CODES`).

### There is no Total field, and that is deliberate
The deal's total is **items + freight**, computed at save. You cannot type it.

A discount is **a line with a negative price** — so it shows up as a line on the document
instead of vanishing into a total nobody can reconcile.

### Contract
```
write 4.0_price_quotes           # header, incl. freight_charges_intl
                                 # + source_channel, source_at (timestamptz),
                                 #   source_contact, received_by   (§5f schema)
                                 # pi_number = the supplier's document no.,
                                 #   else "<Channel> · <contact> · YYYY-MM-DD HH:mm"
then  4.1_price_quote_line_items # quote_id from the insert above
                                 # + reason, reason_note, and ONE link that matches it:
                                 #   project        -> reason_project_quote_id (10.0)
                                 #   customer_order -> reason_sales_quote_id   (22.0)
                                 #   replacement    -> reason_replaces_component_id (3.0)
                                 # all other links null

never total_value          # derived, not entered
never po_number, po_date, exchange_rate,
      method_of_shipment, payment_terms
      # PO-only keys. A quote-only save that
      # carries them is a mode-switch leak.
```

---

## 4. New Deal — quote + PO

**Screen:** Purchasing · `/purchasing?tab=quoting` · mode **Quote + PO**

You are ordering. One save writes both documents with the same lines — the quoted price
becomes the PO cost. The **Status** field disappears, because the quote lands as `Accepted`
automatically.

### Two shortcuts appear at the top
1. **Stored Quote** — raise the PO for a quote saved earlier. Its lines are seeded in —
   with their reasons — and its source fills the header; edit, add or remove freely. The PO gets exactly what the editor shows, and the
   stored quote itself is never changed. Leave empty for a brand-new PI.
2. **Stored PO** — revise an existing PO. It loads that PO's own items. **Keep the number**
   to amend in place; **change the number** to split lines off or supersede it, in which
   case the old PO is marked `Replaced` and linked.

### Fields belonging to the PO
Everything else on the form is shared between the two documents.

| Extra field | Required | What goes in it |
|---|---|---|
| PO # | yes | Our purchase order number. Unique — that is what makes a same-number revision an amendment rather than a new row. |
| PO Date | — | Empty means the same date as the PI. |
| Exch Rate | yes, unless IDR | Left empty on the screen, it is filled with the company rate for the PO's currency (Settings › Exchange rates), else payment history (`lib/poRate.ts`); the placeholder shows the company rates. An agent writing the row gets the same number from `GET /api/agent/purchasing/rate` — rule 7. It can be overridden per deal. **IDR ignores it.** |
| Ship Via | — | Method of shipment. |
| PO Terms | — | Payment terms. Defaults from Settings. |
| Replaces PO | — | Supersede an older PO *without* loading its items. Use Stored PO above if you want the items too. |

### TRAP: lines first, total last — this one doubled three POs
`5.1_purchase_line_items` fires `recalculate_po_total()`, which keeps the PO total in step
with its lines *while preserving the amount the total exceeds them by* — the freight billed
on top. It measures that gap against the lines present at the time.

Write a total onto a PO that has no lines yet and the gap is measured against zero: the
entire total is read as freight, and the first line then stacks the goods on top of it. The
total lands at exactly twice the goods.

```
delta       = total_value − (line sum BEFORE this change)
total_value = (line sum AFTER this change) + delta
```

**PO-149-MBS-08-2026 read IDR 1.619.460 against IDR 809.730 of lines; EB.42277 and
EB.42324 the same.**

**What this trap is NOT.** The trigger sits on `5.1_purchase_line_items`. `5.0_purchases`
carries nothing that touches its total — only `refresh_analytics_view`. So updating a PO's
`document_url`, `status` or `payment_terms` is safe and always was; an agent that reproduced
the doubling in 2026-09 blamed a later `document_url` edit, but the damage was done at
insert and the first line-item write merely revealed it. Order of writes is the whole rule.

**And it does not transfer to the quote.** `4.0_price_quotes` has no total trigger at all —
only `copy_sku_trigger` on `4.1`, which fills descriptions. The New Deal form computes
`items + freight` and writes it (`components/forms/NewDealForm.tsx`). State it yourself.

### Contract
```
write 4.0_price_quotes           # status -> Accepted
      total_value = items + freight     <- NO trigger here.
                                           State it or it stays null.
then  4.1_price_quote_line_items # + reason fields, as §3
then  5.0_purchases              # unit_price -> unit_cost
                                 # total_value: LEAVE NULL at insert
                                 # exchange_rate: REQUIRED unless IDR —
                                 #   GET /api/agent/purchasing/rate
                                 #   (company rate first), or the
                                 #   PI's own stated rate (rule 7)
                                 # + the same four source fields as the quote
then  5.1_purchase_line_items    # + the line's reason; price_check -> null
                                 #   (the table refuses it)
last  5.0_purchases.total_value  # ONLY if stated, and
                                 # ONLY after the lines exist

omit PO total -> the trigger sets it to the line sum,
                 which is the right answer. Do not guess.

status 5.0_purchases
  Draft · Sent · Confirmed · Replaced
  Partially Received · Fully Received · Cancelled
```

---

## 5. Log a payment

**Screen:** Purchasing · `/purchasing?tab=financials`

The highest-volume thing on this page — roughly 32 entries a month. Two modes: **Single**
for one payment against one PO, **Batch** for one bank remittance covering several.

| Field | Required | What goes in it |
|---|---|---|
| Select PO | yes | Which order this money is against. |
| Cost Category | yes | See the three families below. |
| Amount | yes | As it left the bank. |
| Currency | yes | The currency of that amount. |
| Bank rate (from the slip) | — | The rate the BANK applied, as printed on the slip. Nothing on the slip → leave it empty. Never the PO's rate or the company rate — the PO's rate shows as the placeholder for reference only (owner, 2026-10-23: "in payments, we will input the rate … written on bank slips"). |
| Date | — | Value date on the bank record. |
| Notes | — | Anything the bank reference does not say. |

### Eighteen categories, three families

**Payments**
`down_payment` · `balance_payment` · `additional_balance_payment` · `overpayment_credit`

**Bank fees**
`full_amount_bank_fee` · `telex_bank_fee` · `value_today_bank_fee` · `admin_bank_fee` ·
`inter_bank_transfer_fee`

**Landed costs**
`local_import_duty` · `local_vat` · `local_income_tax` · `local_import_tax` ·
`freight_cost` · `local_delivery` · `demurrage_fee` · `penalty_fee` ·
`dhl_advance_payment_fee`

### TRAP: the currency rule — worth Rp 45 trillion when it was got wrong
A cost row can be `currency = 'IDR'` **and still carry an exchange_rate**. When it does, the
amount is **already in rupiah** and the rate is only a record of what was used — provenance,
not a multiplier.

Re-applying it to an IDR amount produced **Rp 45 trillion on a single row**.
`lib/dealGroups.ts -> costToIdr` encodes the rule correctly. Read it; do not write a second
conversion.

### Batch mode
1. Switch the mode toggle to **Batch** when one remittance covers several POs.
2. Enter the payment once. It is allocated **proportionally by each PO's IDR value**; per-PO
   overrides are available where the split was not proportional.
3. One `payment_batches` row is created, plus one cost row per PO × per cost entry.

### Contract
```
write 6.0_po_costs                    # single
write payment_batches + 6.0_po_costs[] # batch

to IDR
  currency == 'IDR'  -> amount          # AS IS
  otherwise          -> amount × rate
  # never branch on "is exchange_rate present"

exchange_rate  the bank's rate from the slip, else null
               # NEVER the PO's rate, never the company rate:
               # Deal Lookup and Settings › Exchange rates compare
               # the paid rate with the company rate on the PO
               # date. A copied rate reads as "paid at plan".
```

---

## 6. Attach the document folder

**Screen:** New Deal header · field **Document Folder**

### Do this
1. On a deal you are creating: paste the folder link into **Document Folder**, near the
   bottom of the shared header. It takes a full URL — `https://drive.google.com/…`.
2. Link the **folder**, not a single file. The PI, the PO, the bank slip and the packing
   list all belong to one deal, and a folder link survives new documents being added to it.
3. On a deal already saved: open it in **Deal Lookup** and amend it there.

### Contract
```
column document_url

on 4.0_price_quotes  # the quote's folder
on 5.0_purchases     # the PO's folder

quote + PO -> both get it from the one field
value plain URL string, no validation
      # a typo saves silently. Paste, do not type.
```

---

## 7. Changing something already saved

**Screen:** Deal Lookup · `/purchasing?tab=lookup`

New Deal creates. It does not edit. Lines, totals, folder links and statuses on a document
that already exists are all amended in **Deal Lookup** — the one exception being a PO you
deliberately reload through **Stored PO** in order to revise or supersede it (§4).

---

## Appendix: how an agent connects

ICAPROC has no API keys and no webhooks. Authentication is Supabase Auth; the data API is
PostgREST.

```
POST https://<project>.supabase.co/auth/v1/token?grant_type=password
     apikey: <anon key>
     {"email": "<service account>", "password": "<password>"}
  -> access_token (1h), refresh_token

<VERB> https://<project>.supabase.co/rest/v1/<table>
     apikey: <anon key>
     Authorization: Bearer <access_token>
```

Table names carry numeric prefixes (`4.0_price_quotes`) and are used verbatim in the path.

Business rules live in the React app, not only in the database. An agent writing directly
to PostgREST bypasses them, which is why the contracts above exist. In particular: the
duplicate check (§1), the derived totals (§3, §4) and the buy-side role permissions are all
enforced client-side.

---

## 8. The Inbox — documents in, deals out (v9, 2026-11-22)

**Screen:** Purchasing · `/inbox` (Kotak Masuk), and the **From a document** button on
Deal Lookup. One door for every channel: a person's upload or phone photo, and you.

```
 a person uploads in ICAPROC          you (a file someone sent on Telegram / email)
              └──────────►  POST /api/inbox  ◄──────────┘
                              │
     ICAPROC reads it (Claude), matches supplier + catalogue lines, checks duplicates
                              │
           a person opens it → Create deal → New Deal pre-filled → Save
                              │  (the Inbox document is now `done`, linked to quote / PO)
           you file the document in the deal's Drive folder (sync runbook §11.7)
                              │
           30 days after filing, ICAPROC deletes its own copy (the row stays)
```

Statuses: lifecycle `inbox_item` — `received` → `proposed` (read) or `failed`;
`proposed` → `done` (a deal was saved from it) or `dismissed`. Where the FILE is:
lifecycle `inbox_file` — `in_icaproc` → `filed` (in Drive) → `cleared`. Both come
with `GET /api/agent/onboarding` (`lifecycles`).

### 8.1 Send a document in

```
POST https://icaproc.com/api/inbox
Authorization: Bearer <access_token>
multipart form:  file=@<the PDF or photo>   source=agent   note=<who sent it, where>
```

PDF, JPEG, PNG or WebP, up to 20 MB. Send the ORIGINAL file (the PDF the supplier
sent, not a screenshot of it). One document per call.

The answer is `{ item, duplicate }`:
- `duplicate: true` — this exact file is already in the Inbox. Nothing new was
  stored. Report the existing `item.item_id` and its `status`.
- `item.status: "proposed"` — read. `item.proposal` holds what ICAPROC proposes:
  `supplier` (matched or not), `docNumber`, `currency`, `total`, `lines`
  (`component_id` null = not matched), `duplicates` and `warnings` (English).
  Report the summary and EVERY warning, then: "waiting in the Inbox for a person".
- `item.status: "failed"` — `item.error` says why (a blurred photo, not a document).
  Ask the sender for a better copy.
- An `error` and no item — report it. Do not retry more than once: each new
  document costs one read.

### 8.2 What waits for a person

```
GET https://icaproc.com/api/agent/inbox
```

The documents still open (`received`, `proposed`, `failed`), each with its LIVE
duplicate check. Use it when asked "what is in the Inbox?".

### 8.3 Duplicates — the one check, used by the screen and by you

```
GET https://icaproc.com/api/agent/inbox?doc=<PI, quote or PO number>&supplier_id=<id>
```

`is_new: true` — neither ICAPROC nor the Inbox holds that number. Otherwise `hits`,
each with a `kind` and a `message`:

| kind | means | you |
|---|---|---|
| `same` | a deal with that number (same supplier) already exists | do NOT create it; answer with that deal |
| `revision` | same number, different total — a revised PI | do not create; Deal Lookup amends the deal; ask Eric |
| `inbox` | the document is waiting in the Inbox | asked to enter it (rule 8)? create, then link it (§8.4). Not asked? leave it for the person |
| `lookalike` | no number on the document; same supplier, currency and total (±0.5 %, 120 days) | ask the person who sent it |

How numbers match: upper/lower case, spaces, hyphens, slashes and dots are ignored
(`PI-2026092101` = `pi 2026/092101`), against the PI number AND the PO number of every
deal. Another supplier's identical number is not a duplicate. The same FILE twice
never gets this far (§8.1, `duplicate: true`).

### 8.4 Record what happened to an Inbox document

```
POST https://icaproc.com/api/agent/inbox/<item_id>
Content-Type: application/json

{ "action": "done", "quote_id": "<uuid>", "po_id": "<uuid>" }     you created its deal (when asked)
{ "action": "filed", "drive_url": "https://drive.google.com/…" }  it is in the deal's Drive folder
{ "action": "dismiss", "reason": "…" }                            not needed (a twin, not a supplier document)
```

`filed` is refused (409) unless the document is `done`. `done` needs at least one of
`quote_id` / `po_id`. Read the answer back: `item.status`, `item.filed_at`.

---

## 9. A new supplier (v10, 2026-11-24)

**Screen:** Purchasing · the **Catalog** tab · **Add New Supplier** (the form opens
from the item editor's toolbar). **Table:** `2.0_suppliers` (40 rows on 2026-11-24).

A quote, PI or invoice names a supplier ICAPROC does not hold. You add the
supplier yourself — no "ya" needed — **when you hold the supplier's own
document** (its name and address are printed on it). Named only in a chat
message, with no document: ask for the document, or for the name and address.

### Do this

1. **Make sure it is new.** Read ALL of `2.0_suppliers` (it is small) and compare:
   - the name, ignoring case, punctuation and `PT` / `CV` / `Co.` / `Ltd.` / `Tbk`;
   - the address (the same street is the same company under another name);
   - the code you are about to give it.
   An exact match → it exists, use it. A NEAR match (one word differs, same
   address, same brand's distributor) → stop and ask: "is X the same supplier as
   Y?". Rule 3 holds here too: a near-match is a question, never a merge.
2. **Insert one row:**

   | Column | What goes in it |
   |---|---|
   | `supplier_name` | The legal name exactly as the letterhead prints it (`POWEREASE GROUP INDO`, `Shenzhen Kstar Science & Technology Co., Ltd.`). |
   | `supplier_code` | A short name: UPPERCASE letters, digits, `_` for a space (`POWEREASE`, `NINGBO_LE`, `KSTAR_NEW_ENERGY`). The database refuses a code that exists (`UNIQUE`). |
   | `location` | The full address from the document. |
   | `primary_contact_email` | Only when the document prints one. |
   | `payment_terms_default` | Only when the document states terms (`25% DP, balance before delivery`). |
   | `supplier_bank_details` | Only from the supplier's OWN document, copied exactly. Never from a chat message. |

   Leave empty what the document does not say. Never guess a field.
3. **Read the row back** (`supplier_id`, name, code) before you use it.
4. **Then the document** — the quote or PI that brought the supplier — by rule 8.
5. **Drive.** A new supplier has no folder in the purchasing shared drive. Read
   the names of the supplier folders that are there, create ONE for this supplier
   in the same pattern, then the order folder inside it by the sync runbook
   (§11.5, §11.6). A folder that may already be this supplier under another
   spelling → ask; do not create a second one.
6. **Report:** the supplier's name, code and id, the document it came from, the
   Drive folder, and every field you left empty.

### Never without Eric

- **Change the bank details of a supplier that already exists.** A "new bank
  account" message is how payment fraud works. Report the request and the
  document it came in; a person confirms with the supplier by phone.
- **Change a `supplier_code`.** The owner's supplier rules are keyed on codes
  (`ANUGRAH`, `ESA`, `EPSIVO`…, §3) — a changed code silently switches a rule off.
- **Edit, merge or delete a supplier.** Two rows that look like one company are
  a finding for Eric, with both ids.

### Contract

```
read   2.0_suppliers            -> all rows; compare name, address, code
insert 2.0_suppliers            -> supplier_name, supplier_code (unique), location
                                   [+ email, payment terms, bank details: only from the document]
read   2.0_suppliers            -> the new supplier_id
then   rule 8                   -> the document that brought it
```

---

## 10. Goods received (v12, 2026-11-30)

**Screen:** Stock · `/stock/receive` (Receive against PO).
**You:** `POST https://icaproc.com/api/agent/purchasing/receive`.

A receipt writes three things: a GRN (`30.2_goods_receipts`), one `in` movement
per item at its **landed** cost (`30.0_stock_movements` — a trigger then moves
the average cost in `30.1`), and the PO's status. The endpoint does all three
with the screen's own code. **You never write those tables, never set a PO to
Partially / Fully Received by hand, and never state or work out a stock cost.**
A status set by hand leaves the stock unchanged (PIO-2026012, 20 Oct: "Fully
Received" with 2,200 panels that ON HAND never showed).

### Do this

1. **You need three facts, from a person.** An arrival happens in a warehouse;
   you cannot see it.
   - **Which PO.**
   - **Which warehouse** — a code from `30.3_warehouses` (`G63` Gudang 63, `G25`
     Gudang 25). Never the default, never a guess.
   - **Which day the goods arrived.** Never "today" unless the person says so.
   - And **how much**: "all of it", or the quantity per item for a part receipt.

   A fact is missing → ask for that one fact. A Basecamp card in a later column,
   or Dolibarr showing status 5, is NOT a person telling you: report it as a
   finding (sync runbook §4) and ask.
2. **Dry run first:**

   ```
   POST /api/agent/purchasing/receive
   { "po_number": "PO-067-ISL-10-2026", "location": "G25",
     "received_date": "2026-11-27", "dry_run": true }
   ```

   Leave `lines` out to receive everything still outstanding. A part receipt:
   `"lines": [{ "component_id": "<uuid>", "quantity": 100 }]`.
3. **Compare the plan with what the person said:** the items, `receiving`,
   `status_after`. Read every line of `warnings`.
4. **Post:** the same body without `dry_run`.
5. **Read the answer back:** `grn_number`, `read_back.po_status`,
   `read_back.stock_at_location`. Report the GRN number, each item with its
   quantity and `unit_cost_idr`, and the PO's new status.
6. **Then the other places** (sync runbook): the card's `Barang diterima` step
   (§6) is yours; a reception in Dolibarr is a proposal (§5-B).

### What the endpoint refuses, and what you do

| It says | Means | You |
|---|---|---|
| "not an order" | the PO is Draft, Replaced or Cancelled | report it; ask which PO was meant |
| "Nothing is outstanding" | every item is already in the ledger | do nothing more; answer with the receipt that exists |
| "more than … still outstanding" / "is not on PO" | more arrived than was ordered, or another item | stop; a person amends the PO first (§7) |
| "cover only N% of the PO's value" | the payments recorded do not add up to the PO, so the stock would land too cheap | record the missing payment if its slip passes sync §5-A; else ask Eric. `allow_incomplete_cost` only after his yes |
| "do not call again" | a write stopped half-way | stop; report the sentence word for word |

A `warnings` line is not a refusal, but you report it: "No cost row is
recorded" (the cost is the PO price until the true-up), "bought for a PROJECT"
(project goods usually go to site — book them in only if the person said they
arrived at this warehouse).

### Contract

```
POST /api/agent/purchasing/receive
  po_number | po_id        required
  location                 required   a 30.3_warehouses code
  received_date            required   YYYY-MM-DD, not in the future
  lines                    optional   [{component_id, quantity}] — omitted = all outstanding
  notes                    optional
  dry_run                  optional   true = the plan, nothing written
  allow_incomplete_cost    optional   only after Eric's yes

cost      PO unit cost × (IDR cost pool ÷ PO line value)
          pool = every 6.0_po_costs row except local taxes, in rupiah
          # the endpoint's rule, lib/goodsReceipt.ts. Never yours to compute.
writes    30.2_goods_receipts  -> one GRN (GRN-YYYYMMDD-NNNN)
          30.0_stock_movements -> one "in" per item, source_type receipt
          5.0_purchases        -> status Partially / Fully Received, received date
```

---

## 11. A shipment: the BL, the ETA, customs, delivery (v13, 2026-12-05; the ETA feed v15)

**Screen:** Purchasing · **Deal Lookup** (v14 — the Shipments tab is gone).
Open the deal: its **Shipment** section holds each PO's tracker. The
**🚢 On the way** chip (`/purchasing?tab=lookup&ship=1`) lists every import
still moving; `/purchasing?tab=lookup&po=<po_id>` opens one deal on it. When
you tell a person where to look, name these — never "the Shipments tab".
**You:** `GET` and `POST https://icaproc.com/api/agent/purchasing/shipment`.
**Tables:** `5.5_shipments` (one row per shipment of a PO; a split order has
two), `5.6_shipment_events` (the history). Schema map §5.

A shipment is a set of DATES and details. ICAPROC works out the rest from
them, the same way on the screen and for you: the stage (lifecycle
`shipment`: booked → loaded (sea / air only, v17) → departed → arrived →
cleared → delivered), the courier
line ("Arrives 10 Dec 26 — in 5 days"), the alerts and the next step. Two
things happen by themselves when you write:

- every change goes into the history (`5.6`), with your name and the old and
  new value;
- the latest ETA becomes the PO's `estimated_delivery_date`, so the
  dashboard, Products "Incoming" and Deal Lookup show it.

**Never write `5.5` or `5.6` through PostgREST, and never write
`5.0_purchases.estimated_delivery_date` for a PO that has a shipment** — the
endpoint cleans every value as the screen does, and the trigger owns the PO's
date.

### 11.1 Where the facts come from — and who may give each

| Field(s) | What it is | Record it from |
|---|---|---|
| `doc_number`, `doc_date`, `bl_type`, `carrier`, `vessel`, `vessel_imo`, `voyage`, `containers`, `port_loading`, `port_discharge` | what the BL / AWB prints | the BL or AWB itself (sent to you, on Drive, or waiting in the Inbox), or the forwarder's shipping notice |
| `etd`, `eta` | estimates — they move | the BL, the forwarder's or shipping line's notice, or a person's message. Each change is kept, and the screen says how far the ETA slipped |
| `free_time_until` | the last day before demurrage | the shipping line's or forwarder's notice, or a person |
| `bl_in_hand_at` | the day WE received the BL: the original at the office, or the shipping line's telex release confirmation | **a person only** ("BL asli sudah diterima hari ini"), or the release message itself. A BL file on Drive is NOT the BL in hand — it is usually a scan the supplier emailed |
| `loaded_at` (v17) | loaded: in the container (sea) or with the forwarder (air), not sailed yet — usually before the BL. Sea and air only | a person, or the supplier's / forwarder's loading notice ("the container loaded on Dec 5th"). A loading date is not an ETD: record the ETD only when someone gives one |
| `atd`, `ata` | departed, arrived (actual) | a person, or the forwarder's departure / arrival notice |
| `do_at`, `pib_at`, `lane`, `sppb_at` | DO from the shipping line, PIB lodged, customs lane, released | a person, or the document itself (the PIB's date, the SPPB) |
| `delivered_at` | at our warehouse | **a person only** |
| `mode` | `sea` · `air` · `courier` · `land` | the document (a BL is sea, an AWB is air) |

**Never a source:** a Basecamp card's column, a Dolibarr status, the day a
file appeared on Drive, your own estimate. **VesselFinder** is for people to
look at: you may quote its ETA in a report as "VesselFinder says …", but you
record `eta` only from a document or a person. ICAPROC's own morning feed
(§11.5) is the only route by which a ship's ETA could enter ICAPROC by itself
— and it is switched off (v16).

**The IMO number** (7 digits, printed on most BLs) is recorded in
`vessel_imo` when the document shows it, like any other field. Do not chase
it, and a missing IMO is not a finding: while the feed is off nothing reads it.

### 11.2 Do this

1. **Read what ICAPROC holds first:**

   ```
   GET /api/agent/purchasing/shipment?po_number=PIO-2026014
   ```

   Each shipment comes back as Deal Lookup's tracker shows it: `stage`, `headline`,
   `alerts`, `next_step`, `vessel_finder_url`, and the `record` — plus
   `eta_auto` and `vessel_feed` (§11.5). No `po_number` → every shipment
   still on the way.
2. **Dry run** with only the facts you hold, and where they came from:

   ```
   POST /api/agent/purchasing/shipment
   { "po_number": "PIO-2026014",
     "fields": { "doc_number": "MEDUQ1234567", "doc_date": "2026-11-22",
                 "vessel": "MSC ANNA", "voyage": "QJ612W", "eta": "2026-12-10",
                 "containers": "MSCU1234567, TGHU7654321" },
     "source": "BL MEDUQ1234567 on Drive",
     "dry_run": true }
   ```

   `source` is required: `"Telegram, Enrica, 5 Dec"`, `"BL MEDUQ1234567 on
   Drive"`, `"forwarder email, 4 Dec"`. It is written into the history next
   to the change.
3. **Read the plan:** `action` (`create`, `update` or `none`), every line of
   `changes` (field, from → to; an ETA change says how many days it moved),
   every `warnings` line, and `would_show` (the stage and headline after the
   write).
4. **Post:** the same body without `dry_run`.
5. **Read the answer back:** `read_back.headline`, `read_back.stage`,
   `read_back.alerts`. Report the PO, what changed, the new headline and every
   alert.

**Which shipment.** The endpoint finds it for you: by `shipment_id`, else by
the BL / AWB number in `fields.doc_number`, else the PO's only shipment. A
BL number the PO does not hold yet is a NEW shipment (a split order), unless
the PO's only shipment has no number yet — then it fills that one. A PO with
several shipments and no number given is refused with the list: pass
`shipment_id`.

**A BL in the Inbox.** The Inbox reads BLs and AWBs and proposes
`track_shipment` on a PO. Record from it with `"inbox_item_id": "<id>"`: the
shipment is linked and the Inbox document is marked `done` — then file it
into the order folder (sync runbook §11.7) as with a PI. A BL someone sends
you, or that you find on Drive, you record directly: never send a BL to the
Inbox yourself.

### 11.3 What the endpoint refuses, and what you do

| It says | Means | You |
|---|---|---|
| "Unknown field" | a name that is not a shipment field (`eta_date`) | use the names in the list it gives |
| "must be a date, YYYY-MM-DD" / "is not allowed" / "Not a container number" / "7-digit" | a value the screen would not accept | read the document again; never drop or guess the value |
| "is in the future" | a date that HAPPENED (`bl_in_hand_at`, `ata`…) set after today | a planned date goes in `etd` / `eta` |
| "is already … needs correct: true" | replacing a date that happened, or clearing a field | only when a person told you the old value is wrong: send again with `"correct": true` and say who in `source`. Never on your own |
| "A different BL is another shipment" | you sent a new number for a shipment that has one | a second BL → leave out `shipment_id`; a mistyped number → `correct` after a person confirms |
| "several shipments" | the PO has more than one | pass `shipment_id` from the GET |

A `warnings` line is not a refusal, but you report it: the same BL on another
PO (right only for one BL covering two orders), an ETA before the ETD, an
arrival before the departure, no BL number yet.

### 11.4 After the write

- **`delivered_at` is not a goods receipt.** It says the container reached
  our warehouse. Booking the goods into stock is §10, and it needs the
  warehouse and the day from a person — ask for them.
- **An alert is a finding.** "BL not in hand", "free time ends", "PIB lodged
  but no import duty recorded": report it in your Telegram report; the
  Basecamp card's step 5 shows the shipment (sync runbook §6).
- **Delete a shipment:** never yourself — any delete waits for Eric's yes.

### 11.5 The ETA from the ship (v15, 2026-12-07) — SWITCHED OFF (v16)

**Off.** The feed needs a paid VesselFinder key, and ICAPROC has none (owner,
2026-12-07). While it is off ICAPROC reads no ship: `vessel_feed` is `null`,
no ETA changes by itself, and the screen shows no 📡 line. Everything below
applies only once a shipment's `vessel_feed` is not `null` — that is the sign
the feed has been connected. Until then, skip this section.

Every morning at 06:40 WIB ICAPROC asks VesselFinder for every ship still on
the water: sea shipments with a 7-digit `vessel_imo`, not arrived, not
delivered. For each one it keeps the reading (`5.7_shipment_ais`) and decides:

| `vessel_feed.verdict` | Means | ETA |
|---|---|---|
| `apply` | the ship is bound for our port of discharge and broadcasts a new ETA | **written** to `eta` (Jakarta's day), history by "VesselFinder (automatic)" with a source note |
| `same` | the ship confirms the ETA ICAPROC holds | unchanged |
| `other_port` | the ship is heading somewhere else — usually a transshipment (Singapore, Port Klang) | unchanged; the forwarder's ETA is the one that counts |
| `unknown_port` / `no_eta` | the ship broadcasts no destination / no ETA | unchanged |
| `stale` | the ship was last seen more than 3 days ago | unchanged |
| `past` | the ship's ETA has passed and no arrival is recorded | unchanged; ask the forwarder |
| `off` | a person keeps this shipment's ETA by hand (`eta_auto: false`) | unchanged |
| `no_data` | VesselFinder has no position for that IMO | unchanged; check the IMO against the BL |

What you do with it:

- **Report it as it is.** "ETA 13 Dec from the ship (VesselFinder)" for
  `apply` / `same`; for `other_port`, "the ship is heading to SG SIN — a
  transshipment? The forwarder's ETA stands".
- **A forwarder or a person gives an ETA for a ship whose verdict is `apply`
  or `same`:** record it as usual (§11.2) — and say in your report that the
  morning feed will replace it while automatic ETA is on. If the person says
  the forwarder's date is the right one, ask them to press **"Keep the ETA by
  hand"** on the shipment in Deal Lookup. You do not turn `eta_auto` off or on
  yourself: there is no field for it in the endpoint.
- **`no_data` on a shipment:** compare `vessel_imo` with the BL. A mistyped
  IMO is corrected with `correct: true` after a person confirms (§11.3).
- **Never** write an ETA you read on VesselFinder yourself — the feed does
  that, with its port check. Never write `5.7_shipment_ais`.

### Contract

```
GET  /api/agent/purchasing/shipment?po_number=… | ?po_id=…   that PO's shipments
GET  /api/agent/purchasing/shipment                          every shipment on the way

POST /api/agent/purchasing/shipment
  po_number | po_id        required
  fields                   required   only what you hold: doc_number, doc_date,
                                      bl_type (original|telex|seaway), bl_in_hand_at,
                                      carrier, forwarder, vessel, vessel_imo (7 digits),
                                      voyage, containers ("MSCU1234567, …"),
                                      port_loading, port_discharge, etd, atd, eta, ata,
                                      do_at, pib_at, lane (green|yellow|red), sppb_at,
                                      free_time_until, delivered_at, mode (sea|air|courier|land)
  source                   required   where the facts came from
  shipment_id              optional   when the PO has several
  correct                  optional   replace a date that happened / clear a field,
                                      only after a person said the old value is wrong
  inbox_item_id            optional   the Inbox BL it came from (marked done)
  dry_run                  optional   true = the plan, nothing written

reads     5.7_shipment_ais     -> vessel_feed: the morning VesselFinder reading (§11.5)

writes    5.5_shipments        -> one row created or updated, as you
          5.6_shipment_events  -> the changes (trigger) + your source note
          5.0_purchases        -> estimated_delivery_date = the latest ETA (trigger)
          43.0_inbox_items     -> done, linked to the PO (only with inbox_item_id)
```
