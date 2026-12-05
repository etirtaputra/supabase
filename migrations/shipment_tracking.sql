-- ICAPROC — import shipment tracking (2026-12-05)
--
-- Owner, 2026-12-05: *"for the import processes, we need to input when we
-- received the BL, tracking vessel finder when the ship will arrive, etc. so
-- the progress of the shipment is more detail and better tracking, so the
-- tracking can be show like DHL tracking or FedEx tracking."*
-- Decided with the owner: the ETA is typed (or read from the BL by the Inbox)
-- with a one-click VesselFinder link per vessel; an automatic VesselFinder
-- feed comes later, once there is an API account. The BL is read by the
-- Inbox and proposed as a shipment on its PO; a person confirms.
--
-- 5.5_shipments — one row per shipment lot of a PO (a PO can ship in two
-- lots, or part by air). The milestones are DATES on the row; the stage a
-- shipment is at (booked → departed → arrived → cleared → delivered) is
-- DERIVED from them in lib/shipments.ts and declared as lifecycle
-- `shipment` in lib/lifecycles.ts. Nothing stores a stage that a date could
-- contradict.
--
-- 5.6_shipment_events — the tracking history, as a courier shows it. A
-- trigger writes one row for every tracked field that changes, whoever wrote
-- it (a screen, MIRA, a hand-run UPDATE): "ETA 10 Dec → 14 Dec, by …". People
-- add their own notes ("forwarder: vessel delayed at Ningbo"); nobody edits
-- or deletes history.
--
-- The PO's estimated_delivery_date FOLLOWS the shipment ETA (the latest ETA
-- among its shipments), so every reader that already uses it — the in-transit
-- capital on the Dashboard, "Incoming" on Products, Ask, catalogue signals —
-- gets the vessel's ETA without a code change. That is a trigger: the app is
-- not the only writer of that column any more (HANDOFF §1 "THERE ARE TRIGGERS").
--
-- Who: the buy side, as for every supplier document — can_read_buy_side()
-- reads, can_write_buy_side() writes.

CREATE TABLE IF NOT EXISTS public."5.5_shipments" (
  shipment_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id            uuid NOT NULL REFERENCES public."5.0_purchases"(po_id) ON DELETE CASCADE,
  mode             text NOT NULL DEFAULT 'sea',
  carrier          text,            -- shipping line / airline / courier
  forwarder        text,
  -- The transport document: BL (sea), AWB (air), the courier's tracking number.
  doc_number       text,
  doc_date         date,            -- BL "shipped on board" date / AWB date
  bl_type          text,            -- original | telex | seaway (sea only)
  bl_in_hand_at    date,            -- original BL received / telex release confirmed
  vessel           text,            -- vessel name (sea) or flight number (air)
  vessel_imo       text,            -- 7 digits; makes the VesselFinder link exact
  voyage           text,
  containers       text[] NOT NULL DEFAULT '{}',
  port_loading     text,
  port_discharge   text,
  -- The trip
  etd              date,
  atd              date,
  eta              date,            -- the LATEST estimate; earlier ones are in 5.6
  ata              date,
  -- After arrival (Indonesia): DO from the shipping line, PIB, the customs
  -- lane, SPPB (release), free time before demurrage, delivered.
  do_at            date,
  pib_at           date,
  lane             text,            -- green | yellow | red (jalur hijau / kuning / merah)
  sppb_at          date,
  free_time_until  date,
  delivered_at     date,
  note             text,
  inbox_item_id    uuid REFERENCES public."43.0_inbox_items"(item_id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by_email text DEFAULT (auth.jwt() ->> 'email'),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by_email text,
  CONSTRAINT shipment_mode_valid CHECK (mode IN ('sea', 'air', 'courier', 'land')),
  CONSTRAINT shipment_bl_type_valid CHECK (bl_type IS NULL OR bl_type IN ('original', 'telex', 'seaway')),
  CONSTRAINT shipment_lane_valid CHECK (lane IS NULL OR lane IN ('green', 'yellow', 'red')),
  CONSTRAINT shipment_imo_valid CHECK (vessel_imo IS NULL OR vessel_imo ~ '^[0-9]{7}$')
);

COMMENT ON TABLE public."5.5_shipments" IS
  'Import shipment tracking: one row per shipment lot of a PO. Milestones are dates; the stage is derived (lifecycle shipment, lib/shipments.ts). Every change is logged to 5.6_shipment_events by trigger; the latest ETA is copied to 5.0_purchases.estimated_delivery_date by trigger.';

CREATE INDEX IF NOT EXISTS shipments_po ON public."5.5_shipments" (po_id);

CREATE TABLE IF NOT EXISTS public."5.6_shipment_events" (
  event_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public."5.5_shipments"(shipment_id) ON DELETE CASCADE,
  at          timestamptz NOT NULL DEFAULT now(),
  field       text NOT NULL,        -- a 5.5 column, or 'note'
  old_value   text,
  new_value   text,
  note        text,
  by_email    text DEFAULT (auth.jwt() ->> 'email'),
  CONSTRAINT shipment_event_note CHECK (field <> 'note' OR note IS NOT NULL)
);

COMMENT ON TABLE public."5.6_shipment_events" IS
  'Shipment tracking history: one row per tracked field change (written by trigger log_shipment_change) or a person''s note. Append-only.';

CREATE INDEX IF NOT EXISTS shipment_events_shipment ON public."5.6_shipment_events" (shipment_id, at);

-- ── Stamp who and when ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.stamp_shipment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by_email := coalesce(auth.jwt() ->> 'email', NEW.updated_by_email);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS stamp_shipment ON public."5.5_shipments";
CREATE TRIGGER stamp_shipment BEFORE UPDATE ON public."5.5_shipments"
  FOR EACH ROW EXECUTE FUNCTION public.stamp_shipment();

-- ── The history: one event per tracked field that changed ────────────────────
CREATE OR REPLACE FUNCTION public.log_shipment_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f text;
  o jsonb := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  n jsonb := to_jsonb(NEW);
  who text := coalesce(auth.jwt() ->> 'email', NEW.updated_by_email, NEW.created_by_email);
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'mode', 'carrier', 'forwarder', 'doc_number', 'doc_date', 'bl_type', 'bl_in_hand_at',
    'vessel', 'vessel_imo', 'voyage', 'containers', 'port_loading', 'port_discharge',
    'etd', 'atd', 'eta', 'ata', 'do_at', 'pib_at', 'lane', 'sppb_at', 'free_time_until', 'delivered_at'
  ] LOOP
    -- An empty container list on a new shipment is not news.
    IF TG_OP = 'INSERT' AND (n -> f IS NULL OR n -> f = 'null'::jsonb OR n -> f = '[]'::jsonb) THEN CONTINUE; END IF;
    IF (o -> f) IS DISTINCT FROM (n -> f) THEN
      INSERT INTO public."5.6_shipment_events" (shipment_id, field, old_value, new_value, by_email)
      VALUES (NEW.shipment_id, f,
              CASE WHEN o -> f IS NULL OR o -> f = 'null'::jsonb THEN NULL
                   WHEN jsonb_typeof(o -> f) = 'array' THEN array_to_string(ARRAY(SELECT jsonb_array_elements_text(o -> f)), ', ')
                   ELSE o ->> f END,
              CASE WHEN n -> f = 'null'::jsonb THEN NULL
                   WHEN jsonb_typeof(n -> f) = 'array' THEN array_to_string(ARRAY(SELECT jsonb_array_elements_text(n -> f)), ', ')
                   ELSE n ->> f END,
              who);
    END IF;
  END LOOP;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public."5.6_shipment_events" (shipment_id, field, by_email, at)
    VALUES (NEW.shipment_id, 'created', who, NEW.created_at - interval '1 millisecond');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS log_shipment_change ON public."5.5_shipments";
CREATE TRIGGER log_shipment_change AFTER INSERT OR UPDATE ON public."5.5_shipments"
  FOR EACH ROW EXECUTE FUNCTION public.log_shipment_change();

-- ── The PO's estimated delivery follows the shipment ETA ─────────────────────
-- The latest ETA among the PO's shipments; a PO whose shipments carry no ETA
-- keeps whatever was typed on it.
CREATE OR REPLACE FUNCTION public.shipment_eta_to_po() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  pid uuid;
  latest date;
BEGIN
  FOREACH pid IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.po_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.po_id END
  ] LOOP
    CONTINUE WHEN pid IS NULL;
    SELECT max(eta) INTO latest FROM public."5.5_shipments" WHERE po_id = pid;
    IF latest IS NOT NULL THEN
      UPDATE public."5.0_purchases" SET estimated_delivery_date = latest
       WHERE po_id = pid AND estimated_delivery_date IS DISTINCT FROM latest;
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS shipment_eta_to_po ON public."5.5_shipments";
CREATE TRIGGER shipment_eta_to_po AFTER INSERT OR DELETE OR UPDATE OF eta, po_id ON public."5.5_shipments"
  FOR EACH ROW EXECUTE FUNCTION public.shipment_eta_to_po();

-- ── Access ───────────────────────────────────────────────────────────────────
ALTER TABLE public."5.5_shipments" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipments read" ON public."5.5_shipments";
CREATE POLICY "shipments read" ON public."5.5_shipments"
  FOR SELECT TO authenticated USING (public.can_read_buy_side());
DROP POLICY IF EXISTS "shipments add" ON public."5.5_shipments";
CREATE POLICY "shipments add" ON public."5.5_shipments"
  FOR INSERT TO authenticated WITH CHECK (public.can_write_buy_side());
DROP POLICY IF EXISTS "shipments update" ON public."5.5_shipments";
CREATE POLICY "shipments update" ON public."5.5_shipments"
  FOR UPDATE TO authenticated USING (public.can_write_buy_side()) WITH CHECK (public.can_write_buy_side());
DROP POLICY IF EXISTS "shipments delete" ON public."5.5_shipments";
CREATE POLICY "shipments delete" ON public."5.5_shipments"
  FOR DELETE TO authenticated USING (public.can_write_buy_side());

ALTER TABLE public."5.6_shipment_events" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipment events read" ON public."5.6_shipment_events";
CREATE POLICY "shipment events read" ON public."5.6_shipment_events"
  FOR SELECT TO authenticated USING (public.can_read_buy_side());
-- People add notes only; field changes are written by the trigger.
DROP POLICY IF EXISTS "shipment events note" ON public."5.6_shipment_events";
CREATE POLICY "shipment events note" ON public."5.6_shipment_events"
  FOR INSERT TO authenticated WITH CHECK (public.can_write_buy_side() AND field = 'note');

-- New tables carry their own grants (Supabase, from 2026-10-30). anon: none.
GRANT SELECT, INSERT, UPDATE, DELETE ON public."5.5_shipments" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."5.5_shipments" TO service_role;
GRANT SELECT, INSERT ON public."5.6_shipment_events" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."5.6_shipment_events" TO service_role;
