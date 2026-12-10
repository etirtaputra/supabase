-- ICAPROC — Inbox: one upload box, payments, and the "Ask MIRA" chat (2026-12-10)
--
-- Owner, 2026-12-10: "now we have multiple upload and this is confusing the
-- user of which to use … MIRA can also enter Payment, not only Quote or PO,
-- and the user can also chat with her" and "in the chat i can usually paste
-- image and upload any files … Can i do the same?" → "Build it".
--
--   * A payment proof read in the Inbox is saved as payment rows
--     (6.0_po_costs, and a payment_batches row when it pays more than one PO).
--     The Inbox row keeps which cost rows it made: cost_ids.
--   * Ask MIRA: a chat with MIRA in the Inbox. owner + buy_admin only
--     (can_import_documents). Every message is kept: 43.2_mira_chat, append-only.
--     When she enters data, it becomes an Inbox draft (reader = 'mira',
--     source = 'chat') that a person reviews and saves — the same review page.
--   * Files people attach in the chat: private bucket mira-chat, any type,
--     ≤ 20 MB, each person's own folder (<user id>/…); the owner can read all.
--
-- Apply BEFORE the code that uses it goes live.

-- ── 1. The Inbox row: payments and chat drafts ───────────────────────────────
ALTER TABLE public."43.0_inbox_items"
  ADD COLUMN IF NOT EXISTS cost_ids uuid[];
COMMENT ON COLUMN public."43.0_inbox_items".cost_ids IS 'Payment rows (6.0_po_costs) this document was saved as.';

ALTER TABLE public."43.0_inbox_items" DROP CONSTRAINT IF EXISTS inbox_item_source_valid;
ALTER TABLE public."43.0_inbox_items" ADD CONSTRAINT inbox_item_source_valid CHECK (source IN ('upload', 'agent', 'email', 'chat'));
ALTER TABLE public."43.0_inbox_items" DROP CONSTRAINT IF EXISTS inbox_item_doc_type_valid;
ALTER TABLE public."43.0_inbox_items" ADD CONSTRAINT inbox_item_doc_type_valid CHECK (doc_type_requested IS NULL OR doc_type_requested IN ('quote', 'po', 'payment'));

-- ── 2. The chat log ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."43.2_mira_chat" (
  message_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  uuid NOT NULL,
  -- Who: from the sign-in token, not from what the app sends.
  created_by       uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text DEFAULT (auth.jwt() ->> 'email'),
  role             text NOT NULL,
  content          text NOT NULL DEFAULT '',
  files            jsonb,                 -- [{path, name, mime, size}] in mira-chat
  draft_item_ids   uuid[],                -- Inbox drafts made from her answer
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mira_chat_role_valid CHECK (role IN ('user', 'assistant'))
);
COMMENT ON TABLE public."43.2_mira_chat" IS
  'Ask MIRA chat log (append-only). owner + buy_admin only; each person sees their own chats, the owner sees all.';
CREATE INDEX IF NOT EXISTS mira_chat_conversation ON public."43.2_mira_chat" (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS mira_chat_by_person ON public."43.2_mira_chat" (created_by, created_at DESC);

ALTER TABLE public."43.2_mira_chat" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mira chat read" ON public."43.2_mira_chat";
CREATE POLICY "mira chat read" ON public."43.2_mira_chat"
  FOR SELECT TO authenticated USING (
    public.can_import_documents() AND (created_by = auth.uid() OR public.lib_is_owner()));
DROP POLICY IF EXISTS "mira chat add" ON public."43.2_mira_chat";
CREATE POLICY "mira chat add" ON public."43.2_mira_chat"
  FOR INSERT TO authenticated WITH CHECK (
    public.can_import_documents() AND created_by = auth.uid()
    AND created_by_email IS NOT DISTINCT FROM (auth.jwt() ->> 'email'));
-- No UPDATE or DELETE policy: the log is append-only.

-- The project's default privileges hand every new table to anon and
-- authenticated in full, so those are taken back first.
REVOKE ALL ON public."43.2_mira_chat" FROM anon;
REVOKE ALL ON public."43.2_mira_chat" FROM authenticated;
GRANT SELECT, INSERT ON public."43.2_mira_chat" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."43.2_mira_chat" TO service_role;

-- ── 3. The chat's files ──────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('mira-chat', 'mira-chat', false, 20971520, NULL)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 20971520, allowed_mime_types = NULL;

DROP POLICY IF EXISTS "mira chat files add" ON storage.objects;
CREATE POLICY "mira chat files add" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'mira-chat' AND public.can_import_documents()
    AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "mira chat files read" ON storage.objects;
CREATE POLICY "mira chat files read" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'mira-chat' AND public.can_import_documents()
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.lib_is_owner()));
-- No UPDATE or DELETE policy: a file sent in the chat stays as it was sent.
