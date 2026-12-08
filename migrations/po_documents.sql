-- ─────────────────────────────────────────────────────────────────────────────
-- CI and PL received — the two shipping documents ICAPROC did not know about
-- (2026-12-08)
--
-- Owner: "create a milestone progress … including the Documents like PL, CI,
-- BL … into one cohesive milestone progress" on every deal in Deal Lookup
-- (lib/dealJourney.ts). Every other step of that strip is read off data that
-- already exists — payments, the PO's dates, the shipment (whose doc_number IS
-- the BL / AWB). The Commercial Invoice and the Packing List were the only two
-- facts nothing held: they arrive as files in the deal's Drive folder, and the
-- database never heard of them.
--
-- Stored the way the Progress board stores its two paperwork ticks
-- (migrations/po_progress_board.sql): a timestamp, so the strip can say WHEN,
-- and a mis-tick is undone by nulling one column. Ticked by a person on the
-- opened deal in Deal Lookup.
--
-- No new table, so no new GRANT (5.0_purchases keeps its grants).
-- ─────────────────────────────────────────────────────────────────────────────

alter table public."5.0_purchases"
  add column if not exists ci_received_at timestamptz,
  add column if not exists pl_received_at timestamptz;

comment on column public."5.0_purchases".ci_received_at is
  'Commercial Invoice received (Deal Lookup journey, lib/dealJourney.ts). Stored because nothing else in ICAPROC knows it.';
comment on column public."5.0_purchases".pl_received_at is
  'Packing List received (Deal Lookup journey, lib/dealJourney.ts). Stored because nothing else in ICAPROC knows it.';
