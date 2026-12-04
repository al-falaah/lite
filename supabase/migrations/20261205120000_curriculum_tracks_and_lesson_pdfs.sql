-- Curriculum tracks (old / new approach within one program) and lesson PDFs.
--
-- TRACKS
-- A program can switch teaching approach part-way through its life (e.g. TMP).
-- Students who enrolled before the program's cutoff date are on the 'legacy'
-- track; everyone after it is on 'current'. An admin can override any single
-- enrollment with enrollments.curriculum_track. Each lesson is tagged with
-- lesson_chapters.track: NULL = all students, 'legacy' or 'current' = that
-- track only. Programs with no cutoff row put every student on 'current'.
--
-- LESSON PDFs
-- lesson_chapters.attachments holds [{ path, name, size, uploaded_at }]; the
-- files live in the private 'lesson-pdfs' bucket under <chapter_id>/<file>.
-- A file can be read by anyone who can read its chapter (the chapter's own
-- RLS decides: enrolled students on the right track, teachers, admins).

-- 1. Tracks -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS program_curriculum_tracks (
  program TEXT PRIMARY KEY,
  cutoff TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE program_curriculum_tracks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users can read track cutoffs" ON program_curriculum_tracks;
CREATE POLICY "Signed-in users can read track cutoffs"
  ON program_curriculum_tracks FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can manage track cutoffs" ON program_curriculum_tracks;
CREATE POLICY "Admins can manage track cutoffs"
  ON program_curriculum_tracks FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')));

ALTER TABLE enrollments
  ADD COLUMN IF NOT EXISTS curriculum_track TEXT
  CHECK (curriculum_track IN ('legacy', 'current'));

ALTER TABLE lesson_chapters
  ADD COLUMN IF NOT EXISTS track TEXT
  CHECK (track IN ('legacy', 'current'));

ALTER TABLE lesson_chapters
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- The track an enrollment is on: the override if set, else by cutoff date.
CREATE OR REPLACE FUNCTION enrollment_track(p_program TEXT, p_created TIMESTAMPTZ, p_override TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    p_override,
    (SELECT CASE WHEN p_created < c.cutoff THEN 'legacy' END
       FROM program_curriculum_tracks c WHERE c.program = p_program),
    'current'
  );
$$;

-- The signed-in student's active programs and the track for each. SECURITY
-- DEFINER so the lesson_chapters policy can call it without recursing into
-- the enrollments/students policies.
CREATE OR REPLACE FUNCTION my_lesson_tracks()
RETURNS TABLE (program TEXT, track TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.program, enrollment_track(e.program, e.created_at, e.curriculum_track)
  FROM enrollments e
  JOIN students s ON s.id = e.student_id
  WHERE s.auth_user_id = auth.uid()
    AND e.status = 'active';
$$;

REVOKE ALL ON FUNCTION my_lesson_tracks() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_lesson_tracks() TO authenticated;

-- Students: published chapters of their programs, shared or on their track.
-- Quizzes and quiz questions look chapters up through lesson_chapters, so a
-- chapter hidden here hides its quiz too.
DROP POLICY IF EXISTS "Enrolled students can view published chapters" ON lesson_chapters;
CREATE POLICY "Enrolled students can view published chapters"
  ON lesson_chapters FOR SELECT
  TO authenticated
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1
      FROM lesson_courses lc
      JOIN my_lesson_tracks() t ON t.program = lc.program_id
      WHERE lc.id = lesson_chapters.course_id
        AND (lesson_chapters.track IS NULL OR lesson_chapters.track = t.track)
    )
  );

-- 2. Lesson PDFs -------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('lesson-pdfs', 'lesson-pdfs', false, 52428800, ARRAY['application/pdf']) -- 50 MB
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Lesson readers can read lesson PDFs" ON storage.objects;
CREATE POLICY "Lesson readers can read lesson PDFs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'lesson-pdfs'
    AND EXISTS (
      SELECT 1 FROM lesson_chapters ch
      WHERE ch.id::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Authors can upload lesson PDFs" ON storage.objects;
CREATE POLICY "Authors can upload lesson PDFs"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'lesson-pdfs'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean'))
  );

DROP POLICY IF EXISTS "Authors can update lesson PDFs" ON storage.objects;
CREATE POLICY "Authors can update lesson PDFs"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'lesson-pdfs'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean'))
  );

DROP POLICY IF EXISTS "Authors can delete lesson PDFs" ON storage.objects;
CREATE POLICY "Authors can delete lesson PDFs"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'lesson-pdfs'
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean'))
  );
