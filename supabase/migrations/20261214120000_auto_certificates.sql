-- Certificates are issued automatically once a student has finished a program:
--   1. every published lesson item in the courses of their lesson plan is done
--      (same rule as the tick in Lessons: a reading/video/PDF marked done,
--      a quiz passed or all 3 attempts used, a recitation submitted), and
--   2. their test result for the program is "passed" (milestones + final exam).
--
-- certificate_progress() checks both and, when they are met and no certificate
-- exists, issues one. It is called by the student portal (claim_certificate)
-- and by the staff Certificates page (check_certificate), so nobody has to
-- issue certificates by hand.

CREATE OR REPLACE FUNCTION public.certificate_progress(p_user UUID, p_program TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student students%ROWTYPE;
  v_enrol enrollments%ROWTYPE;
  v_plan UUID;
  v_total INT := 0;
  v_done INT := 0;
  v_result student_program_results%ROWTYPE;
  v_cert certificates%ROWTYPE;
  v_teacher TEXT;
  v_code TEXT;
BEGIN
  SELECT * INTO v_student FROM students WHERE auth_user_id = p_user LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'student not found');
  END IF;

  SELECT * INTO v_cert FROM certificates WHERE student_id = p_user AND program_id = p_program;
  IF FOUND THEN
    RETURN jsonb_build_object('issued', true, 'certificate', to_jsonb(v_cert));
  END IF;

  SELECT * INTO v_enrol FROM enrollments
  WHERE student_id = v_student.id AND program = p_program
  ORDER BY (status = 'active') DESC, created_at DESC
  LIMIT 1;

  -- The student's plan: their own, else the program's default, else none (all courses).
  SELECT p.id INTO v_plan FROM lesson_plans p
  WHERE p.program = p_program
    AND (p.id = v_enrol.lesson_plan_id OR (v_enrol.lesson_plan_id IS NULL AND p.is_default))
  LIMIT 1;

  WITH items AS (
    SELECT ch.id, ch.item_type
    FROM lesson_chapters ch
    JOIN lesson_courses lc ON lc.id = ch.course_id
    WHERE lc.program_id = p_program
      AND ch.is_published
      AND (v_plan IS NULL OR EXISTS (
        SELECT 1 FROM lesson_plan_courses pc WHERE pc.plan_id = v_plan AND pc.course_id = lc.id))
  ),
  marked AS (
    SELECT i.id,
      CASE
        WHEN q.id IS NOT NULL THEN EXISTS (
          SELECT 1 FROM quiz_drill_attempts a
          WHERE a.quiz_id = q.id AND a.student_id = p_user AND (a.passed OR a.attempts_count >= 3))
        WHEN i.item_type = 'recitation' THEN EXISTS (
          SELECT 1 FROM recitations r
          WHERE r.lesson_item_id = i.id AND r.student_id = v_student.id AND r.status IN ('submitted', 'reviewed'))
        ELSE EXISTS (
          SELECT 1 FROM lesson_progress lp WHERE lp.chapter_id = i.id AND lp.student_id = p_user)
      END AS done
    FROM items i
    LEFT JOIN lesson_quizzes q ON q.chapter_id = i.id AND q.is_published AND i.item_type = 'quiz'
  )
  SELECT count(*), count(*) FILTER (WHERE done) INTO v_total, v_done FROM marked;

  SELECT * INTO v_result FROM student_program_results WHERE student_id = p_user AND program_id = p_program;

  IF v_done < v_total OR v_result.status IS DISTINCT FROM 'passed' THEN
    RETURN jsonb_build_object(
      'issued', false,
      'lessons_done', v_done,
      'lessons_total', v_total,
      'tests_status', COALESCE(v_result.status, 'in_progress'));
  END IF;

  SELECT t.full_name INTO v_teacher
  FROM teacher_student_assignments a JOIN teachers t ON t.id = a.teacher_id
  WHERE a.student_id = v_student.id AND a.program = p_program
  ORDER BY (a.status = 'assigned') DESC
  LIMIT 1;

  v_code := upper(p_program) || '-' || to_char(now(), 'YYYY') || '-'
    || upper(left(regexp_replace(initcap(v_student.full_name), '[^A-Z]', '', 'g'), 3)) || '-'
    || upper(substr(md5(random()::text), 1, 4));

  INSERT INTO certificates (student_id, program_id, student_name, verification_code,
                            milestone_average, final_exam_score, weighted_total, teacher_name)
  VALUES (p_user, p_program, v_student.full_name, v_code,
          round(v_result.milestone_average::numeric, 2), round(v_result.final_exam_score::numeric, 2),
          round(v_result.weighted_total::numeric, 2), v_teacher)
  ON CONFLICT (student_id, program_id) DO NOTHING;

  SELECT * INTO v_cert FROM certificates WHERE student_id = p_user AND program_id = p_program;
  RETURN jsonb_build_object('issued', true, 'certificate', to_jsonb(v_cert), 'new', true);
END;
$$;

REVOKE ALL ON FUNCTION public.certificate_progress(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- The signed-in student's own progress; issues the certificate when due.
CREATE OR REPLACE FUNCTION public.claim_certificate(p_program TEXT)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.certificate_progress(auth.uid(), p_program); $$;

REVOKE ALL ON FUNCTION public.claim_certificate(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_certificate(TEXT) TO authenticated;

-- Staff: any student's progress (p_user = auth user id); issues when due.
CREATE OR REPLACE FUNCTION public.check_certificate(p_user UUID, p_program TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN public.certificate_progress(p_user, p_program);
END;
$$;

REVOKE ALL ON FUNCTION public.check_certificate(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_certificate(UUID, TEXT) TO authenticated;

-- Staff (director, registrar, academic dean) can see every certificate.
-- The old policy named only director and a retired role.
DROP POLICY IF EXISTS "Admins can view all certificates" ON certificates;
CREATE POLICY "Admins can view all certificates"
  ON certificates FOR SELECT TO authenticated
  USING (public.is_admin());
