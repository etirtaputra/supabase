-- ICAPROC — Stop the same quote, PO or payment from being entered twice (2026-12-11)
--
-- Owner, 2026-12-11: "ideally if an item is already entered before it should
-- say this is already entered when, and entering might create duplicate …
-- especially there's multiple avenues for entry, MIRA through Telegram / MIRA
-- through ICAPROC / Through Upload Document on Inbox ICAPROC." → "Build it".
--
-- The app already warns on the Inbox review page (lib/inboxDuplicates). MIRA
-- also writes to these tables directly, so the same check now sits in the
-- database: every way in meets it.
--
--   * entered_at / entered_by on 4.0, 5.0 and 6.0: when, and by whom, a row
--     was entered. Old rows get their best known date (see 2.); entered_by
--     stays empty for them (received_by on 4.0 / 5.0 still says who got it).
--   * A BEFORE INSERT check refuses a likely duplicate with SQLSTATE PT409
--     (HTTP 409 through the Data API). The message starts "DUPLICATE:" and
--     names the row already there, when it was entered and by whom.
--   * dup_reason: a PERSON can still save it, with a reason (it is kept on the
--     row). MIRA cannot: an agent's duplicate goes to a person in the Inbox.
--
-- The rules (checked against all rows in prod on 2026-12-11: no row in the
-- data today breaks them, so nothing entered so far would have been stopped):
--   quote   — same supplier, same currency, totals within 0.5 %, and the same
--             quote number (ignoring spaces / - _ . /) or the same quote date.
--             Quotes it replaces, and Replaced quotes, do not count.
--             Checked again when a quote's total is first filled in.
--   PO      — same supplier and the same PO number (ignoring spaces / - _ . /),
--             or the same PI number on a PO for ANOTHER quote. A split or a
--             replacement of a PO (same quote) is not a duplicate. Replaced and
--             Cancelled POs do not count.
--   payment — same PO, a principal payment (down / balance / additional
--             balance / overpayment credit), same currency, same amount, same
--             payment date. Fees and taxes are not checked: they repeat.
--
-- Apply BEFORE the code that uses it goes live. Safe to run twice.

-- ── 1. Columns ──────────────────────────────────────────────────────────────
ALTER TABLE public."4.0_price_quotes"
  ADD COLUMN IF NOT EXISTS entered_at timestamptz,
  ADD COLUMN IF NOT EXISTS entered_by text,
  ADD COLUMN IF NOT EXISTS dup_reason text;
ALTER TABLE public."5.0_purchases"
  ADD COLUMN IF NOT EXISTS entered_at timestamptz,
  ADD COLUMN IF NOT EXISTS entered_by text,
  ADD COLUMN IF NOT EXISTS dup_reason text;
ALTER TABLE public."6.0_po_costs"
  ADD COLUMN IF NOT EXISTS entered_at timestamptz,
  ADD COLUMN IF NOT EXISTS entered_by text,
  ADD COLUMN IF NOT EXISTS dup_reason text;

COMMENT ON COLUMN public."4.0_price_quotes".entered_at IS 'When this quote was entered in ICAPROC (old rows: first line written, else source time, else quote date).';
COMMENT ON COLUMN public."4.0_price_quotes".entered_by IS 'Sign-in email of who entered it (empty for rows entered before 2026-12-11).';
COMMENT ON COLUMN public."4.0_price_quotes".dup_reason IS 'Why a person saved it although it looked like a duplicate.';
COMMENT ON COLUMN public."5.0_purchases".entered_at IS 'When this PO was entered in ICAPROC (old rows: first change seen, else PO date).';
COMMENT ON COLUMN public."5.0_purchases".entered_by IS 'Sign-in email of who entered it (empty for rows entered before 2026-12-11).';
COMMENT ON COLUMN public."5.0_purchases".dup_reason IS 'Why a person saved it although it looked like a duplicate.';
COMMENT ON COLUMN public."6.0_po_costs".entered_at IS 'When this payment / cost was entered in ICAPROC (old rows: last change, else payment date).';
COMMENT ON COLUMN public."6.0_po_costs".entered_by IS 'Sign-in email of who entered it (empty for rows entered before 2026-12-11).';
COMMENT ON COLUMN public."6.0_po_costs".dup_reason IS 'Why a person saved it although it looked like a duplicate.';

-- ── 2. Backfill old rows (once) ─────────────────────────────────────────────
-- 5.0 and 6.0 have AFTER triggers (analytics refresh, landed-cost true-up
-- queue). This backfill only stamps a date, so they stay off while it runs.
ALTER TABLE public."5.0_purchases" DISABLE TRIGGER USER;
ALTER TABLE public."6.0_po_costs" DISABLE TRIGGER USER;

UPDATE public."4.0_price_quotes" q
   SET entered_at = coalesce(
         (SELECT min(l.updated_at) FROM public."4.1_price_quote_line_items" l WHERE l.quote_id = q.quote_id),
         q.source_at,
         q.quote_date::timestamptz)
 WHERE q.entered_at IS NULL;

UPDATE public."5.0_purchases" p
   SET entered_at = coalesce(
         least(p.updated_at,
               (SELECT min(l.updated_at) FROM public."5.1_purchase_line_items" l WHERE l.po_id = p.po_id)),
         p.po_date::timestamptz)
 WHERE p.entered_at IS NULL;

UPDATE public."6.0_po_costs" c
   SET entered_at = coalesce(c.updated_at, c.payment_date::timestamptz)
 WHERE c.entered_at IS NULL;

ALTER TABLE public."5.0_purchases" ENABLE TRIGGER USER;
ALTER TABLE public."6.0_po_costs" ENABLE TRIGGER USER;

-- New rows: stamped by the database, not by what the app sends.
ALTER TABLE public."4.0_price_quotes" ALTER COLUMN entered_at SET DEFAULT now();
ALTER TABLE public."5.0_purchases"    ALTER COLUMN entered_at SET DEFAULT now();
ALTER TABLE public."6.0_po_costs"     ALTER COLUMN entered_at SET DEFAULT now();
ALTER TABLE public."4.0_price_quotes" ALTER COLUMN entered_by SET DEFAULT (auth.jwt() ->> 'email');
ALTER TABLE public."5.0_purchases"    ALTER COLUMN entered_by SET DEFAULT (auth.jwt() ->> 'email');
ALTER TABLE public."6.0_po_costs"     ALTER COLUMN entered_by SET DEFAULT (auth.jwt() ->> 'email');

-- ── 3. Helpers ──────────────────────────────────────────────────────────────
-- Same as docNumberKey in lib/docMatch.ts: lower case, no spaces / - _ . \.
CREATE OR REPLACE FUNCTION public.doc_key(t text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT nullif(regexp_replace(lower(btrim(coalesce(t, ''))), '[[:space:]/\\._-]+', '', 'g'), '')
$$;
GRANT EXECUTE ON FUNCTION public.doc_key(text) TO authenticated, service_role;

-- An agent account (MIRA, MANDA) cannot wave a duplicate through.
CREATE OR REPLACE FUNCTION public.is_agent_account() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
     WHERE id = auth.uid() AND upper(btrim(coalesce(display_name, ''))) IN ('MIRA', 'MANDA'))
$$;
REVOKE ALL ON FUNCTION public.is_agent_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_agent_account() TO authenticated, service_role;

-- "entered 3 Dec 2026 by aisyah@…" — the words after a duplicate's label.
CREATE OR REPLACE FUNCTION public.dup_entered_words(at timestamptz, who text) RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT concat_ws(' ',
    CASE WHEN at IS NOT NULL THEN 'entered ' || to_char(at AT TIME ZONE 'Asia/Jakarta', 'FMDD Mon YYYY') END,
    CASE WHEN nullif(btrim(who), '') IS NOT NULL THEN 'by ' || btrim(who) END)
$$;
REVOKE ALL ON FUNCTION public.dup_entered_words(timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dup_entered_words(timestamptz, text) TO authenticated, service_role;

-- A person with a reason may save it anyway; an agent may not.
CREATE OR REPLACE FUNCTION public.dup_waved_through(reason text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT nullif(btrim(coalesce(reason, '')), '') IS NOT NULL AND NOT public.is_agent_account()
$$;
REVOKE ALL ON FUNCTION public.dup_waved_through(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dup_waved_through(text) TO authenticated, service_role;

-- ── 4. Quote check ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_quote_duplicate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hit record;
BEGIN
  IF public.dup_waved_through(NEW.dup_reason) THEN RETURN NEW; END IF;
  IF NEW.supplier_id IS NULL OR NEW.currency IS NULL OR coalesce(NEW.total_value, 0) <= 0
     OR coalesce(NEW.status::text, '') = 'Replaced' THEN
    RETURN NEW;
  END IF;
  SELECT q.quote_id, q.pi_number, q.quote_date, q.currency, q.total_value, q.entered_at,
         coalesce(q.entered_by, q.received_by) AS who, s.supplier_name
    INTO hit
    FROM public."4.0_price_quotes" q
    LEFT JOIN public."2.0_suppliers" s ON s.supplier_id = q.supplier_id
   WHERE q.supplier_id = NEW.supplier_id
     AND q.quote_id <> NEW.quote_id
     AND q.currency = NEW.currency
     AND coalesce(q.status::text, '') <> 'Replaced'
     AND q.quote_id IS DISTINCT FROM NEW.replaces_quote_id
     AND q.replaces_quote_id IS DISTINCT FROM NEW.quote_id
     AND coalesce(q.total_value, 0) > 0
     AND abs(q.total_value - NEW.total_value) <= 0.005 * greatest(q.total_value, NEW.total_value)
     AND ((public.doc_key(q.pi_number) IS NOT NULL AND public.doc_key(q.pi_number) = public.doc_key(NEW.pi_number))
          OR (q.quote_date IS NOT NULL AND q.quote_date = NEW.quote_date))
   ORDER BY q.entered_at DESC NULLS LAST
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = 'PT409',
      MESSAGE = format('DUPLICATE: Already in ICAPROC: quote %s from %s, %s %s, %s. Check before entering it again.',
        coalesce(nullif(btrim(hit.pi_number), ''), 'dated ' || coalesce(hit.quote_date::text, '?')),
        coalesce(hit.supplier_name, 'the same supplier'),
        hit.currency, to_char(hit.total_value, 'FM999G999G999G990D00'),
        coalesce(nullif(public.dup_entered_words(hit.entered_at, hit.who), ''), 'entered earlier')),
      DETAIL = format('existing quote_id %s', hit.quote_id),
      HINT = 'A person can save it anyway with a reason (dup_reason).';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_quote_duplicate() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS quote_duplicate_check ON public."4.0_price_quotes";
CREATE TRIGGER quote_duplicate_check
  BEFORE INSERT ON public."4.0_price_quotes"
  FOR EACH ROW EXECUTE FUNCTION public.check_quote_duplicate();

-- A quote entered first and given its total later is checked when the total
-- is first filled in.
DROP TRIGGER IF EXISTS quote_duplicate_check_total ON public."4.0_price_quotes";
CREATE TRIGGER quote_duplicate_check_total
  BEFORE UPDATE OF total_value ON public."4.0_price_quotes"
  FOR EACH ROW
  WHEN (coalesce(OLD.total_value, 0) <= 0 AND coalesce(NEW.total_value, 0) > 0)
  EXECUTE FUNCTION public.check_quote_duplicate();

-- ── 5. PO check ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_po_duplicate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hit record;
BEGIN
  IF public.dup_waved_through(NEW.dup_reason) THEN RETURN NEW; END IF;
  IF NEW.supplier_id IS NULL OR coalesce(NEW.status::text, '') IN ('Replaced', 'Cancelled') THEN RETURN NEW; END IF;
  IF public.doc_key(NEW.po_number) IS NULL AND public.doc_key(NEW.pi_number) IS NULL THEN RETURN NEW; END IF;
  SELECT p.po_id, p.po_number, p.pi_number, p.po_date, p.entered_at,
         coalesce(p.entered_by, p.received_by) AS who, s.supplier_name,
         (public.doc_key(p.po_number) IS NOT NULL AND public.doc_key(p.po_number) = public.doc_key(NEW.po_number)) AS same_po
    INTO hit
    FROM public."5.0_purchases" p
    LEFT JOIN public."2.0_suppliers" s ON s.supplier_id = p.supplier_id
   WHERE p.supplier_id = NEW.supplier_id
     AND p.po_id <> NEW.po_id
     AND coalesce(p.status::text, '') NOT IN ('Replaced', 'Cancelled')
     AND p.po_id IS DISTINCT FROM NEW.replaces_po_id
     AND p.replaces_po_id IS DISTINCT FROM NEW.po_id
     AND ((public.doc_key(p.po_number) IS NOT NULL AND public.doc_key(p.po_number) = public.doc_key(NEW.po_number))
          OR (public.doc_key(p.pi_number) IS NOT NULL AND public.doc_key(p.pi_number) = public.doc_key(NEW.pi_number)
              AND p.quote_id IS DISTINCT FROM NEW.quote_id))
   ORDER BY 8 DESC, p.entered_at DESC NULLS LAST
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = 'PT409',
      MESSAGE = format('DUPLICATE: Already in ICAPROC: PO %s%s from %s, %s. Check before entering it again.',
        coalesce(nullif(btrim(hit.po_number), ''), '(no number)'),
        CASE WHEN hit.same_po THEN '' ELSE format(' for PI %s', hit.pi_number) END,
        coalesce(hit.supplier_name, 'the same supplier'),
        coalesce(nullif(public.dup_entered_words(hit.entered_at, hit.who), ''), 'entered earlier')),
      DETAIL = format('existing po_id %s', hit.po_id),
      HINT = 'A person can save it anyway with a reason (dup_reason).';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_po_duplicate() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS po_duplicate_check ON public."5.0_purchases";
CREATE TRIGGER po_duplicate_check
  BEFORE INSERT ON public."5.0_purchases"
  FOR EACH ROW EXECUTE FUNCTION public.check_po_duplicate();

-- ── 6. Payment check ────────────────────────────────────────────────────────
-- Same list as PRINCIPAL_CATS in constants/costCategories.ts.
CREATE OR REPLACE FUNCTION public.check_payment_duplicate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hit record;
BEGIN
  IF public.dup_waved_through(NEW.dup_reason) THEN RETURN NEW; END IF;
  IF NEW.po_id IS NULL OR NEW.amount IS NULL OR NEW.payment_date IS NULL
     OR NEW.cost_category NOT IN ('down_payment', 'balance_payment', 'additional_balance_payment', 'overpayment_credit') THEN
    RETURN NEW;
  END IF;
  SELECT c.cost_id, c.cost_category, c.amount, c.currency, c.payment_date, c.entered_at, c.entered_by,
         p.po_number
    INTO hit
    FROM public."6.0_po_costs" c
    LEFT JOIN public."5.0_purchases" p ON p.po_id = c.po_id
   WHERE c.po_id = NEW.po_id
     AND c.cost_id <> NEW.cost_id
     AND c.cost_category = NEW.cost_category
     AND c.currency IS NOT DISTINCT FROM NEW.currency
     AND c.amount = NEW.amount
     AND c.payment_date = NEW.payment_date
   ORDER BY c.entered_at DESC NULLS LAST
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = 'PT409',
      MESSAGE = format('DUPLICATE: Already in ICAPROC: %s of %s %s on PO %s, paid %s, %s. Check before entering it again.',
        replace(hit.cost_category, '_', ' '), hit.currency, to_char(hit.amount, 'FM999G999G999G990D00'),
        coalesce(hit.po_number, '?'), to_char(hit.payment_date, 'FMDD Mon YYYY'),
        coalesce(nullif(public.dup_entered_words(hit.entered_at, hit.entered_by), ''), 'entered earlier')),
      DETAIL = format('existing cost_id %s', hit.cost_id),
      HINT = 'A person can save it anyway with a reason (dup_reason).';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.check_payment_duplicate() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS payment_duplicate_check ON public."6.0_po_costs";
CREATE TRIGGER payment_duplicate_check
  BEFORE INSERT ON public."6.0_po_costs"
  FOR EACH ROW EXECUTE FUNCTION public.check_payment_duplicate();

-- ── 7. Lookups ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS price_quotes_supplier_total ON public."4.0_price_quotes" (supplier_id, currency, total_value);
CREATE INDEX IF NOT EXISTS po_costs_po_category ON public."6.0_po_costs" (po_id, cost_category, payment_date);
