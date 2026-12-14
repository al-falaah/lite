-- Course overview and weekly feedback.
--
-- 1. lesson_chapters.is_overview: items (text, PDF, video) shown to students
--    as the course overview, before Week 1. They have no week and no due date.
-- 2. lesson_courses.weekly_feedback: ask students on this course for feedback
--    at the end of each week (on by default).
-- 3. week_feedback: one row per student, program and week. A star rating
--    (1-5) and an optional comment, or skipped. Students write their own;
--    their teacher reads it; the academic dean and director read all of it.

-- ---------------------------------------------------------------------------
-- 1-2. Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.lesson_chapters ADD COLUMN IF NOT EXISTS is_overview BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.lesson_courses ADD COLUMN IF NOT EXISTS weekly_feedback BOOLEAN NOT NULL DEFAULT true;

-- ---------------------------------------------------------------------------
-- 3. Feedback
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_academic()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')) $$;
REVOKE ALL ON FUNCTION public.is_academic() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_academic() TO authenticated;

CREATE TABLE IF NOT EXISTS public.week_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  program TEXT NOT NULL,
  week_number INT NOT NULL CHECK (week_number > 0),
  rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
  comment TEXT CHECK (char_length(comment) <= 2000),
  skipped BOOLEAN NOT NULL DEFAULT false,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, program, week_number),
  CHECK (skipped OR rating IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS week_feedback_program_week ON public.week_feedback (program, week_number);
CREATE INDEX IF NOT EXISTS week_feedback_teacher ON public.week_feedback (teacher_id);

-- The teacher is recorded when the feedback is given, so it stays with the
-- right teacher if the student moves later. Students cannot set it.
CREATE OR REPLACE FUNCTION public.week_feedback_stamp()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  NEW.teacher_id := (
    SELECT a.teacher_id FROM teacher_student_assignments a
    WHERE a.student_id = NEW.student_id AND a.program = NEW.program AND a.status = 'assigned'
    ORDER BY a.assigned_at DESC NULLS LAST LIMIT 1);
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' THEN NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS week_feedback_stamp ON public.week_feedback;
CREATE TRIGGER week_feedback_stamp BEFORE INSERT OR UPDATE ON public.week_feedback
  FOR EACH ROW EXECUTE FUNCTION public.week_feedback_stamp();

ALTER TABLE public.week_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own, assigned or all (academic)" ON public.week_feedback;
CREATE POLICY "Read own, assigned or all (academic)" ON public.week_feedback
  FOR SELECT TO authenticated
  USING (
    student_id IN (SELECT public.my_student_ids())
    OR public.is_academic()
    OR student_id IN (SELECT public.my_assigned_student_ids())
  );

DROP POLICY IF EXISTS "Students give their own feedback" ON public.week_feedback;
CREATE POLICY "Students give their own feedback" ON public.week_feedback
  FOR INSERT TO authenticated
  WITH CHECK (student_id IN (SELECT public.my_student_ids()));

DROP POLICY IF EXISTS "Students change their own feedback" ON public.week_feedback;
CREATE POLICY "Students change their own feedback" ON public.week_feedback
  FOR UPDATE TO authenticated
  USING (student_id IN (SELECT public.my_student_ids()))
  WITH CHECK (student_id IN (SELECT public.my_student_ids()));

GRANT SELECT, INSERT, UPDATE ON public.week_feedback TO authenticated;
