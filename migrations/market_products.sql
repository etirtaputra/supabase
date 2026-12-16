-- ICAPROC — Competitor models with their own tech specs (2026-12-16)
--
-- Owner, 2026-12-16: "we need a way to input Market Intel or competitor's
-- prices and tech specification comparison easier … UPS, Batteries … build an
-- internal tech spec against the competitors and prices" — then, asked whether
-- to add a competitor models table and link price entries to it: "Add the table".
--
--   * 7.1_market_products — one row per competitor MODEL (brand, model, series,
--     category, the same specifications JSON shape our own items use in
--     3.0_components, so Tech Specs compares and scores both in one table).
--   * 7.0_competitor_prices.market_product_id — a price seen in the market
--     (a Tokopedia or Shopee listing, a website, a tender) points at the model
--     it is for. Old rows keep component_id and stay as they are.
--   * A competitor model is entered once: the same brand + model (ignoring
--     case, spaces, - _ . /) in one category is refused with SQLSTATE PT409,
--     message "DUPLICATE: …", the way 4.0 / 5.0 / 6.0 refuse a repeat.
--
-- Who sees it: the buy side and the catalogue editors (the /specs roles).
-- Sales and engineers do not: our own UPS specs carry vendor names, and the
-- owner's rule is that Sales never see supplier names.
--
-- Nothing is deleted or rewritten. Safe to run twice.

-- ── 1. Competitor models ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."7.1_market_products" (
  market_product_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category          public.product_category NOT NULL,
  brand             text NOT NULL CHECK (btrim(brand) <> ''),
  model             text NOT NULL CHECK (btrim(model) <> ''),
  series            text,
  description       text,
  specifications    jsonb NOT NULL DEFAULT '{}'::jsonb,
  datasheet_url     text,
  product_url       text,
  notes             text,
  entered_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  archived_at       timestamptz,
  archived_by_email text
);

COMMENT ON TABLE public."7.1_market_products" IS
  'Competitor models (not ours): brand, model, series and tech specs in the same JSON shape as 3.0_components.specifications. Prices seen in the market live in 7.0_competitor_prices.market_product_id.';
COMMENT ON COLUMN public."7.1_market_products".product_url IS 'Main listing or product page (Tokopedia, Shopee, brand site).';
COMMENT ON COLUMN public."7.1_market_products".entered_by IS 'Sign-in email of who entered it.';
COMMENT ON COLUMN public."7.1_market_products".archived_at IS 'Set when the model is no longer tracked; history keeps it.';

-- The key used for "is this model already entered?" — case and punctuation free.
CREATE OR REPLACE FUNCTION public.market_model_key(b text, m text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(regexp_replace(coalesce(b, ''), '[\s\-_./]+', '', 'g'))
      || '|' || lower(regexp_replace(coalesce(m, ''), '[\s\-_./]+', '', 'g'));
$$;

CREATE INDEX IF NOT EXISTS market_products_category_idx
  ON public."7.1_market_products" (category) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS market_products_key_idx
  ON public."7.1_market_products" (category, public.market_model_key(brand, model));

-- ── 2. One row per model: refuse a repeat with a message a person can act on ─
CREATE OR REPLACE FUNCTION public.market_products_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE hit record;
BEGIN
  NEW.updated_at := now();
  IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
  SELECT market_product_id, brand, model, created_at, entered_by INTO hit
    FROM public."7.1_market_products"
   WHERE category = NEW.category
     AND archived_at IS NULL
     AND market_product_id <> NEW.market_product_id
     AND public.market_model_key(brand, model) = public.market_model_key(NEW.brand, NEW.model)
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409',
      MESSAGE = format('DUPLICATE: %s %s is already entered (%s%s). Add the price to that model instead.',
        hit.brand, hit.model, to_char(hit.created_at AT TIME ZONE 'Asia/Jakarta', 'DD Mon YYYY'),
        CASE WHEN hit.entered_by IS NULL THEN '' ELSE ' by ' || hit.entered_by END),
      DETAIL = hit.market_product_id::text;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS market_products_guard ON public."7.1_market_products";
CREATE TRIGGER market_products_guard
  BEFORE INSERT OR UPDATE ON public."7.1_market_products"
  FOR EACH ROW EXECUTE FUNCTION public.market_products_guard();

-- ── 3. Access ────────────────────────────────────────────────────────────────
ALTER TABLE public."7.1_market_products" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "buy side and catalogue read" ON public."7.1_market_products";
CREATE POLICY "buy side and catalogue read" ON public."7.1_market_products"
  FOR SELECT TO authenticated
  USING (public.can_read_buy_side() OR public.can_edit_catalog());

DROP POLICY IF EXISTS "catalogue write" ON public."7.1_market_products";
CREATE POLICY "catalogue write" ON public."7.1_market_products"
  FOR ALL TO authenticated
  USING (public.can_edit_catalog() OR public.can_write_buy_side())
  WITH CHECK (public.can_edit_catalog() OR public.can_write_buy_side());

GRANT SELECT, INSERT, UPDATE, DELETE ON public."7.1_market_products" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."7.1_market_products" TO service_role;

-- ── 4. Prices point at the model they are for ───────────────────────────────
ALTER TABLE public."7.0_competitor_prices"
  ADD COLUMN IF NOT EXISTS market_product_id uuid
    REFERENCES public."7.1_market_products"(market_product_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS entered_by text;

COMMENT ON COLUMN public."7.0_competitor_prices".market_product_id IS
  'The competitor model this price is for (7.1_market_products). component_id stays for prices of our own items.';
COMMENT ON COLUMN public."7.0_competitor_prices".source_type IS
  'Where the price was seen: tokopedia, shopee, website, supplier_quote, tender, customer, other (free text; the app offers these).';

CREATE INDEX IF NOT EXISTS competitor_prices_market_product_idx
  ON public."7.0_competitor_prices" (market_product_id);

-- Catalogue editors may enter market prices too (the Tech Specs screen).
DROP POLICY IF EXISTS "catalogue write market prices" ON public."7.0_competitor_prices";
CREATE POLICY "catalogue write market prices" ON public."7.0_competitor_prices"
  FOR ALL TO authenticated
  USING (public.can_edit_catalog())
  WITH CHECK (public.can_edit_catalog());
