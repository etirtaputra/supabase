-- ICAPROC — Inbox: send a quote or PO to MIRA, review her draft, save (2026-12-10)
--
-- Owner, 2026-12-10: "Build a Document Import module … It turns a supplier
-- quote or a PO into an ICAPROC draft, using my Hermes agent Mira through her
-- API" → "Add to Inbox". A document sent to MIRA is an ordinary Inbox row with
-- `reader = 'mira'`: the server takes the text out of the file (OCR only for a
-- scan), MIRA returns JSON, the server checks it, a person reviews the draft
-- next to the file and presses Save (app/inbox/[id]).
--
-- Who (owner, same day): "Only buy_admin and admin can use the import page.
-- Sales must never see supplier names. Do not show import drafts or source
-- files to the sales role. Keep an audit log." ICAPROC's admin is `owner`.
--   * can_import_documents() = owner, buy_admin (lib/importAccess IMPORT_ROLES).
--   * A MIRA row and its file (path mira/…) are visible to those two roles only
--     — not to the rest of the buy side, and never to sales (who could not read
--     the Inbox before either).
--   * 43.1_inbox_audit: append-only. Who, when, which file, MIRA's raw reply,
--     what the person changed before Save. No UPDATE or DELETE policy.

-- ── 1. Who may import ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_import_documents() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = auth.uid() AND role IN ('owner','buy_admin')
  );
$$;
REVOKE ALL ON FUNCTION public.can_import_documents() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_import_documents() TO authenticated, service_role;

-- ── 2. The Inbox row says who read it ────────────────────────────────────────
ALTER TABLE public."43.0_inbox_items"
  ADD COLUMN IF NOT EXISTS reader             text NOT NULL DEFAULT 'claude',
  ADD COLUMN IF NOT EXISTS doc_type_requested text,
  ADD COLUMN IF NOT EXISTS text_method        text,
  ADD COLUMN IF NOT EXISTS source_text        text;

ALTER TABLE public."43.0_inbox_items" DROP CONSTRAINT IF EXISTS inbox_item_reader_valid;
ALTER TABLE public."43.0_inbox_items" ADD CONSTRAINT inbox_item_reader_valid CHECK (reader IN ('claude', 'mira'));
ALTER TABLE public."43.0_inbox_items" DROP CONSTRAINT IF EXISTS inbox_item_doc_type_valid;
ALTER TABLE public."43.0_inbox_items" ADD CONSTRAINT inbox_item_doc_type_valid CHECK (doc_type_requested IS NULL OR doc_type_requested IN ('quote', 'po'));
ALTER TABLE public."43.0_inbox_items" DROP CONSTRAINT IF EXISTS inbox_item_text_method_valid;
ALTER TABLE public."43.0_inbox_items" ADD CONSTRAINT inbox_item_text_method_valid CHECK (text_method IS NULL OR text_method IN ('pdf_text', 'ocr', 'excel', 'csv', 'paste'));

COMMENT ON COLUMN public."43.0_inbox_items".reader IS 'Who reads it: claude (the Inbox reader) or mira (owner''s agent through her API; owner + buy_admin only).';
COMMENT ON COLUMN public."43.0_inbox_items".source_text IS 'The text the server took out of the file and sent to MIRA (shown next to the draft).';

-- A MIRA row: owner and buy_admin only. Every other row: as before.
DROP POLICY IF EXISTS "inbox read" ON public."43.0_inbox_items";
CREATE POLICY "inbox read" ON public."43.0_inbox_items"
  FOR SELECT TO authenticated USING (public.can_read_buy_side() AND (reader <> 'mira' OR public.can_import_documents()));
DROP POLICY IF EXISTS "inbox add" ON public."43.0_inbox_items";
CREATE POLICY "inbox add" ON public."43.0_inbox_items"
  FOR INSERT TO authenticated WITH CHECK (public.can_write_buy_side() AND (reader <> 'mira' OR public.can_import_documents()));
DROP POLICY IF EXISTS "inbox update" ON public."43.0_inbox_items";
CREATE POLICY "inbox update" ON public."43.0_inbox_items"
  FOR UPDATE TO authenticated
  USING (public.can_write_buy_side() AND (reader <> 'mira' OR public.can_import_documents()))
  WITH CHECK (public.can_write_buy_side() AND (reader <> 'mira' OR public.can_import_documents()));

-- ── 3. The files: Excel, CSV and pasted text too; MIRA's under mira/ ─────────
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
                                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                  'text/csv', 'text/plain']
 WHERE id = 'inbox';

DROP POLICY IF EXISTS "inbox files read" ON storage.objects;
CREATE POLICY "inbox files read" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'inbox' AND public.can_read_buy_side()
    AND (name NOT LIKE 'mira/%' OR public.can_import_documents()));
DROP POLICY IF EXISTS "inbox files add" ON storage.objects;
CREATE POLICY "inbox files add" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'inbox' AND public.can_write_buy_side()
    AND (name NOT LIKE 'mira/%' OR public.can_import_documents()));

-- ── 4. The audit log ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."43.1_inbox_audit" (
  audit_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id      uuid REFERENCES public."43.0_inbox_items"(item_id) ON DELETE SET NULL,
  at           timestamptz NOT NULL DEFAULT now(),
  -- Who: from the sign-in token, not from what the app sends.
  actor_email  text DEFAULT (auth.jwt() ->> 'email'),
  event        text NOT NULL,
  file_name    text,
  file_sha256  text,
  doc_type     text,
  text_method  text,
  tries        integer,
  raw_reply    text,                     -- MIRA's answer(s), as she sent them
  errors       jsonb,                    -- why her answer was refused
  changes      jsonb,                    -- what the person changed before Save
  quote_id     uuid REFERENCES public."4.0_price_quotes"(quote_id) ON DELETE SET NULL,
  po_id        uuid REFERENCES public."5.0_purchases"(po_id) ON DELETE SET NULL,
  CONSTRAINT inbox_audit_event_valid CHECK (event IN ('imported', 'read', 'read_failed', 'saved'))
);
COMMENT ON TABLE public."43.1_inbox_audit" IS
  'MIRA import audit log (append-only): who sent which file, MIRA''s raw reply, what the person changed before Save. owner + buy_admin only.';
CREATE INDEX IF NOT EXISTS inbox_audit_item ON public."43.1_inbox_audit" (item_id, at);

ALTER TABLE public."43.1_inbox_audit" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inbox audit read" ON public."43.1_inbox_audit";
CREATE POLICY "inbox audit read" ON public."43.1_inbox_audit"
  FOR SELECT TO authenticated USING (public.can_import_documents());
DROP POLICY IF EXISTS "inbox audit add" ON public."43.1_inbox_audit";
CREATE POLICY "inbox audit add" ON public."43.1_inbox_audit"
  FOR INSERT TO authenticated WITH CHECK (
    public.can_import_documents() AND actor_email IS NOT DISTINCT FROM (auth.jwt() ->> 'email'));
-- No UPDATE or DELETE policy: the log is append-only.

-- New tables carry their own grants (Supabase, from 2026-10-30). anon: none.
-- authenticated gets no UPDATE / DELETE: append-only.
-- The project's default privileges hand every new table to anon and
-- authenticated in full, so those are taken back first (applied as
-- inbox_mira_import_grants, 2026-12-10).
REVOKE ALL ON public."43.1_inbox_audit" FROM anon;
REVOKE ALL ON public."43.1_inbox_audit" FROM authenticated;
GRANT SELECT, INSERT ON public."43.1_inbox_audit" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."43.1_inbox_audit" TO service_role;
