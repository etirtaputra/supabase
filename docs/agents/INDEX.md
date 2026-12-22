# ICAPROC agent packs — what to load, and which version is current

> **This file never changes its name.** Every other file in `docs/agents/`
> carries a version and a date, so the owner can see at a glance whether the
> copy in Google Drive is stale. Agent prompts point HERE, and this page names
> the current file — otherwise every version bump would break every prompt.
>
> **Last updated: 2026-12-23** (ICABOX: purchasing sync runbook v14 §12 — for Purchasing Import ICL orders MIRA opens the ICABOX link in the Basecamp to-do, compares the files with Drive and ICAPROC and copies what is missing to Drive before she calls anything missing; MIRA authority table v9, a new section of five rows; no money rule changed. 8 Dec, later: the PROGRESS TAB RETIRED into Deal Lookup — schema v17 says where its pieces went; `track_progress` and the progress endpoint unchanged. Earlier: a new shipment milestone, LOADED — `5.5_shipments.loaded_at`: the goods are in the container (sea) or with the forwarder (air) but have not sailed, usually before the BL; recorded from the supplier's / forwarder's loading notice or a person: purchasing runbook v17 §11.1, schema v16, MIRA authority table v8 (two rows' wording). 7 Dec, later: the morning VesselFinder feed SWITCHED OFF (no key) — purchasing runbook v16, MIRA authority table v7. 7 Dec: the ETA FOLLOWS THE SHIP: every morning ICAPROC reads each ship's VesselFinder position by IMO and, when it is bound for our port, writes its ETA — purchasing runbook v15 §11.5, schema v15 `5.7_shipment_ais` + `5.5.eta_auto`, MIRA authority table v6 (two rows). Earlier the same day: the Shipments tab folded into DEAL LOOKUP — a deal row's 🚢 line, the opened deal's Shipment section, the 🚢 On the way chip: purchasing runbook v14 §11 and sync runbook v13 §6 name the new screen, MIRA authority table v5 re-checked, no row or rule changed. 5 Dec: SHIPMENTS: purchasing runbook v13 — §11 a shipment's BL, ETA, customs and delivery through `/api/agent/purchasing/shipment`; sync runbook v12 — a BL on Drive with no shipment in ICAPROC is recorded (§5-A), card step 5 follows ICAPROC's ETA; schema v14 — `5.5_shipments`, `5.6_shipment_events`; MIRA authority table v4. 30 Nov: purchasing runbook v12 — §10 goods received through `/api/agent/purchasing/receive`; MIRA authority table v3. 28 Nov: the company rate follows the KlikBCA e-Rate at every 100, rounded up — was 1.5%: schema v13, purchasing runbook v11, MIRA authority table v2 re-checked, no row changed; also 28 Nov: project notes runbook v1 — MANDA's first Basecamp rules: direct lines with references, questions that carry her answer, actions with a name and a date. 26 Nov: MIRA authority table v1 — one page of who decides, a transcription, no new rule. 24 Nov: purchasing runbook v10 — asked to input a document = MIRA creates it, our own PO never goes to the Inbox, new §9 a new supplier. 22 Nov: the INBOX: purchasing runbook v9 — supplier documents go into the Inbox, duplicates checked by one rule, MIRA creates a deal only when asked and links the Inbox copy; sync runbook v11 §11.7 — MIRA files Inbox documents into the Drive order folder; schema v12 — `43.0_inbox_items`. 30 Oct: purchasing sync runbook v10: a file name's date
> is the document's date, else the file's own date; v9: the folder name
> `YYYYMMDD <PI> <PO>, <SEA|AIR>, [items]`, and MIRA renames any folder to it;
> v8 the same day: §11.5, one folder per order and a duplicate check BEFORE
> every Drive upload, with its script `drive_order_folder_v1_2026-10-30.py`. 26 Oct: boot prompts MIRA v3, MANDA
> v5, MAX v8 — an agent never changes its own setup, by any route.)

## The one call that beats this page

```
GET https://icaproc.com/api/agent/onboarding
Header: Authorization: Bearer <access_token>
```

Returns the caller's role, what they may and may not see, the endpoints open to
them, **the current filename of every document below**, and the standing rules.
Generated from `lib/agentDocs.ts`, which the test suite checks against the files
actually present — so it cannot name a pack that does not exist.

An agent should call it at the start of every session and compare what it holds
against what comes back. That is the difference between finding out a pack is
superseded now and finding out after acting on it.

## Current packs

| Pack | Current file | For | Changed |
|---|---|---|---|
| **Schema map** | `ICAPROC-SCHEMA_v17_2026-12-08.md` | every agent, first | v17: no schema change — the Progress tab is gone (folded into Deal Lookup); `track_progress` stays and reads "Tracked by MIRA"; the PIB & OPS alarm is now Deal Lookup's Needs action. v16: `5.5_shipments.loaded_at` — loaded in the container / with the forwarder, not sailed (stage Loaded, sea / air only). v15: `5.7_shipment_ais` (the last VesselFinder reading per shipment, server-written) and `5.5_shipments.eta_auto` (the morning job may move the ETA). v14: two tables, `5.5_shipments` (one row per shipment of a PO: BL, vessel, ETA, customs, delivery; stage derived) and `5.6_shipment_events` (its history, by trigger); the latest ETA becomes the PO's `estimated_delivery_date` by trigger; write through the API only. v13: the morning rate job follows the KlikBCA e-Rate at every 100 (rounded up), not 1.5%. v12: one table, `43.0_inbox_items` (the Inbox; write through the API only). v11: §5 corrected — `9.1_fx_benchmark_rates` rows can be edited by an owner (stamped) and the morning KlikBCA job adds rows (`source`); an owner-role agent is not refused there, only the rule stops it. v10: three tables, all read-only for agents — `9.1_fx_benchmark_rates` (the company rate per currency, a log; owner writes), `9.2_fx_reference_rates` (the bank's morning rates; a scheduled job writes), `10.7_quote_item_flags` (a proposal line waiting on a price or an answer); §5 says which of the three rate tables means what. v9: one new table, `10.6_bom_calcs` (BOM Calculator beta — inputs only, not a proposal); §2 and §9. v8: §5f deal context — `source_channel/source_at/source_contact/received_by` on 4.0 and 5.0; `reason` + one link + note on 4.1 and 5.1 (5.1 refuses `price_check`). v7: §9 is a census of ALL 59 tables — if a name is not in §9 it does not exist; adds §5d money, §5e settings |
| **Purchasing runbook** | `PURCHASING-RUNBOOK_v17_2026-12-08.md` | MIRA / Hermes, buy side | v17: §11.1 a new milestone `loaded_at` — record it from the supplier's / forwarder's loading notice ("the container loaded on Dec 5th") or a person; a loading date is not an ETD; sea and air only; never backfill it on a shipment that already sailed. v16: §11.5 SWITCHED OFF (no VesselFinder key) — `vessel_feed` is `null`, no ETA changes by itself; drop "record the IMO every time" — record it when the document shows it, never chase it. v15: §11.5 the ETA from the ship — VesselFinder every morning by IMO, written only when the ship is bound for our port; record the IMO every time; the read carries `vessel_feed` + `eta_auto`; a person (never MIRA) keeps an ETA by hand. v14: §11's screen is now Deal Lookup (the deal's Shipment section; the 🚢 On the way chip) — the Shipments tab is gone; endpoint and rules unchanged. v13: new §11 a shipment — `GET`/`POST /api/agent/purchasing/shipment` (dry run first, `source` required); what a BL / AWB prints MIRA records herself; a date that happened (BL in hand, arrived, PIB, SPPB, delivered) only from a person or a document stating it; replacing one needs `correct: true` after a person says it is wrong; a BL in the Inbox is recorded with `inbox_item_id` (marked done), a BL sent or found is recorded directly, never sent to the Inbox; never `5.5`/`5.6` by hand, never the PO's `estimated_delivery_date` when it has a shipment; `delivered_at` is not a goods receipt (§10). v12: new §10 goods received — `POST /api/agent/purchasing/receive` (dry run first) books a PO's arrival at the Receive screen's own landed cost, writes the GRN and the status; a person gives the warehouse, the day and how much; MIRA never writes `30.0`/`30.2`, never sets Partially / Fully Received by hand, never states a stock cost; refusals (not an order, nothing outstanding, over-receipt, payments under 90% of the PO) are findings. v11: rule 7 — the company rate follows the e-Rate at every 100 (was 1.5%), so ask the endpoint for every PO. v10: rule 8 sharpened — asked to input / enter / create = create it yourself; OUR OWN PO never goes to the Inbox, it is created on its quote; only a supplier document nobody gave an instruction for goes to the Inbox. New §9 — a new supplier: add it yourself from the supplier's own document after a duplicate check (name, address, code); bank details of an existing supplier, codes and merges stay with Eric. v9: rule 8 + §8 the INBOX — a supplier PI/quote/PO goes to `POST /api/inbox` (`source=agent`), a person saves the deal; create one yourself only when asked, after `GET /api/agent/inbox?doc=` (same / revision / inbox / lookalike), and link the Inbox copy (`POST /api/agent/inbox/:id`). v8: rule 7 corrected — the database does NOT refuse MIRA a write to `9.1` (her login is `owner`); never write it anyway; ask the endpoint for every PO, the company rate can change by itself each morning. v7: rule 7 — a PO takes the COMPANY rate (the rate endpoint answers `source: "benchmark"` first; a saved PO keeps its rate), a payment takes the BANK's rate from the slip, never the PO's (§5). v6: rule 7 — a non-IDR PO is saved WITH its `exchange_rate` (PI / bank rate, else `GET /api/agent/purchasing/rate`); the database refuses it without one (§4). v5: EPSIVO is stock-only → every line is "Stock / restock" (§3). v4: project-only suppliers (ANUGRAH, ESA, JJLAPP, LAPP, PERSADA, SUPREME) and the JEMBO brand → every line is "For a project" (rule 6, §3). v3: rule 6 (record the context, never invent it); §3 Source · Date & time received · Supplier contact · Our contact, "Document No." = supplier's number only, the eight line reasons; §4 a stored quote carries source and reasons to the PO. v2: versioned and moved here; the mechanism behind lines-before-totals; the price-quote exception |
| **Solar design** | `MANDA-SOLAR-DESIGN_v5_2026-10-18.md` | MANDA, engineering | v5: whole vs cut rails decided on TOTAL COST (rails + joints + supports at the customer's prices); a missing price falls back to rail count with a warning; mounting engine v13, system engine v11 (§3.3a). v4: cut rails — a 4850 rail is cut into 2400 / 1200 pieces (≤ 2 per rail line) when that buys fewer rails; mounting engine v12, system engine v10 (§3.3a, §3.5). v3: engine v9 — demand factor, power loss factor, headroom, battery string voltage, cable run, PSH provenance |
| **MANDA boot prompt** | `MANDA-BOOT-PROMPT_v5_2026-10-26.md` | MANDA's whole SOUL.md | v5: never change his own config/.env by any route (file tool, shell, script). v4: written as his whole SOUL.md (v2/v3 were never installed); who he is and is not; open bot → nothing confidential in any chat; spec-sources order; skill copies are caches; ends with writing style v2. v3: boots from `/api/agent/onboarding`, not a hard-coded filename; order of authority; efficiency |
| **MIRA boot prompt** | `MIRA-BOOT-PROMPT_v3_2026-10-26.md` | MIRA's whole SOUL.md | v3: never change her own config/.env by any route (file tool, shell, script). v2: written as her whole SOUL.md (v1 sat in a Drive skill); who she is and is not; owner login, so the rules are the guard; skill copies are caches; Drive via `/opt/hermes/.venv/bin/python3`; exchange-rate and payment-rate rules; never-write list; ends with writing style v2. v1: she had none — boot call, order of authority, never guess a table name, token reuse |
| **MAX boot prompt** | `MAX-BOOT-PROMPT_v8_2026-10-26.md` | MAX's SOUL.md | v8: never change his own config/.env by any route — he appended display settings with `printf >>` on 26 Oct, per Claude's wrong card. v7: the closing style block is writing style v2 (`## How you report`). v6: ends with the shared writing-style block. v5: Drive — the service-account file, the Python that has the Google libraries, the folder ids, read-only except his own 90-OUTPUT folder. v4: drops v3's false claim that the two ICA550-72HMI items differ at Tier-1 (a Tier-1 override is inert). v3: the owner is recognised by his chat (a Hermes per-chat note), not a number; name the exact item; never guess an address; packs are on the shared drive. v2: where his six credentials are (by name) and never printing one; the real Hermes slots. v1: sell_admin, Dolibarr + ICAPROC, the truth table, who may approve what, what never goes in a chat |
| **Purchasing sync runbook** | `PURCHASING-SYNC-RUNBOOK_v14_2026-12-23.md` + script `scripts/drive_order_folder_v1_2026-10-30.py` (Drive: 20-RUNBOOKS) | MIRA | v14 (owner: "most of the documents are in ICABOX, and why is MIRA not checking them first?"): new §12 — for a Purchasing Import ICL order, open its to-do (completed ones too), follow the ICABOX link under `Link Doc. :`, compare with Drive, ICAPROC and the to-do, copy what is missing to Drive through §11.5; a file for several orders is on Drive once; payments still only under §5-A's three conditions; ask Eric only when the document is in none of these places. §1, §3, §4 (check 12), §5, §10 point there. v13: §6 — ICAPROC's shipment answer is in Deal Lookup now; nothing else. v12 (owner: "update MIRA's runbook so she can record BL and ETA"): §1 ICAPROC holds the shipment; §4 check 11 — a BL / AWB on Drive with no shipment in ICAPROC; §5-A record it from the BL (never `bl_in_hand_at` from a file); §6 step 5 `Dikirim` ticked when the BL is on Drive AND ICAPROC holds its shipment, title from ICAPROC's ETA. v11 (owner: "MIRA files to Drive"): §11.7 — Inbox documents that became deals are filed in the order folder with the §11.5 checks (`?to_file=1` gives the md5), recorded with `action: filed`; ICAPROC deletes its copy 30 days later. v10 (owner): a file name's date is the document's date; none shown → the file's own date; never the upload or rename day (§11.1). v9 (owner): §11.6 the folder name `YYYYMMDD <PI> <PO>, <SEA\|AIR>, [items]`; renaming any folder or file to the convention, whoever made it, is §5-A. v8: §11.5 before ANY Drive file or folder — one folder per order (the PI folder; a quote folder never becomes it); `find` searches every folder of the supplier by every written form of PI/PO/invoice and every ICAPROC link; md5 checked BEFORE upload across the supplier's folder; uploads only through the script's `upload`, which refuses a second folder, a file already there, an amount in a name, an overwrite, and reads back; "did you upload X" is answered with a link. From EPSIVO PIO-016 (two folders, Sep–Oct). v7: the accounting folder is for ISL orders only (company PT Indodaya Surya Lestari, or `-ISL-` in the PO); ICL and MBS orders have none. v6: the accounting folder (`0 Pembelian Impor - Accounting ISL`) follows §11 too — a copy is named exactly like its order-folder twin; MIRA renames and fills missing copies there. v5: §11 Drive names (`<n>. <TYPE>_[<CUR>_]<PI>_<YYYY-MM-DD>`) and duplicates (same checksum; revisions and USD/IDR pairs are not duplicates); rename to the convention is §5-A, trash a duplicate is §5-B; the accounting folder's copies are deliberate. v4: do it yourself first — copy a missing document into Drive (add only; never delete, move, overwrite), create a missing card, fix a PI number; tag Enrica only for what needs a person. v3: @mentions Enrica (alone, once per missing item) when a slip, document, payment or tick is missing. v2: run order read-all → write I → D → B → read back; what she does alone (A), asks (B), never (C); ten-step card checklist and Indonesian comment; fixed column ids; nine checks incl. slip names, untracked cards, revised PI. v1: the four places, normalised matching, propose-first |
| **MIRA authority table** | `MIRA-AUTHORITY_v9_2026-12-23.md` | MIRA, and the owner | v9: a new section ICABOX (sync v14 §12) — read, compare and copy to Drive ALONE; PIB, OPS, shared payments and mismatches YES FIRST; change anything in ICABOX or write its link or password anywhere NEVER; the @mention row sends ICL orders to Eric. v8: re-checked against runbook v17 — "loaded" added to two shipment rows (a notice ALONE, a person WHEN ASKED); no row added. v7: re-checked against runbook v16 (feed switched off) — one row's wording; the §11.5 rows apply only when `vessel_feed` is not `null`. v6: two rows for §11.5 — report that the feed replaces an ETA she recorded (ALONE); `eta_auto` and `5.7` NEVER. v5: re-checked against runbook v14 / sync v13 (a screen name only), no row changed. v4: six rows under "ICAPROC — shipments" (runbook v13 §11, sync v12 §5-A) — what a BL prints ALONE; a person's shipment fact WHEN ASKED; a correction WHEN ASKED; dates from a card / Dolibarr / file day / VesselFinder, and PostgREST writes, NEVER; delete YES FIRST. v3: three rows for goods received (runbook v12 §10) — WHEN ASKED through the endpoint, NEVER by hand, refusals YES FIRST. v2: re-checked against runbook v11, no row changed. v1: one page — what MIRA does ALONE, WHEN ASKED, after a YES FIRST, and NEVER, per place (ICAPROC, Drive, Basecamp, Dolibarr, her own setup). **Adds no rule**: every row cites the purchasing runbook (P), the sync runbook (S) or her boot prompt (B), and the source wins. It names the three files it was transcribed from; `npm test` fails when one of them is replaced until this table is checked and re-issued. |
| **Spec sources runbook** | `SPEC-SOURCES-RUNBOOK_v1_2026-10-20.md` | MANDA, and any agent quoting a technical value | v1: the four sources and how to read each (Drive `(DATASHEET ALL)`, `3.0_components.specifications`, icasolar.com and ica.id WordPress APIs); order datasheet → ICAPROC → websites; the check before a result goes out; mismatch report format |
| **Project notes runbook** | `MANDA-PROJECT-NOTES-RUNBOOK_v4_2026-11-28.md` | MANDA, before any Basecamp write or technical review | v4 — the first version in force (v1–v3 were same-day drafts, never briefed). Reconciled with the 12 Basecamp rules MANDA already held (4 in `MEMORY.md`/`USER.md`, 8 only in conversation); where a draft and Eric's own words disagreed, his words won. Every rule is marked [E] Eric's words, [M] her memory or habit, [N] new. Draft then post on Eric's go (a layout-only edit of her own comment excepted); a comment holds facts only — her analysis, doubts, "Not checked" and amounts stay in Telegram; one fact per line with a source tag, legend at the top, by topic, both sides on every line; a question is a yes/no confirmation with her value in it; tags alone on top + one empty line, items as `<ol start=N>`/`<ul>` (Basecamp keeps `start`), "Penawaran:" on its own line, no `☐`; §10 moves her Basecamp entries out of memory (it is full) and leaves one pointer line. One onboarding rule points her here. |
| **Writing style** | `WRITING-STYLE_v2_2026-10-25.md` | every agent's SOUL.md | v2: `## How you report` — result in the first line; job reports as Done (checked) / Needs you / Not done, and why (Indonesian: Selesai (sudah dicek) / Perlu Anda / Belum dikerjakan, dan alasannya); "done" only after a read-back; say how sure; one message per result; group chats: answer only when tagged. v1: ASD-STE100-style English (≤20/25-word sentences, active voice, one meaning per word, ≤3-noun strings), plain standard Indonesian (KBBI, EYD Edisi V); reply in the asker's language |
| **Agent platform** | `AGENT-PLATFORM_v3_2026-09-07.md` | the owner and me | v3: onboarding endpoint and the enforced registry |

## What each agent loads

**Any agent, before its first query:** `GET /api/agent/onboarding`, then the
schema map. It is the difference between reading `3.0_components` and reading
an abandoned table with a fifth of the rows.

**MANDA (Project Engineer):** schema map → solar design pack → spec sources runbook. Her config
carries the boot prompt. She calls `/api/agent/design/*` rather than running an
engine of her own.

**MIRA (owner role, buy and sell side):** schema map → purchasing runbook →
purchasing sync runbook. Her config carries her own boot prompt. Tier prices come from
`/api/agent/prices`, never from a table read.

**MAX (sell_admin, sell side — the sales team's agent):** schema map. His
config carries his boot prompt, which holds the Dolibarr-vs-ICAPROC truth table
and his approval rules. Prices from `/api/agent/prices`; Dolibarr orders reach
ICAPROC only through `/api/agent/sales/mirror` and `/api/agent/sales/stock`.

**Hermes (buy side):** schema map → purchasing runbook.

A boot prompt is not a pack: an agent never reads the other agent's. It is the
text that goes into that agent's system prompt, kept here and versioned so the
deployed copy can be compared against it. A prompt that only exists in this
folder is not doing anything — MANDA's v2 sat here unread from 2026-09-06 to
2026-09-20 while her container ran a single sentence pointing at a filename
that did not exist.

## The versioning rule (owner's, 2026-09-06)

Filenames carry `_v<N>_YYYY-MM-DD` so the Drive copy can be compared to this
one without opening it. When a pack changes:

1. **Rename** to the new version and date — do not leave the old file beside
   it. Git history holds the previous versions; two files in the folder means
   two answers to the same question, which is the failure this whole set of
   documents exists to prevent.
2. **Update the row above**, including what changed, in one line.
3. **Update `lib/agentDocs.ts`.** `npm test` fails if a named file is missing,
   if this index does not mention it, or if a superseded copy is still sitting
   in the folder. The rule is enforced, not remembered.
4. **Bump the "Last updated" line** at the top.
5. **Re-upload to Drive**, and delete the superseded file there too.

A pack is a TRANSCRIPTION of code (`CLAUDE.md`), so the thread that changes the
code regenerates the pack in the same commit. A stale pack is worse than none:
an agent will follow it confidently.

## The Google Drive layout (owner's shared drive, 2026-09-07)

```
ICAPROC AI AGENTS
├── 00-READ-FIRST/     INDEX.md, alone
├── 10-PACKS/          the packs above, filenames verbatim
├── 20-RUNBOOKS/       per-flow procedures (purchasing today; sell side when the RPCs land)
└── 90-OUTPUT/         created by MANDA/ · created by MIRA/ · one folder per agent
```

Three rules, and the third is the one that decays quietly if it slips:

1. **Filenames must match this repository character for character.** The index
   is a pointer; a pointer to a name nothing has is worse than no index,
   because an agent that cannot find its pack improvises instead of stopping.
   (Hyphens were stripped on the first upload — `ICAPROCSCHEMA_v3_20260906.md`
   — which breaks every prompt that names the file.)
2. **Permissions follow the direction of authority.** Every agent is a *Viewer*
   on `00`, `10` and `20`, and a *Contributor* only on its own folder under
   `90`. An agent that can write to `10-PACKS` will eventually leave an edit
   beside the pack, and nobody will know which is which.
3. **No archive folder in this drive.** Git holds every previous version. An
   archive here recreates the exact problem the versioning rule solves.

### What belongs in `90-OUTPUT`, and what it is not

Agents write notes to themselves — what they learned, what surprised them, how
they got something to work. Keep them. They are how a wrong belief gets caught.

But they are **field notes, not packs**, and the difference is which way the
authority runs. A pack is written from the shipping code downward: read the
component, the trigger, the enum, then write the rule; the code wins every
disagreement. Notes are written from experience upward, and they record an
agent's mistakes with exactly the same confidence as its successes.

The case that settled it (2026-09-07): an agent independently derived the
"never state a total, the trigger doubles it" rule from a real incident. The
remedy was safe, the mechanism was wrong (it blamed a later `document_url`
edit; the damage happens at insert), and the rule as written would have left
every price quote with no total at all — `4.0_price_quotes` has no such
trigger. The correct rule had been rule #1 of the purchasing runbook since
2026-08-29, in a file that agent had never been given.

So: notes go in `90`, and anything worth relying on gets read against the code
and promoted into `10` or `20` by the thread that verifies it.
