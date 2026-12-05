-- Lesson plans: named groups of a program's courses, assigned to students.
--
-- A program can have any number of plans (e.g. "TMP – Group A" = 101, 102,
-- 401). A course can be in several plans. Each enrollment is on one plan:
-- enrollments.lesson_plan_id if set, otherwise the program's default plan
-- (lesson_plans.is_default). A program with no plans, or a student whose
-- program has no default, sees every course of the program, as before.
--
-- Admins manage plans; an admin or the student's assigned teacher can move a
-- student to another plan (set_student_lesson_plan).
--
-- This replaces the old/new "track" split of 20261205120000, whose columns are
-- dropped in 20261205130100 once the app no longer uses them.

CREATE TABLE IF NOT EXISTS lesson_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (program, name)
);

-- At most one default plan per program.
CREATE UNIQUE INDEX IF NOT EXISTS lesson_plans_one_default
  ON lesson_plans (program) WHERE is_default;

CREATE TABLE IF NOT EXISTS lesson_plan_courses (
  plan_id UUID NOT NULL REFERENCES lesson_plans (id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES lesson_courses (id) ON DELETE CASCADE,
  PRIMARY KEY (plan_id, course_id)
);

ALTER TABLE enrollments
  ADD COLUMN IF NOT EXISTS lesson_plan_id UUID REFERENCES lesson_plans (id) ON DELETE SET NULL;

ALTER TABLE lesson_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_plan_courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users can read lesson plans" ON lesson_plans;
CREATE POLICY "Signed-in users can read lesson plans"
  ON lesson_plans FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins can manage lesson plans" ON lesson_plans;
CREATE POLICY "Admins can manage lesson plans"
  ON lesson_plans FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')));

DROP POLICY IF EXISTS "Signed-in users can read lesson plan courses" ON lesson_plan_courses;
CREATE POLICY "Signed-in users can read lesson plan courses"
  ON lesson_plan_courses FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins can manage lesson plan courses" ON lesson_plan_courses;
CREATE POLICY "Admins can manage lesson plan courses"
  ON lesson_plan_courses FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean')));

-- The courses the signed-in student can see. SECURITY DEFINER so the
-- lesson_courses / lesson_chapters policies can call it without recursing
-- into the enrollments and students policies.
CREATE OR REPLACE FUNCTION my_lesson_courses()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lc.id
  FROM enrollments e
  JOIN students s ON s.id = e.student_id
  JOIN lesson_courses lc ON lc.program_id = e.program
  LEFT JOIN LATERAL (
    SELECT p.id
    FROM lesson_plans p
    WHERE p.program = e.program
      AND (p.id = e.lesson_plan_id OR (e.lesson_plan_id IS NULL AND p.is_default))
    LIMIT 1
  ) plan ON true
  WHERE s.auth_user_id = auth.uid()
    AND e.status = 'active'
    AND (plan.id IS NULL
         OR EXISTS (SELECT 1 FROM lesson_plan_courses pc WHERE pc.plan_id = plan.id AND pc.course_id = lc.id));
$$;

REVOKE ALL ON FUNCTION my_lesson_courses() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_lesson_courses() TO authenticated;

-- Students: only the courses (and their published chapters) in their plan.
-- Quizzes, quiz questions and lesson PDFs look chapters up through
-- lesson_chapters, so they follow.
DROP POLICY IF EXISTS "Enrolled students can view courses" ON lesson_courses;
CREATE POLICY "Enrolled students can view courses"
  ON lesson_courses FOR SELECT TO authenticated
  USING (id IN (SELECT my_lesson_courses()));

DROP POLICY IF EXISTS "Enrolled students can view published chapters" ON lesson_chapters;
CREATE POLICY "Enrolled students can view published chapters"
  ON lesson_chapters FOR SELECT TO authenticated
  USING (is_published = true AND course_id IN (SELECT my_lesson_courses()));

-- Move one student to a plan (NULL = the program's default). Admins, or a
-- teacher currently assigned to that student for that program.
CREATE OR REPLACE FUNCTION set_student_lesson_plan(p_student_id UUID, p_program TEXT, p_plan_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_plan_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM lesson_plans WHERE id = p_plan_id AND program = p_program
  ) THEN
    RAISE EXCEPTION 'That lesson plan is not part of %', p_program USING ERRCODE = '22023';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('director', 'academic_dean'))
    OR EXISTS (
      SELECT 1
      FROM teacher_student_assignments a
      JOIN teachers t ON t.id = a.teacher_id
      WHERE t.auth_user_id = auth.uid()
        AND a.student_id = p_student_id
        AND a.program = p_program
        AND a.status = 'assigned'
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed to change this student''s lessons' USING ERRCODE = '42501';
  END IF;

  UPDATE enrollments
     SET lesson_plan_id = p_plan_id
   WHERE student_id = p_student_id
     AND program = p_program
     AND status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active enrollment in %', p_program USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION set_student_lesson_plan(UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_student_lesson_plan(UUID, TEXT, UUID) TO authenticated;
