-- Lesson quizzes: after 3 failed attempts the quiz locks until the student
-- studies that week's lesson again (opens and marks each reading, video and
-- PDF of the same course and week). Then they get 3 new attempts.
-- A quiz now counts as done only when passed, for the tick and the certificate.

-- When the student last studied an item (completed_at stays the first time).
ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS studied_at TIMESTAMPTZ;
UPDATE lesson_progress SET studied_at = completed_at WHERE studied_at IS NULL;
ALTER TABLE lesson_progress ALTER COLUMN studied_at SET DEFAULT now();
ALTER TABLE lesson_progress ALTER COLUMN studied_at SET NOT NULL;

-- How many times the student has had a fresh set of 3 attempts.
ALTER TABLE quiz_drill_attempts ADD COLUMN IF NOT EXISTS rounds INT NOT NULL DEFAULT 1;

-- Record that the signed-in student studied an item (first time or again).
CREATE OR REPLACE FUNCTION public.mark_studied(p_chapter_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM lesson_chapters ch
    WHERE ch.id = p_chapter_id AND ch.is_published AND ch.course_id IN (SELECT my_lesson_courses())
  ) THEN
    RAISE EXCEPTION 'Not one of your lessons' USING ERRCODE = '42501';
  END IF;
  INSERT INTO lesson_progress (student_id, chapter_id, completed_at, studied_at)
  VALUES (auth.uid(), p_chapter_id, now(), now())
  ON CONFLICT (student_id, chapter_id) DO UPDATE SET studied_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_studied(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_studied(UUID) TO authenticated;

-- The items to study again for a quiz: published reading, video and PDF items
-- in the quiz's course and week, and whether each was studied after the last attempt.
CREATE OR REPLACE FUNCTION public.quiz_restudy_items(p_user UUID, p_quiz_id UUID)
RETURNS TABLE (chapter_id UUID, title TEXT, item_type TEXT, restudied BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ch.id, ch.title, ch.item_type,
         EXISTS (
           SELECT 1 FROM lesson_progress lp
           WHERE lp.student_id = p_user AND lp.chapter_id = ch.id
             AND lp.studied_at > COALESCE(a.last_played_at, '-infinity'::timestamptz))
  FROM lesson_quizzes q
  JOIN lesson_chapters qc ON qc.id = q.chapter_id
  JOIN lesson_chapters ch ON ch.course_id = qc.course_id
                         AND ch.week_number IS NOT DISTINCT FROM qc.week_number
                         AND ch.id <> qc.id
                         AND ch.is_published
                         AND ch.item_type IN ('text', 'video', 'pdf')
  LEFT JOIN quiz_drill_attempts a ON a.quiz_id = q.id AND a.student_id = p_user
  WHERE q.id = p_quiz_id
  ORDER BY ch.position NULLS LAST, ch.title;
$$;

REVOKE ALL ON FUNCTION public.quiz_restudy_items(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- For the signed-in student: is the quiz locked, and what is left to study.
CREATE OR REPLACE FUNCTION public.quiz_restudy_status(p_quiz_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a quiz_drill_attempts%ROWTYPE;
  v_items JSONB;
BEGIN
  SELECT * INTO a FROM quiz_drill_attempts WHERE student_id = auth.uid() AND quiz_id = p_quiz_id;
  IF NOT FOUND OR a.passed OR a.attempts_count < 3 THEN
    RETURN jsonb_build_object('locked', false);
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', chapter_id, 'title', title, 'type', item_type, 'restudied', restudied)), '[]'::jsonb)
    INTO v_items FROM public.quiz_restudy_items(auth.uid(), p_quiz_id);
  RETURN jsonb_build_object(
    'locked', true,
    'items', v_items,
    'ready', NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) e WHERE NOT (e->>'restudied')::boolean));
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_restudy_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_restudy_status(UUID) TO authenticated;

-- Recording an attempt: a locked quiz takes a new attempt only after the
-- restudy; that attempt starts a fresh set of 3.
CREATE OR REPLACE FUNCTION record_quiz_drill_attempt(
  p_quiz_id UUID,
  p_program TEXT,
  p_score INT,
  p_total_questions INT,
  p_xp INT,
  p_time_seconds INT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_attempt_id UUID;
  v_used INT;
  v_passed BOOLEAN;
  v_reset BOOLEAN := false;
  v_pass BOOLEAN := p_total_questions > 0 AND p_score * 100 >= p_total_questions * 80;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM enrollments e
    JOIN students s ON s.id = e.student_id
    WHERE s.auth_user_id = v_user_id
      AND e.program = p_program
      AND e.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Not enrolled in program %', p_program;
  END IF;

  SELECT attempts_count, passed INTO v_used, v_passed
  FROM quiz_drill_attempts
  WHERE student_id = v_user_id AND quiz_id = p_quiz_id
  FOR UPDATE;

  IF COALESCE(v_used, 0) >= 3 THEN
    IF v_passed THEN
      RAISE EXCEPTION 'No attempts left';
    END IF;
    IF EXISTS (SELECT 1 FROM public.quiz_restudy_items(v_user_id, p_quiz_id) WHERE NOT restudied) THEN
      RAISE EXCEPTION 'Restudy the lesson first';
    END IF;
    v_reset := true;
  END IF;

  INSERT INTO quiz_drill_attempts (
    student_id, quiz_id, program, score, best_score, passed, total_questions, xp, time_seconds,
    attempts_count, last_played_at, first_played_at
  )
  VALUES (
    v_user_id, p_quiz_id, p_program, p_score, p_score, v_pass, p_total_questions, 0, p_time_seconds,
    1, now(), now()
  )
  ON CONFLICT (student_id, quiz_id) DO UPDATE
  SET score = EXCLUDED.score,
      best_score = GREATEST(COALESCE(quiz_drill_attempts.best_score, 0), EXCLUDED.score),
      passed = quiz_drill_attempts.passed OR EXCLUDED.passed,
      total_questions = EXCLUDED.total_questions,
      time_seconds = EXCLUDED.time_seconds,
      attempts_count = CASE WHEN v_reset THEN 1 ELSE quiz_drill_attempts.attempts_count + 1 END,
      rounds = quiz_drill_attempts.rounds + CASE WHEN v_reset THEN 1 ELSE 0 END,
      last_played_at = now()
  RETURNING id INTO v_attempt_id;

  RETURN v_attempt_id;
END $$;

GRANT EXECUTE ON FUNCTION record_quiz_drill_attempt(UUID, TEXT, INT, INT, INT, INT) TO authenticated;

-- Certificates: a quiz counts only when passed (was: passed or 3 attempts used).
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
          WHERE a.quiz_id = q.id AND a.student_id = p_user AND a.passed)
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

