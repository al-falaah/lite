-- Courses as weeks of typed items, with due dates.
--
-- A course has a number of weeks (lesson_courses.week_count). Each week has an
-- optional title (lesson_weeks) and holds items. An item is a lesson_chapters
-- row with item_type: text, pdf, video, quiz or recitation. Items are ordered
-- within a week by position.
--
-- due_rule says when an item is due, relative to each student's own class
-- timetable (class_schedules), so it is right for every intake:
--   none                    no due date
--   before_main_class       before the week's main class
--   end_of_week             Sunday of the week of the main class
--   before_next_main_class  before the next week's main class
--
-- Existing chapters that carry several things (text plus a video, PDFs or a
-- quiz) are split: the chapter keeps its main content and the rest become
-- separate items in the same week, right after it. Read state is copied to
-- the new video and PDF items. Quiz attempts follow the quiz, so they need no
-- copying.

-- 1. Columns and tables -------------------------------------------------------

ALTER TABLE lesson_courses ADD COLUMN IF NOT EXISTS week_count INTEGER;

CREATE TABLE IF NOT EXISTS lesson_weeks (
  course_id UUID NOT NULL REFERENCES lesson_courses (id) ON DELETE CASCADE,
  week_number INTEGER NOT NULL CHECK (week_number > 0),
  title TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (course_id, week_number)
);

ALTER TABLE lesson_weeks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users can read lesson weeks" ON lesson_weeks;
CREATE POLICY "Signed-in users can read lesson weeks"
  ON lesson_weeks FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins can manage lesson weeks" ON lesson_weeks;
CREATE POLICY "Admins can manage lesson weeks"
  ON lesson_weeks FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')));

ALTER TABLE lesson_chapters
  ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS position INTEGER,
  ADD COLUMN IF NOT EXISTS due_rule TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS recitation_sura INTEGER,
  ADD COLUMN IF NOT EXISTS recitation_aya_from INTEGER,
  ADD COLUMN IF NOT EXISTS recitation_aya_to INTEGER;

ALTER TABLE lesson_chapters DROP CONSTRAINT IF EXISTS lesson_chapters_item_type_check;
ALTER TABLE lesson_chapters ADD CONSTRAINT lesson_chapters_item_type_check
  CHECK (item_type IN ('text', 'pdf', 'video', 'quiz', 'recitation'));

ALTER TABLE lesson_chapters DROP CONSTRAINT IF EXISTS lesson_chapters_due_rule_check;
ALTER TABLE lesson_chapters ADD CONSTRAINT lesson_chapters_due_rule_check
  CHECK (due_rule IN ('none', 'before_main_class', 'end_of_week', 'before_next_main_class'));

ALTER TABLE lesson_chapters DROP CONSTRAINT IF EXISTS lesson_chapters_recitation_range;
ALTER TABLE lesson_chapters ADD CONSTRAINT lesson_chapters_recitation_range
  CHECK (recitation_sura IS NULL OR (recitation_sura BETWEEN 1 AND 114
         AND recitation_aya_from >= 1 AND recitation_aya_to >= recitation_aya_from));

CREATE INDEX IF NOT EXISTS idx_lesson_chapters_course_week
  ON lesson_chapters (course_id, week_number, position);

-- A recitation made for a week's recitation item. One per student per item.
ALTER TABLE recitations
  ADD COLUMN IF NOT EXISTS lesson_item_id UUID REFERENCES lesson_chapters (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS recitations_one_per_item
  ON recitations (student_id, lesson_item_id) WHERE lesson_item_id IS NOT NULL;

-- 2. Split existing chapters into items ---------------------------------------

UPDATE lesson_chapters SET position = chapter_number * 10 WHERE position IS NULL;

DO $$
DECLARE
  c RECORD;
  q RECORD;
  has_text BOOLEAN;
  has_video BOOLEAN;
  has_pdf BOOLEAN;
  main_type TEXT;
  next_no INTEGER;
  new_id UUID;
BEGIN
  FOR c IN SELECT * FROM lesson_chapters ORDER BY course_id, chapter_number LOOP
    SELECT * INTO q FROM lesson_quizzes WHERE chapter_id = c.id;
    has_text := c.content IS NOT NULL AND (
      (c.content_type = 'full_html' AND btrim(c.content) <> '')
      OR btrim(regexp_replace(regexp_replace(c.content, '<[^>]*>', '', 'g'), '&nbsp;', '', 'g')) <> ''
    );
    has_video := c.video_url IS NOT NULL AND btrim(c.video_url) <> '';
    has_pdf := jsonb_typeof(c.attachments) = 'array' AND jsonb_array_length(c.attachments) > 0;

    main_type := CASE
      WHEN has_text THEN 'text'
      WHEN has_video THEN 'video'
      WHEN has_pdf THEN 'pdf'
      WHEN q.id IS NOT NULL THEN 'quiz'
      ELSE 'text'
    END;

    UPDATE lesson_chapters SET item_type = main_type WHERE id = c.id;

    -- Video as its own item
    IF has_video AND main_type <> 'video' THEN
      SELECT COALESCE(MAX(chapter_number), 0) + 1 INTO next_no FROM lesson_chapters WHERE course_id = c.course_id;
      new_id := gen_random_uuid();
      INSERT INTO lesson_chapters (id, course_id, title, slug, chapter_number, content, is_published,
        video_url, week_number, milestone_index, item_type, position, created_by)
      VALUES (new_id, c.course_id, 'Video: ' || c.title, c.slug || '-video-' || left(new_id::text, 8), next_no, '',
        c.is_published, c.video_url, c.week_number, c.milestone_index, 'video', c.position + 1, c.created_by);
      INSERT INTO lesson_progress (student_id, chapter_id, completed_at)
        SELECT student_id, new_id, completed_at FROM lesson_progress WHERE chapter_id = c.id
        ON CONFLICT DO NOTHING;
      UPDATE lesson_chapters SET video_url = NULL WHERE id = c.id;
    END IF;

    -- PDFs as their own item (the files stay where they are)
    IF has_pdf AND main_type <> 'pdf' THEN
      SELECT COALESCE(MAX(chapter_number), 0) + 1 INTO next_no FROM lesson_chapters WHERE course_id = c.course_id;
      new_id := gen_random_uuid();
      INSERT INTO lesson_chapters (id, course_id, title, slug, chapter_number, content, is_published,
        attachments, week_number, milestone_index, item_type, position, created_by)
      VALUES (new_id, c.course_id,
        CASE WHEN jsonb_array_length(c.attachments) = 1 AND COALESCE(c.attachments -> 0 ->> 'name', '') <> ''
             THEN c.attachments -> 0 ->> 'name' ELSE 'Notes: ' || c.title END,
        c.slug || '-pdf-' || left(new_id::text, 8), next_no, '',
        c.is_published, c.attachments, c.week_number, c.milestone_index, 'pdf', c.position + 2, c.created_by);
      INSERT INTO lesson_progress (student_id, chapter_id, completed_at)
        SELECT student_id, new_id, completed_at FROM lesson_progress WHERE chapter_id = c.id
        ON CONFLICT DO NOTHING;
      UPDATE lesson_chapters SET attachments = '[]'::jsonb WHERE id = c.id;
    END IF;

    -- Quiz as its own item
    IF q.id IS NOT NULL AND main_type <> 'quiz' THEN
      SELECT COALESCE(MAX(chapter_number), 0) + 1 INTO next_no FROM lesson_chapters WHERE course_id = c.course_id;
      new_id := gen_random_uuid();
      INSERT INTO lesson_chapters (id, course_id, title, slug, chapter_number, content, is_published,
        week_number, milestone_index, item_type, position, created_by)
      VALUES (new_id, c.course_id, COALESCE(NULLIF(btrim(q.title), ''), 'Quiz: ' || c.title),
        c.slug || '-quiz-' || left(new_id::text, 8), next_no, '',
        c.is_published, c.week_number, c.milestone_index, 'quiz', c.position + 3, c.created_by);
      UPDATE lesson_quizzes SET chapter_id = new_id WHERE id = q.id;
    END IF;
  END LOOP;
END $$;

-- Courses get a week count from the weeks they already use.
UPDATE lesson_courses lc
   SET week_count = sub.max_week
  FROM (SELECT course_id, MAX(week_number) AS max_week FROM lesson_chapters GROUP BY course_id) sub
 WHERE sub.course_id = lc.id AND lc.week_count IS NULL AND sub.max_week IS NOT NULL;

-- 3. PDFs moved to another item stay readable ---------------------------------
-- The files sit in a folder named after the chapter they were uploaded to. A
-- PDF item may now hold them, so a file is readable if its folder's chapter
-- or any chapter listing it is readable (each chapter's own RLS decides).

DROP POLICY IF EXISTS "Lesson readers can read lesson PDFs" ON storage.objects;
CREATE POLICY "Lesson readers can read lesson PDFs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'lesson-pdfs'
    AND (
      EXISTS (SELECT 1 FROM lesson_chapters ch WHERE ch.id::text = (storage.foldername(name))[1])
      OR EXISTS (SELECT 1 FROM lesson_chapters ch WHERE ch.attachments @> jsonb_build_array(jsonb_build_object('path', name)))
    )
  );
