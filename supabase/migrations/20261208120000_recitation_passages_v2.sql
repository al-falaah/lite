-- Recitation assessment v2.
--
-- * A passage can now be a Qur'an reference (sūrah + āyah range) with its
--   word count and difficulty level, so the app can show the text and suggest
--   the next, longer passage. The free-text `passage` column stays as the label
--   (and for older rows).
-- * History is kept: assigning a new passage no longer deletes the old row,
--   only its audio files (done in the app). The student's recording is deleted
--   once the teacher has graded it.
-- * No time limit on recordings: file size limit raised to 50 MB
--   (about 100 minutes at 64 kbps).

ALTER TABLE recitations
  ADD COLUMN IF NOT EXISTS sura INTEGER CHECK (sura BETWEEN 1 AND 114),
  ADD COLUMN IF NOT EXISTS aya_from INTEGER CHECK (aya_from >= 1),
  ADD COLUMN IF NOT EXISTS aya_to INTEGER,
  ADD COLUMN IF NOT EXISTS word_count INTEGER,
  ADD COLUMN IF NOT EXISTS level INTEGER CHECK (level BETWEEN 1 AND 10),
  ADD COLUMN IF NOT EXISTS student_audio_deleted_at TIMESTAMPTZ;

ALTER TABLE recitations DROP CONSTRAINT IF EXISTS recitations_aya_range;
ALTER TABLE recitations ADD CONSTRAINT recitations_aya_range
  CHECK (aya_to IS NULL OR aya_from IS NULL OR aya_to >= aya_from);

CREATE INDEX IF NOT EXISTS idx_recitations_student_program_created
  ON recitations (student_id, program_id, created_at DESC);

-- History is kept now, so stop the 30-day row expiry.
ALTER TABLE recitations ALTER COLUMN expires_at DROP DEFAULT;
UPDATE recitations SET expires_at = NULL;

UPDATE storage.buckets SET file_size_limit = 52428800 WHERE id = 'recitations';

DROP FUNCTION IF EXISTS get_active_recitation(UUID, TEXT);
CREATE FUNCTION get_active_recitation(p_student_id UUID, p_program_id TEXT)
RETURNS TABLE (
  id UUID,
  student_id UUID,
  teacher_id UUID,
  program_id TEXT,
  passage TEXT,
  notes TEXT,
  status TEXT,
  student_audio_url TEXT,
  teacher_audio_url TEXT,
  grade TEXT,
  feedback TEXT,
  created_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  feedback_seen_at TIMESTAMPTZ,
  sura INTEGER,
  aya_from INTEGER,
  aya_to INTEGER,
  word_count INTEGER,
  level INTEGER,
  student_audio_deleted_at TIMESTAMPTZ
) LANGUAGE sql SECURITY DEFINER AS $$
  SELECT id, student_id, teacher_id, program_id, passage, notes, status,
         student_audio_url, teacher_audio_url, grade, feedback,
         created_at, submitted_at, reviewed_at, feedback_seen_at,
         sura, aya_from, aya_to, word_count, level, student_audio_deleted_at
  FROM recitations
  WHERE recitations.student_id = p_student_id
    AND recitations.program_id = p_program_id
  ORDER BY created_at DESC
  LIMIT 1;
$$;
