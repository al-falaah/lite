-- Remove the old/new "track" split (20261205120000), replaced by lesson plans
-- (20261205130000). Run after the app that no longer reads these is live.

DROP FUNCTION IF EXISTS my_lesson_tracks();
DROP FUNCTION IF EXISTS enrollment_track(TEXT, TIMESTAMPTZ, TEXT);
DROP TABLE IF EXISTS program_curriculum_tracks;
ALTER TABLE enrollments DROP COLUMN IF EXISTS curriculum_track;
ALTER TABLE lesson_chapters DROP COLUMN IF EXISTS track;
