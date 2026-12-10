-- ICAPROC — files kept with a catalogue item (2026-12-10)
--
-- Owner, 2026-12-10: "Add an upload for PVsyst files: .PAN for PV modules and
-- .OND for inverters … On save, merge the values into specifications and keep
-- the original file in Supabase Storage, linked to the component."
--
-- One row per file kept with an item. The file itself lives in the private
-- storage bucket `component-files`, under <component_id>/; the row says which
-- item it belongs to, what kind it is, and which spec keys it changed
-- (`merged`: { key: { old, new } }) so a later reader can see where a value
-- came from.
--
-- Who: the people who may change the catalogue — can_edit_catalog(), the same
-- rule as "3.0_components" itself. Sales cannot read these rows or files.
-- Files are never overwritten (no UPDATE policy on the bucket).
--
-- The row stores no supplier: a PVsyst file names the maker and the model,
-- and those are already columns on the item.

CREATE TABLE IF NOT EXISTS public."3.1_component_files" (
  file_id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  component_id      uuid NOT NULL REFERENCES public."3.0_components"(component_id) ON DELETE CASCADE,
  kind              text NOT NULL,
  file_path         text NOT NULL,           -- in storage bucket `component-files`
  file_name         text NOT NULL,
  file_bytes        integer,
  file_sha256       text,
  merged            jsonb,                   -- { spec_key: { old, new } } — what this file changed
  uploaded_at       timestamptz NOT NULL DEFAULT now(),
  uploaded_by_email text,
  CONSTRAINT component_file_kind_valid CHECK (kind IN ('pvsyst_pan', 'pvsyst_ond'))
);

COMMENT ON TABLE public."3.1_component_files" IS
  'Files kept with a catalogue item (PVsyst .PAN / .OND so far). The file is in storage bucket component-files; merged = the spec keys it changed, old and new.';

CREATE INDEX IF NOT EXISTS component_files_component ON public."3.1_component_files" (component_id, uploaded_at DESC);

ALTER TABLE public."3.1_component_files" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "component files read" ON public."3.1_component_files";
CREATE POLICY "component files read" ON public."3.1_component_files"
  FOR SELECT TO authenticated USING (public.can_edit_catalog());
DROP POLICY IF EXISTS "component files add" ON public."3.1_component_files";
CREATE POLICY "component files add" ON public."3.1_component_files"
  FOR INSERT TO authenticated WITH CHECK (public.can_edit_catalog());
DROP POLICY IF EXISTS "component files remove" ON public."3.1_component_files";
CREATE POLICY "component files remove" ON public."3.1_component_files"
  FOR DELETE TO authenticated USING (public.can_edit_catalog());

-- New tables carry their own grants (Supabase, from 2026-10-30). anon: none.
GRANT SELECT, INSERT, UPDATE, DELETE ON public."3.1_component_files" TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."3.1_component_files" TO service_role;

-- The files: a private bucket, 5 MB (a PVsyst file is a few kB). No MIME list:
-- browsers send .PAN / .OND as application/octet-stream or nothing at all.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('component-files', 'component-files', false, 5242880)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "component files storage read" ON storage.objects;
CREATE POLICY "component files storage read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'component-files' AND public.can_edit_catalog());
DROP POLICY IF EXISTS "component files storage add" ON storage.objects;
CREATE POLICY "component files storage add" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'component-files' AND public.can_edit_catalog());
DROP POLICY IF EXISTS "component files storage remove" ON storage.objects;
CREATE POLICY "component files storage remove" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'component-files' AND public.can_edit_catalog());
