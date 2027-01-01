-- "Check your learning": a weekly item the student ticks in the lesson reader
-- (Not yet / Almost / Yes for each statement, and the days practised). The
-- student's teacher and the office can read the answers.
--
-- The statements are the item's content, one per line. Answers keep the wording
-- the student saw, so a later edit does not change what they answered.
--
-- "Play": the week's optional Letter Match game. One row per student and item
-- keeps the best result and what was missed lately.

ALTER TABLE lesson_chapters DROP CONSTRAINT IF EXISTS lesson_chapters_item_type_check;
ALTER TABLE lesson_chapters ADD CONSTRAINT lesson_chapters_item_type_check
  CHECK (item_type IN ('text', 'pdf', 'video', 'quiz', 'recitation', 'check', 'play'));

CREATE TABLE IF NOT EXISTS public.lesson_self_checks (
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES public.lesson_chapters(id) ON DELETE CASCADE,
  answers JSONB NOT NULL DEFAULT '[]',        -- [{"s": statement, "a": "not_yet" | "almost" | "yes" | null}]
  days SMALLINT[] NOT NULL DEFAULT '{}',      -- days practised, 0 = Monday … 6 = Sunday
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_lesson_self_checks_chapter ON public.lesson_self_checks (chapter_id);

ALTER TABLE public.lesson_self_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_self_checks FROM anon, authenticated;
GRANT SELECT ON public.lesson_self_checks TO authenticated;

DROP POLICY IF EXISTS "Students read own self-checks" ON public.lesson_self_checks;
CREATE POLICY "Students read own self-checks" ON public.lesson_self_checks
  FOR SELECT TO authenticated USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Admins read self-checks" ON public.lesson_self_checks;
CREATE POLICY "Admins read self-checks" ON public.lesson_self_checks
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Teachers read assigned students self-checks" ON public.lesson_self_checks;
CREATE POLICY "Teachers read assigned students self-checks" ON public.lesson_self_checks
  FOR SELECT TO authenticated
  USING (
    student_id IN (
      SELECT s.auth_user_id
      FROM teacher_student_assignments tsa
      JOIN teachers t ON t.id = tsa.teacher_id
      JOIN students s ON s.id = tsa.student_id
      WHERE t.auth_user_id = auth.uid()
        AND tsa.status = 'assigned'
        AND s.auth_user_id IS NOT NULL
    )
  );

-- Save the signed-in student's answers (the only way to write them). p_answers is
-- {statement: answer}. Returns true once every statement is answered; the item then
-- counts as done.
CREATE OR REPLACE FUNCTION public.save_self_check(p_chapter_id UUID, p_answers JSONB, p_days SMALLINT[])
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_content TEXT;
  v_answers JSONB;
  v_done BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT ch.content INTO v_content FROM lesson_chapters ch
  WHERE ch.id = p_chapter_id AND ch.item_type = 'check' AND ch.is_published
    AND ch.course_id IN (SELECT my_lesson_courses());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not one of your lessons' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_answers) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_each_text(p_answers) e WHERE e.value NOT IN ('not_yet', 'almost', 'yes')) THEN
    RAISE EXCEPTION 'Bad answer' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce(p_days, '{}') <@ '{0,1,2,3,4,5,6}'::SMALLINT[] THEN
    RAISE EXCEPTION 'Bad day' USING ERRCODE = '22023';
  END IF;

  -- Only the item's own statements are kept, in their order.
  SELECT coalesce(jsonb_agg(jsonb_build_object('s', l.s, 'a', p_answers ->> l.s) ORDER BY l.n), '[]'),
         coalesce(bool_and(p_answers ->> l.s IS NOT NULL), false)
    INTO v_answers, v_done
  FROM (SELECT btrim(x, E' \t\r') AS s, min(n) AS n
        FROM regexp_split_to_table(v_content, E'\n') WITH ORDINALITY AS t(x, n)
        WHERE btrim(x, E' \t\r') <> '' GROUP BY 1) l;

  INSERT INTO lesson_self_checks (student_id, chapter_id, answers, days, updated_at)
  VALUES (auth.uid(), p_chapter_id, v_answers,
          ARRAY(SELECT DISTINCT d FROM unnest(coalesce(p_days, '{}')) d ORDER BY d), now())
  ON CONFLICT (student_id, chapter_id) DO UPDATE
    SET answers = EXCLUDED.answers, days = EXCLUDED.days, updated_at = now();

  IF v_done THEN
    INSERT INTO lesson_progress (student_id, chapter_id, completed_at, studied_at)
    VALUES (auth.uid(), p_chapter_id, now(), now())
    ON CONFLICT (student_id, chapter_id) DO NOTHING;
  END IF;
  RETURN v_done;
END;
$$;
REVOKE ALL ON FUNCTION public.save_self_check(UUID, JSONB, SMALLINT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_self_check(UUID, JSONB, SMALLINT[]) TO authenticated;

CREATE TABLE IF NOT EXISTS public.lesson_plays (
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES public.lesson_chapters(id) ON DELETE CASCADE,
  plays INT NOT NULL DEFAULT 1,
  best_right SMALLINT NOT NULL,
  best_total SMALLINT NOT NULL,
  best_seconds INT NOT NULL,
  missed JSONB NOT NULL DEFAULT '{}',         -- {letter or sign: times missed lately}
  last_played_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_lesson_plays_chapter ON public.lesson_plays (chapter_id);

ALTER TABLE public.lesson_plays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_plays FROM anon, authenticated;
GRANT SELECT ON public.lesson_plays TO authenticated;

DROP POLICY IF EXISTS "Students read own games" ON public.lesson_plays;
CREATE POLICY "Students read own games" ON public.lesson_plays
  FOR SELECT TO authenticated USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Admins read games" ON public.lesson_plays;
CREATE POLICY "Admins read games" ON public.lesson_plays
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Teachers read assigned students games" ON public.lesson_plays;
CREATE POLICY "Teachers read assigned students games" ON public.lesson_plays
  FOR SELECT TO authenticated USING (
    student_id IN (
      SELECT s.auth_user_id FROM teacher_student_assignments tsa
      JOIN teachers t ON t.id = tsa.teacher_id
      JOIN students s ON s.id = tsa.student_id
      WHERE t.auth_user_id = auth.uid() AND tsa.status = 'assigned' AND s.auth_user_id IS NOT NULL
    )
  );

-- Save a finished game for the signed-in student (the only way to write one).
-- The best result is kept. Earlier misses fade by half each game, so a letter
-- that is now known drops off the list.
CREATE OR REPLACE FUNCTION public.save_play(
  p_chapter_id UUID, p_right INT, p_total INT, p_seconds INT, p_missed JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_row lesson_plays;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM lesson_chapters ch
    WHERE ch.id = p_chapter_id AND ch.item_type = 'play' AND ch.is_published
      AND ch.course_id IN (SELECT my_lesson_courses())
  ) THEN
    RAISE EXCEPTION 'Not one of your lessons' USING ERRCODE = '42501';
  END IF;
  IF p_total IS NULL OR p_total NOT BETWEEN 1 AND 50 OR p_right IS NULL OR p_right NOT BETWEEN 0 AND p_total
     OR p_seconds IS NULL OR p_seconds NOT BETWEEN 1 AND 86400
     OR jsonb_typeof(p_missed) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Bad result' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) > 50 OR coalesce(bool_or(length(key) > 12 OR value !~ '^[1-9][0-9]?$'), false)
      FROM jsonb_each_text(p_missed)) THEN
    RAISE EXCEPTION 'Bad result' USING ERRCODE = '22023';
  END IF;

  INSERT INTO lesson_plays AS g (student_id, chapter_id, best_right, best_total, best_seconds, missed)
  VALUES (auth.uid(), p_chapter_id, p_right, p_total, p_seconds, p_missed)
  ON CONFLICT (student_id, chapter_id) DO UPDATE SET
    plays = g.plays + 1,
    (best_right, best_total, best_seconds) = (
      SELECT x.r, x.t, x.s
      FROM (VALUES (g.best_right::int, g.best_total::int, g.best_seconds), (p_right, p_total, p_seconds)) x(r, t, s)
      ORDER BY x.r::numeric / x.t DESC, x.s LIMIT 1),
    missed = (
      SELECT coalesce(jsonb_object_agg(m.key, m.n), '{}') FROM (
        SELECT k.key, coalesce((g.missed ->> k.key)::int, 0) / 2 + coalesce((p_missed ->> k.key)::int, 0) AS n
        FROM (SELECT jsonb_object_keys(g.missed) AS key UNION SELECT jsonb_object_keys(p_missed)) k
      ) m WHERE m.n > 0),
    last_played_at = now()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;
REVOKE ALL ON FUNCTION public.save_play(UUID, INT, INT, INT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_play(UUID, INT, INT, INT, JSONB) TO authenticated;

-- Resetting a student's progress also clears their self-checks and games. Unchanged
-- from 20261227120000 except for the lesson_self_checks and lesson_plays lines.
CREATE OR REPLACE FUNCTION public.reset_student_progress(
  p_student UUID, p_program TEXT, p_from_week INT, p_keep_milestones INT, p_timetable BOOLEAN
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_auth UUID;
  v_full BOOLEAN := coalesce(p_from_week, 1) <= 1;
  v_wpy INT := CASE p_program WHEN 'tajweed' THEN 24 ELSE 52 END;
  v_items UUID[];
  v_audio TEXT[];
  n_lessons INT; n_quiz INT; n_tests INT; n_recs INT; n_classes INT;
  s RECORD;
  v_scores JSONB; v_avg NUMERIC; v_exam NUMERIC; v_exams INT; v_total NUMERIC; v_status TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT auth_user_id INTO v_auth FROM students WHERE id = p_student;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = '22023';
  END IF;

  -- The program's lesson items from the reset week on (all of them for a full reset).
  SELECT coalesce(array_agg(ch.id), '{}') INTO v_items
  FROM lesson_chapters ch JOIN lesson_courses c ON c.id = ch.course_id
  WHERE c.program_id = p_program AND (v_full OR ch.week_number >= p_from_week);

  DELETE FROM lesson_progress WHERE student_id = v_auth AND chapter_id = ANY (v_items);
  GET DIAGNOSTICS n_lessons = ROW_COUNT;
  DELETE FROM lesson_self_checks WHERE student_id = v_auth AND chapter_id = ANY (v_items);
  DELETE FROM lesson_plays WHERE student_id = v_auth AND chapter_id = ANY (v_items);

  DELETE FROM quiz_drill_attempts
  WHERE student_id = v_auth
    AND (quiz_id IN (SELECT id FROM lesson_quizzes WHERE chapter_id = ANY (v_items))
         OR (v_full AND program = p_program));
  GET DIAGNOSTICS n_quiz = ROW_COUNT;

  SELECT coalesce(array_agg(p), '{}') INTO v_audio FROM (
    SELECT unnest(ARRAY[r.student_audio_url, r.teacher_audio_url]) p
    FROM recitations r
    WHERE r.student_id = p_student AND r.program_id = p_program
      AND (v_full OR r.lesson_item_id = ANY (v_items))
  ) x WHERE p IS NOT NULL;
  DELETE FROM recitations
  WHERE student_id = p_student AND program_id = p_program
    AND (v_full OR lesson_item_id = ANY (v_items));
  GET DIAGNOSTICS n_recs = ROW_COUNT;

  DELETE FROM test_attempts
  WHERE student_id = v_auth AND program_id = p_program
    AND (v_full OR type <> 'milestone' OR milestone_index >= coalesce(p_keep_milestones, 0));
  GET DIAGNOSTICS n_tests = ROW_COUNT;

  DELETE FROM certificates WHERE student_id = v_auth AND program_id = p_program;

  -- Results: recompute from the attempts left (same rules as submit-test).
  DELETE FROM student_program_results WHERE student_id = v_auth AND program_id = p_program;
  IF NOT v_full THEN
    SELECT coalesce(jsonb_object_agg(mi::text, best), '{}'), avg(best)
      INTO v_scores, v_avg
    FROM (SELECT milestone_index mi, max(percentage) best FROM test_attempts
          WHERE student_id = v_auth AND program_id = p_program AND type = 'milestone'
            AND status IN ('completed', 'timed_out')
          GROUP BY milestone_index) m;
    IF v_avg IS NOT NULL THEN
      SELECT max(percentage), count(*) INTO v_exam, v_exams FROM test_attempts
      WHERE student_id = v_auth AND program_id = p_program AND type = 'final_exam' AND status IN ('completed', 'timed_out');
      SELECT * INTO s FROM program_test_settings WHERE program_id = p_program;
      v_status := 'in_progress';
      IF v_exam IS NOT NULL THEN
        v_total := v_avg * coalesce(s.milestone_test_weight, 50) / 100 + v_exam * coalesce(s.final_exam_weight, 50) / 100;
        v_status := CASE WHEN v_total >= coalesce(s.pass_mark, 50) THEN 'passed' ELSE 'failed' END;
      END IF;
      INSERT INTO student_program_results (student_id, program_id, milestone_scores, milestone_average,
        final_exam_score, final_exam_attempts, weighted_total, status, computed_at)
      VALUES (v_auth, p_program, v_scores, v_avg, v_exam, coalesce(v_exams, 0), v_total, v_status, now());
    END IF;
  END IF;

  IF v_full AND p_timetable THEN
    DELETE FROM student_drill_stats WHERE student_id = p_student AND program = p_program;
    DELETE FROM class_schedules WHERE student_id = p_student AND program = p_program;
    GET DIAGNOSTICS n_classes = ROW_COUNT;
  ELSE
    DELETE FROM class_schedules
    WHERE student_id = p_student AND program = p_program AND class_type NOT IN ('main', 'short')
      AND (academic_year - 1) * v_wpy + week_number >= coalesce(p_from_week, 1);
    UPDATE class_schedules SET status = 'scheduled', completed_at = NULL
    WHERE student_id = p_student AND program = p_program AND class_type IN ('main', 'short')
      AND (academic_year - 1) * v_wpy + week_number >= coalesce(p_from_week, 1);
    GET DIAGNOSTICS n_classes = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('audio', to_jsonb(v_audio), 'lessons', n_lessons, 'quizzes', n_quiz,
    'tests', n_tests, 'recitations', n_recs, 'classes', n_classes);
END;
$$;

-- Certificates: the weekly game is optional, so it is not counted (otherwise as in 20261215120000).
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
      AND ch.item_type <> 'play' -- optional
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
REVOKE ALL ON FUNCTION public.certificate_progress(UUID, TEXT) FROM PUBLIC, anon, authenticated;
