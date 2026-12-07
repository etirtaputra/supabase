-- ─────────────────────────────────────────────────────────────────────────────
-- The ETA follows the ship (2026-12-07)
--
-- Owner: "make the ETA update automatically from VesselFinder." Every morning
-- /api/cron/vessel-eta asks VesselFinder's API where each tracked vessel is
-- (one call, every IMO on the water) and, when the ship is bound for OUR port
-- of discharge, writes the ETA it broadcasts into 5.5_shipments.eta — so the
-- history (5.6, by trigger, as "VesselFinder (automatic)"), the deal's line
-- and the PO's estimated_delivery_date (trigger) all follow.
--
-- 5.7_shipment_ais keeps the LAST reading per shipment — where the ship said
-- it was going, its ETA, when it was seen, and what the feed did with it —
-- so the screen can say "heading to Singapore (transshipment?) — ETA not
-- changed" without writing a history line every morning. Written only by the
-- server (service role); people read it.
--
-- 5.5_shipments.eta_auto: the ETA may be moved by the feed. On by default; a
-- person turns it off on a shipment whose forwarder's ETA is better than the
-- ship's own (a transshipment the ship's AIS does not know about).
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public."5.5_shipments"
  ADD COLUMN IF NOT EXISTS eta_auto boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public."5.5_shipments".eta_auto IS
  'true = the daily VesselFinder job may move this shipment''s ETA (sea, IMO known, ship bound for our port). Off when a person keeps the ETA by hand.';

CREATE TABLE IF NOT EXISTS public."5.7_shipment_ais" (
  shipment_id   uuid PRIMARY KEY REFERENCES public."5.5_shipments"(shipment_id) ON DELETE CASCADE,
  checked_at    timestamptz NOT NULL DEFAULT now(),  -- when we asked
  imo           text,
  vessel_name   text,         -- as the ship broadcasts it
  destination   text,         -- free text the crew typed (e.g. "ID JKT")
  locode        text,         -- VesselFinder's UN/LOCODE for it (e.g. IDTPP)
  eta           timestamptz,  -- the ETA the ship broadcasts (UTC)
  position_at   timestamptz,  -- when the ship was last seen
  lat           numeric,
  lon           numeric,
  speed         numeric,      -- knots
  applied       boolean NOT NULL DEFAULT false,  -- did this reading move 5.5.eta
  note          text          -- what the feed did, in English (lib/vesselFeed.ts)
);
COMMENT ON TABLE public."5.7_shipment_ais" IS
  'The last VesselFinder reading per shipment (lib/vesselFeed.ts, /api/cron/vessel-eta). Server-written; read by the buy side.';

ALTER TABLE public."5.7_shipment_ais" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipment ais read" ON public."5.7_shipment_ais";
CREATE POLICY "shipment ais read" ON public."5.7_shipment_ais"
  FOR SELECT TO authenticated USING (public.can_read_buy_side());

-- New tables carry their own grants (Supabase, from 2026-10-30). anon: none.
-- People only read; the server writes (service role).
GRANT SELECT ON public."5.7_shipment_ais" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."5.7_shipment_ais" TO service_role;
