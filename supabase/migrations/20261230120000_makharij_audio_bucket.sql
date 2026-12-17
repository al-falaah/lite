-- Makhārij Explorer recordings: the owner's sākin syllables (dad-sakin.webm, …), recorded or
-- uploaded on the staff Recordings page. Anyone can play them (the explorer is behind the
-- enrolment check, the audio itself is not secret); only admins can add, replace or remove.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('makharij-audio', 'makharij-audio', true, 5242880,
        ARRAY['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav'])
ON CONFLICT (id) DO UPDATE
  SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- The explorer lists the bucket once to learn which letters have a recording (no 404s for the rest).
DROP POLICY IF EXISTS "Anyone can list makharij audio" ON storage.objects;
CREATE POLICY "Anyone can list makharij audio"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'makharij-audio');

DROP POLICY IF EXISTS "Admins can add makharij audio" ON storage.objects;
CREATE POLICY "Admins can add makharij audio"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'makharij-audio' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can replace makharij audio" ON storage.objects;
CREATE POLICY "Admins can replace makharij audio"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'makharij-audio' AND public.is_admin())
  WITH CHECK (bucket_id = 'makharij-audio' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can remove makharij audio" ON storage.objects;
CREATE POLICY "Admins can remove makharij audio"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'makharij-audio' AND public.is_admin());
