-- ─────────────────────────────────────────────────────────────────────────────
-- LOADED — the goods are in the container, the ship has not sailed (2026-12-08)
--
-- Owner: "before BL received we need a milestone where the items already
-- loaded on container but not shipped yet." The case that asked for it:
-- PIO-2026016 and PIO-2026021, consolidated into one container — the supplier
-- wrote "The container loaded on Dec 5th, we will update you about the ETD",
-- the forwarder's ETD (10 Dec) was still pending, and no BL exists until the
-- ship sails. Until now a shipment went straight from "Booked" (nothing
-- happened yet) to "Departed", so ten days of real progress had nowhere to go.
--
-- `loaded_at` is a date that HAPPENED (like atd): the day the goods were
-- stuffed into the container by sea, or handed to the forwarder by air.
-- The stage `loaded` is DERIVED from it (lib/shipments.ts stageOf, lifecycle
-- `shipment` in lib/lifecycles.ts) — never stored. Courier and overland skip
-- it: there, picking the goods up IS the departure.
--
-- The history trigger learns the new field, so "Loaded 5 Dec" is logged by
-- whoever set it, like every other milestone. No new table → no new GRANT.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public."5.5_shipments" ADD COLUMN IF NOT EXISTS loaded_at date;
COMMENT ON COLUMN public."5.5_shipments".loaded_at IS
  'Loaded: goods in the container (sea) / with the forwarder (air), not sailed yet. Before the BL exists. Stage `loaded` (lib/shipments.ts).';

CREATE OR REPLACE FUNCTION public.log_shipment_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  f text;
  o jsonb := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  n jsonb := to_jsonb(NEW);
  who text := coalesce(auth.jwt() ->> 'email', NEW.updated_by_email, NEW.created_by_email);
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'mode', 'carrier', 'forwarder', 'doc_number', 'doc_date', 'bl_type', 'bl_in_hand_at',
    'vessel', 'vessel_imo', 'voyage', 'containers', 'port_loading', 'port_discharge',
    'etd', 'loaded_at', 'atd', 'eta', 'ata', 'do_at', 'pib_at', 'lane', 'sppb_at', 'free_time_until', 'delivered_at'
  ] LOOP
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
END $function$;
